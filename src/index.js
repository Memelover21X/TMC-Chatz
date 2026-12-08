import { DurableObject } from "cloudflare:workers";

const CHANNEL_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;
const DEFAULT_CHANNELS = ["general", "memes", "random", "gaming", "music"];
const MAX_CHANNELS = 50;
const HISTORY_SENT = 100; // messages sent to someone when they join
const HISTORY_KEPT = 500; // messages kept per channel
const MAX_TEXT = 2000;
const MSG_ID_RE = /^\d{15}-[a-z0-9]{6}$/;
const QUICK_REACTIONS = ["😂", "🔥", "💀", "👍", "❤️", "🫡", "😭", "👀"];

const JOIN_LINES = [
  "slid into the chat 😎",
  "has entered the building 🏢",
  "just showed up, act natural 👀",
  "joined. everyone look busy 🫣",
  "spawned in ✨",
  "is here. the vibes have improved 📈",
  "fell through the ceiling 🪂",
];
const LEAVE_LINES = [
  "dipped 💨",
  "rage quit 😤 (probably)",
  "went to touch grass 🌱",
  "has left the building 🚪",
  "vanished mysteriously 🫥",
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

function cleanName(s) {
  return String(s ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 24);
}

// ---------------------------------------------------------------------------
// Worker entry: routes API calls, everything else is static files
// ---------------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const channels = env.CHANNELS.get(env.CHANNELS.idFromName("all"));

    if (url.pathname === "/api/channels") {
      if (request.method === "GET") return json(await channels.list());
      if (request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: "bad json" }, 400);
        }
        const name = String(body?.name ?? "")
          .toLowerCase()
          .trim()
          .replace(/\s+/g, "-");
        if (!CHANNEL_RE.test(name)) {
          return json({ error: "channel names: a-z, 0-9 and dashes, max 24 chars" }, 400);
        }
        const result = await channels.add(name);
        if (result.error) return json(result, 400);
        return json(result.channels);
      }
      return json({ error: "method not allowed" }, 405);
    }

    const m = url.pathname.match(/^\/api\/ws\/([^/]+)$/);
    if (m) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("expected a websocket", { status: 426 });
      }
      const channel = decodeURIComponent(m[1]).toLowerCase();
      if (!CHANNEL_RE.test(channel) || !(await channels.has(channel))) {
        return new Response("no such channel", { status: 404 });
      }
      const room = env.ROOMS.get(env.ROOMS.idFromName(channel));
      return room.fetch(request);
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "not found" }, 404);
    return env.ASSETS.fetch(request);
  },
};

// ---------------------------------------------------------------------------
// ChannelList: the one place that knows which channels exist
// ---------------------------------------------------------------------------
export class ChannelList extends DurableObject {
  async list() {
    let list = await this.ctx.storage.get("channels");
    if (!list) {
      list = [...DEFAULT_CHANNELS];
      await this.ctx.storage.put("channels", list);
    }
    return list;
  }

  async has(name) {
    return (await this.list()).includes(name);
  }

  async add(name) {
    const list = await this.list();
    if (list.includes(name)) return { channels: list };
    if (list.length >= MAX_CHANNELS) return { error: "too many channels already 😅" };
    list.push(name);
    await this.ctx.storage.put("channels", list);
    return { channels: list };
  }
}

// ---------------------------------------------------------------------------
// ChatRoom: one per channel. Uses the hibernation WebSocket API so idle rooms
// cost nothing.
// ---------------------------------------------------------------------------
export class ChatRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.lastSent = new Map(); // socket user id -> timestamps (simple rate limit)
    this.writes = 0;
  }

  async fetch() {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: crypto.randomUUID(), joined: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  // --- helpers --------------------------------------------------------------
  users() {
    const seen = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.joined) seen.set(a.id, { id: a.id, name: a.name, avatar: a.avatar, color: a.color });
    }
    return [...seen.values()];
  }

  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      if (!ws.deserializeAttachment()?.joined) continue;
      try {
        ws.send(data);
      } catch {
        /* socket already gone */
      }
    }
  }

  async history() {
    const map = await this.ctx.storage.list({ prefix: "m:", reverse: true, limit: HISTORY_SENT });
    return [...map.values()].reverse();
  }

  async prune() {
    const keys = [...(await this.ctx.storage.list({ prefix: "m:" })).keys()];
    const extra = keys.length - HISTORY_KEPT;
    if (extra > 0) await this.ctx.storage.delete(keys.slice(0, extra));
  }

  rateLimited(userId) {
    const now = Date.now();
    const times = (this.lastSent.get(userId) || []).filter((t) => now - t < 10_000);
    times.push(now);
    this.lastSent.set(userId, times);
    return times.length > 15; // >15 messages per 10s = chill out
  }

  async saveAndSend(user, text, kind = "text") {
    const ts = Date.now();
    const id = `${String(ts).padStart(15, "0")}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
    const msg = {
      id,
      ts,
      kind, // text | me | roll
      text,
      user: { id: user.id, name: user.name, avatar: user.avatar, color: user.color },
      reactions: {},
    };
    await this.ctx.storage.put("m:" + id, msg);
    this.broadcast({ type: "message", message: msg });
    if (++this.writes % 50 === 0) await this.prune();
  }

  // --- socket events --------------------------------------------------------
  async webSocketMessage(ws, raw) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    const me = ws.deserializeAttachment();

    if (data.type === "join") {
      if (me.joined) return;
      const name = cleanName(data.name) || "anon";
      const avatar = String(data.avatar ?? "🐸").slice(0, 8);
      const color = /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : "#ff6b9d";
      const user = { ...me, name, avatar, color, joined: true };
      ws.serializeAttachment(user);
      ws.send(
        JSON.stringify({
          type: "welcome",
          you: { id: user.id, name, avatar, color },
          history: await this.history(),
          users: this.users(),
          quickReactions: QUICK_REACTIONS,
        }),
      );
      this.broadcast({ type: "system", text: `${avatar} ${name} ${pick(JOIN_LINES)}`, ts: Date.now() }, ws);
      this.broadcast({ type: "users", users: this.users() });
      return;
    }

    if (!me?.joined) return;

    if (data.type === "message") {
      let text = String(data.text ?? "").trim().slice(0, MAX_TEXT);
      if (!text) return;
      if (this.rateLimited(me.id)) {
        ws.send(JSON.stringify({ type: "error", text: "whoa slow down there speedy 🐢" }));
        return;
      }
      if (/^\/roll\b/i.test(text)) {
        const sides = Math.min(Math.max(parseInt(text.split(/\s+/)[1], 10) || 6, 2), 1000);
        const n = 1 + Math.floor(Math.random() * sides);
        return this.saveAndSend(me, `rolled a d${sides} and got **${n}** 🎲`, "roll");
      }
      if (/^\/flip\b/i.test(text)) {
        return this.saveAndSend(me, `flipped a coin: **${Math.random() < 0.5 ? "heads" : "tails"}** 🪙`, "roll");
      }
      if (/^\/me\s+/i.test(text)) {
        return this.saveAndSend(me, text.replace(/^\/me\s+/i, ""), "me");
      }
      return this.saveAndSend(me, text);
    }

    if (data.type === "react") {
      const id = String(data.id ?? "");
      const emoji = String(data.emoji ?? "");
      if (!MSG_ID_RE.test(id) || !emoji || emoji.length > 8) return;
      const msg = await this.ctx.storage.get("m:" + id);
      if (!msg) return;
      const who = msg.reactions[emoji] || [];
      const i = who.indexOf(me.name);
      if (i >= 0) who.splice(i, 1);
      else who.push(me.name);
      if (who.length) msg.reactions[emoji] = who;
      else delete msg.reactions[emoji];
      if (Object.keys(msg.reactions).length > 20) return; // keep it sane
      await this.ctx.storage.put("m:" + id, msg);
      this.broadcast({ type: "reactions", id, reactions: msg.reactions });
      return;
    }

    if (data.type === "typing") {
      this.broadcast({ type: "typing", id: me.id, name: me.name }, ws);
    }
  }

  async webSocketClose(ws) {
    this.leave(ws);
  }

  async webSocketError(ws) {
    this.leave(ws);
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    try {
      ws.close(1000, "bye");
    } catch {
      /* already closed */
    }
    if (!me?.joined) return;
    this.lastSent.delete(me.id);
    const stillHere = this.ctx.getWebSockets().some((s) => s !== ws && s.deserializeAttachment()?.id === me.id);
    if (!stillHere) {
      this.broadcast({ type: "system", text: `${me.avatar} ${me.name} ${pick(LEAVE_LINES)}`, ts: Date.now() }, ws);
    }
    this.broadcast({ type: "users", users: this.users().filter((u) => u.id !== me.id) }, ws);
  }
}
