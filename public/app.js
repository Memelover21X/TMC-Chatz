(() => {
  "use strict";

  // =====================================================================
  // Constants
  // =====================================================================
  const EMOJIS = ("😂 🤣 😭 💀 🔥 😎 🥲 🫠 🤔 🙄 😤 🥺 😳 🤯 🫡 🤝 👍 👎 👀 🙏 💯 ✨ 🎉 ❤️ 💔 🧠 🗿 🐐 " +
    "🍿 ☕ 🍕 🎮 🎵 📈 📉 🚀 🤡 👑 🫶 😴 😇 🥳 😈 🤓 🤠 😬 🙃 😏 😡 🤮 🥶 🥵 👻 👽 🤖 💩 🐸 🦆 🐱 🐶 🍄 🌈 ⚡ 💥 💤 ✅ ❌ ❓ ‼️").split(" ");
  const SLASH = {
    "/shrug": "¯\\_(ツ)_/¯",
    "/tableflip": "(╯°□°)╯︵ ┻━┻",
    "/unflip": "┬─┬ ノ( ゜-゜ノ)",
    "/lenny": "( ͡° ͜ʖ ͡°)",
    "/party": "🎉🎉 PARTY TIME 🎉🎉",
  };
  const STATUS_INFO = {
    online: { label: "Online" },
    idle: { label: "Idle" },
    dnd: { label: "Do Not Disturb", sub: "You won't get mention pings" },
    invisible: { label: "Invisible", sub: "You'll look offline, but can still chat" },
  };
  const AVATAR_COLORS = ["#6a4fe8", "#d63a87", "#3a4fe0", "#1f8a70", "#c2481c", "#8b3fc9", "#2f7d9a", "#b0306a"];
  const BANNER_COLORS = ["#5f6cff", "#f75fa8", "#8f62f5", "#c25ee0", "#3a4fe0", "#1f8a70", "#e0709f", "#6a4fe8"];
  const GROUP_WINDOW = 7 * 60 * 1000;

  // =====================================================================
  // Tiny DOM helpers
  // =====================================================================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /** h("div", {class: "x", text: "hi", onclick}, child, child...) — never uses innerHTML */
  /** TMC Chatz Lite (Android): the light, data-saving app: heavy extras are left out */
  const LITE = !!window.TMCTheme?.lite;
  const dataSaver = () => window.TMCTheme?.dataSaver === "on";
  /** the chosen language for app words that sit next to people's content (see i18n.js) */
  const L = (s) => (window.TMCLang ? TMCLang.t(s) : s);
  function h(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "style") Object.assign(e.style, v);
      else if (k === "dataset") Object.assign(e.dataset, v);
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e && typeof v !== "string") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      e.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    if (tag === "button" && props?.title && !props["aria-label"] && !e.textContent.trim()) e.setAttribute("aria-label", props.title);
    return e;
  }

  /** replaceChildren, but skips null/false (for "cond ? node : null" children) */
  const ic = (name, cls) => window.icon(name, cls);
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));

  /** a channel's glyph: a small coloured shape instead of "#" (voice = a green ring, forums = a periwinkle square) */
  const GLYPH_COLORS = ["#f75fa8", "#8f62f5", "#5f6cff", "#fbb6d6", "#c25ee0", "#3ddc97", "#f0b232", "#7cc4ff"];
  const GLYPH_SHAPES = ["diamond", "dot", "square", "tri"];
  function glyphEl(key, type = "text") {
    const shape = type === "voice" ? "ring" : type === "forum" ? "square" : key === "globals" ? "dot" : hashColor(key + "~", GLYPH_SHAPES);
    const color = type === "voice" ? "#3ddc97" : type === "forum" ? "#5f6cff" : key === "globals" ? "#f75fa8" : hashColor(key, GLYPH_COLORS);
    const el = h("span", { class: `glyph g-${shape}`, "aria-hidden": "true" }, h("i"));
    el.style.setProperty("--g", color);
    return el;
  }
  function hashColor(id, palette) {
    let n = 0;
    for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    return palette[n % palette.length];
  }

  async function api(path, { method = "GET", body, raw } = {}) {
    const opts = { method, headers: {} };
    if (raw) {
      opts.body = raw;
      opts.headers["content-type"] = raw.type || "application/octet-stream";
    } else if (body !== undefined) {
      opts.body = JSON.stringify(body);
      opts.headers["content-type"] = "application/json";
    }
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `something went wrong (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  let toastTimer;
  /** a short message at the bottom; opts.action + opts.run add a button (it then stays a bit longer) */
  function toast(text, opts) {
    const t = $("#toast");
    t.textContent = text;
    if (opts?.action) {
      t.append(" ", h("button", { class: "toast-action", text: opts.action, onclick: () => { t.classList.add("hidden"); opts.run(); } }));
    }
    t.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), opts?.action ? 8000 : 3200);
  }

  function confetti(bits = ["🎉", "🎊", "✨", "🥳", "💖", "⭐"]) {
    if (document.documentElement.dataset.motion === "reduce") return;
    for (let i = 0; i < 45; i++) {
      const c = h("div", { class: "confetti", text: bits[i % bits.length] });
      c.style.left = Math.random() * 100 + "vw";
      c.style.animationDuration = 2 + Math.random() * 2 + "s";
      c.style.animationDelay = Math.random() * 0.6 + "s";
      document.body.append(c);
      setTimeout(() => c.remove(), 5000);
    }
  }

  const timeFmt = new Intl.DateTimeFormat(window.TMC_LOCALE || [], { hour: "numeric", minute: "2-digit" });
  const dateFmt = new Intl.DateTimeFormat(window.TMC_LOCALE || [], { day: "numeric", month: "long", year: "numeric" });
  const shortDate = new Intl.DateTimeFormat(window.TMC_LOCALE || [], { day: "numeric", month: "short", year: "numeric" });
  function stamp(ts) {
    const d = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now - 86_400_000);
    if (d.toDateString() === now.toDateString()) return L(`Today at ${timeFmt.format(d)}`);
    if (d.toDateString() === yesterday.toDateString()) return L(`Yesterday at ${timeFmt.format(d)}`);
    return `${shortDate.format(d)} ${timeFmt.format(d)}`;
  }

  // =====================================================================
  // State
  // =====================================================================
  const S = {
    me: null,
    users: new Map(),
    channels: [],
    channel: decodeURIComponent(location.hash.slice(1)) || "globals", // "globals", "dm:<id>:<id>" or "friends"
    friends: new Map(), // userId -> { status: "friends" | "incoming" | "outgoing", since }
    dms: new Map(), // dm / group chat -> time of the latest message
    servers: new Map(), // id -> { id, name, ownerId, invite, channels: [{key, name, topic}], members: [ids] }
    groups: new Map(), // id -> { id, key, name, ownerId, members: [ids] }
    lastIn: new Map(), // space -> last chat you had open there
    friendsTab: "online",
    msgs: new Map(), // channel -> [messages]
    hasMore: new Map(),
    loadingOlder: false,
    unread: new Set(),
    mentions: new Map(),
    typing: new Map(), // channel -> Map(userId -> until)
    quick: ["😂", "🔥", "💀", "👍", "❤️"],
    ws: null,
    retry: 0,
    lastTypingSent: 0,
    editing: null,
  };
  const botNames = new Map(); // "bot:<id>" -> name, learnt from their messages
  // ---------- the loading screen (start-up, reconnecting, updates, slow actions) ----------
  const loading = (() => {
    const el = document.getElementById("splash");
    const text = document.getElementById("splash-text"), sub = document.getElementById("splash-sub"), retry = document.getElementById("splash-retry");
    const active = new Map(); // key -> {text, sub, …}, newest last
    const waiting = new Map(); // key -> timer, for ones shown after a delay
    let slowTimer = null;
    retry.addEventListener("click", () => location.reload());
    const paint = () => {
      const last = [...active.values()].pop();
      clearTimeout(slowTimer);
      if (!last) { el.classList.add("leaving"); setTimeout(() => { if (!active.size) el.classList.add("hidden"); }, 260); return; }
      text.textContent = last.text;
      sub.textContent = last.sub || "";
      retry.classList.add("hidden");
      el.classList.toggle("boot", !!last.boot);
      el.classList.remove("hidden", "leaving");
      // still going after a while: say so, and offer a way out
      slowTimer = setTimeout(() => {
        if (!active.size) return;
        sub.textContent = last.slowSub || "This is taking longer than usual. Check your internet connection.";
        if (last.boot || last.retry) retry.classList.remove("hidden");
      }, last.slowAfter || 12000);
    };
    return {
      /** show it (after `delay` ms, so quick things don't flash up) */
      show(key, label, { sub: s2 = "", delay = 0, boot = false, slowAfter, slowSub, retry: r = false } = {}) {
        const item = { text: label, sub: s2, boot, slowAfter, slowSub, retry: r };
        if (!delay) { clearTimeout(waiting.get(key)); waiting.delete(key); active.delete(key); active.set(key, item); return paint(); }
        if (active.has(key)) { active.set(key, item); return paint(); } // already showing: just update it
        if (waiting.has(key)) return; // already on its way: keep the first timer (retries mustn't keep pushing it back)
        waiting.set(key, setTimeout(() => { waiting.delete(key); active.delete(key); active.set(key, item); paint(); }, delay));
      },
      hide(key) {
        clearTimeout(waiting.get(key));
        waiting.delete(key);
        if (active.delete(key)) paint();
      },
      get busy() { return active.size > 0; },
      has(key) { return active.has(key); },
    };
  })();
  /** show the loading screen until a matching message arrives (or an error, or it times out) */
  const busyWaits = [];
  function busyUntil(label, match, { timeout = 20000, sub } = {}) {
    const key = `busy:${Math.random()}`;
    loading.show(key, label, { delay: 350, sub });
    const w = { key, match, timer: setTimeout(() => done(), timeout) };
    const done = () => { clearTimeout(w.timer); loading.hide(key); const i = busyWaits.indexOf(w); if (i >= 0) busyWaits.splice(i, 1); };
    w.done = done;
    busyWaits.push(w);
  }
  /** show the loading screen while a promise runs */
  async function busy(label, promise, opts = {}) {
    const key = `busy:${Math.random()}`;
    loading.show(key, label, { delay: 350, ...opts });
    try { return await promise; } finally { loading.hide(key); }
  }
  loading.show("boot", "Starting TMC Chatz…", { boot: true });

  const userOf = (id) =>
    S.users.get(id) || (typeof id === "string" && id.startsWith("bot:")
      ? { id, username: botNames.get(id) || "bot", displayName: botNames.get(id) || "Bot", presence: "offline", bot: true }
      : { id, username: "deleted-user", displayName: "Deleted User", presence: "offline" });
  const nameOf = (u) => u.displayName || u.username;
  /** who a message shows as: its author, or the webhook that posted it */
  const authorOf = (m) => {
    if (!m.webhook) return userOf(m.userId);
    if (m.webhook.bot) botNames.set(m.userId, m.webhook.name);
    return { id: m.userId, username: m.webhook.name, displayName: m.webhook.name, avatar: m.webhook.avatar, bot: true, presence: "offline" };
  };
  const myStatus = () => (S.me.status === "invisible" ? "offline" : S.me.status);
  const GLOBAL = "globals";
  const isDm = (c) => typeof c === "string" && c.startsWith("dm:");
  const dmWith = (userId) => (S.me.id < userId ? `dm:${S.me.id}:${userId}` : `dm:${userId}:${S.me.id}`);
  const dmPartner = (c) => c.split(":").slice(1).find((id) => id !== S.me.id) || S.me.id;
  const friendStatus = (userId) => S.friends.get(userId)?.status || null;
  const isBlocked = (userId) => !!S.me?.blocked?.includes(userId);
  const amAdmin = () => !!S.me?.admin;
  /** "owner" | "mod" | "member" | null for someone in a server */
  const roleIn = (sv, userId) => (!sv ? null : sv.ownerId === userId ? "owner" : sv.mods?.includes(userId) ? "mod" : sv.members.includes(userId) ? "member" : null);
  const isStaff = (sv) => ["owner", "mod"].includes(roleIn(sv, S.me.id));
  // ---------- custom roles ----------
  const rolesHere = (key = S.channel) => (isServerChannel(key) ? serverOfChannel(key)?.roles || [] : []);
  /** someone's roles in a server, highest first */
  function rolesOfUser(sv, userId) {
    if (!sv) return [];
    const ids = sv.memberRoles?.[userId] || [];
    return (sv.roles || []).filter((r) => ids.includes(r.id)).sort((a, b) => a.position - b.position);
  }
  /** server owner & mods, site admins in #globals, anyone in a group chat */
  const canPingAll = (userId, key) => key?.startsWith("g:") || (key === GLOBAL ? !!userOf(userId)?.admin
    : isServerChannel(key) ? ["owner", "mod"].includes(roleIn(serverOfChannel(key), userId)) : false);
  const myRolesIn = (key) => (isServerChannel(key) && S.me ? rolesOfUser(serverOfChannel(key), S.me.id) : []);
  /** the colour of someone's highest coloured role in that chat's server */
  const roleColor = (u, key = S.channel) => (isServerChannel(key) ? rolesOfUser(serverOfChannel(key), u.id).find((r) => r.color)?.color : null) || null;
  /** can I remove this message? mine, site admin, or owner/mod of its server */
  const canRemove = (m) => m.userId === S.me.id || amAdmin() || (isServerChannel(m.channel) && isStaff(serverOfChannel(m.channel)));
  const revealed = new Set(); // blocked people's messages you chose to show
  S.replyTo = null; // the message you're replying to
  S.mutes = {}; // chat key or "server:<id>" -> until (null = until you unmute)
  S.mutuals = new Map(); // userId -> { friends: [ids], servers: [ids] } (asked for when you open a profile)
  S.seen = new Map(); // DM key -> when the other person last read it (read receipts)
  S.forum = new Map(); // forum channel key -> posts
  S.starters = new Map(); // thread key -> the message it hangs off (shown at the top)
  let forumSort = "active", forumTag = null, forumQuery = "";
  S.detached = new Set(); // chats where you're looking at older messages (from search / a reply jump)
  const muteActive = (k) => k in S.mutes && (S.mutes[k] === null || S.mutes[k] > Date.now());
  /** muted directly, or its server is muted */
  function isMuted(key) {
    if (muteActive(key)) return true;
    const sv = isServerChannel(key) ? serverOfChannel(key) : null;
    return !!sv && muteActive(`server:${sv.id}`);
  }
  /** who can pin: anyone in DMs/groups, owners/mods in servers, admins in #globals */
  function canPinHere(channel) {
    if (channel === GLOBAL) return amAdmin();
    if (isServerChannel(channel)) return isStaff(serverOfChannel(channel)) || amAdmin();
    return isDm(channel) || isGroup(channel);
  }
  const validChannel = (c) => c === GLOBAL || c === "friends" || c === "home" || c === "tunes" || (isDm(c) && c.split(":").includes(S.me?.id)) ||
    (typeof c === "string" && ((c.startsWith("g:") && S.groups.has(c.slice(2))) || (c.startsWith("ch:") && !!serverOfChannel(c)) ||
      (c.startsWith("t:") && S.threads.has(c) && validChannel(threadBase(c)))));

  // =====================================================================
  // Avatars & profile cards (shared by everything)
  // =====================================================================
  // ---------- TMC Turbo profile extras (the server only keeps which ones you picked) ----------
  const NAME_FONTS = [["default", "Default"], ["serif", "Serif"], ["mono", "Mono"], ["rounded", "Rounded"], ["bold", "Bold"], ["script", "Script"], ["pixel", "Pixel"]];
  const AVATAR_DECOS = [["neon", "Neon"], ["rainbow", "Rainbow"], ["sparkles", "Sparkles"], ["flames", "Flames"], ["crown", "Crown"], ["cat", "Paws"], ["halo", "Halo"], ["hearts", "Hearts"]];
  const PROFILE_EFFECTS = [["confetti", "Confetti", "🎊"], ["snow", "Snowfall", "❄️"], ["hearts", "Love", "💖"], ["stars", "Starry", "⭐"], ["bubbles", "Bubbles", "🫧"], ["sakura", "Sakura", "🌸"]];
  const NAMEPLATES = [["sunset", "Sunset"], ["ocean", "Ocean"], ["forest", "Forest"], ["galaxy", "Galaxy"], ["candy", "Candy"], ["gold", "Gold"], ["midnight", "Midnight"]];
  const FX_BITS = { confetti: ["🎊", "🎉", "✨"], snow: ["❄️", "❅", "❆"], hearts: ["💖", "💕", "💗"], stars: ["⭐", "✨", "🌟"], bubbles: ["🫧", "○"], sakura: ["🌸", "💮"] };
  const extrasOf = (u) => u?.extras || {};
  /** the same extras in a fixed order (so "changed?" checks are reliable) */
  function normExtras(x = {}) {
    const out = {};
    if (x.nameFont && x.nameFont !== "default") out.nameFont = x.nameFont;
    if (x.nameColors?.length) out.nameColors = x.nameColors.slice(0, 2);
    for (const k of ["deco", "effect", "plate"]) if (x[k]) out[k] = x[k];
    return out;
  }
  /** a name in your chosen font and colour(s) */
  function styledName(u, text = nameOf(u), cls = "", fallbackColor = null) {
    const x = extrasOf(u);
    const el = h("span", { class: `${cls} styled-name${x.nameFont ? " nf-" + x.nameFont : ""}`.trim(), text });
    const c = x.nameColors || [];
    if (c.length === 2) { el.classList.add("nc-grad"); el.style.backgroundImage = `linear-gradient(90deg, ${c[0]}, ${c[1]})`; }
    else if (c.length === 1) el.style.color = c[0];
    else if (fallbackColor) el.style.color = fallbackColor;
    return el;
  }
  /** falling / floating bits over a profile card */
  function effectLayer(effect) {
    const bits = FX_BITS[effect];
    if (!bits) return null;
    const layer = h("div", { class: `fx fx-${effect}`, "aria-hidden": "true" });
    for (let i = 0; i < 14; i++) {
      layer.append(h("span", { text: bits[i % bits.length], style: {
        left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 0.73) % 6).toFixed(2)}s`,
        animationDuration: `${5 + (i % 5)}s`, fontSize: `${12 + ((i * 7) % 10)}px`,
      } }));
    }
    return layer;
  }
  /** someone's profile in one server (TMC Turbo) */
  const serverProfile = (u, key = S.channel) => (u && isServerChannel(key) ? serverOfChannel(key)?.profiles?.[u.id] : null) || null;
  const nameIn = (u, key = S.channel) => serverProfile(u, key)?.nick || nameOf(u);

  function avatarEl(u, size, presence) {
    const wrap = h("div", { class: "av", style: { width: size + "px", height: size + "px" } });
    const deco = extrasOf(u).deco;
    if (deco) { wrap.dataset.deco = deco; wrap.style.setProperty("--av", size + "px"); }
    if (u.avatar) wrap.append(h("img", { src: u.avatar, alt: "", loading: "lazy", draggable: false }));
    else {
      wrap.append(
        h("div", {
          class: "av-fallback",
          text: (nameOf(u) || "?").trim().charAt(0).toUpperCase() || "?",
          style: { background: hashColor(u.id, AVATAR_COLORS), fontSize: Math.round(size * 0.42) + "px" },
        }),
      );
    }
    if (presence) wrap.append(h("span", { class: `status-dot ${presence}`, title: STATUS_INFO[presence]?.label || "Offline" }));
    return wrap;
  }

  function bannerStyle(u) {
    const color = u.bannerColor || hashColor(u.id, BANNER_COLORS);
    return u.banner
      ? { backgroundColor: color, backgroundImage: `url("${u.banner}")` }
      : { backgroundColor: color };
  }

  // ----- birthdays ("MM-DD", no year) -----
  function todayMD(d = new Date()) {
    return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function isBirthdayToday(u) {
    if (!u?.birthday) return false;
    const d = new Date(), md = todayMD(d);
    if (u.birthday === md) return true;
    // 29 Feb birthdays: celebrated on 28 Feb when it's not a leap year
    return u.birthday === "02-29" && md === "02-28" && new Date(d.getFullYear(), 1, 29).getMonth() !== 1;
  }
  function birthdayText(bd) {
    return new Date(2000, +bd.slice(0, 2) - 1, +bd.slice(3)).toLocaleDateString(window.TMC_LOCALE, { day: "numeric", month: "long" });
  }
  /** month + day pickers; onChange gets "MM-DD" or "" */
  function birthdayPicker(value, onChange) {
    const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(window.TMC_LOCALE, { month: "long" }));
    const mo = h("select", { class: "input", "aria-label": "Month" }, h("option", { value: "", text: "Month" }), ...months.map((name, i) => h("option", { value: String(i + 1).padStart(2, "0"), text: name })));
    const day = h("select", { class: "input", "aria-label": "Day" });
    const fillDays = () => {
      const max = mo.value ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][+mo.value - 1] : 31;
      const keep = day.value;
      fill(day, h("option", { value: "", text: "Day" }), ...Array.from({ length: max }, (_, i) => h("option", { value: String(i + 1).padStart(2, "0"), text: String(i + 1) })));
      day.value = +keep <= max ? keep : "";
    };
    mo.value = value ? value.slice(0, 2) : "";
    fillDays();
    day.value = value ? value.slice(3) : "";
    const changed = () => { fillDays(); onChange(mo.value && day.value ? `${mo.value}-${day.value}` : ""); };
    mo.onchange = changed;
    day.onchange = changed;
    const clear = h("button", { class: "btn link", type: "button", text: "Clear", onclick: () => { mo.value = ""; fillDays(); day.value = ""; onChange(""); } });
    return h("div", { class: "bday-picker" }, mo, day, clear);
  }
  /** friends and servers you share with someone (from the server, cached per profile open) */
  function mutualsEl(u) {
    const mu = S.mutuals.get(u.id);
    if (!mu) return h("div", { class: "pc-section pc-mutuals loading" }, h("h4", { text: "Mutuals" }), h("p", { class: "hint", text: "…" }));
    const servers = mu.servers.map((id) => S.servers.get(id)).filter(Boolean);
    const friends = mu.friends.map(userOf).filter(Boolean);
    if (!servers.length && !friends.length) return h("div", { class: "pc-section pc-mutuals" }, h("h4", { text: "Mutuals" }), h("p", { class: "hint", text: "No mutual friends or hubs yet" }));
    const openServer = (sv) => { closePopout(); const first = sv.channels.find((c) => c.type !== "voice"); if (first) openChannel(first.key); };
    return h("div", { class: "pc-section pc-mutuals" },
      servers.length ? h("h4", { text: `Mutual Hubs — ${servers.length}` }) : null,
      servers.length ? h("div", { class: "mutual-list" }, ...servers.slice(0, 6).map((sv) => h("button", { class: "mutual-row", onclick: () => openServer(sv) },
        sv.icon ? h("img", { class: "mutual-icon", src: sv.icon, alt: "" }) : h("span", { class: "mutual-icon letter", text: (sv.name || "?").slice(0, 1).toUpperCase() }),
        h("span", { text: sv.name }))), servers.length > 6 ? h("span", { class: "hint", text: `+${servers.length - 6} more` }) : null) : null,
      friends.length ? h("h4", { text: `Mutual Friends — ${friends.length}` }) : null,
      friends.length ? h("div", { class: "mutual-list" }, ...friends.slice(0, 6).map((f) => h("button", { class: "mutual-row", onclick: (e) => { e.stopPropagation(); const a = $("#popout"); popoutFor = null; showProfile(f.id, a); } },
        avatarEl(f, 22, null), h("span", { text: nameOf(f) }))), friends.length > 6 ? h("span", { class: "hint", text: `+${friends.length - 6} more` }) : null) : null);
  }

  function profileCard(u, { preview = false } = {}) {
    const isMe = S.me && u.id === S.me.id;
    const presence = isMe && !preview ? myStatus() : preview ? myStatus() : u.presence;
    const card = h("div", { class: "profile-card" + (u.turbo ? " turbo-card" : "") });
    card.append(h("div", { class: "pc-banner" + (u.banner ? " has-image" : ""), style: bannerStyle(u) }));
    const badges = h("div", { class: "pc-badges" });
    if (u.admin) badges.append(h("span", { class: "pc-badge", title: "TMC Chatz admin", text: "🛡️" }));
    if (u.turbo) badges.append(h("span", { class: "pc-badge", title: "TMC Turbo subscriber", text: "⚡" }));
    if (isBirthdayToday(u)) badges.append(h("span", { class: "pc-badge", title: "It's their birthday today!", text: "🎂" }));
    const sv = !preview && S.me && isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const role = roleIn(sv, u.id);
    if (role === "owner") badges.append(h("span", { class: "pc-badge", title: "Hub owner", text: "👑" }));
    if (role === "mod") badges.append(h("span", { class: "pc-badge", title: "Hub moderator", text: "🔨" }));
    card.append(h("div", { class: "pc-top" }, avatarEl(u, 88, presence), badges));
    const sp = sv ? sv.profiles?.[u.id] : null; // their profile in this server
    const pronouns = sp?.pronouns || u.pronouns, bio = sp?.bio || u.bio;

    const body = h("div", { class: "pc-body" },
      h("div", { class: "pc-name" }, styledName(u, sp?.nick || nameOf(u))),
      h("div", { class: "pc-user" }, sp?.nick ? `${nameOf(u)} • ` : "", u.username, pronouns ? ` • ${pronouns}` : ""),
      u.customStatus ? h("div", { class: "pc-custom", text: u.customStatus }) : null,
      u.activity ? h("div", { class: "pc-activity" },
        h("div", { class: "pc-act-ic" }, ic(ACT_ICON[u.activity.type] || "zap")),
        h("div", {}, h("small", { text: ACT_VERB[u.activity.type] || "Playing" }), h("b", { text: u.activity.name }),
          u.activity.details ? h("span", { text: u.activity.details }) : null,
          h("span", { class: "hint", text: `for ${sinceText(u.activity.since)}` }),
          u.activity.type === "listening" && u.activity.along && u.id !== S.me?.id && !LITE
            ? h("button", { class: "btn small-btn brand pc-along", onclick: () => { closePopout?.(); joinAlong(u.id); openChannel("tunes"); } }, ic("headphones"), L("Listen Along"))
            : null)) : null,
      h("div", { class: "pc-sep" }),
      bio ? h("div", { class: "pc-section" }, h("h4", { text: sp?.bio ? `About Me in ${sv.name}` : "About Me" }), h("p", {}, ...formatText(bio, { noEmbeds: true }))) : null,
      sv && rolesOfUser(sv, u.id).length ? h("div", { class: "pc-section" }, h("h4", { text: "Roles" }),
        h("div", { class: "pc-roles" }, ...rolesOfUser(sv, u.id).map((r) => h("span", { class: "pc-role" },
          h("span", { class: "role-dot", style: { background: r.color || "var(--muted)" } }), r.name)))) : null,
      h("div", { class: "pc-section" }, h("h4", { text: "Member Since" }), h("p", { text: dateFmt.format(new Date(u.createdAt || Date.now())) })),
      u.birthday ? h("div", { class: "pc-section" }, h("h4", { text: "Birthday" }), h("p", { text: `${isBirthdayToday(u) ? "🎂 Today! " : ""}${birthdayText(u.birthday)}` })) : null,
      !isMe && !preview && S.me ? mutualsEl(u) : null,
    );
    if (isMe && !preview) {
      body.append(h("button", { class: "btn", onclick: () => { closePopout(); openSettings("profile"); } }, ic("pencil"), "Edit Profile"));
    } else if (!isMe && !preview && S.me) {
      if (u.banned) body.append(h("p", { class: "pc-banned", text: "🚫 This account is banned" }));
      body.append(h("div", { class: "pc-actions" },
        isBlocked(u.id) ? h("button", { class: "btn", text: "Unblock", onclick: () => send({ type: "unblock", userId: u.id }) }) : friendButton(u),
        h("button", { class: "btn more-btn", title: "More", text: "⋯", onclick: (e) => { e.stopPropagation(); userMenu(u, e.currentTarget); } })));
    }
    card.append(body);
    const fx = effectLayer(extrasOf(u).effect);
    if (fx) card.append(fx);
    return card;
  }

  // ----- phones: dimmed background + bottom sheets -----
  const isMobile = () => matchMedia("(max-width: 760px)").matches;
  const isTouch = matchMedia("(hover: none)").matches;
  const shown = (sel) => !$(sel).classList.contains("hidden");
  function updateScrim() {
    const on = isMobile() && ($("#sidebar").classList.contains("open") || $("#members").classList.contains("show") ||
      shown("#popout") || shown("#status-menu") || shown("#emoji-picker"));
    $("#scrim").classList.toggle("hidden", !on);
  }
  function closeAllPanels() {
    $("#sidebar").classList.remove("open");
    $("#members").classList.remove("show");
    closePopout();
    $("#status-menu").classList.add("hidden");
    closeEmojiPicker();
    updateScrim();
  }
  /** on phones floating things become bottom sheets; on desktop `position()` places them */
  function place(el, position) {
    if (isMobile()) {
      el.classList.add("sheet");
      el.style.left = el.style.top = "";
    } else {
      el.classList.remove("sheet");
      position();
    }
    updateScrim();
  }

  let popoutFor = null;
  function showProfile(userId, anchor) {
    const pop = $("#popout");
    if (popoutFor === userId && !pop.classList.contains("hidden")) return closePopout();
    popoutFor = userId;
    if (S.me && userId !== S.me.id && !String(userId).startsWith("bot:")) send({ type: "mutuals", userId });
    pop.replaceChildren(profileCard(userOf(userId)));
    pop.classList.remove("hidden");
    place(pop, () => positionPopout(pop, anchor));
  }
  function positionPopout(pop, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, ht = pop.offsetHeight;
    let left = r.right + 12;
    if (left + w > innerWidth - 10) left = r.left - w - 12;
    if (left < 10) left = Math.max(10, (innerWidth - w) / 2);
    const top = Math.max(10, Math.min(r.top, innerHeight - ht - 10));
    Object.assign(pop.style, { left: left + "px", top: top + "px" });
  }
  function closePopout() {
    popoutFor = null;
    $("#popout").classList.add("hidden");
    $$(".msg.pressed").forEach((e) => e.classList.remove("pressed"));
    updateScrim();
  }
  function refreshPopout() {
    if (popoutFor && !popoutFor.startsWith("msg:") && !$("#popout").classList.contains("hidden")) {
      $("#popout").replaceChildren(profileCard(userOf(popoutFor)));
    }
  }

  // =====================================================================
  // Message formatting (DOM nodes only)
  // =====================================================================
  const URL_RE = /https?:\/\/[^\s<>"]+/g;
  const STYLE_RE = /(\*\*[^*\n]+\*\*|(?<![\w\\])_[^_\n]+_(?!\w)|`[^`\n]+`|@[a-z0-9_.]{2,32})/gi;

  function formatText(text, { noEmbeds = false } = {}) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(URL_RE)) {
      out.push(...styled(text.slice(last, m.index)));
      const url = m[0].replace(/[).,!?'"]+$/, "");
      const giftCode = (url.match(/\/#gift\/([A-Za-z0-9]{8,24})$/) || [])[1];
      if (url.startsWith(location.origin) && giftCode) {
        out.push(h("button", { class: "gift-card", onclick: () => showGift(giftCode) }, h("span", { class: "gift-box small", text: "🎁" }),
          h("span", {}, h("b", { text: "TMC Turbo gift" }), h("small", { text: "Tap to open" }))));
        last = m.index + url.length;
        continue;
      }
      const invite = url.startsWith(location.origin + "/#invite/") && url.slice((location.origin + "/#invite/").length);
      out.push(invite
        ? h("a", { href: url, text: url, onclick: (e) => { e.preventDefault(); send({ type: "invite_info", code: invite }); } })
        : h("a", { href: url, target: "_blank", rel: "noopener noreferrer nofollow", text: url }));
      if (!noEmbeds && /^https:\/\/\S+\.(gif|png|jpe?g|webp)(\?\S*)?$/i.test(url)) {
        out.push(h("img", { class: "embed", src: url, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onload: () => stickToBottom() }));
      }
      last = m.index + url.length;
    }
    out.push(...styled(text.slice(last)));
    return out;
  }

  // ---------- custom server emoji: written <:name:id> (id = the image) ----------
  const CUSTOM_EMOJI_SPLIT = /(<:[A-Za-z0-9_]{2,32}:[A-Za-z0-9_-]{8,40}>)/;
  const CUSTOM_EMOJI_ONE = /^<:([A-Za-z0-9_]{2,32}):([A-Za-z0-9_-]{8,40})>$/;
  const plainEmoji = (t) => String(t || "").replace(/<:([A-Za-z0-9_]{2,32}):[A-Za-z0-9_-]{8,40}>/g, ":$1:");
  function customEmojiEl(token, cls = "cemoji") {
    const m = token.match(CUSTOM_EMOJI_ONE);
    const img = h("img", { class: cls, src: `/api/media/${m[2]}`, alt: `:${m[1]}:`, title: `:${m[1]}:`, draggable: false, loading: "lazy" });
    img.addEventListener("error", () => img.replaceWith(document.createTextNode(`:${m[1]}:`)), { once: true });
    return img;
  }
  function styled(text) {
    return text.split(CUSTOM_EMOJI_SPLIT).filter(Boolean).flatMap((chunk) => (CUSTOM_EMOJI_ONE.test(chunk) ? [customEmojiEl(chunk)] : styledPlain(chunk)));
  }
  function styledPlain(text) {
    return text.split(STYLE_RE).filter(Boolean).map((part) => {
      if (/^\*\*.+\*\*$/.test(part)) return h("b", { text: part.slice(2, -2) });
      if (/^_.+_$/.test(part) && part.length > 2) return h("i", { text: part.slice(1, -1) });
      if (/^`.+`$/.test(part)) return h("code", { text: part.slice(1, -1) });
      if (/^@(everyone|here)$/i.test(part)) return h("span", { class: "mention-chip everyone-chip", text: part.toLowerCase() });
      if (part.startsWith("@")) {
        const u = [...S.users.values()].find((x) => x.username === part.slice(1).toLowerCase());
        if (u) return h("span", { class: "mention-chip", text: "@" + nameOf(u), onclick: (e) => showProfile(u.id, e.target) });
        const role = rolesHere().find((r) => r.name.toLowerCase() === part.slice(1).toLowerCase());
        if (role) return h("span", { class: "mention-chip role-chip", text: "@" + role.name, style: role.color ? { "--rc": role.color } : {} });
      }
      return document.createTextNode(part);
    });
  }

  const isJumbo = (t) => {
    const rest = t.replace(/<:[A-Za-z0-9_]{2,32}:[A-Za-z0-9_-]{8,40}>/g, "\u2b50"); // count custom emoji like normal ones
    return rest.length <= 24 && /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u.test(rest);
  };
  const mentionRe = (name) => new RegExp(`(^|[^\\w])@${name.replace(/\./g, "\\.")}(?![\\w.])`, "i");
  /** you're @mentioned by name, or by a role you have (in a server) */
  const mentionsMe = (t, key = S.channel, authorId = null) => !!S.me && (mentionRe(S.me.username).test(t) ||
    myRolesIn(key).some((r) => r.mentionable && mentionRe(r.name).test(t)) ||
    (!!authorId && (mentionRe("everyone").test(t) || mentionRe("here").test(t)) && canPingAll(authorId, key)));

  // =====================================================================
  // Auth screens
  // =====================================================================
  let ticket = null;
  function showAuth(which = "login") {
    S.live = false;
    S.everShown = false;
    setOffline("");
    offlineDB.clear();
    try { localStorage.removeItem("tmc-uid"); for (const k of Object.keys(localStorage)) if (k.startsWith("tmc-outbox:")) localStorage.removeItem(k); } catch {}
    // logged out: the login page protects things now, so the App Lock steps aside
    if (typeof dlock !== "undefined" && dlock.locked) {
      dlock.locked = false;
      dlock.abort?.abort();
      $("#dlock")?.remove();
      try { TMCApp.setLocked?.(false); } catch {}
    }
    loading.hide("boot");
    loading.hide("conn");
    $("#app").classList.add("hidden");
    $("#settings").classList.add("hidden");
    $("#auth").classList.remove("hidden");
    for (const f of ["login", "register", "totp", "recover"]) $(`#${f}-form`).classList.toggle("hidden", f !== which);
    $$(".form-error").forEach((e) => (e.textContent = ""));
    const first = $(`#${which}-form input:not([type=hidden])`);
    first && first.focus();
  }
  $$("[data-go]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); showAuth(a.dataset.go); }));

  function wireForm(id, handler) {
    const form = $(id);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("button[type=submit]", form);
      const err = $(".form-error", form);
      err.textContent = "";
      btn.disabled = true;
      try {
        await handler(Object.fromEntries(new FormData(form)), form);
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        btn.disabled = false;
      }
    });
  }

  wireForm("#login-form", async (data, form) => {
    const r = await api("/api/login", { method: "POST", body: data });
    if (r.twoFactor) {
      ticket = r.ticket;
      form.reset();
      showAuth("totp");
    } else {
      form.reset();
      enterApp(r.me);
    }
  });
  // ---------- passkeys (log in with your face, fingerprint or device PIN) ----------
  // the Android app (3.11.0+) does passkeys natively, through Android's Credential Manager
  const nativePasskeys = () => { try { return !!window.TMCApp?.passkeyCreate && !!TMCApp.passkeysAvailable(); } catch { return false; } };
  const passkeysSupported = () => nativePasskeys() || (!!window.PublicKeyCredential && !!navigator.credentials?.create && !navigator.userAgent.includes("TMCChatzApp"));
  const nativeWaits = new Map();
  window.__tmcPasskey = (id, error, data) => {
    const w = nativeWaits.get(id);
    nativeWaits.delete(id);
    if (!w) return;
    if (error) w.reject(Object.assign(new Error(data || "that didn't work"), { name: error }));
    else { try { w.resolve(JSON.parse(data)); } catch { w.reject(new Error("bad passkey response")); } }
  };
  /** ask the Android app: kind "create" | "get", request is the standard WebAuthn JSON */
  const nativePasskey = (kind, request) => new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    nativeWaits.set(id, { resolve, reject });
    TMCApp[kind === "create" ? "passkeyCreate" : "passkeyGet"](JSON.stringify(request), id);
  });
  const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const passkeyError = (e) => (e?.name === "NotAllowedError" ? null : e?.name === "InvalidStateError" ? "that passkey is already added"
    : e?.name === "NoCredential" ? "there's no TMC Chatz passkey on this phone yet: log in with your password, then add one in Settings" : e?.message || "that didn't work");
  async function passkeyLogin() {
    const err = $("#login-form .form-error");
    err.textContent = "";
    try {
      const o = await api("/api/passkeys/login/options", { method: "POST", body: {} });
      if (nativePasskeys()) {
        const c = await nativePasskey("get", { challenge: o.challenge, rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: [] });
        const r = await api("/api/passkeys/login", { method: "POST", body: {
          id: c.id, clientDataJSON: c.response.clientDataJSON, authenticatorData: c.response.authenticatorData, signature: c.response.signature, userHandle: c.response.userHandle || null,
        } });
        $("#login-form").reset();
        enterApp(r.me);
        return;
      }
      const cred = await navigator.credentials.get({ publicKey: { challenge: fromB64url(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: [] } });
      if (!cred) return;
      const r = await api("/api/passkeys/login", { method: "POST", body: {
        id: cred.id, clientDataJSON: toB64url(cred.response.clientDataJSON), authenticatorData: toB64url(cred.response.authenticatorData),
        signature: toB64url(cred.response.signature), userHandle: cred.response.userHandle ? toB64url(cred.response.userHandle) : null,
      } });
      $("#login-form").reset();
      enterApp(r.me);
    } catch (e) {
      const msg = passkeyError(e);
      if (msg) err.textContent = msg;
    }
  }
  async function addPasskey() {
    try {
      const o = await api("/api/passkeys/register/options", { method: "POST", body: {} });
      // on a phone, save it on the phone itself (fingerprint / face / PIN), not on a USB or NFC security key
      if (nativePasskeys() || isTouch) {
        o.authenticatorSelection = { ...o.authenticatorSelection, authenticatorAttachment: "platform" };
        o.hints = ["client-device"];
      }
      if (nativePasskeys()) {
        const c = await nativePasskey("create", o);
        await api("/api/passkeys/register", { method: "POST", body: {
          id: c.id, clientDataJSON: c.response.clientDataJSON, attestationObject: c.response.attestationObject, name: "Android phone",
        } });
        toast("passkey added 🔑 next time, log in with it");
        if (settingsTab === "account") showTab("account");
        return;
      }
      const cred = await navigator.credentials.create({ publicKey: {
        ...o, challenge: fromB64url(o.challenge), user: { ...o.user, id: fromB64url(o.user.id) },
        excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: fromB64url(c.id) })),
      } });
      if (!cred) return;
      const pub = cred.response.getPublicKey?.(), alg = cred.response.getPublicKeyAlgorithm?.(), auth = cred.response.getAuthenticatorData?.();
      if (!pub || !auth) throw new Error("this browser is too old for passkeys");
      const guess = /Android/i.test(navigator.userAgent) ? "Android phone" : /iPhone|iPad/i.test(navigator.userAgent) ? "iPhone / iPad"
        : /Windows/i.test(navigator.userAgent) ? "Windows PC" : /Mac/i.test(navigator.userAgent) ? "Mac" : "Passkey";
      await api("/api/passkeys/register", { method: "POST", body: {
        id: cred.id, clientDataJSON: toB64url(cred.response.clientDataJSON), authenticatorData: toB64url(auth),
        publicKey: toB64url(pub), alg, name: guess,
      } });
      toast("passkey added 🔑 next time, log in with it");
      if (settingsTab === "account") showTab("account");
    } catch (e) {
      const msg = passkeyError(e);
      if (msg) toast(msg);
    }
  }
  function passkeysSection() {
    const box = h("div", { class: "settings-list passkey-list" }, h("p", { class: "hint", style: { padding: "10px 14px" }, text: "loading…" }));
    const draw = (list) => fill(box, ...list.map((p) => h("div", { class: "settings-list-row" },
      h("span", { class: "sl-icon" }, ic("key")),
      h("div", { class: "sl-text" }, h("b", { text: p.name }), h("span", { class: "hint", text: `Added ${dateFmt.format(new Date(p.created))}${p.lastUsed ? ` · last used ${stamp(p.lastUsed)}` : ""}` })),
      h("button", { class: "btn small-btn", text: "Remove", onclick: () => confirmAction(`Remove ${p.name}?`, "You won't be able to log in with it any more. You can add it again later.", "Remove",
        async () => { try { draw((await api(`/api/passkeys/${p.id}`, { method: "DELETE" })).passkeys); } catch (e) { toast(e.message); } }) }))),
      list.length ? null : h("p", { class: "hint", style: { padding: "10px 14px", margin: 0 }, text: "No passkeys yet." }));
    api("/api/passkeys").then((r) => draw(r.passkeys)).catch(() => {});
    return [
      h("div", { class: "pc-sep" }),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Passkeys" }),
          h("p", { text: passkeysSupported()
            ? "Log in with your face, fingerprint or device PIN instead of your password. Passkeys can't be phished or leaked."
            : inAndroidApp ? "Passkeys need Android 9 or newer, and the latest TMC Chatz app (Settings → About → Check for Updates)." : "This browser doesn't support passkeys." })),
        passkeysSupported() ? h("button", { class: "btn brand", onclick: addPasskey }, ic("key"), "Add a Passkey") : null),
      box,
    ];
  }
  if (passkeysSupported()) {
    $("#login-form button[type=submit]").after(h("button", { type: "button", class: "btn big passkey-btn", onclick: passkeyLogin }, ic("key"), "Log in with a passkey"));
  }

  wireForm("#register-form", async (data, form) => {
    const r = await api("/api/register", { method: "POST", body: data });
    form.reset();
    enterApp(r.me);
    setTimeout(() => toast(isMobile() ? "welcome to TMC Chatz! 🎉 tap Me (bottom right) to set your status" : "welcome to TMC Chatz! 🎉 click your name at the top right to set your status"), 600);
  });
  wireForm("#recover-form", async (data, form) => {
    const r = await api("/api/recover", { method: "POST", body: data });
    form.reset();
    enterApp(r.me);
    setTimeout(() => toast("password reset 🔑 make a new recovery key in Settings → My Account"), 600);
  });
  wireForm("#totp-form", async (data, form) => {
    const r = await api("/api/login/2fa", { method: "POST", body: { ticket, code: data.code } });
    form.reset();
    enterApp(r.me);
  });

  // =====================================================================
  // Connection
  // =====================================================================
  // =====================================================================
  // Offline & fast start: your chats are kept on this device (IndexedDB), so the app opens
  // straight away from them, works offline for reading, and anything you send while offline
  // waits in an outbox until you're back.
  // =====================================================================
  const offlineDB = (() => {
    let dbp = null;
    const open = () => (dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open("tmc-offline", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction("kv", mode);
        const req = fn(t.objectStore("kv"));
        t.oncomplete = () => res(req?.result);
        t.onerror = () => rej(t.error);
      });
    };
    return {
      get: (k) => tx("readonly", (st) => st.get(k)).catch(() => null),
      set: (k, v) => tx("readwrite", (st) => st.put(v, k)).catch(() => {}),
      clear: () => tx("readwrite", (st) => st.clear()).catch(() => {}),
    };
  })();
  // ----- the logo follows your phone's theme colours (Android app: One UI colour palette, dynamic colours) -----
  let logoUrl = "/icons/logo.svg";
  const logoSrc = () => logoUrl;
  const matchPhone = () => localStorage.getItem("tmc-match-phone") !== "off";
  let phoneColors = null;
  async function applyPhoneColors(json) {
    try { phoneColors = typeof json === "string" ? (json ? JSON.parse(json) : null) : json; } catch { phoneColors = null; }
    const c = matchPhone() && phoneColors && [phoneColors.a1, phoneColors.a2, phoneColors.a3].every((x) => /^#[0-9a-f]{6}$/i.test(x || "")) ? phoneColors : null;
    if (!c) logoUrl = "/icons/logo.svg";
    else {
      try {
        const svg = (await (await fetch("/icons/logo.svg")).text())
          .replace(/#6f7cff/gi, c.a1).replace(/#8f62f5/gi, c.a2).replace(/#c25ee0/gi, c.a3)
          .replace(/#5f6cff/gi, c.a1).replace(/#b25ae6/gi, c.a3)
          .replace(/#e9e6ff/gi, /^#[0-9a-f]{6}$/i.test(c.light || "") ? c.light : "#e9e6ff")
          .replace(/#2a1366/gi, /^#[0-9a-f]{6}$/i.test(c.dark || "") ? c.dark : "#2a1366");
        logoUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      } catch { logoUrl = "/icons/logo.svg"; }
    }
    // every logo on the page (the dock, the loading screen, App Lock, update offers)
    for (const img of document.querySelectorAll("img.home-mark, img.dlock-mark, img.upd-mark, .splash-mark img, img[data-logo]")) img.src = logoUrl;
  }
  // the app calls this when you come back to it (so a new theme shows straight away)
  window.tmcSystemColors = (json) => applyPhoneColors(json);
  if (window.TMCApp?.systemColors) setTimeout(() => applyPhoneColors(safe(() => TMCApp.systemColors(), "")), 0);

  // a page from an older copy (mid-update) may be missing newer screens: add them so nothing breaks
  for (const [id, cls] of [["forum-view", "forum-view"], ["home-view", "home-view"], ["tunes-view", "tunes-view"]]) {
    if (!document.getElementById(id)) $("#messages")?.after(h("div", { id, class: `${cls} hidden` }));
  }
  S.live = false; // connected and up to date (not just showing saved chats)
  S.everShown = false; // something's on screen (so a lost connection shows a banner, not the loading screen)
  S.outbox = [];
  const isLive = () => S.live && S.ws?.readyState === 1;
  let saveTimer = 0;
  function saveOffline() {
    if (!S.me || !S.live) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const uid = S.me.id;
      const snap = {
        me: S.me, users: [...S.users.values()], channels: S.channels, friends: [...S.friends.values()],
        dms: [...S.dms].map(([channel, last]) => ({ channel, last })), servers: [...S.servers.values()], groups: [...S.groups.values()],
        mutes: S.mutes, unread: Object.fromEntries([...S.unread].map((k) => [k, { mentions: S.mentions.get(k) || 0 }])),
        quickReactions: S.quick, channel: S.channel, savedAt: Date.now(),
      };
      // recent messages: the chat you're in first, then the rest, up to 30 chats
      const keys = [...S.msgs.keys()].filter((k) => k !== S.channel).slice(-29);
      if (S.msgs.has(S.channel)) keys.unshift(S.channel);
      const msgs = Object.fromEntries(keys.map((k) => [k, (S.msgs.get(k) || []).slice(-60)]));
      offlineDB.set(`snap:${uid}`, snap);
      offlineDB.set(`msgs:${uid}`, msgs);
      try { localStorage.setItem("tmc-uid", uid); } catch {}
    }, 2500);
  }
  const outboxKey = () => `tmc-outbox:${S.me?.id || ""}`;
  function loadOutbox() {
    try { S.outbox = JSON.parse(localStorage.getItem(outboxKey()) || "[]"); } catch { S.outbox = []; }
  }
  function saveOutbox() {
    try { S.outbox.length ? localStorage.setItem(outboxKey(), JSON.stringify(S.outbox)) : localStorage.removeItem(outboxKey()); } catch {}
  }
  function queueMessage(item) {
    S.outbox.push({ id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ts: Date.now(), ...item });
    saveOutbox();
    if (item.channel === S.channel) { renderMessages(true); scrollToBottom(); }
    toast("📡 you're offline: it'll send when you're back");
  }
  /** back online: send what was waiting, one at a time (so slow-down limits aren't hit) */
  function flushOutbox() {
    loadOutbox();
    const list = S.outbox.splice(0);
    saveOutbox();
    list.forEach((m, i) => setTimeout(() => send({ type: "send", channel: m.channel, text: m.text, replyTo: m.replyTo || undefined }), i * 450));
    if (list.some((m) => m.channel === S.channel) && S.msgs.has(S.channel)) renderMessages(true);
    if (list.length) toast(`sent ${list.length} message${list.length === 1 ? "" : "s"} that were waiting ✓`);
  }
  // the "offline" banner along the top
  const offlinePill = h("div", { id: "offline-pill", class: "offline-pill hidden", role: "status" });
  document.body.append(offlinePill);
  function setOffline(text) {
    offlinePill.classList.toggle("hidden", !text);
    if (text) fill(offlinePill, ic("wifi-off"), h("span", { text }));
  }
  function bootFromCache(snap, msgs) {
    S.me = snap.me;
    S.users.set(snap.me.id, snap.me);
    loadOutbox();
    $("#auth").classList.add("hidden");
    $("#app").classList.remove("hidden");
    renderUserPanel();
    // who's online is only known live: everyone shows as offline until then
    const users = (snap.users || []).map((u) => (u.id === snap.me.id ? u : { ...u, presence: "offline", activity: null }));
    handle({ type: "ready", ...snap, users, cached: true, msgs: msgs || {} });
    setOffline(navigator.onLine === false ? "Offline · showing your saved chats" : "Connecting… · showing your saved chats");
  }
  window.addEventListener("online", () => { if (S.me && !isLive()) { S.retry = 0; connect(); } });
  window.addEventListener("offline", () => { if (S.me && S.everShown) setOffline("Offline · showing your saved chats"); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveOffline(); });
  // the apps tell us when the phone / PC gets its connection back
  window.tmcNetwork = (up) => { if (up) window.dispatchEvent(new Event("online")); else window.dispatchEvent(new Event("offline")); };

  function enterApp(me) {
    S.me = me;
    S.users.set(me.id, me);
    $("#auth").classList.add("hidden");
    $("#app").classList.remove("hidden");
    renderUserPanel();
    connect();
  }

  function connect() {
    if (S.ws) {
      S.ws.onclose = null;
      S.ws.close();
    }
    setConn("connecting…");
    if (loading.has("boot")) loading.show("boot", "Connecting…", { boot: true, sub: "Getting your chats" });
    const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
    S.ws = sock;
    sock.onopen = () => sock.send(JSON.stringify({ type: "hello" }));
    sock.onmessage = (e) => handle(JSON.parse(e.data));
    sock.onclose = async (e) => {
      if (S.ws !== sock) return;
      S.ws = null;
      if (e.code === 4001) return showAuth("login");
      if (e.code === 4003) {
        showAuth("login");
        $("#login-form .form-error").textContent = "this account has been banned 🚫";
        return;
      }
      setConn("reconnecting…");
      S.live = false;
      if (S.everShown) {
        // you can keep reading (and writing: it waits in the outbox) while we reconnect
        setOffline(navigator.onLine === false ? "Offline · showing your saved chats" : "Reconnecting… · messages you send will wait");
      } else {
        // lost the connection: if it isn't back in a few seconds, say so
        loading.show("conn", "Reconnecting…", { delay: 4000, sub: "Your messages are safe, hang on a moment", retry: true, slowAfter: 20000 });
      }
      // the socket might have failed because we're logged out
      try {
        await api("/api/me");
      } catch (err) {
        if (err.status === 401) return showAuth("login");
      }
      setTimeout(connect, Math.min(1000 * 2 ** S.retry++, 15_000));
    };
  }
  const send = (obj) => S.ws && S.ws.readyState === 1 && S.ws.send(JSON.stringify(obj));
  // (a few things are safe to keep for later; everything else needs a connection)
  // connecting / reconnecting: a thin loading bar along the top (the full loading screen takes over if it goes on)
  const setConn = (t) => {
    const bar = $("#conn-bar");
    bar.classList.toggle("on", !!t);
    bar.setAttribute("aria-label", t ? `TMC Chatz is ${t.replace(/…$/, "")}` : "Connected");
    bar.title = t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
  };

  function noteThread(t) {
    if (!t) return;
    S.threads.set(t.key, t);
  }
  function handle(m) {
    if (S.live && m.type !== "typing" && m.type !== "presence") saveOffline();
    for (const w of [...busyWaits]) if (m.type === "error" || w.match(m)) w.done();
    for (const msg of m.messages || []) noteThread(msg.thread);
    noteThread(m.message?.thread);
    noteThread(m.thread);
    if (m.server?.threads) m.server.threads.forEach(noteThread);
    for (const sv of m.servers || []) (sv.threads || []).forEach(noteThread);
    switch (m.type) {
      case "ready": {
        setTimeout(() => { loading.hide("boot"); loading.hide("conn"); }, m.cached ? 0 : 150);
        S.everShown = true;
        if (!m.cached) {
          S.live = true;
          send({ type: "saved" });
          setOffline("");
          checkForSiteUpdate();
          loadOutbox();
          setTimeout(flushOutbox, 400);
          setTimeout(saveOffline, 1500);
        }
        S.openReports = m.openReports || 0;
        S.scheduled = m.scheduled || [];
        setTimeout(renderReportsTab, 0);
        S.retry = 0;
        setConn("");
        S.me = m.me;
        S.users = new Map(m.users.map((u) => [u.id, u]));
        S.channels = m.channels;
        S.friends = new Map((m.friends || []).map((f) => [f.userId, f]));
        S.dms = new Map((m.dms || []).map((d) => [d.channel, d.last]));
        S.servers = new Map((m.servers || []).map((x) => [x.id, x]));
        S.groups = new Map((m.groups || []).map((x) => [x.id, x]));
        S.voice = new Map(Object.entries(m.voice || {}));
        // unread badges saved on the server (so they survive restarts and sync across devices)
        S.unread = new Set(Object.keys(m.unread || {}));
        if (!m.cached) setTimeout(() => window.tmcShareReady?.(), 600);
        S.mutes = m.mutes || {};
        S.detached.clear();
        S.mentions = new Map(Object.entries(m.unread || {}).filter(([, v]) => v.mentions > 0).map(([k, v]) => [k, v.mentions]));
        // reconnected mid-call: rejoin (everyone reconnects to us with fresh connections)
        if (S.call && !m.cached) {
          for (const id of [...S.call.peers.keys()]) closePeer(id);
          send({ type: "voice_join", room: S.call.room, video: !!S.call.camTrack, muted: S.selfMute, deaf: S.selfDeaf });
        }
        S.quick = m.quickReactions || S.quick;
        // keep what's on screen while the fresh copy loads (no flash of "loading…")
        const showing = !m.cached && S.msgs.get(S.channel);
        S.msgs.clear();
        S.hasMore.clear();
        if (m.cached) for (const [k, list] of Object.entries(m.msgs || {})) { S.msgs.set(k, list); S.hasMore.set(k, list.length >= 50); }
        if (!validChannel(S.channel)) S.channel = m.cached && validChannel(m.channel) && !startInChat ? m.channel : GLOBAL;
        if (showing && validChannel(S.channel)) S.msgs.set(S.channel, showing);
        renderChannels();
        renderMembers();
        renderUserPanel();
        openingQuietly = mView !== null || !startInChat;
        openChannel(S.channel, true);
        openingQuietly = false;
        if (showing) send({ type: "history", channel: S.channel });
        if (isMobile() && mView === null) startInChat ? setMobileView("chat") : mobileTab("home");
        if (m.cached) break; // the rest needs the connection: it runs when the live copy arrives
        if (pendingInvite) { send({ type: "invite_info", code: pendingInvite }); pendingInvite = null; }
        if (pendingGift) { const code = pendingGift; pendingGift = null; setTimeout(() => showGift(code), 300); }
        reportFocus();
        if (pushPref() === "on") enablePush(true); // keep this device's subscription fresh
        else setTimeout(maybeOfferPush, 4000);
        break;
      }
      case "server": {
        S.servers.set(m.server.id, m.server);
        setTimeout(() => renderEvents(m.server), 0);
        setTimeout(renderReportsTab, 0);
        // the channel you're in was deleted: go to the hub's first channel
        if (isServerChannel(S.channel) && !validChannel(S.channel) && m.server.channels[0]) openChannel(m.server.channels[0].key);
        else {
          renderChannels();
          renderMembers();
          if (spaceOf(S.channel) === m.server.id && S.msgs.has(S.channel)) renderMessages(true);
          if (spaceOf(S.channel) === m.server.id && isForumChannel(S.channel) && !document.activeElement?.classList.contains("fv-search")) { renderHeader(); renderForum(); }
        }
        break;
      }
      case "server_removed": {
        const was = spaceOf(S.channel) === m.id;
        const sv = S.servers.get(m.id);
        S.servers.delete(m.id);
        S.lastIn.delete(m.id);
        if (sv && sv.ownerId !== S.me.id) toast(`you're no longer in ${sv.name}`);
        if (was) openChannel("friends");
        else renderChannels();
        break;
      }
      case "group": {
        S.groups.set(m.group.id, m.group);
        renderChannels();
        if (S.channel === m.group.key) {
          renderMembers();
          if (S.msgs.has(S.channel)) renderMessages(true); // name in the welcome heading
        }
        break;
      }
      case "group_removed": {
        const key = `g:${m.id}`;
        S.groups.delete(m.id);
        S.dms.delete(key);
        if (S.channel === key) openChannel("friends");
        else renderChannels();
        break;
      }
      case "open": {
        openChannel(m.channel);
        if (m.welcome) setTimeout(() => S.servers.get(m.welcome) && welcomeScreen(S.servers.get(m.welcome)), 300);
        break;
      }
      case "gift_ready":
        toast("your Turbo gift is ready to send 🎁");
        if (settingsTab === "turbo" && shown("#settings")) renderMyGifts();
        break;
      case "event_starting": {
        const sv = S.servers.get(m.serverId);
        toast(`📅 ${m.event.title} is starting${sv ? ` in ${sv.name}` : ""}!`);
        desktopNotify(`📅 ${m.event.title} is starting`, sv ? `in ${sv.name}` : "", m.event.channel ? "#" + encodeURIComponent(m.event.channel) : "", true);
        renderChannels();
        break;
      }
      case "audit_log":
        renderAudit(m);
        break;
      case "report_done":
        toast(m.already ? "you already reported that, thanks" : "thanks, it's been reported 🚩");
        break;
      case "report_new":
        S.openReports += m.count || 1;
        renderReportsTab();
        toast("🚩 a message was reported: see Settings → Reports");
        if (settingsTab === "reports" && shown("#settings")) send({ type: "reports" });
        break;
      case "reports":
        renderReports(m.reports);
        break;
      case "forwarded":
        toast(m.sent ? `forwarded to ${m.sent} chat${m.sent === 1 ? "" : "s"} ↪` : "couldn't forward it there");
        break;
      case "scheduled": {
        S.scheduled = m.list || [];
        if (m.added) toast("scheduled 🕒 it'll send even if you're offline");
        renderScheduledBar();
        const box = $("#scheduled-list");
        if (box) { $("#modal-backdrop").click(); if (S.scheduled.length) scheduledDialog(); }
        break;
      }
      case "mentions":
        renderInbox(m);
        break;
      case "saved":
        setSaved(m.items);
        break;
      case "reminder":
        onReminder(m.item);
        break;
      case "along_state":
        onAlongState(m);
        break;
      case "transcript":
        onTranscript(m);
        break;
      case "along_listeners":
        onAlongListeners(m);
        break;
      case "sound":
        playSound(m.sound, m.from);
        break;
      case "wrapped": {
        if (wrappedWaiting) { wrappedWaiting = false; loading.hide("wrapped"); showWrapped(m.year, m.stats); }
        break;
      }
      case "wrapped_shared": {
        toast("shared to #globals 🎁");
        $("#wrapped .wr-share")?.setAttribute("disabled", "");
        break;
      }
      case "forum_posts": {
        S.forum.set(m.channel, m.posts);
        if (S.channel === m.channel) renderForum();
        break;
      }
      case "mutuals": {
        S.mutuals.set(m.userId, m);
        if (popoutFor === m.userId) refreshPopout();
        break;
      }
      case "seen": {
        S.seen.set(m.channel, Math.max(S.seen.get(m.channel) || 0, m.ts));
        if (m.channel === S.channel) renderSeen();
        break;
      }
      case "thread": {
        // a thread was started or got a new message: update the message it hangs off
        const list = S.msgs.get(m.thread.channel);
        const parent = list?.find((x) => x.id === m.thread.parentId);
        if (parent) { parent.thread = m.thread; if (m.thread.channel === S.channel) rerenderMessage(parent.id); }
        if (isServerChannel(m.thread.channel)) {
          const sv = serverOfChannel(m.thread.channel);
          if (sv) sv.threads = [m.thread, ...(sv.threads || []).filter((t) => t.id !== m.thread.id)];
          renderChannels();
        }
        if (S.channel === m.thread.key) {
          S.threads.set(m.thread.key, { ...S.threads.get(m.thread.key), ...m.thread });
          renderHeader();
          if (isForumChannel(m.thread.channel) && S.msgs.has(S.channel)) renderMessages(true);
        }
        if (S.forum.has(m.thread.channel)) {
          const posts = S.forum.get(m.thread.channel);
          const i = posts.findIndex((x) => x.id === m.thread.id);
          if (i >= 0) { posts[i] = { ...posts[i], ...m.thread }; if (S.channel === m.thread.channel) renderForum(); }
          else refreshForum(m.thread.channel);
        }
        break;
      }
      case "server_bans":
        renderServerBans(m);
        break;
      case "discover":
        renderDiscover(m);
        break;
      case "insights":
        renderInsights(m);
        break;
      case "toast":
        toast(m.text);
        break;
      case "automod":
        renderAutomod(m);
        if (m.saved) toast("AutoMod saved 🛡️");
        break;
      case "invites":
        renderInvites(m);
        if (m.created) { copyText(`${location.origin}/#invite/${m.created}`); toast("new invite link copied 🔗"); }
        break;
      case "bot_tell": {
        $("#bot-tell")?.remove();
        const note = h("div", { id: "bot-tell", class: "bot-tell" },
          avatarEl({ id: `bot:${m.bot}`, displayName: m.bot, avatar: m.avatar }, 32),
          h("div", {}, h("div", { class: "bot-tell-head" }, h("b", { text: m.bot }), h("span", { class: "bot-tag", text: "BOT" }), h("span", { class: "hint", text: "only you can see this" })),
            h("div", { class: "bot-tell-text" }, ...formatText(m.text))),
          h("button", { class: "icon-btn", title: "Close", onclick: () => note.remove() }, ic("x")));
        document.body.append(note);
        setTimeout(() => note.isConnected && note.classList.add("leaving"), 7000);
        setTimeout(() => note.remove(), 7600);
        break;
      }
      case "bots":
        S.bots.set(m.serverId, m.list);
        botsChanged(m.serverId);
        break;
      case "bot_created":
        // the new list usually arrives first
        botOpenWhenListed = m.id;
        botsChanged(m.serverId);
        break;
      case "bot_check":
        botCheckResult(m);
        break;
      case "bot_test":
        botTestResult(m);
        break;
      case "bot_saved":
        if (botEditing === m.id) { botSetStatus("ok", "Saved ✓ Your bot is using this script now."); botDirty = false; }
        break;
      case "bot_secret":
        S.botSecrets.set(m.id, { token: m.token, signingSecret: m.signingSecret });
        if (botEditing === m.id) renderBotDev();
        break;
      case "webhooks":
        S.webhooks.set(m.serverId, m.list);
        renderWebhooks(m.serverId);
        break;
      case "webhook_secret":
        S.hookSecrets.set(m.id, m.token);
        renderWebhooks(m.serverId);
        break;
      case "mutes":
        S.mutes = m.mutes;
        renderChannels();
        if (settingsTab === "privacy") refreshSettingsLive();
        break;
      case "pins":
        renderPins(m);
        break;
      case "search":
        renderSearch(m);
        break;
      case "read": {
        // read on another device
        for (const c of m.channels) { S.unread.delete(c); S.mentions.delete(c); }
        renderChannels();
        break;
      }
      case "admin_users":
        renderAdminUsers(m.users);
        break;
      case "admin_temp_password":
        setTimeout(() => modal(`Temporary password for ${m.username}`, [
          h("p", { text: `Give this to ${m.username} privately. They can log in with it and should change it straight away.${m.removed2fa ? " Their 2FA is now off." : ""}` }),
          h("div", { class: "codes single" }, h("span", { text: m.password })),
          h("button", { class: "btn", text: "📋 Copy", onclick: () => copyText(m.password) }),
        ], [{ text: "Done", cls: "brand" }]), 50);
        break;
      case "user_removed":
        S.users.delete(m.id);
        renderChannels();
        renderMembers();
        break;
      case "admin_done":
        send({ type: "admin_users", query: $("#admin-search")?.value || "" });
        break;
      case "watch":
        if (S.call && m.room === S.call.room) {
          watch.state = m.state ? { ...m.state, room: m.room } : null;
          if (m.state) watch.offset = m.state.now - Date.now();
          if (m.from && m.from !== S.me.id && m.action && m.action !== "seek") toast(`📺 ${nameOf(userOf(m.from))} ${m.action === "load" ? "started a video" : m.action === "stop" ? "stopped the video" : m.action === "play" ? "pressed play" : "paused"}`);
          if (S.channel === S.call.room) renderStage();
        }
        break;
      case "voice_joined":
      case "voice_state":
      case "voice_kicked":
      case "call_ring":
      case "rtc":
        onVoiceMessage(m);
        break;
      case "invite_info": {
        showInvite(m);
        break;
      }
      case "friends": {
        S.friends = new Map(m.friends.map((f) => [f.userId, f]));
        renderChannels();
        renderFriends();
        renderMembers();
        refreshPopout();
        break;
      }
      case "friend_event": {
        const u = userOf(m.userId);
        if (m.kind === "request") toast(`${nameOf(u)} sent you a friend request 👋`);
        if (m.kind === "request") desktopNotify(nameOf(u), "sent you a friend request", "#friends");
        if (m.kind === "accepted") toast(`${nameOf(u)} accepted your friend request 🎉`);
        break;
      }
      case "friend_result": {
        const res = $("#add-friend-result");
        if (res && S.channel === "friends") {
          res.textContent = m.text;
          res.className = "add-friend-result " + (m.ok ? "ok" : "bad");
          if (m.ok) $("#add-friend-input").value = "";
        } else toast(m.text);
        break;
      }
      case "history": {
        if (m.mode === "around") {
          // jumped to an older message (search result, reply): show the messages around it
          S.msgs.set(m.channel, m.messages);
          S.hasMore.set(m.channel, m.hasMore);
          m.hasNewer ? S.detached.add(m.channel) : S.detached.delete(m.channel);
          if (m.channel === S.channel) { renderMessages(); renderJumpBar(); flashMessage(m.focus); }
          break;
        }
        const cur = S.msgs.get(m.channel) || [];
        if (m.seen !== undefined) m.seen ? S.seen.set(m.channel, m.seen) : S.seen.delete(m.channel);
        if (m.starter) S.starters.set(m.channel, m.starter);
        S.msgs.set(m.channel, m.older ? [...m.messages, ...cur] : m.messages);
        S.hasMore.set(m.channel, m.hasMore);
        if (!m.older) S.detached.delete(m.channel);
        renderJumpBar();
        if (m.channel === S.channel) {
          if (m.older) {
            const box = $("#messages");
            const fromBottom = box.scrollHeight - box.scrollTop;
            renderMessages();
            box.scrollTop = box.scrollHeight - fromBottom;
            S.loadingOlder = false;
          } else {
            renderMessages();
            scrollToBottom();
          }
        }
        break;
      }
      case "message": {
        const msg = m.message;
        clearTyping(msg.channel, msg.userId);
        desktopMessageNotice(msg);
        if (S.msgs.has(msg.channel) && !S.detached.has(msg.channel)) S.msgs.get(msg.channel).push(msg);
        if (S.detached.has(msg.channel) && msg.channel === S.channel) { S.unread.add(msg.channel); renderJumpBar(); }
        const personal = isDm(msg.channel) || isGroup(msg.channel);
        if (personal) S.dms.set(msg.channel, msg.ts);
        if (msg.userId === S.me.id && msg.channel === S.channel && slowmodeHere()) { S.slowUntil.set(msg.channel, msg.ts + slowmodeHere() * 1000); renderSlowmode(); }
        if (msg.channel === S.channel && S.detached.has(msg.channel) && msg.userId === S.me.id) {
          jumpToPresent();
        } else if (msg.channel === S.channel && !S.detached.has(msg.channel)) {
          const atBottom = isNearBottom() || msg.userId === S.me.id;
          if (!document.hidden && msg.userId !== S.me.id) markRead(msg.channel);
          appendMessage(msg);
          if (atBottom) scrollToBottom();
          if (personal) renderChannels(); // re-sort the DM list
        } else {
          S.unread.add(msg.channel);
          // DMs and group chats always count; channels only for @mentions
          const pingsMe = mentionsMe(msg.text, msg.channel, msg.userId) || msg.replyTo?.userId === S.me.id;
          if (msg.userId !== S.me.id && ((personal && !isMuted(msg.channel)) || pingsMe)) {
            S.mentions.set(msg.channel, (S.mentions.get(msg.channel) || 0) + 1);
            if (personal && msg.kind !== "action") toast(`💬 ${nameOf(userOf(msg.userId))}${isGroup(msg.channel) ? ` in ${channelTitle(msg.channel)}` : ""}: ${msg.text ? msg.text.slice(0, 60) : msg.attachments?.some((x) => x.mime?.startsWith("audio/")) ? "sent a voice message 🎙️" : "sent an image 🖼️"}`);
          }
          renderChannels();
        }
        if (msg.text.includes("PARTY TIME")) confetti();
        if (document.hidden && msg.userId !== S.me.id) bumpTitle();
        if (msg.userId !== S.me.id && msg.kind !== "action" && !S.me.blocked?.includes(msg.userId) && (msg.channel !== S.channel || document.hidden)) {
          const pings = mentionsMe(msg.text, msg.channel, msg.userId) || msg.replyTo?.userId === S.me.id;
          if ((personal && !isMuted(msg.channel)) || pings) tmcSound(pings && !personal ? "mention" : "message");
        }
        break;
      }
      case "message_update":
      case "reactions": {
        const list = S.msgs.get(m.message?.channel || m.channel);
        const id = m.message?.id || m.id;
        const i = list ? list.findIndex((x) => x.id === id) : -1;
        if (i < 0) break;
        list[i] = m.message || { ...list[i], reactions: m.reactions };
        if ((m.message?.channel || m.channel) === S.channel) {
          const atBottom = isNearBottom();
          rerenderMessage(id);
          $(`#messages .msg[data-id="${CSS.escape(id)}"] .reactions`)?.classList.add("pop");
          if (atBottom) scrollToBottom();
        }
        break;
      }
      case "message_delete": {
        if (S.forum.has(m.channel)) {
          S.forum.set(m.channel, S.forum.get(m.channel).filter((x) => x.parentId !== m.id));
          if (S.channel === m.channel) renderForum();
        }
        const list = S.msgs.get(m.channel);
        if (list) S.msgs.set(m.channel, list.filter((x) => x.id !== m.id));
        if (m.channel === S.channel) renderMessages(true);
        break;
      }
      case "user": {
        const before = S.users.get(m.user.id);
        S.users.set(m.user.id, m.user);
        renderMembers();
        refreshPopout();
        renderChannels();
        renderFriends();
        const looksDifferent = !before || ["displayName", "avatar", "turbo", "username"].some((k) => before[k] !== m.user[k]);
        if (looksDifferent && $$(`.msg[data-user="${CSS.escape(m.user.id)}"]`).length) renderMessages(true);
        break;
      }
      case "me": {
        const blockChanged = JSON.stringify(S.me?.blocked) !== JSON.stringify(m.me.blocked);
        S.me = m.me;
        if (blockChanged) { renderFriends(); if (S.msgs.has(S.channel)) renderMessages(true); refreshPopout(); }
        S.users.set(m.me.id, { ...S.users.get(m.me.id), ...m.me });
        renderUserPanel();
        refreshSettingsLive();
        break;
      }
      case "typing": {
        if (!S.typing.has(m.channel)) S.typing.set(m.channel, new Map());
        S.typing.get(m.channel).set(m.userId, Date.now() + 6000);
        renderTyping();
        break;
      }
      case "channels": {
        S.channels = m.channels;
        renderChannels();
        break;
      }
      case "translated":
        onTranslated(m);
        break;
      case "error":
        toast(m.text);
        // blocked word / slowmode: put the message back so it isn't lost
        if (m.restore && m.restore.channel === S.channel && !$("#input").value) { $("#input").value = m.restore.text; $("#input").dispatchEvent(new Event("input")); }
        if (m.slowUntil && m.restore) { S.slowUntil.set(m.restore.channel, m.slowUntil); renderSlowmode(); }
        break;
    }
  }

  /** tell the server you've read a chat (at most every 2s per chat) */
  const readTimers = new Map();
  function markRead(channel) {
    if (!channel || channel === "friends" || channel === "home" || channel === "tunes" || readTimers.has(channel)) return;
    send({ type: "read", channel });
    readTimers.set(channel, setTimeout(() => readTimers.delete(channel), 2000));
  }

  // tab title "(3) TMC Chatz" while you're away
  let away = 0;
  function bumpTitle() {
    away++;
    document.title = `(${away}) #${S.channel} · TMC Chatz`;
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      if (S.me && S.channel !== "friends" && S.channel !== "home" && S.channel !== "tunes" && !isVoiceChannel(S.channel)) markRead(S.channel);
      away = 0;
      document.title = `#${S.channel} · TMC Chatz`;
    }
  });

  // =====================================================================
  // Channels
  // =====================================================================
  // =====================================================================
  // Spaces: Home (friends, DMs, groups), Globals, and servers
  // =====================================================================
  const isGroup = (c) => typeof c === "string" && c.startsWith("g:");
  // threads ("t:<id>") belong to a channel and follow its rules
  S.threads = new Map(); // key -> { id, key, channel, parentId, name, ownerId, count, lastTs }
  const isThread = (c) => typeof c === "string" && c.startsWith("t:");
  const threadBase = (c) => S.threads.get(c)?.channel || "";
  const baseKey = (c) => (isThread(c) ? threadBase(c) : c);
  const isServerChannel = (c) => typeof c === "string" && baseKey(c).startsWith("ch:");
  function serverOfChannel(key) {
    key = baseKey(key);
    for (const sv of S.servers.values()) if (sv.channels.some((c) => c.key === key)) return sv;
    return null;
  }
  const groupOfChannel = (key) => (isGroup(key) ? S.groups.get(key.slice(2)) || null : null);
  function spaceOf(key) {
    if (isThread(key)) return spaceOf(threadBase(key));
    if (key === GLOBAL) return "globals";
    if (isServerChannel(key)) return serverOfChannel(key)?.id || "home";
    return "home";
  }
  function groupName(g) {
    if (g.name) return g.name;
    const others = g.members.filter((id) => id !== S.me.id).map((id) => nameOf(userOf(id)));
    if (!others.length) return "Just you";
    return others.length > 3 ? `${others.slice(0, 3).join(", ")} +${others.length - 3}` : others.join(", ");
  }
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "?";
  const groupAvatar = (g, size) => h("div", { class: "group-av av", style: { width: size + "px", height: size + "px", background: hashColor(g.id, AVATAR_COLORS), fontSize: Math.round(size * 0.5) + "px" } }, ic("users"));
  const isUnread = (key) => S.unread.has(key) && key !== S.channel && (!isMuted(key) || S.mentions.has(key));
  const owns = (sv) => sv && sv.ownerId === S.me.id;

  /** which space the sidebar shows: on a phone's list screen you can browse without opening a chat */
  const shownSpace = () => (isMobile() && mView === "list" && S.viewSpace ? S.viewSpace : spaceOf(S.channel));
  function renderRail() {
    const space = shownSpace();
    const sum = (keys) => keys.reduce((n, k) => n + (S.mentions.get(k) || 0), 0);
    const homeKeys = [...new Set([...S.dms.keys(), ...[...S.groups.values()].map((g) => g.key)])];
    const incoming = [...S.friends.values()].filter((f) => f.status === "incoming").length;
    const item = (title, icon, active, unread, badge, onclick) =>
      h("div", { class: "rail-item" + (active ? " active" : "") + (unread && !active ? " unread" : ""), title, onclick },
        h("div", { class: "rail-pill" }), icon, badge ? h("span", { class: "rail-badge", text: badge > 99 ? "99+" : badge }) : null);
    fill($("#rail-top"),
      item("Home: friends & chats", h("div", { class: "rail-icon home" }, h("img", { class: "home-mark", src: logoSrc(), alt: "TMC Chatz", draggable: false })), space === "home",
        homeKeys.some(isUnread), sum(homeKeys) + incoming, () => openChannel(S.lastIn.get("home") || "home")),
      item("Globals: everyone's here", h("div", { class: "rail-icon globals" }, ic("globe")), space === "globals",
        isUnread(GLOBAL), S.mentions.get(GLOBAL) || 0, () => openChannel(GLOBAL)));
    if (inDesktopApp) safe(() => TMCApp.setBadge(awayPings + sum(homeKeys) + incoming + (S.mentions.get(GLOBAL) || 0) +
      [...S.servers.values()].reduce((n, sv) => n + sum(sv.channels.map((c) => c.key)), 0)));
    renderTabs({ home: sum(homeKeys) + incoming, homeUnread: homeKeys.some(isUnread) || incoming > 0, globals: S.mentions.get(GLOBAL) || 0,
      servers: [...S.servers.values()].reduce((n, sv) => n + sum(sv.channels.map((c) => c.key)), 0),
      serversUnread: [...S.servers.values()].some((sv) => sv.channels.some((c) => isUnread(c.key))) });
    fill($("#rail-servers"), ...[...S.servers.values()].map((sv) => {
      const keys = sv.channels.map((c) => c.key);
      const live = keys.some((k) => participantsOf(k).length) ||
        sv.members.some((id) => id !== S.me.id && friendStatus(id) === "friends" && userOf(id)?.presence && userOf(id).presence !== "offline");
      const el = item(live ? `${sv.name} · friends are here` : sv.name, sv.icon ? h("img", { class: "rail-icon server img", src: sv.icon, alt: sv.name }) : h("div", { class: "rail-icon server", text: initials(sv.name) }), space === sv.id,
        keys.some(isUnread), sum(keys), () => {
          if (isMobile() && mView === "list") { S.viewSpace = sv.id; return renderChannels(); }
          const last = S.lastIn.get(sv.id);
          openChannel(keys.includes(last) ? last : keys[0]);
        });
      if (live) el.classList.add("live");
      return el;
    }));
  }

  /** the sidebar for whichever space you're in */
  function renderChannels() {
    if (!S.me) return;
    renderRail();
    const space = shownSpace();
    const header = $("#server-header");
    const body = $("#sidebar-body");
    header.onclick = null;
    header.classList.remove("clickable");
    const channelRow = (key, name, opts = {}) => {
      const mentions = S.mentions.get(key);
      return h("li", { class: (key === S.channel ? "active" : "") + (isUnread(key) ? " unread" : "") + (isMuted(key) ? " muted-ch" : ""), onclick: () => openChannel(key), title: opts.topic || name },
        h("span", { class: "ch-hash" }, glyphEl(key, opts.type)), h("span", { class: "ch-name", text: name }),
        mentions ? h("span", { class: "badge", text: mentions }) : null,
        opts.gear ? h("button", { class: "ch-gear", title: "Edit Channel", onclick: (e) => { e.stopPropagation(); opts.gear(); } }, ic("settings")) : null);
    };

    if (space === "globals") {
      fill(header, h("span", { class: "sh-name", text: "🌍 Globals" }));
      const g = S.channels.find((c) => c.name === GLOBAL);
      fill(body,
        h("div", { class: "category" }, h("span", { class: "cat-name" }, ic("chevron-down", "cat-chev"), "Text Channels")),
        h("ul", { class: "channel-list" }, channelRow(GLOBAL, GLOBAL, { topic: g?.topic })));
    } else if (space !== "home" && !S.servers.has(space)) {
      // phones: the Servers tab when you're not in any server yet
      fill(header, h("span", { class: "sh-name", text: "Hubs" }));
      fill(body, h("div", { class: "servers-empty" },
        h("div", { class: "se-icon" }, ic("grid")),
        h("h3", { text: "No hubs yet" }),
        h("p", { text: "Hubs are places for your friend groups, with their own channels and voice chats." }),
        h("button", { class: "btn brand", onclick: addServerDialog }, ic("plus"), "Create or Join a Hub")));
    } else if (space !== "home") {
      const sv = S.servers.get(space);
      fill(header, h("span", { class: "sh-name", text: sv.name }),
        sv.boost?.level ? h("span", { class: "boost-badge", title: `Boost Level ${sv.boost.level} · ${sv.boost.count} boosts`, onclick: (e) => { e.stopPropagation(); boostDialog(sv); } }, "🚀", `${sv.boost.level}`) : null,
        h("span", { class: "chev" }, ic("chevron-down")));
      header.classList.add("clickable");
      header.onclick = (e) => { e.stopPropagation(); serverMenu(sv, header); };
      const others = [...S.servers.values()].filter((o) => o.id !== sv.id);
      fill(body, ...serverChannelList(sv, channelRow),
        others.length ? h("div", { class: "hubs-title", text: "Your other hubs" }) : null,
        ...others.map((o) => {
          const keys = o.channels.map((c) => c.key);
          return h("div", { class: "hub-row" + (keys.some(isUnread) ? " unread" : ""), role: "button", tabindex: "0", title: o.name, onclick: () => {
            const last = S.lastIn.get(o.id);
            openChannel(keys.includes(last) ? last : (o.channels.find((c) => c.type !== "voice") || o.channels[0])?.key);
          } },
            h("span", { class: "hub-tile" }, o.icon ? h("img", { src: o.icon, alt: "" }) : initials(o.name)),
            h("span", { class: "hub-name", text: o.name }), ic("chevron-right"));
        }));
    } else {
      fill(header, h("span", { class: "sh-name", text: "Chats" }));
      const incoming = [...S.friends.values()].filter((f) => f.status === "incoming").length;
      // conversations: every friend's DM, anyone with old messages, and your groups; most recent first
      const convos = new Map();
      for (const [id, f] of S.friends) if (f.status === "friends") convos.set(dmWith(id), { type: "dm", id });
      for (const c of S.dms.keys()) if (isDm(c)) convos.set(c, { type: "dm", id: dmPartner(c) });
      for (const g of S.groups.values()) convos.set(g.key, { type: "group", g });
      const sortName = ([, v]) => (v.type === "dm" ? nameOf(userOf(v.id)) : groupName(v.g));
      const list = [...convos.entries()].sort((a, b) => (S.dms.get(b[0]) || 0) - (S.dms.get(a[0]) || 0) || sortName(a).localeCompare(sortName(b)));
      fill(body,
        h("ul", { class: "channel-list home-list" },
          h("li", { class: S.channel === "home" ? "active" : "", onclick: () => openChannel("home") },
            h("span", { class: "ch-hash" }, ic("home")), h("span", { class: "ch-name", text: "Home" })),
          LITE ? null : h("li", { class: S.channel === "tunes" ? "active" : "", onclick: () => openChannel("tunes") },
            h("span", { class: "ch-hash" }, ic("music")), h("span", { class: "ch-name", text: "Tunes" }),
            T.current && T.playing ? h("span", { class: "tn-eq", "aria-hidden": "true" }, h("i"), h("i"), h("i")) : null),
          h("li", { class: S.channel === "friends" ? "active" : "", onclick: () => openFriends() },
            h("span", { class: "ch-hash" }, ic("users")), h("span", { class: "ch-name", text: "Friends" }),
            incoming ? h("span", { class: "badge", text: incoming }) : null),
          wrappedYear() ? h("li", { class: "wrapped-row", onclick: () => openWrapped() },
            h("span", { class: "ch-hash", text: "🎁" }), h("span", { class: "ch-name", text: `Your ${wrappedYear()} TMC Totals` })) : null),
        h("div", { class: "category" }, h("span", { class: "cat-name" }, ic("chevron-down", "cat-chev"), "Chats"),
          h("button", { class: "icon-btn small", title: "New Group Chat", onclick: () => newGroupDialog() }, ic("plus"))),
        h("ul", { class: "channel-list dm-list" },
          ...list.map(([key, v]) => {
            const count = isMuted(key) ? 0 : S.mentions.get(key);
            const cls = "dm" + (key === S.channel ? " active" : "") + (isUnread(key) ? " unread" : "") + (isMuted(key) ? " muted-ch" : "");
            if (v.type === "dm") {
              const u = userOf(v.id);
              const plate = extrasOf(u).plate;
              return h("li", { class: cls + (plate ? ` plate plate-${plate}` : ""), onclick: () => openChannel(key), title: nameOf(u) },
                avatarEl(u, 32, u.presence), h("span", { class: "dm-name", text: nameOf(u) }),
                participantsOf(key).length ? h("span", { class: "in-call", title: "Call in progress" }, ic("phone")) : null,
                count ? h("span", { class: "badge", text: count }) : null);
            }
            return h("li", { class: cls, onclick: () => openChannel(key), title: groupName(v.g) },
              groupAvatar(v.g, 32),
              h("span", { class: "dm-text" }, h("span", { class: "dm-name", text: groupName(v.g) }), h("span", { class: "dm-sub", text: `${v.g.members.length} members` })),
              participantsOf(key).length ? h("span", { class: "in-call", title: "Call in progress" }, ic("phone")) : null,
              count ? h("span", { class: "badge", text: count }) : null);
          }),
          list.length ? null : h("li", { class: "dm-empty", text: "no friends yet: open Friends to add some 👋" })));
    }
    renderHeader();
    if (S.channel === "home") renderHome();
  }

  // ---------- channel categories (collapsible; the owner can drag things around) ----------
  const collapsed = new Set(JSON.parse(localStorage.getItem("tmc-collapsed") || "[]"));
  const saveCollapsed = () => localStorage.setItem("tmc-collapsed", JSON.stringify([...collapsed]));
  /** the server's channels grouped: [{ cat: null | {id,name}, channels }] in order */
  function channelGroups(sv) {
    const cats = sv.categories || [];
    const known = new Set(cats.map((c) => c.id));
    const groups = [{ cat: null, channels: sv.channels.filter((c) => !c.categoryId || !known.has(c.categoryId)) }];
    for (const cat of cats) groups.push({ cat, channels: sv.channels.filter((c) => c.categoryId === cat.id) });
    return groups;
  }
  let dragging = null; // { kind: "channel", key } | { kind: "cat", id }
  function moveInLayout(sv, drop) {
    const groups = channelGroups(sv);
    let cats = (sv.categories || []).map((c) => c.id);
    let chans = groups.flatMap((g) => g.channels.map((c) => ({ key: c.key, categoryId: g.cat?.id || null })));
    if (dragging?.kind === "channel") {
      const moving = chans.find((c) => c.key === dragging.key);
      if (!moving || moving.key === drop.key) return;
      chans = chans.filter((c) => c !== moving);
      if (drop.key) {
        const at = chans.findIndex((c) => c.key === drop.key);
        moving.categoryId = chans[at].categoryId;
        chans.splice(at, 0, moving);
      } else {
        // dropped on a category: first in it
        moving.categoryId = drop.cat || null;
        const at = chans.findIndex((c) => c.categoryId === moving.categoryId);
        chans.splice(at < 0 ? chans.length : at, 0, moving);
      }
    } else if (dragging?.kind === "cat" && drop.cat && drop.cat !== dragging.id) {
      cats = cats.filter((id) => id !== dragging.id);
      cats.splice(cats.indexOf(drop.cat), 0, dragging.id);
    } else return;
    send({ type: "server_layout", serverId: sv.id, categories: cats, channels: chans });
  }
  /** drag-and-drop for the owner (mouse); on phones use Arrange Channels */
  function dragHandlers(el, sv, me, drop) {
    if (!owns(sv) || isTouch) return el;
    el.draggable = true;
    el.addEventListener("dragstart", (e) => { dragging = me; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "tmc"); el.classList.add("dragging"); });
    el.addEventListener("dragend", () => { dragging = null; el.classList.remove("dragging"); $$(".drop-before").forEach((x) => x.classList.remove("drop-before")); });
    el.addEventListener("dragover", (e) => {
      if (!dragging || (dragging.kind === "cat" && !drop.cat)) return;
      e.preventDefault();
      el.classList.add("drop-before");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-before"));
    el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("drop-before"); moveInLayout(sv, drop); });
    return el;
  }
  function serverChannelList(sv, channelRow) {
    const owner = owns(sv);
    const upcoming = (sv.events || []).length;
    const live = (sv.events || []).some((e) => e.startsAt <= Date.now());
    const eventsRow = upcoming || isStaff(sv)
      ? h("ul", { class: "channel-list top-list" }, h("li", { class: "events-row" + (live ? " live" : ""), onclick: () => eventsDialog(sv) },
          h("span", { class: "ch-hash" }, ic("calendar")), h("span", { class: "ch-name", text: upcoming ? `${upcoming} Event${upcoming === 1 ? "" : "s"}` : "Events" }),
          live ? h("span", { class: "badge live-badge", text: "LIVE" }) : null))
      : null;
    const rowFor = (c) => (c.type === "voice"
      ? [dragHandlers(voiceChannelRow(sv, c), sv, { kind: "channel", key: c.key }, { key: c.key })]
      : [dragHandlers(channelRow(c.key, c.name, { topic: c.topic, type: c.type, gear: owner ? () => channelEditDialog(sv, c) : null }), sv, { kind: "channel", key: c.key }, { key: c.key }),
          ...(c.type === "forum" ? [] : sv.threads || []).filter((t) => t.channel === c.key).slice(0, 5).map((t) =>
            h("li", { class: "thread-row" + (t.key === S.channel ? " active" : "") + (isUnread(t.key) ? " unread" : ""), title: t.name, onclick: () => openChannel(t.key) },
              h("span", { class: "thread-elbow" }), h("span", { class: "ch-name", text: t.name })))]);
    const out = eventsRow ? [eventsRow] : [];
    for (const { cat, channels } of channelGroups(sv)) {
      if (!cat) {
        if (channels.length) out.push(h("ul", { class: "channel-list voice-list top-list" }, ...channels.flatMap(rowFor)));
        continue;
      }
      const shut = collapsed.has(cat.id);
      const head = h("div", { class: "category" + (shut ? " shut" : ""), onclick: () => { shut ? collapsed.delete(cat.id) : collapsed.add(cat.id); saveCollapsed(); renderChannels(); } },
        h("span", { class: "cat-name" }, ic("chevron-down", "cat-chev"), cat.name),
        owner ? h("span", { class: "cat-tools" },
          h("button", { class: "icon-btn small", title: "Category Settings", onclick: (e) => { e.stopPropagation(); categoryMenu(sv, cat, e.currentTarget); } }, ic("settings")),
          h("button", { class: "icon-btn small", title: "Create Channel", onclick: (e) => { e.stopPropagation(); createChannelDialog(sv, /voice/i.test(cat.name) ? "voice" : "text", cat.id); } }, ic("plus"))) : null);
      out.push(dragHandlers(head, sv, { kind: "cat", id: cat.id }, { cat: cat.id }));
      // a closed category still shows the channel you're in
      const shown = shut ? channels.filter((c) => c.key === S.channel || isThread(S.channel) && threadBase(S.channel) === c.key) : channels;
      out.push(h("ul", { class: "channel-list voice-list" }, ...shown.flatMap(rowFor)));
    }
    if (!sv.channels.length) out.push(h("p", { class: "hint", style: { padding: "8px" }, text: "No channels yet." }));
    return out;
  }
  function categoryMenu(sv, cat, anchor) {
    showMenu(anchor, [
      { icon: "plus-circle", text: "Create Channel", run: () => createChannelDialog(sv, "text", cat.id) },
      { icon: "pencil", text: "Rename Category", run: () => {
        const name = h("input", { class: "input", maxlength: 32, value: cat.name });
        modal("Rename Category", [field("Category Name", name)], [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "category_update", serverId: sv.id, id: cat.id, name: name.value }) }]);
      } },
      { icon: "grid", text: "Arrange Channels", run: () => arrangeDialog(sv) },
      "-",
      { icon: "trash", text: "Delete Category", danger: true, run: () => confirmAction(`Delete ${cat.name}?`, "Its channels stay: they move to the top of the list.", "Delete Category", () => send({ type: "category_delete", serverId: sv.id, id: cat.id })) },
    ]);
  }
  function newCategoryDialog(sv) {
    const name = h("input", { class: "input", maxlength: 32, placeholder: "e.g. Gaming" });
    modal("Create Category", [field("Category Name", name)], [{ text: "Cancel" }, { text: "Create", cls: "brand", run: () => send({ type: "category_create", serverId: sv.id, name: name.value }) }]);
    if (innerWidth > 760) setTimeout(() => name.focus(), 50);
  }
  /** move channels and categories with buttons (works on phones too) */
  function arrangeDialog(sv) {
    let cats = (sv.categories || []).map((c) => ({ ...c }));
    let chans = channelGroups(sv).flatMap((g) => g.channels.map((c) => ({ key: c.key, name: c.name, type: c.type, categoryId: g.cat?.id || null })));
    const box = h("div", { class: "arrange" });
    const swap = (list, i, j) => { if (j < 0 || j >= list.length) return list; const l = [...list]; [l[i], l[j]] = [l[j], l[i]]; return l; };
    const draw = () => {
      const section = (cat) => {
        const mine = chans.filter((c) => c.categoryId === (cat?.id || null));
        return h("div", { class: "arrange-group" },
          cat ? h("div", { class: "arrange-cat" }, h("b", { text: cat.name }),
            h("button", { class: "icon-btn small", title: "Move category up", onclick: () => { const i = cats.indexOf(cat); cats = swap(cats, i, i - 1); draw(); } }, ic("chevron-left", "up")),
            h("button", { class: "icon-btn small", title: "Move category down", onclick: () => { const i = cats.indexOf(cat); cats = swap(cats, i, i + 1); draw(); } }, ic("chevron-right", "down")))
            : h("div", { class: "arrange-cat" }, h("b", { class: "hint", text: "Above the categories" })),
          ...mine.map((c) => {
            const pick = h("select", { class: "input arrange-pick", "aria-label": "Category" },
              h("option", { value: "", text: "No category", selected: !c.categoryId }),
              ...cats.map((k) => h("option", { value: k.id, text: k.name, selected: c.categoryId === k.id })));
            pick.addEventListener("change", () => { c.categoryId = pick.value || null; chans = [...chans.filter((x) => x !== c), c]; draw(); });
            const at = () => chans.indexOf(c);
            const neighbour = (dir) => { let j = at() + dir; while (j >= 0 && j < chans.length && chans[j].categoryId !== c.categoryId) j += dir; return j; };
            return h("div", { class: "arrange-row" }, h("span", { class: "arrange-ic" }, ic(c.type === "voice" ? "volume" : "hash")), h("span", { class: "arrange-name", text: c.name }), pick,
              h("button", { class: "icon-btn small", title: "Move up", onclick: () => { chans = swap(chans, at(), neighbour(-1)); draw(); } }, ic("chevron-left", "up")),
              h("button", { class: "icon-btn small", title: "Move down", onclick: () => { chans = swap(chans, at(), neighbour(1)); draw(); } }, ic("chevron-right", "down")));
          }),
          mine.length ? null : h("p", { class: "hint arrange-empty", text: "empty" }));
      };
      fill(box, section(null), ...cats.map(section));
    };
    draw();
    modal("Arrange Channels", [h("p", { class: "hint", text: owns(sv) && !isTouch ? "Tip: you can also drag channels and categories in the sidebar." : "Move channels up and down, or into another category." }), box],
      [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "server_layout", serverId: sv.id, categories: cats.map((c) => c.id), channels: chans.map((c) => ({ key: c.key, categoryId: c.categoryId })) }) }], { wide: true });
  }

  function channelTitle(c = S.channel) {
    if (isThread(c)) return S.threads.get(c)?.name || "Thread";
    if (c === "friends") return "Friends";
    if (c === "home") return "Home";
    if (c === "tunes") return "Tunes";
    if (isDm(c)) return nameOf(userOf(dmPartner(c)));
    if (isGroup(c)) return groupOfChannel(c) ? groupName(groupOfChannel(c)) : "Group";
    if (isServerChannel(c)) return serverOfChannel(c)?.channels.find((x) => x.key === c)?.name || "channel";
    return c;
  }

  let timeoutTimer = 0;
  function renderHeader() {
    const c = S.channel;
    const icon = $("#channel-icon");
    const menuBtn = $("#chan-menu-btn");
    menuBtn.classList.add("hidden");
    menuBtn.onclick = null;
    let topic = "";
    const topicEl = $("#channel-topic");
    topicEl.onclick = null;
    topicEl.classList.toggle("link-topic", isThread(c));
    if (isThread(c)) {
      const t = S.threads.get(c);
      topicEl.onclick = () => openChannel(baseKey(c));
      fill(icon, ic("message"));
      topic = t ? `in ${baseKey(c) === GLOBAL ? "#globals" : isGroup(baseKey(c)) ? channelTitle(baseKey(c)) : "#" + channelTitle(baseKey(c))} · ${t.count} message${t.count === 1 ? "" : "s"}` : "";
      const sv = serverOfChannel(c);
      if (t && isForumChannel(t.channel)) {
        const ch = sv?.channels.find((x) => x.key === t.channel);
        const tags = (t.tags || []).map((id) => ch?.tags?.find((x) => x.id === id)?.name).filter(Boolean);
        topic = [t.solved ? "✅ Solved" : null, tags.length ? tags.join(" · ") : null, `in #${ch?.name || "forum"}`, `${t.count} repl${t.count === 1 ? "y" : "ies"}`].filter(Boolean).join(" · ");
        if (t.ownerId === S.me.id || (sv && isStaff(sv))) {
          menuBtn.classList.remove("hidden");
          menuBtn.title = "Post Options";
          menuBtn.onclick = () => forumPostDialog(t);
        }
      } else if (t && (t.ownerId === S.me.id || (sv && isStaff(sv)))) {
        menuBtn.classList.remove("hidden");
        menuBtn.title = "Rename Thread";
        menuBtn.onclick = () => {
          const name = h("input", { class: "input", maxlength: 60, value: t.name });
          modal("Rename Thread", [field("Thread Name", name)], [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "thread_rename", id: t.id, name: name.value }) }]);
        };
      }
    } else if (isDm(c)) {
      const u = userOf(dmPartner(c));
      fill(icon, avatarEl(u, 24, u.presence));
      icon.firstChild.classList.add("dm-av");
      topic = `@${u.username}`;
    } else if (isGroup(c)) {
      const g = groupOfChannel(c);
      fill(icon, g ? groupAvatar(g, 24) : ic("users"));
      topic = g ? `${g.members.length} members` : "";
      if (g) {
        menuBtn.classList.remove("hidden");
        menuBtn.title = "Group Settings";
        menuBtn.onclick = (e) => { e.stopPropagation(); groupMenu(g, menuBtn); };
      }
    } else {
      fill(icon, c === "friends" ? ic("users") : c === "home" ? ic("home") : c === "tunes" ? ic("music") : c === GLOBAL || isServerChannel(c)
        ? glyphEl(c, isVoiceChannel(c) ? "voice" : isForumChannel(c) ? "forum" : "text") : ic("hash"));
      if (c === GLOBAL) topic = S.channels.find((x) => x.name === GLOBAL)?.topic || "";
      if (isServerChannel(c)) {
        const sv = serverOfChannel(c);
        const ch = sv?.channels.find((x) => x.key === c);
        topic = ch?.topic || sv?.name || "";
        if (owns(sv) && ch) {
          menuBtn.classList.remove("hidden");
          menuBtn.title = "Edit Channel";
          menuBtn.onclick = () => channelEditDialog(sv, ch);
        }
      }
    }
    $("#channel-name").textContent = channelTitle();
    $("#channel-topic").textContent = topic;
    // you can read old DMs with someone you've unfriended, but not send new ones
    const chInfo = isServerChannel(c) ? serverOfChannel(c)?.channels.find((x) => x.key === c) : null;
    const svHere = isServerChannel(c) ? serverOfChannel(c) : null;
    const timedOut = svHere?.timeouts?.[S.me.id] > Date.now() ? svHere.timeouts[S.me.id] : null;
    clearTimeout(timeoutTimer);
    if (timedOut) timeoutTimer = setTimeout(renderHeader, timedOut - Date.now() + 500);
    const needsAccept = svHere && svHere.acceptedRules === false;
    const readOnly = chInfo?.canSend === false || !!timedOut || needsAccept;
    const locked = (isDm(c) && friendStatus(dmPartner(c)) !== "friends") || readOnly;
    $("#input").disabled = locked;
    $("#composer").classList.toggle("locked", locked);
    $("#composer").onclick = needsAccept ? () => welcomeScreen(svHere) : null;
    $("#input").placeholder = needsAccept ? "Accept the hub rules to start chatting (tap here)"
      : timedOut ? `You're timed out until ${timeFmt.format(new Date(timedOut))} ⏳`
      : readOnly ? "You can't send messages in this channel"
      : locked ? `you're not friends with ${channelTitle()} right now`
      : isDm(c) ? `Message @${channelTitle()}` : isGroup(c) || isThread(c) ? `Message ${isThread(c) ? "🧵 " : ""}${channelTitle()}` : `Message #${channelTitle()}`;
    renderVoiceButtons();
    renderSlowmode();
    renderScheduledBar();
    const textChat = c !== "friends" && c !== "home" && c !== "tunes" && !isVoiceChannel(c) && validChannel(c);
    for (const id of ["#search-btn", "#pins-btn", "#mute-chat-btn"]) $(id).classList.toggle("hidden", !textChat);
    fill($("#mute-chat-btn"), ic(isMuted(c) ? "bell-off" : "bell"));
    autoTrButton(c, textChat);
    $("#mute-chat-btn").title = isMuted(c) ? "Unmute" : "Mute";
    renderJumpBar();
    const prefix = isDm(c) ? "@" : c === "friends" || c === "home" || c === "tunes" || isGroup(c) ? "" : "#";
    if (!document.hidden) document.title = `${prefix}${channelTitle()} · TMC Chatz`;
  }

  function openChannel(name, force = false) {
    if (isMobile() && !openingQuietly) setMobileView("chat");
    $("#sidebar").classList.remove("open");
    updateScrim();
    if (!validChannel(name)) name = "friends";
    if (name === "friends") return openFriends();
    if (name === "home") return openHome();
    if (name === "tunes") {
      if (LITE) { toast(L("Tunes isn't in TMC Chatz Lite: get the full app for music")); return openHome(); }
      return openTunes();
    }
    $("#friends-view").classList.add("hidden");
    $("#home-view").classList.add("hidden");
    $("#tunes-view").classList.add("hidden");
    $("#forum-view").classList.add("hidden");
    S.lastIn.set(spaceOf(name), name);
    if (isVoiceChannel(name)) {
      S.channel = name;
      S.editing = null;
      history.replaceState(null, "", "#" + encodeURIComponent(name));
      $("#messages").classList.add("hidden");
      $(".composer-wrap").classList.add("hidden");
      renderChannels();
      renderMembers();
      renderStage();
      return;
    }
    if (isForumChannel(name)) {
      S.channel = name;
      S.editing = null;
      S.unread.delete(name);
      S.mentions.delete(name);
      markRead(name);
      history.replaceState(null, "", "#" + encodeURIComponent(name));
      $("#messages").classList.add("hidden");
      $(".composer-wrap").classList.add("hidden");
      $("#forum-view").classList.remove("hidden");
      forumTag = null; forumQuery = "";
      renderChannels();
      renderMembers();
      renderStage();
      renderHeader();
      renderForum();
      send({ type: "forum_posts", channel: name, sort: forumSort === "new" ? "new" : "active" });
      return;
    }
    $("#messages").classList.remove("hidden");
    $(".composer-wrap").classList.remove("hidden");
    if (name === S.channel && !force && S.msgs.has(name)) return;
    S.channel = name;
    S.unread.delete(name);
    S.mentions.delete(name);
    markRead(name);
    S.editing = null;
    clearReply();
    if (!uploading && S.pending?.length) { for (const p of S.pending) URL.revokeObjectURL(p.url); S.pending = []; renderTray(); }
    history.replaceState(null, "", "#" + encodeURIComponent(name));
    renderChannels();
    renderMembers();
    renderTyping();
    renderStage();
    if (S.msgs.has(name)) {
      renderMessages();
      scrollToBottom();
    } else if (!isLive()) {
      $("#messages").replaceChildren(h("div", { class: "offline-empty" }, ic("wifi-off"),
        h("b", { text: "This chat isn't saved on this device yet" }), h("span", { text: "It'll load as soon as you're back online." })));
    } else {
      $("#messages").replaceChildren(h("div", { class: "load-more", text: "loading…" }));
      send({ type: "history", channel: name });
    }
    if (innerWidth > 760 && !$("#input").disabled) $("#input").focus();
  }

  // ---------- small reusable bits for the dialogs below ----------
  /** a menu (desktop dropdown / phone bottom sheet) */
  /** menu icons: a name from icons.js, or an emoji */
  const menuIcon = (x) => (/^[a-z-]+$/.test(x || "") ? ic(x, "mi") : h("span", { text: x || "" }));
  function showMenu(anchor, items) {
    const menu = $("#status-menu");
    fill(menu, ...items.map((it) => it === "-" ? h("div", { class: "menu-sep" })
      : h("button", { class: "menu-item" + (it.danger ? " danger-item" : ""), onclick: () => { menu.classList.add("hidden"); updateScrim(); it.run(); } },
          menuIcon(it.icon), h("div", { text: it.text }))));
    menu.classList.remove("hidden");
    // opened from inside a dialog: show it above the dialog, not behind it
    menu.classList.toggle("over-modal", !!anchor?.closest?.("#modal, .modal-backdrop"));
    place(menu, () => {
      const r = anchor.getBoundingClientRect();
      const left = Math.min(Math.max(10, r.left), innerWidth - menu.offsetWidth - 10);
      // open downwards if there's room, otherwise upwards; always stay on screen
      const below = r.bottom + 6, above = r.top - menu.offsetHeight - 6;
      const top = below + menu.offsetHeight <= innerHeight - 10 ? below : Math.max(10, above);
      Object.assign(menu.style, { left: left + "px", top: top + "px" });
    });
  }
  /** checkbox list of friends */
  function friendPicker(exclude = [], max = MAX_GROUP - 1) {
    const chosen = new Set();
    const friends = [...S.friends.entries()].filter(([id, f]) => f.status === "friends" && !exclude.includes(id)).map(([id]) => userOf(id));
    friends.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    const list = h("div", { class: "pick-list" }, ...friends.map((u) => {
      const box = h("input", { type: "checkbox" });
      box.addEventListener("change", () => {
        if (box.checked && chosen.size >= max) { box.checked = false; return toast(`you can pick up to ${max}`); }
        box.checked ? chosen.add(u.id) : chosen.delete(u.id);
      });
      return h("label", { class: "pick-row" }, avatarEl(u, 32, u.presence), h("span", { class: "pick-name", text: nameOf(u) }), box);
    }));
    if (!friends.length) list.append(h("p", { class: "hint", text: "no friends to add (yet) 👋" }));
    return { list, chosen };
  }
  const MAX_GROUP = 10;
  const field = (label, input) => h("div", { class: "field" }, h("span", { class: "field-label", text: label }), input);

  // ---------- servers ----------
  function addServerDialog() {
    const name = h("input", { class: "input", maxlength: 50, placeholder: `${nameOf(S.me)}'s hub` });
    const code = h("input", { class: "input", placeholder: "invite link or code" });
    const create = () => { send({ type: "server_create", name: name.value.trim() || name.placeholder }); close(); };
    const join = () => {
      const m = code.value.trim().match(/([a-z0-9]{6,16})\s*$/i);
      if (!m) return toast("paste an invite link or code");
      send({ type: "invite_info", code: m[1] });
      close();
    };
    const close = modal("Add a Hub", [
      h("div", { class: "choice-card" }, h("h4", { text: "✨ Create your own" }), h("p", { text: "Your place to hang out with your friends. You'll be the owner." }),
        h("div", { class: "row" }, name, h("button", { class: "btn brand", text: "Create", onclick: create }))),
      h("div", { class: "choice-card" }, h("h4", { text: "🔗 Join a hub" }), h("p", { text: "Got an invite? Paste the link or code here." }),
        h("div", { class: "row" }, code, h("button", { class: "btn", text: "Join", onclick: join }))),
    ], [{ text: "Close" }]);
    name.addEventListener("keydown", (e) => e.key === "Enter" && create());
    code.addEventListener("keydown", (e) => e.key === "Enter" && join());
    if (innerWidth > 760) name.focus();
  }

  function serverMenu(sv, anchor) {
    const items = [{ icon: "user-plus", text: "Invite People", run: () => inviteDialog(sv) },
      { icon: "🚀", text: sv.boost?.level ? `Hub Boost · Level ${sv.boost.level}` : "Hub Boost", run: () => boostDialog(sv) },
      ...(sv.welcome?.enabled || sv.roles?.some((r) => r.selfAssign) ? [{ icon: "sparkles", text: "Welcome & Roles", run: () => welcomeScreen(sv) }] : []),
      muteActive(`server:${sv.id}`)
        ? { icon: "bell", text: "Unmute Hub", run: () => send({ type: "mute", target: `server:${sv.id}`, minutes: 0 }) }
        : { icon: "bell-off", text: "Mute Hub", run: () => setTimeout(() => muteMenu(`server:${sv.id}`, $("#server-header")), 0) },
      { icon: "check", text: "Mark as Read", run: () => {
        const keys = sv.channels.map((c) => c.key);
        send({ type: "read", channels: keys });
        for (const k of keys) { S.unread.delete(k); S.mentions.delete(k); }
        renderChannels();
      } }];
    if (!owns(sv) && isStaff(sv)) items.push({ icon: "shield", text: "Moderation", run: () => serverSettingsDialog(sv) });
    if (owns(sv)) {
      items.push({ icon: "plus-circle", text: "Create Channel", run: () => createChannelDialog(sv) },
        { icon: "grid", text: "Create Category", run: () => newCategoryDialog(sv) },
        { icon: "menu", text: "Arrange Channels", run: () => arrangeDialog(sv) },
        { icon: "settings", text: "Hub Settings", run: () => serverSettingsDialog(sv) }, "-",
        { icon: "trash", text: "Delete Hub", danger: true, run: () => modal(`Delete ${sv.name}?`,
          [h("p", { text: `This deletes ${sv.name}, all its channels and every message in them, for everyone. It can't be undone.` })],
          [{ text: "Cancel" }, { text: "Delete Hub", cls: "danger", run: () => send({ type: "server_delete", id: sv.id }) }]) });
    } else {
      items.push("-", { icon: "log-out", text: "Leave Hub", danger: true, run: () => modal(`Leave ${sv.name}?`,
        [h("p", { text: "You won't be able to rejoin unless you get invited again." })],
        [{ text: "Cancel" }, { text: "Leave Hub", cls: "danger", run: () => send({ type: "server_leave", id: sv.id }) }]) });
    }
    showMenu(anchor, items);
  }

  const inviteLink = (sv) => `${location.origin}/#invite/${sv.invite}`;

  function inviteDialog(sv) {
    const link = h("input", { readonly: true, value: inviteLink(sv) });
    const friends = [...S.friends.entries()].filter(([id, f]) => f.status === "friends" && !sv.members.includes(id)).map(([id]) => userOf(id));
    modal(`Invite friends to ${sv.name}`, [
      h("div", { class: "pick-list" }, ...friends.map((u) => h("div", { class: "pick-row" }, avatarEl(u, 32, u.presence), h("span", { class: "pick-name", text: nameOf(u) }),
        h("button", { class: "btn", text: "Invite", onclick: (e) => {
          send({ type: "send", channel: dmWith(u.id), text: `come hang out in **${sv.name}** 👉 ${inviteLink(sv)}` });
          e.currentTarget.textContent = "Sent ✓"; e.currentTarget.disabled = true;
        } }))),
        friends.length ? null : h("p", { class: "hint", text: "all your friends are already here (or you need more friends 👀)" })),
      h("div", { class: "field-label", style: { margin: "12px 0 6px" }, text: "Or send someone this invite link" }),
      h("div", { class: "invite-box" }, link, h("button", { class: "btn brand", text: "Copy", onclick: () => copyText(inviteLink(sv)) })),
    ], [{ text: "Done", cls: "brand" }]);
  }

  function createChannelDialog(sv, type = "text", categoryId = null) {
    if (!categoryId) categoryId = (sv.categories || []).find((c) => c.name.toLowerCase().startsWith(type === "voice" ? "voice" : "text"))?.id || null;
    const name = h("input", { class: "input", maxlength: 24, placeholder: type === "voice" ? "hangout" : "new-channel" });
    const topic = h("input", { class: "input", maxlength: 120, placeholder: "what's it about? (optional)" });
    const choice = (value, icon, title, sub) => {
      const radio = h("input", { type: "radio", name: "chtype", value });
      radio.checked = value === type;
      radio.addEventListener("change", () => { type = value; name.placeholder = value === "voice" ? "hangout" : "new-channel"; });
      return h("label", { class: "type-choice" }, h("span", { class: "tc-icon", text: icon }), h("span", { class: "tc-text" }, h("b", { text: title }), h("small", { text: sub })), radio);
    };
    const go = () => send({ type: "channel_create", serverId: sv.id, name: name.value, topic: topic.value, channelType: type, categoryId });
    const close = modal("Create Channel", [
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Channel Type" }),
        choice("text", "#", "Text", "Send messages, images, GIFs and emoji"),
        choice("voice", "🔊", "Voice", "Hang out together with voice, video and screen share"),
        choice("forum", "💬", "Forum", "Posts with titles and tags, each with its own replies. Great for help, ideas and bug reports")),
      field("Channel Name", name), field("Topic", topic)],
      [{ text: "Cancel" }, { text: "Create Channel", cls: "brand", run: go }]);
    name.addEventListener("keydown", (e) => e.key === "Enter" && (go(), close()));
    if (innerWidth > 760) name.focus();
  }

  /** a switch plus "which roles" checklist, for channel permissions */
  function rolePicker(sv, label, sub, chosen) {
    const on = h("input", { type: "checkbox", class: "switch", checked: !!chosen });
    const picked = new Set(chosen || []);
    const list = h("div", { class: "role-checks" + (chosen ? "" : " hidden") }, ...(sv.roles || []).map((r) => {
      const box = h("input", { type: "checkbox", checked: picked.has(r.id) });
      box.addEventListener("change", () => (box.checked ? picked.add(r.id) : picked.delete(r.id)));
      return h("label", { class: "role-check" }, box, h("span", { class: "role-dot", style: { background: r.color || "var(--muted)" } }), r.name);
    }), sv.roles?.length ? null : h("p", { class: "hint", text: "Make some roles in Hub Settings first. For now only the owner and mods will pass." }));
    on.addEventListener("change", () => list.classList.toggle("hidden", !on.checked));
    const el = h("div", { class: "perm-block" },
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: label }), h("p", { text: sub })), on), list);
    return { el, value: () => (on.checked ? [...picked] : null) };
  }

  function channelEditDialog(sv, c) {
    const name = h("input", { class: "input", maxlength: 24, value: c.name });
    const topic = h("input", { class: "input", maxlength: 120, value: c.topic || "", placeholder: "what's it about?" });
    const view = rolePicker(sv, "Private channel", "Only these roles (plus the owner and mods) can see it.", c.perms?.view);
    const slow = c.type === "voice" ? null : h("select", { class: "input" }, ...[[0, "Off"], [5, "5 seconds"], [10, "10 seconds"], [30, "30 seconds"], [60, "1 minute"], [300, "5 minutes"], [900, "15 minutes"], [3600, "1 hour"]]
      .map(([v, t]) => h("option", { value: v, text: t, selected: (c.slowmode || 0) === v })));
    const post = c.type === "voice" ? null : rolePicker(sv, "Read-only", "Only these roles (plus the owner and mods) can send messages. Great for #announcements.", c.perms?.send);
    const tagBox = c.type === "forum" ? h("input", { class: "input", maxlength: 300, value: (c.tags || []).map((t) => t.name).join(", "), placeholder: "help, idea, bug, solved…" }) : null;
    const tagsValue = () => tagBox.value.split(",").map((x) => x.trim()).filter(Boolean).map((n) => ({ id: (c.tags || []).find((t) => t.name.toLowerCase() === n.toLowerCase())?.id, name: n }));
    modal(`Edit #${c.name}`, [field("Channel Name", name), field("Topic", topic),
      tagBox ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Forum Tags" }), tagBox,
        h("p", { class: "hint", text: "Up to 12, separated by commas. People pick up to 5 when they post, and everyone can filter by them." })) : null,
      slow ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Slowmode" }), slow,
        h("p", { class: "hint", text: "How long people wait between messages. The owner and mods aren't slowed down." })) : null,
      h("div", { class: "field-label", style: { marginTop: "6px" }, text: "Permissions" }), view.el, post?.el,
      h("button", { class: "btn outline-danger", text: "Delete Channel", onclick: () => modal(`Delete #${c.name}?`,
        [h("p", { text: "All messages in this channel will be deleted for everyone." })],
        [{ text: "Cancel" }, { text: "Delete Channel", cls: "danger", run: () => send({ type: "channel_delete", key: c.key }) }]) })],
      [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "channel_update", key: c.key, name: name.value, topic: topic.value,
        perms: { view: view.value(), send: post ? post.value() : c.perms?.send || null }, slowmode: slow ? Number(slow.value) : undefined, ...(tagBox ? { tags: tagsValue() } : {}) }) }]);
  }

  function serverSettingsDialog(sv) {
    const owner = owns(sv);
    const name = h("input", { class: "input", maxlength: 50, value: sv.name });
    const mine = roleIn(sv, S.me.id);
    const members = h("div", { class: "pick-list" }, ...sv.members.map((id) => {
      const u = userOf(id);
      const theirs = roleIn(sv, id);
      const canAct = id !== S.me.id && (mine === "owner" ? theirs !== "owner" : theirs === "member");
      return h("div", { class: "pick-row" }, avatarEl(u, 32, u.presence),
        h("span", { class: "pick-name" }, nameOf(u), theirs === "owner" ? " 👑" : theirs === "mod" ? " 🔨" : ""),
        owner && theirs !== "owner" ? h("button", { class: "btn small-btn", text: theirs === "mod" ? "Remove Mod" : "Make Mod", onclick: () => {
          send({ type: "server_role", id: sv.id, userId: id, role: theirs === "mod" ? "member" : "mod" });
          setTimeout(() => serverSettingsDialog(S.servers.get(sv.id)), 300);
        } }) : null,
        canAct ? h("button", { class: "btn small-btn", text: "Kick", onclick: (e) => { send({ type: "server_kick", id: sv.id, userId: id }); e.currentTarget.closest(".pick-row").remove(); } }) : null,
        canAct ? h("button", { class: "btn outline-danger small-btn", text: "Ban", onclick: () => banDialog(u, (reason, purge) => send({ type: "server_ban", id: sv.id, userId: id, reason, purge }), `They won't be able to rejoin ${sv.name}.`) }) : null);
    }));
    const bans = h("div", { class: "pick-list", id: "server-bans" }, h("p", { class: "hint", text: "loading…" }));
    const filterBox = h("textarea", { class: "input", rows: 3, placeholder: "one word or phrase per line" });
    filterBox.value = (sv.wordFilter || []).join("\n");
    send({ type: "server_bans", id: sv.id });
    modal(owner ? "Hub Settings" : `${sv.name}: Moderation`, [
      owner ? field("Hub Name", name) : null,
      owner ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Hub Icon" }),
        h("div", { class: "btn-row" },
          sv.icon ? h("img", { class: "icon-preview", src: sv.icon, alt: "" }) : h("div", { class: "icon-preview", text: initials(sv.name) }),
          h("button", { class: "btn brand", text: "Change Icon", onclick: () => pickServerIcon(sv) }),
          sv.icon ? h("button", { class: "btn link", text: "Remove", onclick: async () => { await api(`/api/servers/${sv.id}/icon`, { method: "DELETE" }).catch((e) => toast(e.message)); $("#modal-backdrop").click(); } }) : null)) : null,
      owner ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Invite Link" }),
        h("div", { class: "invite-box" }, h("input", { readonly: true, value: inviteLink(sv) }),
          h("button", { class: "btn", text: "Reset", title: "Old links stop working", onclick: () => { send({ type: "server_update", id: sv.id, resetInvite: true }); toast("invite link reset 🔄"); } }))) : null,
      owner ? h("div", { class: "field" },
        h("div", { class: "roles-head" }, h("span", { class: "field-label", text: `Roles — ${sv.roles?.length || 0}` }),
          h("button", { class: "btn small-btn brand", onclick: () => roleDialog(sv) }, ic("plus"), "Create Role")),
        h("div", { class: "role-list" }, ...(sv.roles || []).map((r) => h("button", { class: "role-row", onclick: () => roleDialog(sv, r) },
          h("span", { class: "role-dot", style: { background: r.color || "var(--muted)" } }),
          h("span", { class: "role-name", text: r.name, style: r.color ? { color: r.color } : {} }),
          h("span", { class: "hint", text: `${Object.values(sv.memberRoles || {}).filter((ids) => ids.includes(r.id)).length} members` }),
          ic("chevron-right", "mp-chev"))),
          sv.roles?.length ? null : h("p", { class: "hint", text: "Roles give people a colour, a group in the member list, an @mention, and access to private or read-only channels." }))) : null,
      owner ? welcomeSettings(sv) : null,
      owner ? discoverSettings(sv) : null,
      owner ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Word Filter" }), filterBox,
        h("p", { class: "hint", text: "Messages with these words or phrases are blocked (one per line). The owner and mods aren't filtered." })) : null,
      isStaff(sv) ? emojiManager(sv, "emoji") : null,
      isStaff(sv) ? emojiManager(sv, "stickers") : null,
      isStaff(sv) ? emojiManager(sv, "sounds") : null,
      h("div", { class: "btn-row", style: { margin: "4px 0 14px" } }, h("button", { class: "btn", onclick: () => auditDialog(sv.id, `${sv.name}: Audit Log`) }, ic("menu"), "Audit Log"),
        isStaff(sv) ? h("button", { class: "btn", onclick: () => webhooksDialog(sv) }, ic("hook"), "Webhooks") : null,
        isStaff(sv) ? h("button", { class: "btn", onclick: () => botsDialog(sv) }, ic("bot"), "Bots") : null,
        isStaff(sv) ? h("button", { class: "btn", onclick: () => automodDialog(sv) }, ic("shield"), "AutoMod") : null,
        isStaff(sv) ? h("button", { class: "btn", onclick: () => insightsDialog(sv) }, ic("chart"), "Insights") : null,
        isStaff(sv) ? h("button", { class: "btn", onclick: () => invitesDialog(sv) }, ic("link"), "Invites") : null,
        isStaff(sv) ? h("button", { class: "btn", onclick: () => birthdaysDialog(sv) }, h("span", { text: "🎂" }), "Birthdays") : null),
      h("div", { class: "field-label", text: `Members — ${sv.members.length}` }), members,
      h("div", { class: "field-label", style: { marginTop: "14px" }, text: "Bans" }), bans,
    ].filter(Boolean), owner
      ? [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => { send({ type: "server_update", id: sv.id, name: name.value, wordFilter: filterBox.value.split(/[\n,]/) }); busyUntil("Saving hub settings…", (m) => m.type === "server" && m.server?.id === sv.id); } }]
      : [{ text: "Done", cls: "brand" }], { wide: true });
  }

  /** Server Settings: add and remove custom emoji or stickers (owner & mods) */
  function emojiManager(sv, kind) {
    if (kind === "sounds") return soundManager(sv);
    const sticker = kind === "stickers";
    const items = sv[kind] || [];
    const max = sticker ? 20 : 50;
    const grid = h("div", { class: sticker ? "em-grid stickers" : "em-grid" }, ...items.map((e) => h("div", { class: "em-item" },
      h("img", { src: `/api/media/${e.id}`, alt: e.name, loading: "lazy" }), h("span", { text: sticker ? e.name : `:${e.name}:` }),
      h("button", { class: "em-x", title: "Remove", onclick: () => confirmAction(`Remove ${sticker ? e.name : `:${e.name}:`}?`, "Messages that used it will show its name instead.", "Remove",
        async () => { try { await api(`/api/servers/${sv.id}/emoji/${e.id}`, { method: "DELETE" }); refreshSettings(); } catch (err) { toast(err.message); } }) }, ic("x")))));
    const refreshSettings = () => setTimeout(() => { if (shown("#modal-backdrop")) serverSettingsDialog(S.servers.get(sv.id)); }, 400);
    const add = () => {
      $("#file-pick")?.remove();
      const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: "image/png,image/jpeg,image/webp,image/gif" });
      document.body.append(inp);
      inp.addEventListener("change", async () => {
        const file = inp.files[0];
        inp.remove();
        if (!file) return;
        const guess = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "emoji";
        const name = h("input", { class: "input", maxlength: 32, value: guess.length >= 2 ? guess : `${guess}_1` });
        modal(sticker ? "Add Sticker" : "Add Emoji", [
          h("div", { class: "em-preview" }, h("img", { src: URL.createObjectURL(file), alt: "" })),
          field("Name", name),
          h("p", { class: "hint", text: sticker ? "Up to 512 KB. GIFs stay animated." : "Use it by typing :name: or from the picker. Up to 256 KB; GIFs stay animated." }),
        ], [{ text: "Cancel" }, { text: "Upload", cls: "brand", run: async () => {
          if (!/^[A-Za-z0-9_]{2,32}$/.test(name.value)) { toast("names: 2–32 letters, numbers or _"); return false; }
          try {
            const blob = file.type === "image/gif" ? file : await shrinkImage(file, sticker ? 320 : 128);
            await api(`/api/servers/${sv.id}/emoji?kind=${sticker ? "sticker" : "emoji"}&name=${encodeURIComponent(name.value)}`, { method: "POST", raw: blob });
            toast(sticker ? "sticker added 🎉" : `:${name.value}: added 🎉`);
            setTimeout(() => serverSettingsDialog(S.servers.get(sv.id)), 400);
          } catch (e) { toast(e.message); }
        } }]);
      });
      inp.click();
    };
    return h("div", { class: "field" },
      h("div", { class: "roles-head" }, h("span", { class: "field-label", text: `${sticker ? "Stickers" : "Emoji"} — ${items.length}/${max}` }),
        items.length < max ? h("button", { class: "btn small-btn brand", onclick: add }, ic("plus"), sticker ? "Add Sticker" : "Add Emoji") : null),
      items.length ? grid : h("p", { class: "hint", text: sticker
        ? "Stickers are big pictures people send on their own, from the Stickers tab in the picker."
        : "Custom emoji for this hub. Members use them here for free; using them in other hubs and DMs needs TMC Turbo." }));
  }
  /** how long a sound file is, in seconds (NaN if it isn't one) */
  async function soundLength(file, url) {
    try {
      const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const decoded = await new Ctx(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
      return decoded.duration;
    } catch {
      return await new Promise((res) => { const a = new Audio(); a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(NaN); a.src = url; setTimeout(() => res(NaN), 4000); });
    }
  }
  /** Server Settings: soundboard sounds (owner & mods), up to 5 seconds each */
  function soundManager(sv) {
    const items = sv.sounds || [];
    const add = () => {
      $("#file-pick")?.remove();
      const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: "audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4,audio/x-m4a,.mp3,.ogg,.wav,.m4a,.webm" });
      document.body.append(inp);
      inp.addEventListener("change", async () => {
        const file = inp.files[0];
        inp.remove();
        if (!file) return;
        if (file.size > 512 * 1024) return toast("sounds can be up to 512 KB");
        const url = URL.createObjectURL(file);
        const dur = await soundLength(file, url);
        if (!(dur > 0)) return toast("that doesn't look like a sound file");
        if (dur > 5.5) return toast("sounds can be up to 5 seconds long");
        const guess = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "sound";
        const name = h("input", { class: "input", maxlength: 32, value: guess.length >= 2 ? guess : `${guess}_1` });
        modal("Add Sound", [h("audio", { controls: true, src: url, class: "sb-preview" }), field("Name", name)], [{ text: "Cancel" }, { text: "Upload", cls: "brand", run: async () => {
          if (!/^[A-Za-z0-9_]{2,32}$/.test(name.value)) { toast("names: 2–32 letters, numbers or _"); return false; }
          try {
            await api(`/api/servers/${sv.id}/emoji?kind=sound&name=${encodeURIComponent(name.value)}`, { method: "POST", raw: file });
            toast("sound added 🔊");
            setTimeout(() => serverSettingsDialog(S.servers.get(sv.id)), 400);
          } catch (e) { toast(e.message); }
        } }]);
      });
      inp.click();
    };
    return h("div", { class: "field" },
      h("div", { class: "roles-head" }, h("span", { class: "field-label", text: `Soundboard — ${items.length}/24` }),
        items.length < 24 ? h("button", { class: "btn small-btn brand", onclick: add }, ic("plus"), "Add Sound") : null),
      items.length ? h("div", { class: "role-list" }, ...items.map((x) => h("div", { class: "role-row" },
        h("button", { class: "icon-btn small", title: "Preview", onclick: () => { const a = new Audio(`/api/media/${x.id}`); a.volume = 0.6; a.play().catch(() => {}); } }, ic("volume")),
        h("span", { class: "role-name", text: x.name }),
        h("button", { class: "icon-btn small", title: "Remove", onclick: () => confirmAction(`Remove ${x.name}?`, "It'll disappear from the soundboard.", "Remove",
          async () => { try { await api(`/api/servers/${sv.id}/emoji/${x.id}`, { method: "DELETE" }); setTimeout(() => serverSettingsDialog(S.servers.get(sv.id)), 400); } catch (e) { toast(e.message); } }) }, ic("trash")))))
        : h("p", { class: "hint", text: "Short sounds (up to 5 seconds) anyone can play in this hub's voice calls from the soundboard. Using them in other calls needs TMC Turbo." }));
  }
  /** shrink a picture to fit in max×max (keeps transparency) */
  async function shrinkImage(file, max) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, "image/webp", 0.9)) || await new Promise((res) => c.toBlob(res, "image/png"));
  }

  const ROLE_COLORS = ["#e74c3c", "#e67e22", "#f1c40f", "#2ecc71", "#1abc9c", "#3498db", "#5865f2", "#9b59b6", "#e91e63", "#95a5a6"];
  /** create or edit a role, and pick who has it */
  function roleDialog(sv, role = null) {
    const name = h("input", { class: "input", maxlength: 24, value: role?.name || "", placeholder: "e.g. Mods, Gamers, VIP" });
    let color = role?.color || null;
    const swatches = h("div", { class: "xt-colors" });
    const drawSwatches = () => fill(swatches,
      h("button", { type: "button", class: "xt-swatch" + (!color ? " selected" : ""), title: "No colour", onclick: () => { color = null; drawSwatches(); } }, ic("ban")),
      ...ROLE_COLORS.map((c) => h("button", { type: "button", class: "xt-swatch" + (color === c ? " selected" : ""), title: c, style: { background: c }, onclick: () => { color = c; drawSwatches(); } })),
      h("label", { class: "xt-swatch custom", title: "Pick any colour" }, ic("palette"),
        h("input", { type: "color", class: "xt-color-input", value: color || "#5865f2", oninput: (e) => { color = e.target.value; } })));
    drawSwatches();
    const mention = h("input", { type: "checkbox", class: "switch", checked: role ? role.mentionable : true });
    const selfPick = h("input", { type: "checkbox", class: "switch", checked: !!role?.selfAssign });
    const has = new Set(role ? Object.entries(sv.memberRoles || {}).filter(([, ids]) => ids.includes(role.id)).map(([id]) => id) : []);
    const picks = role ? h("div", { class: "pick-list" }, ...sv.members.map((id) => {
      const u = userOf(id);
      const box = h("input", { type: "checkbox", checked: has.has(id) });
      box.addEventListener("change", () => send({ type: "role_assign", serverId: sv.id, roleId: role.id, userId: id, on: box.checked }));
      return h("label", { class: "pick-row" }, avatarEl(u, 32, null), h("span", { class: "pick-name", text: nameOf(u) }), box);
    })) : null;
    const move = (by) => send({ type: "role_update", serverId: sv.id, roleId: role.id, name: role.name, color: role.color, mentionable: role.mentionable, selfAssign: role.selfAssign, position: role.position + by });
    const save = () => {
      const n = name.value.trim();
      if (!/^[A-Za-z0-9_.]{2,24}$/.test(n)) { toast("role names: 2–24 letters, numbers, _ or . (no spaces)"); return false; }
      send({ type: role ? "role_update" : "role_create", serverId: sv.id, roleId: role?.id, name: n, color, mentionable: mention.checked, selfAssign: selfPick.checked, position: role?.position });
      setTimeout(() => serverSettingsDialog(S.servers.get(sv.id)), 300);
    };
    modal(role ? `Edit role: ${role.name}` : "Create Role", [
      field("Role Name", name),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Colour" }), swatches),
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Allow anyone to @mention this role" }),
        h("p", { text: "Everyone with the role gets pinged, even in muted chats." })), mention),
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Members can pick this role themselves" }),
        h("p", { text: "It shows on the welcome screen and in Welcome & Roles. Don't use this for roles that unlock private channels you want to keep private." })), selfPick),
      picks ? h("div", { class: "field-label", style: { marginTop: "14px" }, text: "Members with this role" }) : h("p", { class: "hint", text: "Create it, then open it again to give it to people." }),
      picks,
      role ? h("div", { class: "btn-row", style: { marginTop: "12px" } },
        h("button", { class: "btn small-btn", title: "Higher roles come first in the member list and pick your name colour", onclick: () => move(-1) }, "Move Up"),
        h("button", { class: "btn small-btn", onclick: () => move(1) }, "Move Down"),
        h("button", { class: "btn outline-danger small-btn", onclick: () => confirmAction(`Delete ${role.name}?`, "Everyone loses this role, and channels stop using it.", "Delete Role", () => send({ type: "role_delete", serverId: sv.id, roleId: role.id })) }, "Delete Role")) : null,
    ], [{ text: "Cancel" }, { text: role ? "Save" : "Create", cls: "brand", run: save }], { wide: true });
  }
  /** tick which roles someone has */
  function memberRolesDialog(sv, u) {
    const mine = new Set(sv.memberRoles?.[u.id] || []);
    modal(`Roles for ${nameOf(u)}`, [h("div", { class: "pick-list" }, ...sv.roles.map((r) => {
      const box = h("input", { type: "checkbox", checked: mine.has(r.id) });
      box.addEventListener("change", () => send({ type: "role_assign", serverId: sv.id, roleId: r.id, userId: u.id, on: box.checked }));
      return h("label", { class: "pick-row" }, h("span", { class: "role-dot", style: { background: r.color || "var(--muted)" } }),
        h("span", { class: "pick-name", text: r.name, style: r.color ? { color: r.color } : {} }), box);
    }))], [{ text: "Done", cls: "brand" }]);
  }

  function pickServerIcon(sv) {
    $("#file-pick")?.remove();
    const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: IMAGE_ACCEPT() });
    document.body.append(inp);
    inp.addEventListener("change", async () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return;
      try {
        const keepGif = file.type === "image/gif" && S.me.turbo;
        const blob = keepGif ? file : await cropImage(file, "icon");
        if (!blob) return;
        await api(`/api/servers/${sv.id}/icon`, { method: "POST", raw: blob });
        $("#modal-backdrop").click();
        toast("server icon updated 🖼️");
      } catch (e) {
        toast(e.message);
      }
    });
    inp.click();
  }

  // ---------- Insights: how a server is doing (owners & mods) ----------
  let insightsFor = null;
  function insightsDialog(sv) {
    insightsFor = sv.id;
    send({ type: "insights", serverId: sv.id, tzOffset: new Date().getTimezoneOffset() });
    modal(`${sv.name}: Insights`, [h("div", { id: "insights", class: "insights viz-root" }, h("p", { class: "hint", text: "adding things up…" }))],
      [{ text: "Close", cls: "brand", run: () => { insightsFor = null; } }], { wide: true });
  }
  const dayLabel = (first, i, opts = { day: "numeric", month: "short" }) => new Date(first + i * 86400e3 + 12 * 3600e3).toLocaleDateString(window.TMC_LOCALE, opts);
  /** a column chart (one or two series, grouped), drawn as SVG with a hover tooltip */
  function columnChart({ series, first, label }) {
    const n = series[0].values.length, W = 640, H = 170, padL = 32, padB = 22, padT = 8;
    const max = Math.max(1, ...series.flatMap((s) => s.values));
    const nice = (() => { const step = 10 ** Math.floor(Math.log10(max)); for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= max) return m * step; return max; })();
    const slot = (W - padL) / n, groupW = slot - 3, barW = Math.max(2, (groupW - (series.length - 1) * 2) / series.length);
    const y = (v) => padT + (H - padT - padB) * (1 - v / nice);
    const ns = "http://www.w3.org/2000/svg";
    const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": label });
    for (const t of [0, nice / 2, nice].filter((v) => Number.isInteger(v))) {
      svg.append(el("line", { x1: padL, x2: W, y1: y(t), y2: y(t), class: "grid" }));
      const tx = el("text", { x: padL - 6, y: y(t) + 4, class: "axis", "text-anchor": "end" }); tx.textContent = Math.round(t); svg.append(tx);
    }
    for (let i = 0; i < n; i += 7) { const tx = el("text", { x: padL + i * slot + slot / 2, y: H - 6, class: "axis", "text-anchor": "middle" }); tx.textContent = dayLabel(first, i); svg.append(tx); }
    const tip = h("div", { class: "chart-tip hidden" });
    for (let i = 0; i < n; i++) {
      const g = el("g", { class: "col" });
      series.forEach((s, k) => {
        const v = s.values[i];
        if (!v) return;
        const x = padL + i * slot + 1.5 + k * (barW + 2), top = y(v), hgt = Math.max(2, H - padB - top), r = Math.min(4, barW / 2, hgt);
        // rounded at the data end, square on the baseline
        g.append(el("path", { d: `M${x},${H - padB} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${H - padB} Z`, fill: `var(${s.color})` }));
      });
      g.append(el("rect", { x: padL + i * slot, y: 0, width: slot, height: H - padB, fill: "transparent", class: "hit" }));
      g.addEventListener("pointerenter", () => {
        fill(tip, h("b", { text: dayLabel(first, i, { weekday: "short", day: "numeric", month: "short" }) }),
          ...series.map((s) => h("div", { class: "tip-row" }, h("span", { class: "key", style: { background: `var(${s.color})` } }), `${s.name}: `, h("b", { text: s.values[i] }))));
        tip.classList.remove("hidden");
        const box = svg.getBoundingClientRect();
        tip.style.left = `${Math.min(box.width - 150, Math.max(0, ((padL + i * slot) / W) * box.width - 60))}px`;
        g.classList.add("on");
      });
      g.addEventListener("pointerleave", () => { tip.classList.add("hidden"); g.classList.remove("on"); });
      svg.append(g);
    }
    const legend = series.length > 1 ? h("div", { class: "legend" }, ...series.map((s) => h("span", {}, h("span", { class: "key", style: { background: `var(${s.color})` } }), s.name))) : null;
    // the same numbers as a table, for screen readers and anyone who prefers it
    const table = h("table", { class: "chart-table hidden" }, h("thead", {}, h("tr", {}, h("th", { text: "Day" }), ...series.map((s) => h("th", { text: s.name })))),
      h("tbody", {}, ...series[0].values.map((_, i) => h("tr", {}, h("td", { text: dayLabel(first, i, { weekday: "short", day: "numeric", month: "short" }) }), ...series.map((s) => h("td", { text: s.values[i] }))))));
    const toggle = h("button", { class: "btn link small-btn", text: "Show as table", onclick: () => { const on = table.classList.toggle("hidden"); toggle.textContent = on ? "Show as table" : "Show as chart"; svg.classList.toggle("hidden", !on); } });
    return h("div", { class: "chart-wrap" }, legend, h("div", { class: "chart-box" }, svg, tip), table, toggle);
  }
  function renderInsights(m) {
    const box = $("#insights");
    if (!box || insightsFor !== m.serverId) return;
    const t = m.totals;
    const change = t.messagesPrevWeek ? Math.round(((t.messagesWeek - t.messagesPrevWeek) / t.messagesPrevWeek) * 100) : null;
    const tile = (label, value, sub) => h("div", { class: "stat-tile" }, h("span", { class: "stat-label", text: label }), h("b", { class: "stat-value", text: value }), sub ? h("span", { class: "stat-sub", text: sub }) : null);
    const bars = (rows, labelOf) => {
      const top = Math.max(1, ...rows.map((r) => r.n));
      return h("div", { class: "hbars" }, ...rows.map((r) => h("div", { class: "hbar" }, h("span", { class: "hbar-label", text: labelOf(r) }),
        h("span", { class: "hbar-track" }, h("span", { class: "hbar-fill", style: { width: `${(r.n / top) * 100}%` } })), h("b", { class: "hbar-n", text: r.n }))),
        rows.length ? null : h("p", { class: "hint", text: "No messages in the last 30 days yet." }));
    };
    fill(box,
      h("div", { class: "stat-row" },
        tile("Members", t.members, `${t.online} online now`),
        tile("Messages this week", t.messagesWeek, change == null ? "nothing the week before" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% on last week`),
        tile("Active this week", t.activeWeek, "people who posted"),
        tile("Joined / left this week", `${t.joinedWeek} / ${t.leftWeek}`, t.joinedWeek > t.leftWeek ? "growing" : t.joinedWeek < t.leftWeek ? "shrinking" : "steady")),
      h("h3", { text: "Messages per day" }), h("p", { class: "hint", text: "The last 30 days. Bots and webhooks aren't counted." }),
      columnChart({ label: "Messages per day for the last 30 days", first: m.firstDay, series: [{ name: "Messages", values: m.perDay, color: "--viz-1" }] }),
      h("h3", { text: "Joins and leaves" }),
      columnChart({ label: "Members joining and leaving per day", first: m.firstDay, series: [{ name: "Joined", values: m.joins, color: "--viz-1" }, { name: "Left", values: m.leaves, color: "--viz-2" }] }),
      h("div", { class: "insight-cols" },
        h("div", {}, h("h3", { text: "Busiest channels" }), bars(m.channels, (r) => r.name)),
        h("div", {}, h("h3", { text: "Most active members" }), bars(m.people, (r) => nameOf(userOf(r.userId))))),
      h("h3", { text: "Who's left recently" }),
      m.recentLeaves.length ? h("div", { class: "settings-list" }, ...m.recentLeaves.map((r) => h("div", { class: "settings-list-row" }, avatarEl(userOf(r.userId), 28, null),
        h("div", { class: "sl-text" }, h("b", { text: nameOf(userOf(r.userId)) }), h("span", { class: "hint", text: `${r.how === "leave" ? "left" : r.how === "kick" ? "was kicked" : "was banned"} · ${timeAgo(r.at)}` })))))
        : h("p", { class: "hint", text: "Nobody's left since TMC Chatz started keeping track. 🎉" }));
  }

  // ---------- Discover: public servers anyone can find ----------
  let discoverTag = null, discoverQuery = "";
  function discoverDialog() {
    const search = h("input", { class: "input discover-search", placeholder: "search hubs", autocomplete: "off", value: discoverQuery });
    let t;
    search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { discoverQuery = search.value; send({ type: "discover", query: discoverQuery, tag: discoverTag }); }, 250); });
    modal("🧭 Discover Hubs", [
      h("p", { class: "hint", text: "Public hubs you can join. Owners choose to list their hubs here." }),
      search,
      h("div", { id: "discover-tags", class: "discover-tags" }),
      h("div", { id: "discover-list", class: "discover-grid" }, h("p", { class: "hint", text: "loading…" })),
    ], [{ text: "Close", cls: "brand" }], { wide: true });
    send({ type: "discover", query: discoverQuery, tag: discoverTag });
    if (innerWidth > 760) setTimeout(() => search.focus(), 50);
  }
  function renderDiscover(m) {
    const box = $("#discover-list");
    if (!box) return;
    fill($("#discover-tags"), ...[null, ...m.tags].map((tag) => h("button", { class: "discover-tag" + (tag === discoverTag ? " active" : ""), text: tag ? `#${tag}` : "All",
      onclick: () => { discoverTag = tag; send({ type: "discover", query: discoverQuery, tag }); } })));
    fill(box, ...m.list.map((sv) => h("div", { class: "discover-card" },
      h("div", { class: "discover-banner", style: { background: `linear-gradient(135deg, ${hashColor(sv.id, AVATAR_COLORS)}, ${hashColor(sv.id + "x", AVATAR_COLORS)})` } },
        sv.icon ? h("img", { class: "discover-icon", src: sv.icon, alt: "" }) : h("div", { class: "discover-icon", text: initials(sv.name) })),
      h("div", { class: "discover-body" },
        h("b", { class: "discover-name", text: sv.name }),
        h("p", { text: sv.description }),
        sv.tags.length ? h("div", { class: "discover-card-tags" }, ...sv.tags.map((t) => h("span", { text: `#${t}` }))) : null,
        h("div", { class: "discover-stats" }, h("span", { class: "dot-online" }), `${sv.online} online`, h("span", { class: "dot-members" }), `${sv.members} member${sv.members === 1 ? "" : "s"}`),
        h("div", { class: "btn-row" },
          sv.joined ? h("button", { class: "btn small-btn", onclick: () => { $("#modal-backdrop")?.click(); const first = (S.servers.get(sv.id)?.channels || []).find((c) => c.type !== "voice"); if (first) openChannel(first.key); } }, "Open")
            : h("button", { class: "btn brand small-btn", onclick: () => { send({ type: "server_join", code: sv.code }); $("#modal-backdrop")?.click(); } }, ic("plus"), "Join"),
          m.admin ? h("button", { class: "btn small-btn outline-danger", title: "Admins: take it off Discover", onclick: () => { send({ type: "discover_hide", serverId: sv.id, hidden: true }); setTimeout(() => send({ type: "discover", query: discoverQuery, tag: discoverTag }), 200); } }, "Hide") : null)))),
      m.list.length ? null : h("p", { class: "hint", text: discoverQuery || discoverTag ? "No hubs match that." : "No hubs are listed yet. Owners can list theirs in Hub Settings." }));
  }
  function discoverSettings(sv) {
    const d = sv.discover || { on: false, description: "", tags: [] };
    const on = h("input", { type: "checkbox", class: "switch", checked: d.on });
    const desc = h("textarea", { class: "input", rows: 2, maxlength: 200, placeholder: "What's your hub about? (shown in Discover)" });
    desc.value = d.description;
    const picked = new Set(d.tags);
    const tags = h("div", { class: "discover-tags" }, ...["gaming", "music", "art", "school", "tech", "anime", "memes", "sport", "chill", "friends", "study", "creative"].map((t) => {
      const b = h("button", { type: "button", class: "discover-tag" + (picked.has(t) ? " active" : ""), text: `#${t}`, onclick: () => {
        if (picked.has(t)) picked.delete(t); else if (picked.size < 3) picked.add(t); else return toast("pick up to 3 tags");
        b.classList.toggle("active", picked.has(t));
      } });
      return b;
    }));
    return h("div", { class: "field discover-settings" },
      h("label", { class: "toggle-row" }, h("div", {}, h("span", { class: "field-label", text: "List in Discover" }),
        h("p", { class: "hint", text: d.hidden ? "A TMC Chatz admin has taken this hub off Discover." : "Anyone on TMC Chatz can find your hub and join it with your main invite link." })), on),
      desc, h("span", { class: "hint", text: "Tags (up to 3)" }), tags,
      h("div", { class: "btn-row" }, h("button", { class: "btn small-btn brand", type: "button", onclick: () => send({ type: "discover_settings", serverId: sv.id, on: on.checked, description: desc.value, tags: [...picked] }) }, "Save Listing")));
  }

  // ---------- Shield: AutoMod ----------
  let automodFor = null;
  // ---------- forum channels ----------
  function isForumChannel(key) {
    return typeof key === "string" && key.startsWith("ch:") && serverOfChannel(key)?.channels.find((c) => c.key === key)?.type === "forum";
  }
  let forumTimer = 0;
  function refreshForum(channel) {
    clearTimeout(forumTimer);
    forumTimer = setTimeout(() => send({ type: "forum_posts", channel, sort: forumSort === "new" ? "new" : "active" }), 250);
  }
  function forumTagChips(t) {
    const ch = serverOfChannel(t.channel)?.channels.find((x) => x.key === t.channel);
    const tags = (t.tags || []).map((id) => ch?.tags?.find((x) => x.id === id)).filter(Boolean);
    if (!tags.length && !t.solved) return null;
    return h("div", { class: "fp-tags" }, t.solved ? h("span", { class: "fp-tag solved" }, ic("check"), "Solved") : null, ...tags.map((x) => h("span", { class: "fp-tag", text: x.name })));
  }
  function renderForum() {
    const c = S.channel, view = $("#forum-view");
    if (!isForumChannel(c)) return;
    const sv = serverOfChannel(c), ch = sv.channels.find((x) => x.key === c);
    const all = S.forum.get(c);
    const q = forumQuery.trim().toLowerCase();
    const posts = (all || []).filter((p) => (!forumTag || (forumTag === "solved" ? p.solved : p.tags.includes(forumTag))) && (!q || `${p.name} ${p.text}`.toLowerCase().includes(q)))
      .sort((a, b) => (forumSort === "new" ? b.created - a.created : b.lastTs - a.lastTs));
    const canPost = ch.canSend !== false && !(sv.timeouts?.[S.me.id] > Date.now()) && sv.acceptedRules !== false;
    const search = h("input", { class: "input fv-search", placeholder: "Search posts", value: forumQuery });
    search.addEventListener("input", () => { forumQuery = search.value; renderForumList(); });
    const sort = h("select", { class: "input fv-sort", "aria-label": "Sort posts" },
      h("option", { value: "active", text: "Recent activity", selected: forumSort !== "new" }), h("option", { value: "new", text: "Newest posts", selected: forumSort === "new" }));
    sort.onchange = () => { forumSort = sort.value; renderForum(); };
    const chip = (id, label) => h("button", { class: "fv-chip" + (forumTag === id ? " on" : ""), onclick: () => { forumTag = forumTag === id ? null : id; renderForum(); } }, label);
    const list = h("div", { class: "fv-list" });
    function renderForumList() {
      const qq = forumQuery.trim().toLowerCase();
      const shownPosts = posts.filter((p) => !qq || `${p.name} ${p.text}`.toLowerCase().includes(qq));
      if (!all) return fill(list, h("div", { class: "load-more", text: "loading…" }));
      if (!shownPosts.length) {
        return fill(list, h("div", { class: "fv-empty" }, h("div", { class: "fv-empty-ic" }, ic("message")),
          h("h3", { text: all.length ? "No posts match" : "No posts yet" }),
          h("p", { text: all.length ? "Try another tag or search." : canPost ? "Start the first one!" : "Posts will show up here." })));
      }
      fill(list, ...shownPosts.map((p) => {
        const u = userOf(p.authorId);
        return h("button", { class: "fv-post" + (isUnread(p.key) ? " unread" : ""), onclick: () => { S.threads.set(p.key, { ...S.threads.get(p.key), ...p }); openChannel(p.key); } },
          h("div", { class: "fv-post-main" },
            forumTagChips(p),
            h("div", { class: "fv-title", text: p.name }),
            h("div", { class: "fv-snippet" }, h("b", { text: `${nameOf(u)}: ` }), plainEmoji(p.text).replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|\W)_([^_]+)_(?=\W|$)/g, "$1$2").replace(/`([^`]+)`/g, "$1").slice(0, 160)),
            h("div", { class: "fv-meta" }, avatarEl(u, 18, null),
              h("span", {}, ic("message"), `${p.count}`), h("span", { text: `· ${sinceShort(p.lastTs)}` }))),
          p.image ? h("img", { class: "fv-thumb", src: p.image, alt: "", loading: "lazy" }) : null);
      }));
    }
    fill(view,
      h("div", { class: "fv-head" },
        h("div", { class: "fv-tools" }, search, sort,
          canPost ? h("button", { class: "btn brand", onclick: () => newForumPost(ch) }, ic("plus"), "New Post") : null),
        (ch.tags || []).length ? h("div", { class: "fv-chips" }, chip("solved", "✅ Solved"), ...ch.tags.map((t) => chip(t.id, t.name))) : null,
        ch.topic ? h("p", { class: "hint fv-topic", text: ch.topic }) : null),
      list);
    renderForumList();
  }
  function sinceShort(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
    return dateFmt.format(new Date(ts));
  }
  function tagToggles(ch, chosen) {
    const picked = new Set(chosen || []);
    const box = h("div", { class: "fv-chips" }, ...(ch.tags || []).map((t) => {
      const b = h("button", { type: "button", class: "fv-chip" + (picked.has(t.id) ? " on" : ""), text: t.name });
      b.onclick = () => { if (picked.has(t.id)) picked.delete(t.id); else if (picked.size < 5) picked.add(t.id); else return toast("up to 5 tags"); b.classList.toggle("on", picked.has(t.id)); };
      return b;
    }));
    return { el: box, value: () => [...picked] };
  }
  function newForumPost(ch) {
    const title = h("input", { class: "input", maxlength: 80, placeholder: "What's your post about?" });
    const body = h("textarea", { class: "input", rows: 6, maxlength: S.me.turbo ? 4000 : 2000, placeholder: "Add the details. You can use **bold**, _italics_ and links." });
    const tags = tagToggles(ch, []);
    modal(`New Post in #${ch.name}`, [field("Title", title), field("Message", body),
      (ch.tags || []).length ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Tags" }), tags.el) : null],
    [{ text: "Cancel" }, { text: "Post", cls: "brand", run: () => {
      if (!title.value.trim() || !body.value.trim()) { toast(!title.value.trim() ? "give your post a title" : "write something in your post"); return false; }
      send({ type: "forum_post", channel: ch.key, title: title.value, text: body.value, tags: tags.value() });
    } }], { wide: true });
    if (innerWidth > 760) title.focus();
  }
  function forumPostDialog(t) {
    const ch = serverOfChannel(t.channel)?.channels.find((x) => x.key === t.channel);
    const name = h("input", { class: "input", maxlength: 80, value: t.name });
    const solved = h("input", { type: "checkbox", class: "switch", checked: !!t.solved });
    const tags = tagToggles(ch || {}, t.tags);
    modal("Post Options", [field("Title", name),
      (ch?.tags || []).length ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Tags" }), tags.el) : null,
      h("label", { class: "toggle-row", style: { margin: "10px 0" } }, h("div", {}, h("div", { class: "section-label", text: "✅ Solved" }),
        h("p", { text: "Mark it answered, so people know it's sorted." })), solved)],
    [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "forum_post_update", id: t.id, name: name.value, tags: tags.value(), solved: solved.checked }) }]);
  }

  // ---------- TMC Totals: your year in chat ----------
  /** shown in December and January (for the year that just ended) */
  function wrappedYear(d = new Date()) {
    return d.getMonth() === 11 ? d.getFullYear() : d.getMonth() === 0 ? d.getFullYear() - 1 : null;
  }
  let wrappedWaiting = false;
  function openWrapped(year = wrappedYear() || new Date().getFullYear()) {
    wrappedWaiting = true;
    loading.show("wrapped", "Wrapping up your year…", { delay: 400 });
    send({ type: "wrapped", year, tz: new Date().getTimezoneOffset() });
    setTimeout(() => { if (wrappedWaiting) { wrappedWaiting = false; loading.hide("wrapped"); toast("couldn't load your TMC Totals right now, try again in a bit"); } }, 15000);
  }
  function showWrapped(year, w) {
    $("#wrapped")?.remove();
    const num = (n) => Number(n || 0).toLocaleString();
    const hourName = (hr) => new Date(2000, 0, 1, hr).toLocaleTimeString(window.TMC_LOCALE || [], { hour: "numeric" });
    const big = (t) => h("div", { class: "wr-big", text: t });
    const sub = (t) => h("p", { class: "wr-sub", text: t });
    const kicker = (t) => h("div", { class: "wr-kicker", text: t });
    const list = (rows) => h("ol", { class: "wr-list" }, ...rows.map(([lead, name, extra]) => h("li", {}, h("span", { class: "wr-lead" }, lead), h("span", { class: "wr-name" }, name), h("span", { class: "wr-n", text: extra }))));
    // simple single-series columns (one colour, labelled peak): hours of the day, months of the year
    const bars = (values, labels, peakText) => {
      const max = Math.max(1, ...values), peak = values.indexOf(Math.max(...values));
      return h("div", { class: "wr-bars viz-root", role: "img", "aria-label": peakText },
        ...values.map((v, i) => h("div", { class: "wr-col" + (i === peak && v ? " peak" : "") },
          i === peak && v ? h("span", { class: "wr-col-label", text: num(v) }) : null,
          h("i", { style: { height: `${Math.max(v ? 4 : 0, (v / max) * 100)}%` } }),
          h("span", { class: "wr-col-x", text: labels[i] || "" }))));
    };
    const slides = [];
    slides.push({ theme: "a", body: [kicker(`TMC Chatz · ${year}`), avatarEl(S.me, 96, null), h("h1", { class: "wr-title", text: `${nameOf(S.me)}, this was your ${year}` }), sub("Tap to see it. Your stats are only shown to you unless you share them.")] });
    if (!w.messages) {
      slides.push({ theme: "b", body: [kicker("So far…"), big("👀"), h("h2", { text: "Pretty quiet this year" }), sub("Send a few messages and come back: your TMC Totals fill up as you chat.")] });
    } else {
      slides.push({ theme: "b", body: [kicker("You sent"), big(num(w.messages)), h("h2", { text: `message${w.messages === 1 ? "" : "s"}` }),
        sub(`That's about ${num(w.words)} words, across ${num(w.chats)} chat${w.chats === 1 ? "" : "s"} on ${num(w.activeDays)} different day${w.activeDays === 1 ? "" : "s"}.${w.files ? ` Plus ${num(w.files)} file${w.files === 1 ? "" : "s"} and pictures.` : ""}`)] });
      if (w.topChats.length) slides.push({ theme: "c", body: [kicker("Where you hung out"), h("h2", { text: "Your top chats" }),
        list(w.topChats.map((c, i) => [`${i + 1}`, h("span", {}, `${c.icon === "#" ? "" : c.icon + " "}${c.name}`, c.sub ? h("small", { text: ` · ${c.sub}` }) : null), num(c.n)])),
        w.topServers[0] ? sub(`Your number one server: ${w.topServers[0].name} 🏆`) : null] });
      if (w.people.length) slides.push({ theme: "d", body: [kicker("Your people"), h("h2", { text: "Who you talked to most" }),
        h("div", { class: "wr-people" }, ...w.people.map((p, i) => { const u = userOf(p.userId); return h("div", { class: "wr-person" + (i === 0 ? " first" : "") }, avatarEl(u, i === 0 ? 84 : 60, null), h("b", { text: nameOf(u) }), h("small", { text: `${num(p.n)} messages` })); })),
        sub("(Messages between you both, in DMs.)")] });
      if (w.topEmoji.length) slides.push({ theme: "e", body: [kicker("In emoji"), h("div", { class: "wr-emoji-top", text: w.topEmoji[0].emoji }),
        h("h2", { text: `Your ${year} emoji` }), sub(`Used ${num(w.topEmoji[0].n)} times in messages and reactions.`),
        w.topEmoji.length > 1 ? h("div", { class: "wr-emoji-rest" }, ...w.topEmoji.slice(1).map((e) => h("span", { title: `${e.n}×` }, e.emoji, h("small", { text: num(e.n) })))) : null] });
      slides.push({ theme: "f", body: [kicker("When you chat"), h("h2", { text: `Busiest at ${hourName(w.busiestHour)}` }),
        bars(w.hourly, w.hourly.map((_, i) => (i % 6 === 0 ? hourName(i) : "")), `Messages by hour; busiest at ${hourName(w.busiestHour)}`),
        sub([w.streak > 1 ? `🔥 Longest streak: ${w.streak} days in a row.` : null,
          w.busiestDay ? `Biggest day: ${new Date(w.busiestDay.date + "T12:00:00").toLocaleDateString(window.TMC_LOCALE, { day: "numeric", month: "long" })}, with ${num(w.busiestDay.n)} messages.` : null].filter(Boolean).join(" "))] });
      const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(window.TMC_LOCALE, { month: "narrow" }));
      const topMonth = w.monthly.indexOf(Math.max(...w.monthly));
      slides.push({ theme: "c", body: [kicker("Your year"), h("h2", { text: `${new Date(2000, topMonth, 1).toLocaleDateString(window.TMC_LOCALE, { month: "long" })} was your month` }),
        bars(w.monthly, months, "Messages by month"),
        sub([w.friendsMade ? `🤝 ${num(w.friendsMade)} new friend${w.friendsMade === 1 ? "" : "s"}` : null, w.serversJoined ? `🏠 ${num(w.serversJoined)} hub${w.serversJoined === 1 ? "" : "s"} joined` : null,
          w.reactionsGot ? `⭐ ${num(w.reactionsGot)} reactions on your messages` : null].filter(Boolean).join(" · "))] });
      if (w.first) slides.push({ theme: "b", body: [kicker("Where it started"), h("h2", { text: "Your first message this year" }),
        h("blockquote", { class: "wr-quote" }, h("p", {}, ...formatText(w.first.text, { noEmbeds: true })), h("small", { text: `${w.first.where} · ${new Date(w.first.ts).toLocaleDateString(window.TMC_LOCALE, { day: "numeric", month: "long" })}` }))] });
    }
    slides.push({ theme: "g", body: [kicker(`Your ${year} title`), h("div", { class: "wr-persona", text: w.persona.emoji }), h("h1", { class: "wr-title", text: w.persona.name }), sub(w.persona.why)] });
    // the summary card, to share
    const summary = h("div", { class: "wr-summary" },
      h("div", { class: "wr-sum-head" }, avatarEl(S.me, 44, null), h("div", {}, h("b", { text: nameOf(S.me) }), h("small", { text: `TMC Totals ${year}` }))),
      h("div", { class: "wr-sum-grid" },
        ...[["Messages", num(w.messages)], ["Chats", num(w.chats)], ["Streak", `${w.streak || 0}d`], ["Top emoji", w.topEmoji[0]?.emoji || "—"]].map(([k, v]) => h("div", {}, h("b", { text: v }), h("small", { text: k })))),
      h("div", { class: "wr-sum-persona", text: `${w.persona.emoji} ${w.persona.name}` }));
    slides.push({ theme: "a", body: [kicker("That's a wrap 🎉"), summary,
      h("div", { class: "wr-actions" },
        w.messages ? h("button", { class: "btn brand wr-share", onclick: (e) => { e.stopPropagation(); send({ type: "wrapped_share", year, tz: new Date().getTimezoneOffset() }); } }, "Share to #globals") : null,
        h("button", { class: "btn", onclick: (e) => { e.stopPropagation(); close(); } }, "Done"))] });

    let i = 0, timer = 0;
    const bar = h("div", { class: "wr-progress" }, ...slides.map(() => h("span", {}, h("i"))));
    const stage = h("div", { class: "wr-stage" });
    const root = h("div", { id: "wrapped", class: "wrapped", role: "dialog", "aria-label": `TMC Totals ${year}` }, bar,
      h("button", { class: "wr-close", "aria-label": "Close", onclick: (e) => { e.stopPropagation(); close(); } }, ic("x")), stage);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function show(n) {
      i = Math.max(0, Math.min(slides.length - 1, n));
      const sl = slides[i];
      root.dataset.theme = sl.theme;
      fill(stage, h("div", { class: "wr-slide" + (reduce ? "" : " enter") }, ...sl.body.filter(Boolean)));
      [...bar.children].forEach((b, k) => { b.className = k < i ? "done" : k === i ? "now" : ""; });
      clearTimeout(timer);
      if (i < slides.length - 1 && !reduce) timer = setTimeout(() => show(i + 1), 7000);
    }
    function close() { clearTimeout(timer); root.remove(); document.removeEventListener("keydown", onKey); }
    function onKey(e) {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight" || e.key === " ") show(i + 1);
      else if (e.key === "ArrowLeft") show(i - 1);
    }
    stage.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      const r = stage.getBoundingClientRect();
      show(e.clientX - r.left < r.width * 0.3 ? i - 1 : i + 1);
    });
    document.addEventListener("keydown", onKey);
    document.body.append(root);
    show(0);
  }

  // =====================================================================
  // Tunes: a music player that keeps playing while you chat.
  //  - your own files (kept on this device, in IndexedDB)
  //  - links: audio files / streams, YouTube, Spotify (Spotify's own player)
  //  - Spotify: connect your account to see what's playing and control it
  // =====================================================================
  const tunesDB = (() => {
    let dbp = null;
    const open = () => (dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open("tmc-tunes", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("tracks", { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction("tracks", mode);
        const req = fn(t.objectStore("tracks"));
        t.oncomplete = () => res(req?.result);
        t.onerror = () => rej(t.error);
      });
    };
    return {
      all: () => tx("readonly", (st) => st.getAll()).catch(() => []),
      put: (v) => tx("readwrite", (st) => st.put(v)),
      del: (id) => tx("readwrite", (st) => st.delete(id)).catch(() => {}),
    };
  })();
  const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm|weba)$/i;
  const T = {
    tracks: [], loaded: false, current: null, playing: false, mode: null, tab: "library",
    shuffle: localStorage.getItem("tmc-tunes-shuffle") === "on", repeat: localStorage.getItem("tmc-tunes-repeat") || "off",
    objectUrl: null, embed: null, sp: null, spTimer: 0, spSearch: [], spError: "",
    along: null, // listening along with: { hostId, ended }
    listeners: [], // who's listening along with you
    ytTime: 0,
  };
  const tunesAudio = new Audio();
  tunesAudio.preload = "metadata";
  tunesAudio.volume = Math.min(1, Math.max(0, Number(localStorage.getItem("tmc-tunes-volume") ?? 0.8)));
  const shareListening = () => localStorage.getItem("tmc-tunes-status") !== "off";
  const tunesUid = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const fmtTime = (s) => (Number.isFinite(s) && s >= 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

  async function loadTunes() {
    if (T.loaded) return;
    T.tracks = (await tunesDB.all()).sort((a, b) => (a.order ?? a.added) - (b.order ?? b.added));
    T.loaded = true;
  }
  function spotifyLink(url) {
    const m = String(url).match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/);
    return m ? { type: m[1], id: m[2] } : null;
  }
  async function addTuneFiles(files) {
    const list = [...files].filter((f) => /^audio\//.test(f.type) || AUDIO_EXT.test(f.name));
    if (!list.length) return toast("those aren't music files (try MP3, M4A, OGG, WAV or FLAC)");
    let added = 0;
    for (const f of list) {
      const t = { id: tunesUid(), kind: "file", title: f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || "Untitled", source: "On this device", blob: f, size: f.size, type: f.type || "audio/mpeg", added: Date.now() };
      try { await tunesDB.put(t); T.tracks.push(t); added++; }
      catch { toast("there's no more room on this device for music"); break; }
    }
    if (added) toast(`added ${added} track${added === 1 ? "" : "s"} 🎵`);
    renderTunes();
  }
  async function addTuneLink(raw) {
    const url = String(raw || "").trim();
    if (!/^https:\/\/\S+$/i.test(url)) return toast("paste a link that starts with https://");
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { return toast("that isn't a link"); }
    // only real YouTube / Spotify addresses (an MP3 at …/live/… isn't a YouTube live stream)
    const yt = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(host) ? youtubeId(url) : null;
    const sp = /(^|\.)spotify\.com$/i.test(host) ? spotifyLink(url) : null;
    const name = decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    const t = yt ? { kind: "youtube", ytId: yt, title: "YouTube video", source: "YouTube" }
      : sp ? { kind: "spotify", sp, title: `Spotify ${sp.type}`, source: "Spotify" }
      : { kind: "url", title: name || host, source: host };
    Object.assign(t, { id: tunesUid(), url, added: Date.now() });
    await tunesDB.put(t);
    T.tracks.push(t);
    toast("added to your Tunes 🎵");
    playTune(t);
  }
  async function removeTune(t) {
    if (T.current?.id === t.id) stopTunes();
    T.tracks = T.tracks.filter((x) => x.id !== t.id);
    await tunesDB.del(t.id);
    renderTunes();
  }

  // ---------- playing ----------
  function setListening(on) {
    if (!shareListening() || !S.me) return;
    const manual = S.me.activity && !S.me.activity.auto && S.me.activity.type !== "listening";
    if (manual) return; // don't replace a status you set yourself
    if (on && T.current) send({ type: "set_activity", activity: { type: "listening", name: T.current.title.slice(0, 60), details: T.current.source === "On this device" ? "on TMC Tunes" : T.current.source, auto: true, along: alongable() }, auto: true });
    else send({ type: "set_activity", activity: null, auto: true });
  }
  function tunesChanged() {
    renderTunesMini();
    if (S.channel === "tunes") renderTunes();
    // phone / keyboard media keys, and the lock screen where the browser supports it
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = T.current ? new MediaMetadata({ title: T.current.title, artist: T.current.artist || T.current.source || "TMC Tunes", album: "TMC Tunes",
          artwork: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] }) : null;
        navigator.mediaSession.playbackState = T.current ? (T.playing ? "playing" : "paused") : "none";
      } catch { /* not supported */ }
    }
    safe(() => window.TMCApp?.musicState?.(!!(T.current && T.playing), T.current ? T.current.title : ""));
    shareTunes();
  }
  function stopEmbed() {
    T.embed = null;
    $$(".tunes-embed iframe").forEach((f) => f.remove());
  }
  function playTune(t) {
    if (!t) return;
    if (T.along && !t.alongOf) leaveAlong(true);
    tunesAudio.pause();
    stopEmbed();
    if (T.objectUrl) { URL.revokeObjectURL(T.objectUrl); T.objectUrl = null; }
    T.current = t;
    if (t.kind === "file" || t.kind === "url") {
      T.mode = "audio";
      if (t.kind === "file") T.objectUrl = URL.createObjectURL(t.blob);
      tunesAudio.src = t.kind === "file" ? T.objectUrl : t.url;
      tunesAudio.play().then(() => { T.playing = true; setListening(true); tunesChanged(); })
        .catch((e) => { T.playing = false; tunesChanged(); if (e?.name !== "AbortError") toast(t.kind === "url" ? "that link can't be played here (it needs to be a direct link to an audio file or stream)" : "that file can't be played on this device"); });
    } else {
      // YouTube and Spotify play in their own player, shown in Tunes
      T.mode = t.kind;
      T.embed = t.kind === "youtube"
        ? `https://www.youtube-nocookie.com/embed/${t.ytId}?autoplay=1&enablejsapi=1&playsinline=1&origin=${encodeURIComponent(location.origin)}${t.startAt ? `&start=${Math.floor(t.startAt)}` : ""}`
        : `https://open.spotify.com/embed/${t.sp.type}/${t.sp.id}?utm_source=tmc`;
      T.playing = true;
      setListening(true);
      if (S.channel !== "tunes") openChannel("tunes");
    }
    tunesChanged();
  }
  function toggleTunes() {
    if (T.along) leaveAlong(true);
    if (!T.current) return T.tracks.length ? playTune(T.shuffle ? T.tracks[Math.floor(Math.random() * T.tracks.length)] : T.tracks[0]) : openChannel("tunes");
    if (T.mode === "youtube") return tunesYt(T.playing ? "pauseVideo" : "playVideo");
    if (T.mode !== "audio") return openChannel("tunes"); // Spotify's player has its own buttons
    if (tunesAudio.paused) tunesAudio.play().catch(() => {}); else tunesAudio.pause();
  }
  function stepTunes(dir) {
    if (T.along) { if (T.along.ended) return; leaveAlong(true); }
    if (!T.tracks.length) return;
    if (dir < 0 && T.mode === "audio" && tunesAudio.currentTime > 3) { tunesAudio.currentTime = 0; return; }
    const i = T.tracks.findIndex((x) => x.id === T.current?.id);
    let j = T.shuffle && T.tracks.length > 1 ? (() => { let r; do r = Math.floor(Math.random() * T.tracks.length); while (r === i); return r; })() : i + dir;
    if (j >= T.tracks.length) { if (T.repeat === "all") j = 0; else return stopTunes(); }
    if (j < 0) j = T.tracks.length - 1;
    playTune(T.tracks[j]);
  }
  function stopTunes() {
    if (T.along) leaveAlong(true);
    tunesAudio.pause();
    tunesAudio.removeAttribute("src");
    stopEmbed();
    if (T.objectUrl) { URL.revokeObjectURL(T.objectUrl); T.objectUrl = null; }
    T.current = null;
    T.playing = false;
    T.mode = null;
    setListening(false);
    tunesChanged();
  }
  tunesAudio.addEventListener("play", () => { T.playing = true; setListening(true); tunesChanged(); });
  tunesAudio.addEventListener("pause", () => { T.playing = false; tunesChanged(); });
  tunesAudio.addEventListener("ended", () => T.along ? (T.along.ended = true) : (T.repeat === "one" ? (tunesAudio.currentTime = 0, tunesAudio.play().catch(() => {})) : stepTunes(1)));
  tunesAudio.addEventListener("timeupdate", () => {
    const bar = $("#tunes-seek");
    if (bar && !bar.matches(":active")) { bar.max = tunesAudio.duration || 0; bar.value = tunesAudio.currentTime; }
    const a = $("#tunes-time-a"), z = $("#tunes-time-z");
    if (a) a.textContent = fmtTime(tunesAudio.currentTime);
    if (z) z.textContent = fmtTime(tunesAudio.duration);
    const mini = $("#tunes-mini .tm-progress i");
    if (mini) mini.style.width = `${tunesAudio.duration ? (tunesAudio.currentTime / tunesAudio.duration) * 100 : 0}%`;
  });
  // YouTube's player tells us when a video ends (so the next track starts)
  function tunesYt(func, args = []) {
    const f = $(".tunes-embed iframe[data-kind=youtube]");
    f?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "https://www.youtube-nocookie.com");
  }
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://www.youtube-nocookie.com" || T.mode !== "youtube") return;
    let d;
    try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    const st = d?.info?.playerState;
    if (typeof d?.info?.currentTime === "number") T.ytTime = d.info.currentTime;
    if (d?.info?.videoData?.title && T.current?.kind === "youtube" && T.current.title === "YouTube video") {
      T.current.title = d.info.videoData.title.slice(0, 120);
      if (d.info.videoData.author) T.current.artist = d.info.videoData.author;
      tunesDB.put(T.current).catch(() => {});
      setListening(true);
      tunesChanged();
    }
    if (st === 0) T.along ? (T.along.ended = true) : T.repeat === "one" ? tunesYt("playVideo") : stepTunes(1);
    else if (st === 1 && !T.playing) { T.playing = true; tunesChanged(); }
    else if (st === 2 && T.playing) { T.playing = false; tunesChanged(); }
  });
  if ("mediaSession" in navigator) {
    for (const [action, fn] of [["play", () => toggleTunes()], ["pause", () => toggleTunes()], ["nexttrack", () => stepTunes(1)], ["previoustrack", () => stepTunes(-1)], ["stop", () => stopTunes()]]) {
      try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* not supported */ }
    }
  }
  // the apps' own controls (Windows tray menu)
  window.addEventListener("tmc-music", (e) => {
    const cmd = e.detail;
    if (cmd === "toggle") toggleTunes(); else if (cmd === "next") stepTunes(1); else if (cmd === "prev") stepTunes(-1); else if (cmd === "stop") stopTunes();
  });

  // ---------- Spotify: connect your account (PKCE: no secret needed), then see and control what's playing ----------
  const spStore = () => { try { return JSON.parse(localStorage.getItem("tmc-spotify") || "null"); } catch { return null; } };
  const spSave = (v) => (v ? localStorage.setItem("tmc-spotify", JSON.stringify(v)) : localStorage.removeItem("tmc-spotify"));
  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function spotifyConnect() {
    if (!S.spotifyClientId) return toast("Spotify isn't set up on this TMC Chatz yet: ask the admin");
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const state = `tmc-spotify-${b64url(crypto.getRandomValues(new Uint8Array(9)))}`;
    localStorage.setItem("tmc-spotify-pkce", JSON.stringify({ verifier, state }));
    const q = new URLSearchParams({ client_id: S.spotifyClientId, response_type: "code", redirect_uri: `${location.origin}/`, code_challenge_method: "S256", code_challenge: challenge, state,
      scope: "user-read-playback-state user-modify-playback-state user-read-currently-playing" });
    location.href = `https://accounts.spotify.com/authorize?${q}`;
  }
  async function spotifyToken(body) {
    const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: S.spotifyClientId, ...body }) });
    if (!r.ok) throw new Error("Spotify said no");
    const t = await r.json();
    const old = spStore();
    spSave({ access: t.access_token, refresh: t.refresh_token || old?.refresh, expires: Date.now() + (t.expires_in - 60) * 1000 });
  }
  /** back from Spotify's sign-in page: finish connecting */
  async function spotifyCallback() {
    const q = new URLSearchParams(location.search);
    const pk = (() => { try { return JSON.parse(localStorage.getItem("tmc-spotify-pkce") || "null"); } catch { return null; } })();
    if (!q.get("state")?.startsWith("tmc-spotify")) return false;
    history.replaceState(null, "", `${location.pathname}#tunes`);
    localStorage.removeItem("tmc-spotify-pkce");
    if (q.get("error") || !pk || pk.state !== q.get("state")) { setTimeout(() => toast("Spotify wasn't connected"), 1200); return true; }
    try {
      await spotifyToken({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: `${location.origin}/`, code_verifier: pk.verifier });
      T.tab = "spotify";
      setTimeout(() => toast("Spotify connected 🎧"), 1200);
    } catch { setTimeout(() => toast("Spotify wasn't connected, try again"), 1200); }
    return true;
  }
  async function spApi(path, opts = {}) {
    let a = spStore();
    if (!a) return null;
    if (Date.now() > a.expires) {
      try { await spotifyToken({ grant_type: "refresh_token", refresh_token: a.refresh }); a = spStore(); }
      catch { spSave(null); T.sp = null; renderTunes(); return null; }
    }
    const r = await fetch(`https://api.spotify.com/v1${path}`, { ...opts, headers: { authorization: `Bearer ${a.access}`, ...(opts.body ? { "content-type": "application/json" } : {}) } });
    if (r.status === 401) { spSave({ ...a, expires: 0 }); return null; }
    if (r.status === 403) {
      const why = await r.text().catch(() => "");
      if (/not be registered|not registered|developer dashboard|user management/i.test(why)) {
        // Spotify only lets a personal app connect the accounts its owner listed (5 people)
        spSave(null);
        T.sp = null;
        T.spSearch = [];
        T.spNotListed = true;
      } else T.spError = "Controlling Spotify from here needs Spotify Premium. You can still see what's playing.";
      renderTunes();
      return null;
    }
    if (r.status === 404) { T.spError = "Open Spotify on one of your devices first, then try again."; renderTunes(); return null; }
    T.spError = "";
    return r.status === 204 || !r.headers.get("content-type")?.includes("json") ? {} : r.json();
  }
  async function spotifyPoll() {
    clearTimeout(T.spTimer);
    if (!spStore() || S.channel !== "tunes" || document.hidden) return;
    const st = await spApi("/me/player?additional_types=episode").catch(() => null);
    T.sp = st && st.item ? st : st ? { idle: true } : T.sp;
    if (T.tab === "spotify") renderTunes();
    // "Listening to … on Spotify" while Tunes is open
    if (st?.is_playing && st.item && shareListening() && !(T.current && T.playing) && !(S.me?.activity && !S.me.activity.auto && S.me.activity.type !== "listening")) {
      send({ type: "set_activity", activity: { type: "listening", name: st.item.name.slice(0, 60), details: `${(st.item.artists || []).map((x) => x.name).join(", ")} · Spotify`.slice(0, 100), auto: true }, auto: true });
    }
    T.spTimer = setTimeout(spotifyPoll, 5000);
  }
  const spDo = async (path, method = "POST", body) => { await spApi(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }); setTimeout(spotifyPoll, 400); };

  // ---------- the Tunes page ----------
  function openTunes() {
    if (isMobile() && !openingQuietly) setMobileView("chat");
    S.channel = "tunes";
    S.lastIn.set("home", "tunes");
    S.editing = null;
    history.replaceState(null, "", "#tunes");
    for (const sel of ["#messages", ".composer-wrap", "#friends-view", "#forum-view", "#home-view", "#call-stage"]) $(sel)?.classList.add("hidden");
    $(".chat-main").classList.remove("with-call");
    $("#tunes-view").classList.remove("hidden");
    $("#sidebar").classList.remove("open");
    updateScrim();
    renderChannels();
    renderMembers();
    loadTunes().then(renderTunes);
    spotifyPoll();
  }
  const tBtn = (icon, label, onclick, extra = "") => h("button", { class: `tn-btn ${extra}`, title: label, "aria-label": label, onclick }, ic(icon));
  function tunesArt(t, size = "big") {
    return h("div", { class: `tn-art ${size} k-${t?.kind || "none"}` }, ic(t?.kind === "youtube" ? "play" : t?.kind === "url" ? "link" : "music"));
  }
  // ---------- Listen Along ----------
  // you: what you play from a link (not files on your device, not Spotify) can be followed by friends
  const alongable = () => !!(T.current && !T.along && (T.current.kind === "url" || T.current.kind === "youtube") && shareListening());
  const tunesPos = () => (T.mode === "youtube" ? T.ytTime : tunesAudio.currentTime) || 0;
  let lastShare = "", shareTimer = 0;
  function shareTunes() {
    if (!S.me || !S.live) return;
    const t = T.current;
    const state = alongable() ? { kind: t.kind, url: t.url, ytId: t.ytId, title: t.title, artist: t.artist || t.source, playing: T.playing, pos: tunesPos() } : null;
    // tell the server when something changes (where it's up to is sent every 15 seconds while playing)
    const key = JSON.stringify(state && { ...state, pos: 0 });
    if (key === lastShare && state) return;
    if (!state && lastShare === "null") return;
    lastShare = key;
    send({ type: "tunes_share", state });
  }
  setInterval(() => {
    if (alongable()) { lastShare = ""; shareTunes(); }
  }, 15000);
  tunesAudio.addEventListener("seeked", () => { if (alongable()) { lastShare = ""; shareTunes(); } });
  function onAlongListeners(m) {
    T.listeners = m.listeners || [];
    renderTunesMini();
    if (S.channel === "tunes") renderTunes();
  }
  // them: follow what a friend is playing
  function joinAlong(hostId) {
    send({ type: "along_join", hostId });
    T.along = { hostId, ended: false, pending: true };
    toast(`🎧 ${L("joining")} ${nameOf(userOf(hostId))}…`);
  }
  function leaveAlong(quiet) {
    if (!T.along) return;
    T.along = null;
    send({ type: "along_leave" });
    if (!quiet) { tunesAudio.pause(); stopEmbed(); T.current = null; T.playing = false; T.mode = null; setListening(false); toast(L("stopped listening along")); }
    tunesChanged();
    if (S.channel === "tunes") renderTunes();
  }
  function onAlongState(m) {
    if (!T.along || T.along.hostId !== m.hostId) return;
    const host = nameOf(userOf(m.hostId));
    const st = m.state;
    if (!st) {
      // they stopped (or went offline)
      T.along = null;
      tunesAudio.pause(); stopEmbed();
      T.current = null; T.playing = false; T.mode = null;
      setListening(false);
      tunesChanged();
      return toast(`${host} ${L("stopped playing")}`);
    }
    const firstTime = T.along.pending;
    T.along.pending = false;
    // where they are now (their position when they last told the server, plus the time since)
    const skew = m.now - Date.now();
    const pos = st.pos + (st.playing ? Math.max(0, (Date.now() + skew - m.at) / 1000) : 0);
    const same = T.current?.alongOf === m.hostId && (st.kind === "youtube" ? T.current.ytId === st.ytId : T.current.url === st.url);
    if (!same) {
      T.along.ended = false;
      playTune({ id: `along:${m.hostId}`, alongOf: m.hostId, kind: st.kind, url: st.url, ytId: st.ytId, title: st.title, artist: st.artist,
        source: `${L("with")} ${host}`, startAt: pos });
      if (st.kind === "url") {
        const seekTo = () => { if (Math.abs(tunesAudio.currentTime - pos) > 1.5) tunesAudio.currentTime = pos; if (!st.playing) tunesAudio.pause(); };
        tunesAudio.readyState >= 1 ? seekTo() : tunesAudio.addEventListener("loadedmetadata", seekTo, { once: true });
      }
      if (firstTime) toast(`🎧 ${L("Listening along with")} ${host}`);
      return;
    }
    if (st.kind === "url") {
      if (Math.abs(tunesAudio.currentTime - pos) > 2.5 && tunesAudio.readyState >= 1) tunesAudio.currentTime = pos;
      if (st.playing && tunesAudio.paused) tunesAudio.play().catch(() => {});
      if (!st.playing && !tunesAudio.paused) tunesAudio.pause();
    } else {
      if (Math.abs(T.ytTime - pos) > 3) tunesYt("seekTo", [pos, true]);
      tunesYt(st.playing ? "playVideo" : "pauseVideo");
    }
  }
  /** the bar under "Now playing": listening along with someone, or who's listening with you */
  function alongBar() {
    if (T.along && T.current?.alongOf) {
      const u = userOf(T.along.hostId);
      return h("div", { class: "tn-along" }, avatarEl(u, 22), h("span", {}, `🎧 ${L("Listening along with")} `, h("b", { text: nameOf(u) })),
        h("button", { class: "btn small-btn", onclick: () => leaveAlong(false) }, L("Leave")));
    }
    if (T.listeners.length && alongable()) {
      const people = T.listeners.map((id) => userOf(id));
      return h("div", { class: "tn-along" }, h("span", { class: "tn-along-faces" }, ...people.slice(0, 4).map((u) => avatarEl(u, 22))),
        h("span", { text: `${people.length === 1 ? nameOf(people[0]) + " " + L("is listening along") : `${people.length} ${L("people are listening along")}`}` }));
    }
    return null;
  }

  function renderTunes() {
    const view = $("#tunes-view");
    if (!view || S.channel !== "tunes") return;
    const t = T.current;
    const pickFiles = () => {
      $("#file-pick")?.remove();
      const inp = h("input", { type: "file", id: "file-pick", class: "hidden", multiple: true, accept: "audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,.webm" });
      document.body.append(inp);
      inp.addEventListener("change", () => { addTuneFiles(inp.files); inp.remove(); });
      inp.click();
    };
    const linkIn = h("input", { class: "input", placeholder: "Paste a link: an MP3 or stream, YouTube or Spotify", "aria-label": "Music link" });
    linkIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { addTuneLink(linkIn.value); linkIn.value = ""; } });
    // now playing
    const embedBox = T.embed ? h("div", { class: `tunes-embed k-${T.mode}` }) : null;
    if (embedBox) {
      const f = h("iframe", { src: T.embed, title: t?.title || "Player", allow: "autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture", loading: "eager", "data-kind": T.mode });
      if (T.mode === "youtube") f.addEventListener("load", () => f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1 }), "https://www.youtube-nocookie.com"));
      embedBox.append(f);
    }
    const seek = h("input", { type: "range", id: "tunes-seek", class: "tn-seek", min: 0, max: tunesAudio.duration || 0, step: "0.1", value: tunesAudio.currentTime || 0, "aria-label": "Position" });
    seek.addEventListener("input", () => { tunesAudio.currentTime = Number(seek.value); });
    const vol = h("input", { type: "range", class: "tn-vol", min: 0, max: 1, step: "0.01", value: tunesAudio.volume, "aria-label": "Volume" });
    vol.addEventListener("input", () => { tunesAudio.volume = Number(vol.value); localStorage.setItem("tmc-tunes-volume", vol.value); });
    const hero = h("section", { class: "tn-hero" + (t ? "" : " empty") },
      embedBox || tunesArt(t),
      h("div", { class: "tn-now" },
        h("div", { class: "tn-kicker", text: t ? (T.playing ? "Now playing" : "Paused") : "Nothing playing" }),
        h("h2", { class: "tn-title", text: t ? t.title : L("Pick something to play") }),
        h("div", { class: "tn-sub", text: t ? (t.artist ? `${t.artist} · ${t.source}` : t.source) : L("Add music from your device, paste a link, or connect Spotify") }),
        T.mode === "audio" || !t ? h("div", { class: "tn-seek-row" }, h("span", { id: "tunes-time-a", text: fmtTime(tunesAudio.currentTime) }), seek, h("span", { id: "tunes-time-z", text: fmtTime(tunesAudio.duration) })) : null,
        h("div", { class: "tn-controls" },
          tBtn("shuffle", T.shuffle ? "Shuffle: on" : "Shuffle: off", () => { T.shuffle = !T.shuffle; localStorage.setItem("tmc-tunes-shuffle", T.shuffle ? "on" : "off"); renderTunes(); }, T.shuffle ? "on" : ""),
          tBtn("skip-back", "Previous", () => stepTunes(-1)),
          h("button", { class: "tn-play", "aria-label": T.playing ? "Pause" : "Play", onclick: toggleTunes }, ic(T.playing ? "pause" : "play")),
          tBtn("skip-forward", "Next", () => stepTunes(1)),
          h("button", { class: `tn-btn tn-repeat ${T.repeat !== "off" ? "on" : ""}`, title: `Repeat: ${T.repeat === "one" ? "this track" : T.repeat === "all" ? "everything" : "off"}`, "aria-label": "Repeat",
            onclick: () => { T.repeat = T.repeat === "off" ? "all" : T.repeat === "all" ? "one" : "off"; localStorage.setItem("tmc-tunes-repeat", T.repeat); renderTunes(); } },
            ic("repeat"), T.repeat === "one" ? h("small", { text: "1" }) : null),
          t ? tBtn("x", "Stop", stopTunes) : null),
        T.mode === "audio" ? h("label", { class: "tn-vol-row" }, ic("volume"), vol) : null,
        alongBar()));
    const tabs = h("div", { class: "segmented tn-tabs", role: "tablist" },
      ...[["library", "Library"], ["spotify", "Spotify"]].map(([id, label]) => h("button", { role: "tab", class: T.tab === id ? "active" : "", "aria-selected": String(T.tab === id), onclick: () => { T.tab = id; renderTunes(); if (id === "spotify") spotifyPoll(); } }, label)));
    let body;
    if (T.tab === "library") {
      body = h("section", { class: "tn-lib" },
        h("div", { class: "tn-add" },
          h("button", { class: "btn brand", onclick: pickFiles }, ic("plus"), "Add music from this device"),
          h("div", { class: "tn-link" }, linkIn, h("button", { class: "btn", onclick: () => { addTuneLink(linkIn.value); linkIn.value = ""; } }, ic("play"), "Play link"))),
        T.tracks.length
          ? h("ol", { class: "tn-list" }, ...T.tracks.map((x) => h("li", { class: "tn-row" + (x.id === t?.id ? " current" : "") },
            h("button", { class: "tn-row-main", onclick: () => playTune(x), "aria-label": `Play ${x.title}` },
              tunesArt(x, "small"),
              h("span", { class: "tn-row-text" }, h("b", { text: x.title }), h("small", { text: x.kind === "file" ? `On this device · ${fmtSize(x.size || 0)}` : x.source }))),
            x.id === t?.id && T.playing ? h("span", { class: "tn-eq", "aria-hidden": "true" }, h("i"), h("i"), h("i")) : null,
            tBtn("trash", `Remove ${x.title}`, () => removeTune(x), "tn-remove"))))
          : h("div", { class: "tn-empty" }, ic("music"), h("b", { text: "Your Tunes are empty" }),
            h("span", { text: "Add music files from this device (they stay here, even offline), or paste a link to an MP3, a radio stream, a YouTube video or a Spotify song." })),
        h("label", { class: "toggle-row tn-share" },
          h("div", {}, h("div", { class: "section-label", text: "Show what I'm listening to" }), h("p", { text: "Your status says \"Listening to …\" while something plays (not if you've set your own status)." })),
          Object.assign(h("input", { type: "checkbox", class: "switch", checked: shareListening() }), { onchange: (e) => { localStorage.setItem("tmc-tunes-status", e.target.checked ? "on" : "off"); if (!e.target.checked) setListening(false); else if (T.playing) setListening(true); } })));
    } else {
      body = spotifyPanel();
    }
    fill(view,
      h("div", { class: "hv-head" }, h("div", {}, h("div", { class: "hv-date", text: "TMC Tunes" }), h("h1", { text: "Tunes" })),
        h("p", { class: "hint tn-intro", text: "Keeps playing while you chat. Media keys work too." })),
      hero, tabs, body);
  }
  function spotifyPanel() {
    const a = spStore();
    if (T.spNotListed && !a) {
      return h("section", { class: "tn-spotify" },
        h("div", { class: "tn-sp-card" }, h("div", { class: "tn-sp-logo", "aria-hidden": "true" }, ic("music")),
          h("div", {}, h("b", { text: "Your Spotify account can't connect here" }),
            h("p", { text: "Spotify only lets this TMC Chatz connect 5 accounts, and yours isn't one of them. Ask the admin if you'd like to be added. You can still paste Spotify links in Library to play them in Spotify's own player." }),
            h("div", { class: "btn-row" },
              h("button", { class: "btn", onclick: () => { T.tab = "library"; renderTunes(); } }, "Go to Library"),
              h("button", { class: "btn link", onclick: () => { T.spNotListed = false; spotifyConnect(); } }, "Try again")))));
    }
    if (!S.spotifyClientId || !a) {
      return h("section", { class: "tn-spotify" },
        h("div", { class: "tn-sp-card" }, h("div", { class: "tn-sp-logo", "aria-hidden": "true" }, ic("music")),
          h("div", {}, h("b", { text: "Connect Spotify" }),
            h("p", { text: S.spotifyClientId
              ? "See what's playing on your Spotify and control it from here: play, pause, skip and search for songs. Controlling it needs Spotify Premium; seeing what's playing works on any account."
              : "Connecting a Spotify account isn't set up on this TMC Chatz yet (the admin adds a Spotify app ID). You can still paste Spotify links in Library to play them in Spotify's own player." }),
            S.spotifyClientId ? h("button", { class: "btn brand", onclick: spotifyConnect }, "Connect Spotify") : null)));
    }
    const st = T.sp;
    const item = st?.item;
    const art = item?.album?.images?.[1]?.url || item?.album?.images?.[0]?.url || item?.images?.[0]?.url;
    const q = h("input", { class: "input", placeholder: "Search Spotify for a song", "aria-label": "Search Spotify" });
    const search = async () => {
      if (!q.value.trim()) return;
      const r = await spApi(`/search?type=track&limit=8&q=${encodeURIComponent(q.value.trim())}`);
      T.spSearch = r?.tracks?.items || [];
      renderTunes();
    };
    q.addEventListener("keydown", (e) => e.key === "Enter" && search());
    return h("section", { class: "tn-spotify" },
      T.spError ? h("div", { class: "info-box" }, ic("info"), h("p", { text: T.spError })) : null,
      h("div", { class: "tn-sp-now" },
        art ? h("img", { class: "tn-sp-art", src: art, alt: "" }) : h("div", { class: "tn-art big k-spotify" }, ic("music")),
        h("div", { class: "tn-now" },
          h("div", { class: "tn-kicker", text: item ? (st.is_playing ? `Playing on ${st.device?.name || "Spotify"}` : "Paused on Spotify") : "Nothing playing on Spotify" }),
          h("h2", { class: "tn-title", text: item ? item.name : "Play something in Spotify" }),
          h("div", { class: "tn-sub", text: item ? (item.artists || []).map((x) => x.name).join(", ") || item.show?.name || "" : "Open Spotify on your phone, computer or speaker and it shows here" }),
          item ? h("div", { class: "tn-sp-bar" }, h("i", { style: { width: `${Math.min(100, ((st.progress_ms || 0) / (item.duration_ms || 1)) * 100)}%` } })) : null,
          h("div", { class: "tn-controls" },
            tBtn("skip-back", "Previous", () => spDo("/me/player/previous")),
            h("button", { class: "tn-play", "aria-label": st?.is_playing ? "Pause" : "Play", onclick: () => spDo(st?.is_playing ? "/me/player/pause" : "/me/player/play", "PUT") }, ic(st?.is_playing ? "pause" : "play")),
            tBtn("skip-forward", "Next", () => spDo("/me/player/next")),
            item?.external_urls?.spotify ? h("a", { class: "btn small-btn", href: item.external_urls.spotify, target: "_blank", rel: "noopener noreferrer" }, "Open in Spotify") : null))),
      h("div", { class: "tn-link" }, q, h("button", { class: "btn", onclick: search }, ic("search"), "Search")),
      T.spSearch.length ? h("ol", { class: "tn-list" }, ...T.spSearch.map((x) => h("li", { class: "tn-row" },
        h("button", { class: "tn-row-main", onclick: () => spDo("/me/player/play", "PUT", { uris: [x.uri] }), "aria-label": `Play ${x.name} on Spotify` },
          x.album?.images?.length ? h("img", { class: "tn-art small", src: x.album.images[x.album.images.length - 1].url, alt: "" }) : tunesArt(null, "small"),
          h("span", { class: "tn-row-text" }, h("b", { text: x.name }), h("small", { text: (x.artists || []).map((y) => y.name).join(", ") }))),
        h("a", { class: "tn-btn", href: x.external_urls?.spotify, target: "_blank", rel: "noopener noreferrer", title: "Open in Spotify", "aria-label": `Open ${x.name} in Spotify` }, ic("link"))))) : null,
      h("button", { class: "btn link tn-disconnect", onclick: () => { spSave(null); T.sp = null; T.spSearch = []; renderTunes(); toast("Spotify disconnected"); } }, "Disconnect Spotify"));
  }
  // ---------- the mini player (bottom of the sidebar; above the tabs on phones) ----------
  const tunesMini = h("div", { id: "tunes-mini", class: "tunes-mini hidden" });
  $("#voice-panel")?.before(tunesMini);
  function renderTunesMini() {
    const t = T.current;
    tunesMini.classList.toggle("hidden", !t);
    if (!t) return;
    fill(tunesMini,
      h("div", { class: "tm-progress", "aria-hidden": "true" }, h("i")),
      h("button", { class: "tm-open", onclick: () => openChannel("tunes"), "aria-label": `Open Tunes: ${t.title}` },
        tunesArt(t, "small"), h("span", { class: "tm-text" }, h("b", { text: t.title }), h("small", { text: T.along ? `🎧 ${t.source}` : T.listeners.length && alongable() ? `🎧 ${T.listeners.length} ${L("listening along")}` : T.playing ? (t.artist || t.source) : "Paused" }))),
      h("button", { class: "tn-btn", "aria-label": T.playing ? "Pause" : "Play", onclick: toggleTunes }, ic(T.playing ? "pause" : "play")),
      h("button", { class: "tn-btn", "aria-label": "Next", onclick: () => stepTunes(1) }, ic("skip-forward")));
  }

  // ---------- Server Boosts ----------
  function boostDialog(sv) {
    sv = S.servers.get(sv.id) || sv;
    const b = sv.boost || { count: 0, level: 0, levels: [0, 2, 5, 10], allPerks: [], boosters: [], mine: 0 };
    const next = b.levels[b.level + 1];
    const prevAt = b.levels[b.level];
    const pct = next ? Math.min(100, ((b.count - prevAt) / (next - prevAt)) * 100) : 100;
    const left = Math.max(0, (S.me.boostSlots || 0) - (S.me.boostsUsed || 0));
    const mb = (n) => `${Math.round(n / 1048576)} MB`;
    const perkList = (p, i) => [
      `${p.emoji} emoji, ${p.stickers} stickers, ${p.sounds} sounds`,
      p.animatedIcon ? "Animated hub icon" : null,
      p.upload ? `${mb(p.upload)} uploads for everyone` : null,
      p.vanity ? "Custom invite link" : null,
    ].filter(Boolean);
    const levelCard = (i) => h("div", { class: "bl-card" + (b.level >= i ? " got" : "") },
      h("div", { class: "bl-head" }, h("b", { text: `Level ${i}` }), h("span", { class: "hint", text: `${b.levels[i]} boosts` }), b.level >= i ? h("span", { class: "bl-tick" }, ic("check")) : null),
      h("ul", {}, ...perkList(b.allPerks[i] || {}, i).map((x) => h("li", { text: x }))));
    const vanity = owns(sv) && b.perks?.vanity ? h("input", { class: "input", maxlength: 24, value: sv.invite }) : null;
    const boosters = b.boosters.map(userOf).filter(Boolean);
    const buttons = [];
    if (b.mine) buttons.push({ text: "Remove My Boost", cls: "outline-danger", run: () => send({ type: "unboost", serverId: sv.id }) });
    buttons.push(!S.me.turbo
      ? { text: "Get TMC Turbo", cls: "turbo", run: () => openSettings("turbo") }
      : left ? { text: `Boost This Hub (${left} left)`, cls: "brand", run: () => send({ type: "boost", serverId: sv.id }) }
      : { text: "Close", cls: "brand" });
    modal(`🚀 Boost ${sv.name}`, [
      h("div", { class: "boost-hero" },
        h("div", { class: "bh-level", text: b.level ? `Level ${b.level}` : "No level yet" }),
        h("div", { class: "bh-count", text: `${b.count} boost${b.count === 1 ? "" : "s"}` }),
        h("div", { class: "bh-bar" }, h("i", { style: { width: `${pct}%` } })),
        h("p", { class: "hint", text: next ? `${next - b.count} more for Level ${b.level + 1}` : "Max level reached. Thank you, boosters! 💜" })),
      h("p", { class: "hint", text: S.me.turbo ? `TMC Turbo gives you ${S.me.boostSlots} boosts to give to any hubs you're in. You have ${left} left.` : "Boosts come with TMC Turbo: every subscriber gets 2 to give to hubs they love." }),
      h("div", { class: "bl-grid" }, levelCard(1), levelCard(2), levelCard(3)),
      boosters.length ? h("div", { class: "field" }, h("span", { class: "field-label", text: `Boosters — ${boosters.length}` }),
        h("div", { class: "booster-list" }, ...boosters.map((u) => h("span", { class: "booster" }, avatarEl(u, 22, null), nameOf(u))))) : null,
      vanity ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Custom Invite Link" }),
        h("div", { class: "btn-row" }, h("span", { class: "hint", text: `${location.host}/#invite/` }), vanity,
          h("button", { class: "btn", text: "Save", onclick: () => send({ type: "vanity", serverId: sv.id, code: vanity.value }) }))) : null,
    ], [{ text: "Cancel" }, ...buttons], { wide: true });
  }

  function birthdaysDialog(sv) {
    const cfg = sv.birthdays || { on: false, channel: null };
    const texts = sv.channels.filter((c) => c.type === "text");
    const on = h("input", { type: "checkbox", class: "switch", checked: !!cfg.on });
    const pick = h("select", { class: "input" }, ...texts.map((c) => h("option", { value: c.key, text: `#${c.name}`, selected: c.key === cfg.channel })));
    const today = sv.members.map(userOf).filter((u) => u && isBirthdayToday(u));
    modal("🎂 Birthdays", [
      h("p", { class: "hint", text: "Every morning (9:00 UTC) TMC Chatz wishes members happy birthday in the channel you pick. Members add their birthday (day and month only) in Settings → Profiles." }),
      h("label", { class: "toggle-row", style: { margin: "10px 0" } }, h("div", {}, h("div", { class: "section-label", text: "Birthday wishes" })), on),
      field("Channel", pick),
      h("p", { class: "hint", text: today.length ? `🎉 Birthdays today: ${today.map(nameOf).join(", ")}` : "No birthdays today." }),
    ], [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "birthday_settings", serverId: sv.id, on: on.checked, channel: pick.value }) }]);
  }
  function automodDialog(sv) {
    automodFor = sv.id;
    send({ type: "automod_get", serverId: sv.id });
    modal(`${sv.name}: AutoMod`, [
      h("div", { class: "bots-hero shield-hero" }, h("div", { class: "bots-hero-ic" }, ic("shield")),
        h("div", {}, h("b", { text: "Keep chat clean automatically" }),
          h("p", { text: "AutoMod stops messages that break your rules before anyone sees them, and tells the sender why. The owner and mods are never blocked." }))),
      h("div", { id: "automod-box" }, h("p", { class: "hint", text: "loading…" })),
    ], [{ text: "Cancel", run: () => { automodFor = null; } }, { text: "Save", cls: "brand", run: () => { saveAutomod(sv); return false; } }], { wide: true });
  }
  function renderAutomod(m) {
    const box = $("#automod-box");
    const sv = S.servers.get(m.serverId);
    if (!box || automodFor !== m.serverId || !sv) return;
    const am = m.automod;
    const num = (key, val, min, max) => h("input", { class: "input am-num", type: "number", min, max, value: val, dataset: { key } });
    const sw = (key, on) => h("input", { type: "checkbox", class: "switch", checked: on, dataset: { key } });
    const rule = (key, icon, title, desc, on, extra) => h("div", { class: "am-rule" + (on ? " on" : "") },
      h("div", { class: "am-ic" }, ic(icon)),
      h("div", { class: "am-text" }, h("b", { text: title }), h("p", { text: desc }), extra ? h("div", { class: "am-extra" }, ...extra) : null),
      Object.assign(sw(`${key}.on`, on), { onchange: (e) => e.target.closest(".am-rule").classList.toggle("on", e.target.checked) }));
    const linkMode = h("select", { class: "input", dataset: { key: "links.mode" } },
      h("option", { value: "invites", text: "Only invites to other hubs", selected: am.links.mode === "invites" }),
      h("option", { value: "all", text: "All links", selected: am.links.mode === "all" }));
    const allow = h("input", { class: "input", placeholder: "allowed sites, e.g. youtube.com, tenor.com", value: am.links.allow.join(", "), dataset: { key: "links.allow" } });
    const textChannels = (sv.channels || []).filter((c) => (c.type || "text") === "text");
    const logCh = h("select", { class: "input", dataset: { key: "logChannel" } }, h("option", { value: "", text: "Don't post (audit log only)" }),
      ...textChannels.map((c) => h("option", { value: c.key, text: `#${c.name}`, selected: am.logChannel === c.key })));
    const timeout = h("select", { class: "input", dataset: { key: "timeout" } },
      ...[[0, "Just block the message"], [1, "…and time out for 1 min"], [5, "…and time out for 5 min"], [10, "…and time out for 10 min"], [60, "…and time out for 1 hour"], [1440, "…and time out for 1 day"]]
        .map(([v, t]) => h("option", { value: v, text: t, selected: am.timeout === v })));
    const exempt = h("div", { class: "am-roles" }, ...(sv.roles || []).map((r) => h("label", { class: "am-role" },
      h("input", { type: "checkbox", value: r.id, checked: am.exemptRoles.includes(r.id), dataset: { key: "exempt" } }), h("span", { text: `@${r.name}`, style: r.color ? { color: r.color } : {} }))));
    fill(box,
      rule("spam", "zap", "Spam", "Too many messages too quickly, or the same message over and over.", am.spam.on,
        [h("span", { text: "More than" }), num("spam.count", am.spam.count, 3, 20), h("span", { text: "messages in" }), num("spam.seconds", am.spam.seconds, 3, 60), h("span", { text: "seconds, or the same message" }), num("spam.dupes", am.spam.dupes, 2, 10), h("span", { text: "times" })]),
      rule("mentions", "at", "Mass mentions", "Messages that @mention lots of people at once.", am.mentions.on,
        [h("span", { text: "More than" }), num("mentions.max", am.mentions.max, 2, 50), h("span", { text: "different @mentions" })]),
      rule("links", "link", "Links", "Stop invites to other hubs, or every link (with a list of allowed sites).", am.links.on, [linkMode, allow]),
      rule("caps", "type", "ALL CAPS", "Messages that are mostly capital letters.", am.caps.on,
        [num("caps.percent", am.caps.percent, 50, 100), h("span", { text: "% capitals, in messages with at least" }), num("caps.min", am.caps.min, 5, 100), h("span", { text: "letters" })]),
      rule("newMembers", "clock", "New member wait", "Brand-new members (and brand-new accounts) wait before they can post. Stops raids.", am.newMembers.on,
        [h("span", { text: "Wait" }), num("newMembers.minutes", am.newMembers.minutes, 1, 10080), h("span", { text: "minutes" })]),
      h("h3", { text: "When AutoMod blocks something" }),
      field("Action", timeout), field("Post a note in", logCh),
      sv.roles?.length ? h("div", { class: "field" }, h("span", { class: "field-label", text: "Roles AutoMod ignores" }), exempt) : null);
  }
  function saveAutomod(sv) {
    const box = $("#automod-box");
    if (!box) return;
    const am = { spam: {}, mentions: {}, links: {}, caps: {}, newMembers: {}, exemptRoles: [] };
    for (const el of box.querySelectorAll("[data-key]")) {
      const key = el.dataset.key;
      if (key === "exempt") { if (el.checked) am.exemptRoles.push(el.value); continue; }
      const val = el.type === "checkbox" ? el.checked : key === "links.allow" ? el.value.split(/[\s,]+/).filter(Boolean) : el.type === "number" || key === "timeout" ? Number(el.value) : el.value || null;
      const [a, b] = key.split(".");
      if (b) am[a][b] = val; else am[a] = val;
    }
    send({ type: "automod_save", serverId: sv.id, automod: am });
    busyUntil("Saving AutoMod…", (m) => m.type === "automod" && m.serverId === sv.id);
  }

  // ---------- Shield: invites ----------
  let invitesFor = null;
  const INVITE_EXPIRY = [[1800, "30 minutes"], [3600, "1 hour"], [21600, "6 hours"], [43200, "12 hours"], [86400, "1 day"], [604800, "7 days"], [0, "Never"]];
  const INVITE_USES = [[0, "No limit"], [1, "1 use"], [5, "5 uses"], [10, "10 uses"], [25, "25 uses"], [50, "50 uses"], [100, "100 uses"]];
  function invitesDialog(sv) {
    invitesFor = sv.id;
    send({ type: "invites", serverId: sv.id });
    const expiry = h("select", { class: "input" }, ...INVITE_EXPIRY.map(([v, t]) => h("option", { value: v, text: t, selected: v === 86400 })));
    const uses = h("select", { class: "input" }, ...INVITE_USES.map(([v, t]) => h("option", { value: v, text: t })));
    const label = h("input", { class: "input", maxlength: 40, placeholder: "label (optional), e.g. School friends" });
    modal(`${sv.name}: Invites`, [
      h("div", { class: "invite-maker" },
        field("Expires after", expiry), field("Max uses", uses), field("Label", label),
        h("button", { class: "btn brand", onclick: () => send({ type: "invite_create", serverId: sv.id, expiresIn: Number(expiry.value), maxUses: Number(uses.value), label: label.value }) }, ic("plus"), "Make Invite")),
      h("div", { id: "invite-list", class: "hook-list" }, h("p", { class: "hint", text: "loading…" })),
    ], [{ text: "Done", cls: "brand", run: () => { invitesFor = null; } }], { wide: true });
  }
  function renderInvites(m) {
    const box = $("#invite-list");
    if (!box || invitesFor !== m.serverId) return;
    const left = (t) => { const ms = t - Date.now(); return ms <= 0 ? "expired" : ms < 3600e3 ? `${Math.ceil(ms / 60e3)} min left` : ms < 86400e3 ? `${Math.round(ms / 3600e3)} h left` : `${Math.round(ms / 86400e3)} days left`; };
    fill(box, ...m.list.map((inv) => {
      const link = `${location.origin}/#invite/${inv.code}`;
      const who = inv.joins.map((j) => nameOf(userOf(j.userId)));
      return h("div", { class: "invite-row" + (inv.expired ? " expired" : "") },
        h("div", { class: "invite-main" },
          h("div", { class: "invite-title" }, h("b", { text: inv.main ? "Main invite link" : inv.label || inv.code }), inv.main ? h("span", { class: "ok-pill", text: "never expires" }) : null, inv.expired ? h("span", { class: "bot-err-mini", text: "used up or expired" }) : null),
          h("code", { class: "invite-code", text: link }),
          h("div", { class: "hint", text: [
            `${inv.uses}${inv.maxUses ? ` / ${inv.maxUses}` : ""} joined`,
            inv.main ? null : inv.expiresAt ? left(inv.expiresAt) : "never expires",
            inv.createdBy ? `made by ${nameOf(userOf(inv.createdBy))}` : null,
          ].filter(Boolean).join(" · ") }),
          who.length ? h("div", { class: "invite-who", text: `Joined with it: ${who.slice(0, 12).join(", ")}${who.length > 12 ? ` and ${who.length - 12} more` : ""}` }) : null),
        h("div", { class: "btn-row" },
          h("button", { class: "btn small-btn", onclick: () => copyText(link).then(() => toast("invite link copied 🔗")) }, ic("copy"), "Copy"),
          inv.main ? null : h("button", { class: "btn small-btn outline-danger", onclick: () => send({ type: "invite_delete", code: inv.code }) }, ic("trash"))));
    }));
  }

  // ---------- bots: TMC Script in Server Settings, plus the Bot API ----------
  S.bots = new Map(); // serverId -> list
  S.botSecrets = new Map(); // bot id -> {token, signingSecret}, only right after making them
  let botsOpenFor = null, botEditing = null, botOpenWhenListed = null, botDirty = false;
  const botOf = (serverId, id) => (S.bots.get(serverId) || []).find((b) => b.id === id);

  function botsDialog(sv) {
    botsOpenFor = sv.id;
    botEditing = null;
    send({ type: "bots", serverId: sv.id });
    modal(`${sv.name}: Bots`, [
      h("div", { class: "bots-hero" },
        h("div", { class: "bots-hero-ic" }, ic("bot")),
        h("div", {}, h("b", { text: "Give your hub a bot" }),
          h("p", { text: "Bots answer commands like !roll, welcome new members, hand out roles, keep chat tidy and count things. Write them in TMC Script (the Insert button writes the common parts for you), or connect a program in any language with the Bot API." }))),
      h("div", { class: "btn-row" },
        h("button", { class: "btn brand", onclick: () => send({ type: "bot_create", serverId: sv.id, name: "Helper Bot", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }, ic("plus"), "New Bot"),
        h("button", { class: "btn", onclick: () => botDocs() }, ic("book"), "Docs")),
      h("div", { id: "bot-list", class: "hook-list" }, h("p", { class: "hint", text: "loading…" })),
    ], [{ text: "Done", cls: "brand", run: () => { botsOpenFor = null; } }], { wide: true });
  }
  function botsChanged(serverId) {
    const sv = S.servers.get(serverId);
    if (!sv) return;
    if (botOpenWhenListed && botOf(serverId, botOpenWhenListed)) {
      const id = botOpenWhenListed;
      botOpenWhenListed = null;
      return botEditor(sv, id);
    }
    if (botEditing) {
      const b = botOf(serverId, botEditing);
      if (!b) { botEditing = null; return botsDialog(sv); }
      $("#bot-error")?.replaceWith(botErrorEl(b));
      const pic = $(".bot-pic");
      if (pic && b.avatar && !pic.querySelector(`img[src="${b.avatar}"]`)) fill(pic, h("img", { src: b.avatar, alt: "" }), h("span", { class: "bot-pic-edit" }, ic("pencil")));
      renderBotDev();
      return;
    }
    const box = $("#bot-list");
    if (!box || botsOpenFor !== serverId) return;
    const list = S.bots.get(serverId) || [];
    fill(box, ...list.map((b) => h("button", { class: "bot-row", onclick: () => botEditor(sv, b.id) },
      b.avatar ? h("img", { class: "bot-av" + (b.enabled ? "" : " off"), src: b.avatar, alt: "" }) : h("div", { class: "bot-av" + (b.enabled ? "" : " off") }, ic("bot")),
      h("div", { class: "bot-row-text" },
        h("b", {}, b.name, " ", h("span", { class: "bot-tag", text: "BOT" })),
        h("span", { class: "hint", text: `${b.enabled ? "On" : "Off"} · commands start with ${b.prefix}${b.eventsUrl ? " · sends events to your program" : ""}` }),
        b.lastError ? h("span", { class: "bot-err-mini", text: `⚠ ${b.lastError}` }) : null),
      ic("chevron-right"))),
      list.length ? null : h("p", { class: "hint", text: "No bots yet. Press New Bot to make one." }));
  }

  // the GUI: fill in a form, and it writes the code for you
  const q = (t) => `"${String(t ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
  const cmdName = (t) => String(t || "").trim().replace(/^[!/]/, "").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "hello";
  const BOT_BLOCKS = [
    { id: "command", icon: "terminal", label: "Command", desc: "Answer when someone types a command",
      fields: [["name", "Command", "hello"], ["reply", "Reply with", "Hi {user.name}! 👋"]],
      code: (f) => `on command ${q(cmdName(f.name))} {\n  reply ${q(f.reply)}\n}` },
    { id: "autoreply", icon: "message", label: "Auto-reply", desc: "Reply when a message has a word in it",
      fields: [["word", "When a message contains", "good morning"], ["reply", "Reply with", "Good morning {user.name}! ☀️"]],
      code: (f) => `on message contains ${q(f.word)} {\n  reply ${q(f.reply)}\n}` },
    { id: "welcome", icon: "user-plus", label: "Welcome", desc: "Greet people when they join",
      fields: [["channel", "In channel", "#general", "channel"], ["text", "Message", "Welcome to {server.name}, {user.mention}! 🎉"]],
      code: (f) => `on join {\n  send #${String(f.channel || "general").replace(/^#/, "")} ${q(f.text)}\n}` },
    { id: "autorole", icon: "shield", label: "Auto role", desc: "Give everyone a role when they join",
      fields: [["role", "Role", "", "role"]],
      code: (f) => `on join {\n  give role ${q(f.role || "Member")}\n}` },
    { id: "rolecmd", icon: "tag", label: "Role command", desc: "Let people pick up a role with a command",
      fields: [["name", "Command", "notify"], ["role", "Role", "", "role"]],
      code: (f) => `on command ${q(cmdName(f.name))} {\n  if user.has.${String(f.role || "Member").toLowerCase().replace(/[^a-z0-9_]/g, "_")} {\n    take role ${q(f.role || "Member")}\n    reply "Took away the ${String(f.role || "Member").replace(/"/g, "")} role"\n  } else {\n    give role ${q(f.role || "Member")}\n    reply "You've got the ${String(f.role || "Member").replace(/"/g, "")} role now ✅"\n  }\n}` },
    { id: "filter", icon: "flag", label: "Word guard", desc: "Delete messages with a word, and warn them",
      fields: [["word", "Word", "spoiler"], ["warn", "Warning", "{user.mention} please don't post that here 🙏"], ["minutes", "Time out for (minutes, 0 = no)", "0"]],
      code: (f) => `on message contains ${q(f.word)} {\n  if not user.isStaff {\n    delete\n    reply ${q(f.warn)}${Number(f.minutes) > 0 ? `\n    timeout ${Math.round(Number(f.minutes))} minutes` : ""}\n  }\n}` },
    { id: "timeoutcmd", icon: "clock", label: "Timeout command", desc: "Owners and mods type !timeout @name 10 to time someone out",
      fields: [["name", "Command", "timeout"], ["minutes", "Minutes if they don't say (like !timeout @name)", "10"]],
      code: (f) => `// !${cmdName(f.name)} @name 10   (only the owner and mods can use it)\non command ${q(cmdName(f.name))} {\n  set mins = number(arg2)\n  if mins < 1 { set mins = ${Math.max(1, Math.round(Number(f.minutes) || 10))} }\n  timeout mention mins minutes\n  reply "⏳ {mention.name} is timed out for {mins} min"\n}` },
    { id: "react", icon: "smile", label: "Auto-react", desc: "React with an emoji to a word",
      fields: [["word", "When a message contains", "pizza"], ["emoji", "React with", "🍕"]],
      code: (f) => `on message contains ${q(f.word)} {\n  react ${q(f.emoji)}\n}` },
    { id: "dice", icon: "gamepad", label: "Dice", desc: "A dice command: !roll or !roll 20",
      fields: [["name", "Command", "roll"]],
      code: (f) => `on command ${q(cmdName(f.name))} {\n  set sides = number(arg1)\n  if sides < 2 { set sides = 6 }\n  reply "🎲 {user.name} rolled " + random(1, sides) + " (d" + sides + ")"\n}` },
    { id: "eightball", icon: "sparkles", label: "Magic 8-ball", desc: "A random answer from a list",
      fields: [["name", "Command", "8ball"], ["answers", "Answers (one per line)", "Yes!\nNo way\nMaybe 🤔\nAsk again later", "lines"]],
      code: (f) => `on command ${q(cmdName(f.name))} {\n  reply "🎱 " + pick(${String(f.answers || "Yes\nNo").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20).map(q).join(", ")})\n}` },
    { id: "rolebuttons", icon: "tag", label: "Role buttons", desc: "A card with buttons people press to get roles",
      fields: [["name", "Command that posts it", "roles"], ["title", "Card title", "Pick your roles"], ["r1", "Button 1 gives role", "", "role"], ["r2", "Button 2 gives role (optional)", "", "role?"]],
      code: (f) => {
        const roles = [f.r1, f.r2].filter(Boolean);
        return `// Posts a card with role buttons\non command ${q(cmdName(f.name))} {\n  reply card ${q(f.title)} "Press a button to get (or remove) a role." buttons ${roles.map(q).join(", ")}\n}\n` +
          roles.map((r) => `on button ${q(r)} {\n  if user.has.${String(r).toLowerCase().replace(/[^a-z0-9_]/g, "_")} {\n    take role ${q(r)}\n    tell "Removed the ${String(r).replace(/"/g, "")} role"\n  } else {\n    give role ${q(r)}\n    tell "You've got the ${String(r).replace(/"/g, "")} role ✅"\n  }\n}`).join("\n");
      } },
    { id: "reactionroles", icon: "smile", label: "Reaction roles", desc: "React to the bot's message to get a role",
      fields: [["name", "Command that posts it", "reactroles"], ["emoji", "Emoji", "🎮"], ["role", "Gives role", "", "role"]],
      code: (f) => `// Posts the reaction-role message\non command ${q(cmdName(f.name))} {\n  reply card "Reaction roles" "React ${String(f.emoji).replace(/"/g, "")} to this message to get the ${String(f.role || "Member").replace(/"/g, "")} role. Remove your reaction to give it back."\n}\non reaction ${q(f.emoji)} {\n  give role ${q(f.role || "Member")}\n}\non unreaction ${q(f.emoji)} {\n  take role ${q(f.role || "Member")}\n}` },
    { id: "daily", icon: "clock", label: "Every day", desc: "Post something at the same time every day",
      fields: [["channel", "In channel", "#general", "channel"], ["time", "At (24-hour time)", "09:00"], ["text", "Message", "Good morning everyone ☀️"]],
      code: (f) => `on every day at ${/^\d{1,2}:\d{2}$/.test(String(f.time).trim()) ? String(f.time).trim() : "9:00"} {\n  send #${String(f.channel || "general").replace(/^#/, "")} ${q(f.text)}\n}` },
    { id: "card", icon: "book", label: "Info card", desc: "A command that shows a neat card (rules, links, FAQ)",
      fields: [["name", "Command", "rules"], ["title", "Title", "Hub rules"], ["body", "Text (one line each)", "1. Be kind\n2. No spam\n3. Have fun", "lines"], ["color", "Colour", "#6f7cff"]],
      code: (f) => `// Shows the ${String(f.title || "info").replace(/"/g, "")} card\non command ${q(cmdName(f.name))} {\n  reply card ${q(f.title)} ${q(f.body)} color ${q(f.color || "#6f7cff")}\n}` },
    { id: "counter", icon: "plus", label: "Counter", desc: "Count something, remembered forever",
      fields: [["name", "Command", "cookie"], ["thing", "Thing being counted", "cookies"]],
      code: (f) => { const k = cmdName(f.name).replace(/-/g, "_"); return `on command ${q(cmdName(f.name))} {\n  save ${k}_count = saved.${k}_count + 1\n  reply "{user.name} added one! That's {saved.${k}_count} ${String(f.thing || "").replace(/"/g, "")} so far 🍪"\n}`; } },
  ];

  // functions for the "Maths / Words / Checks / Time" insert menus (and the docs): [what to insert, what it does, example result]
  const BOT_FUNCS = {
    Maths: [
      ["random(1, 6)", "a random whole number from 1 to 6", "4"], ["pick(\"a\", \"b\", \"c\")", "one of these at random", "b"],
      ["number(arg1)", "turn text into a number (0 if it isn't one)", "5"], ["round(x, 2)", "round, to 2 decimal places (leave out for whole)", "3.33"],
      ["floor(x)", "round down", "2"], ["ceil(x)", "round up", "3"], ["abs(x)", "without the minus sign", "4"], ["sqrt(x)", "square root", "4"],
      ["power(2, 10)", "2 to the power of 10", "1024"], ["min(a, b)", "the smallest", "1"], ["max(a, b)", "the biggest", "9"],
      ["sum(1, 2, 3)", "add them all up", "6"], ["average(2, 4)", "the average", "3"],
    ],
    Words: [
      ["lower(x)", "small letters", "hello"], ["upper(x)", "CAPITALS", "HELLO"], ["capitalize(x)", "Capital Letter On Each Word", "Hello World"],
      ["length(x)", "how many characters", "5"], ["words(x)", "how many words", "3"], ["word(message, 2)", "the 2nd word", "hello"],
      ["left(x, 3)", "the first 3 characters", "hel"], ["right(x, 3)", "the last 3 characters", "llo"], ["trim(x)", "without spaces at the ends", "hi"],
      ["replace(x, \"a\", \"b\")", "swap every a for b", "bbc"], ["reverse(x)", "backwards", "olleh"], ["repeat(\"ha\", 3)", "say it 3 times", "hahaha"],
      ["count(x, \"a\")", "how many times \"a\" appears", "3"],
    ],
    Checks: [
      ["x == 5", "equals (= and is work too)", "true"], ["x != 5", "doesn't equal (or: is not)", "false"], ["x > 5", "bigger than (also < >= <=)", "true"],
      ["message contains \"hi\"", "has this text in it", "true"], ["message not contains \"hi\"", "doesn't have it", "false"],
      ["arg1 starts with \"a\"", "starts with", "true"], ["arg1 ends with \"z\"", "ends with", "false"],
      ["isnumber(arg1)", "is it a number?", "true"], ["isempty(arg1)", "is it blank?", "false"], ["between(x, 1, 10)", "from 1 to 10?", "true"],
      ["a and b", "both are true", "true"], ["a or b", "at least one is true", "true"], ["not a", "the opposite", "false"],
    ],
    Time: [
      ["{hub.created}", "the day this hub was made", "10 December 2026"], ["{hub.age}", "how many days old the hub is", "42"],
      ["time()", "the time now, like 09:30 (bot's time zone)", "09:30"], ["date()", "today, like 2026-12-10", "2026-12-10"],
      ["day()", "the day of the week", "Thursday"], ["hour()", "the hour, 0 to 23", "9"],
    ],
  };
  const BOT_FUNC_ICON = { Maths: "plus", Words: "type", Checks: "check", Time: "clock" };
  function botFuncMenu(group, anchor, code) {
    showMenu(anchor, BOT_FUNCS[group].map(([snip, what, ex]) => ({
      icon: BOT_FUNC_ICON[group],
      text: `${snip}  ·  ${what}${ex ? ` → ${ex}` : ""}`,
      run: () => { code.focus(); insertAtCursor(code, snip); code.dispatchEvent(new Event("input")); },
    })));
  }

  function botEditor(sv, id) {
    const b = botOf(sv.id, id);
    if (!b) return;
    botEditing = id;
    botDirty = false;
    const name = h("input", { class: "input", maxlength: 32, value: b.name });
    const prefix = h("input", { class: "input bot-prefix", maxlength: 3, value: b.prefix, title: "What commands start with" });
    const on = h("input", { type: "checkbox", class: "switch", checked: b.enabled });
    const zones = (() => { try { return Intl.supportedValuesOf("timeZone"); } catch { return ["UTC", "Europe/London", "America/New_York"]; } })();
    const tz = h("select", { class: "input", title: "Used by \"every day at 9:00\"" }, ...[...new Set(["UTC", b.timezone, ...zones])].map((z) => h("option", { value: z, text: z.replace(/_/g, " "), selected: z === b.timezone })));
    const pic = h("button", { class: "bot-pic", title: "Change the bot's picture", onclick: () => {
      $("#file-pick")?.remove();
      const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: IMAGE_ACCEPT() });
      document.body.append(inp);
      inp.addEventListener("change", async () => {
        const file = inp.files[0];
        inp.remove();
        if (!file) return;
        try {
          const blob = file.type === "image/gif" ? file : await cropImage(file, "icon");
          if (blob) { await api(`/api/bots/${id}/avatar`, { method: "POST", raw: blob }); toast("bot picture updated 🖼️"); }
        } catch (e) { toast(e.message); }
      });
      inp.click();
    } }, b.avatar ? h("img", { src: b.avatar, alt: "" }) : ic("bot"), h("span", { class: "bot-pic-edit" }, ic("pencil")));
    const code = h("textarea", { class: "bot-code", spellcheck: false, autocapitalize: "off", autocomplete: "off", wrap: "off" });
    code.value = b.script;
    const gutter = h("div", { class: "bot-gutter" });
    const paintGutter = () => {
      const n = code.value.split("\n").length;
      if (gutter.childElementCount !== n) fill(gutter, ...Array.from({ length: n }, (_, i) => h("div", { text: i + 1 })));
      gutter.scrollTop = code.scrollTop;
    };
    code.addEventListener("input", () => { paintGutter(); botDirty = true; botSetStatus("", "Not saved yet"); clearTimeout(code._chk); code._chk = setTimeout(() => send({ type: "bot_check", id, script: code.value }), 500); });
    code.addEventListener("scroll", () => { gutter.scrollTop = code.scrollTop; });
    code.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); insertAtCursor(code, "  "); }
      if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
    });
    paintGutter();
    const insertPanel = h("div", { class: "bot-insert hidden" });
    const openBlock = (blk) => {
      const vals = {};
      const roles = sv.roles || [];
      const textChannels = (sv.channels || []).filter((c) => (c.type || "text") === "text");
      const inputs = blk.fields.map(([key, label, def, kind]) => {
        let el;
        if (kind === "role?") {
          el = h("select", { class: "input" }, h("option", { value: "", text: "(none)" }), ...roles.map((r) => h("option", { value: r.name, text: `@${r.name}` })));
        } else if (kind === "role") {
          el = roles.length ? h("select", { class: "input" }, ...roles.map((r) => h("option", { value: r.name, text: `@${r.name}` }))) : h("input", { class: "input", placeholder: "Member (make roles in Hub Settings)" });
        } else if (kind === "channel") {
          el = h("select", { class: "input" }, ...textChannels.map((c) => h("option", { value: c.name, text: `#${c.name}` })));
        } else if (kind === "lines") {
          el = h("textarea", { class: "input", rows: 4 }); el.value = def;
        } else el = h("input", { class: "input", value: def });
        vals[key] = el;
        return field(label, el);
      });
      fill(insertPanel,
        h("div", { class: "bot-insert-head" }, ic(blk.icon), h("b", { text: blk.label }), h("span", { class: "hint", text: blk.desc }),
          h("button", { class: "icon-btn", title: "Close", onclick: () => insertPanel.classList.add("hidden") }, ic("x"))),
        h("div", { class: "bot-insert-fields" }, ...inputs),
        h("div", { class: "btn-row" }, h("button", { class: "btn brand small-btn", onclick: () => {
          const f = Object.fromEntries(Object.entries(vals).map(([k, el]) => [k, el.value]));
          const snippet = blk.code(f);
          const before = code.value.slice(0, code.selectionStart);
          insertAtCursor(code, `${before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : ""}${snippet}\n`);
          code.dispatchEvent(new Event("input"));
          insertPanel.classList.add("hidden");
          code.focus();
          toast(`added: ${blk.label} ✨`);
        } }, ic("plus"), "Insert into script")));
      insertPanel.classList.remove("hidden");
    };
    const palette = h("div", { class: "bot-palette" }, ...BOT_BLOCKS.map((blk) => h("button", { class: "bot-chip", title: blk.desc, onclick: () => openBlock(blk) }, ic(blk.icon), blk.label)));
    const funcs = h("div", { class: "bot-palette" }, ...Object.keys(BOT_FUNCS).map((g) => h("button", { class: "bot-chip fn", title: `Insert a ${g.toLowerCase()} function where your cursor is`,
      onclick: (e) => { e.stopPropagation(); botFuncMenu(g, e.currentTarget, code); } },
      ic(BOT_FUNC_ICON[g]), g, ic("chevron-down"))));
    const testText = h("input", { class: "input", placeholder: `try a message, like ${b.prefix}hello`, value: `${b.prefix}hello` });
    const testJoin = h("button", { class: "btn small-btn", onclick: () => send({ type: "bot_test", id, script: code.value, prefix: prefix.value, event: "join" }) }, "Pretend someone joined");
    const save = () => { send({ type: "bot_update", id, name: name.value, prefix: prefix.value, enabled: on.checked, script: code.value, timezone: tz.value }); busyUntil("Checking and saving your bot…", (m) => (m.type === "bot_saved" || m.type === "bot_check") && m.id === id); };
    modal(`🤖 ${b.name}`, [
      h("div", { class: "bot-top" }, pic, field("Name", name), field("Commands start with", prefix),
        h("label", { class: "toggle-row bot-on" }, h("span", { class: "section-label", text: "On" }), on)),
      h("div", { class: "bot-tz" }, field("Time zone (for \"every day at …\")", tz)),
      botErrorEl(b),
      h("div", { class: "bot-toolbar" }, h("span", { class: "field-label", text: "Insert" }), palette),
      h("div", { class: "bot-toolbar" }, h("span", { class: "field-label", text: "Functions" }), funcs),
      insertPanel,
      h("div", { class: "bot-editor" }, gutter, code),
      h("div", { id: "bot-status", class: "bot-status" }, "Edit the script, then Save. "),
      h("div", { class: "bot-test" },
        h("span", { class: "field-label", text: "Try it out (nothing is posted)" }),
        h("div", { class: "hook-line" }, testText, h("button", { class: "btn small-btn brand", onclick: () => send({ type: "bot_test", id, script: code.value, prefix: prefix.value, text: testText.value }) }, ic("play"), "Test"), testJoin),
        h("div", { id: "bot-test-out", class: "bot-test-out" })),
      h("details", { class: "bot-dev" }, h("summary", {}, ic("terminal"), "Developer: connect a program (any language)"), h("div", { id: "bot-dev" })),
    ], [
      { text: "Back", run: () => { if (botDirty && !confirm("Leave without saving your changes?")) return false; botEditing = null; setTimeout(() => botsDialog(sv), 0); } },
      { text: "Delete", cls: "danger", run: () => { if (!confirm(`Delete ${b.name}? Its script and saved values go too.`)) return false; send({ type: "bot_delete", id }); botEditing = null; setTimeout(() => botsDialog(sv), 60); } },
      { text: "Docs", run: () => { botDocs(); return false; } },
      { text: "Save", cls: "brand", run: () => { save(); return false; } },
    ], { wide: true });
    renderBotDev();
    send({ type: "bot_check", id, script: code.value });
  }
  function insertAtCursor(ta, text) {
    const a = ta.selectionStart, z = ta.selectionEnd;
    ta.value = ta.value.slice(0, a) + text + ta.value.slice(z);
    ta.selectionStart = ta.selectionEnd = a + text.length;
  }
  const botErrorEl = (b) => b.lastError
    ? h("div", { id: "bot-error", class: "bot-error" }, ic("flag"), h("div", {}, h("b", { text: "Last problem while running" }), h("span", { text: ` ${b.lastError}` }), b.lastErrorAt ? h("span", { class: "hint", text: ` · ${timeAgo(b.lastErrorAt)}` }) : null))
    : h("div", { id: "bot-error", class: "hidden" });
  function botSetStatus(kind, text) {
    const el = $("#bot-status");
    if (!el) return;
    el.className = `bot-status ${kind}`;
    el.textContent = text;
  }
  function botCheckResult(m) {
    if (m.id !== botEditing) return;
    if (m.ok) {
      $$(".bot-gutter div.err, .bot-gutter div.warn").forEach((d) => d.classList.remove("err", "warn"));
      if (m.warnings?.length) {
        const w = m.warnings[0];
        botSetStatus("warn", `Works, but line ${w.line}: ${w.text}${m.warnings.length > 1 ? ` (+${m.warnings.length - 1} more)` : ""}`);
        const lines = new Set(m.warnings.map((x) => x.line));
        $$(".bot-gutter div").forEach((d) => d.classList.toggle("warn", lines.has(Number(d.textContent))));
        return;
      }
      if (botDirty) botSetStatus("", "Looks good ✓ (not saved yet)");
      else if (!$("#bot-status")?.textContent.startsWith("Saved")) botSetStatus("ok", "Looks good ✓");
      return;
    }
    botSetStatus("bad", `${m.saving ? "Not saved: " : ""}${m.error}`);
    if (m.line) {
      const g = $$(".bot-gutter div");
      g.forEach((d) => d.classList.toggle("err", Number(d.textContent) === m.line));
    }
  }
  function botTestResult(m) {
    const out = $("#bot-test-out");
    if (!out || m.id !== botEditing) return;
    const extra = (a) => `${a.card ? ` [card: ${a.card.title || "untitled"}]` : ""}${a.buttons?.length ? ` [buttons: ${a.buttons.join(" · ")}]` : ""}`;
    const say = { reply: (a) => ["message", `Replies: “${a.text}”${extra(a)}`], send: (a) => ["send", `Posts in #${a.channel}: “${a.text}”${extra(a)}`], react: (a) => ["smile", `Reacts ${a.emoji}`],
      tell: (a) => ["lock", `Tells just them: “${a.text}”`],
      delete: () => ["trash", "Deletes the message"], give_role: (a) => ["shield", `Gives the role @${a.role}`], take_role: (a) => ["shield", `Takes the role @${a.role}`],
      timeout: (a) => ["clock", a.userId ? `Times out ${nameOf(userOf(a.userId))} for ${a.minutes} min` : `Times them out for ${a.minutes} min`] };
    fill(out, ...m.actions.map((a) => { const [icon, text] = (say[a.type] || (() => ["bot", a.type]))(a); return h("div", { class: "bot-act" }, ic(icon), h("span", { text })); }),
      !m.actions.length && !m.error ? h("p", { class: "hint", text: "The bot wouldn't do anything for that (no block matched)." }) : null,
      m.error ? h("div", { class: "bot-act bad" }, ic("flag"), h("span", { text: m.error })) : null);
  }
  function renderBotDev() {
    const box = $("#bot-dev");
    if (!box || !botEditing) return;
    const sv = S.servers.get(botsOpenFor);
    const b = sv && botOf(sv.id, botEditing);
    if (!b) return;
    const secret = S.botSecrets.get(b.id);
    const urlIn = h("input", { class: "input", placeholder: "https://your-bot.example.com/tmc (optional)", value: b.eventsUrl || "" });
    fill(box,
      h("p", { class: "hint", text: "Write your bot in Python, JavaScript or anything else. It posts with its token, and (optionally) TMC Chatz sends every message and join in this server to your events URL. Your script above keeps running too." }),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Bot token" }),
        secret ? h("div", { class: "hook-url" }, h("input", { class: "input", readonly: true, value: secret.token, onclick: (e) => e.target.select() }),
          h("p", { class: "hint", text: "Copy it now: it's only shown until you reload. Keep it secret, like a password." }),
          h("span", { class: "field-label", text: "Signing secret (to check events really came from us)" }), h("input", { class: "input", readonly: true, value: secret.signingSecret, onclick: (e) => e.target.select() })) : null,
        h("div", { class: "btn-row" }, h("button", { class: "btn small-btn" + (b.hasToken ? "" : " brand"), onclick: () => {
          if (b.hasToken && !confirm("Make a new token? The old one stops working straight away.")) return;
          send({ type: "bot_token", id: b.id });
        } }, ic("key"), b.hasToken ? "Make a New Token" : "Make a Token"))),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Events URL" }), h("div", { class: "hook-line" }, urlIn,
        h("button", { class: "btn small-btn", onclick: () => send({ type: "bot_update", id: b.id, eventsUrl: urlIn.value }) }, "Save URL")),
        h("p", { class: "hint", text: b.hasToken ? "We POST JSON here for each message and join, signed with the signing secret. Answer with {\"reply\": \"…\"} to reply." : "Make a token first: it also makes the signing secret." })),
      h("button", { class: "btn small-btn", onclick: () => botDocs("api") }, ic("book"), "Bot API docs & examples"));
  }

  function botDocs(tab = "script") {
    const origin = location.origin;
    const pre = (t) => h("pre", { class: "bot-pre", text: t });
    const script = [
      h("p", { text: "A script is a list of blocks. Each starts with on and says what happens, line by line, inside { }." }),
      pre(`on command "roll" {            // someone types !roll
  set n = random(1, 6)
  reply "🎲 {user.name} rolled {n}"
}

on message contains "hello" in #general {
  react "👋"
}

on join {                       // someone joins the hub
  send #welcome "Welcome {user.mention}!"
  give role "Member"
}`),
      h("h4", { text: "Blocks" }),
      pre(`on command "name"              !name (the ! can be changed above)
on message                      every message
on message contains "word"      …that has "word" in it
on message starts with "hey"    …that starts with "hey"
on message is "ping"            …that is exactly "ping"
on join                         someone joins
on button "Get role"            someone presses that button on the bot's message
on reaction "🎮"                someone reacts 🎮 to one of the bot's messages
on unreaction "🎮"              …and when they take the reaction off
on every day at 9:00            every day (in the bot's time zone)
on every monday at 18:30        once a week
on every 2 hours                over and over (at least 10 minutes apart)
on timeout over                 a timeout this bot gave out has ended ({mention.name} is who)
                                (without this block, the bot says "<name> your timeout is over" by itself)
add  in #channel  to only listen in one channel`),
      h("h4", { text: "What a bot can do" }),
      pre(`reply "text"            answer in the same channel
send #channel "text"    post in another channel
tell "text"             a note only that person sees
reply card "Title" "Text" color "#ff5c6c"     a neat card
reply "Pick one" buttons "Yes", "No"         add up to 5 buttons (use on button "Yes")
react "😀"              react to the message
delete                  delete the message (not staff's)
give role "Name"        /  take role "Name"
timeout 10 minutes      time out whoever set the bot off
timeout mention 10 minutes   time out the first person they @mentioned
                        (owner and mods only: anyone else gets "only admins or the owner can use this command")
set x = 5               a value for this run
save x = 5              a value remembered forever (read it as saved.x)
if … { } else { }       choose
repeat 3 times { }      repeat (up to 25 times; count is 1, 2, 3…)
stop                    stop here`),
      h("h4", { text: "Things it can read" }),
      pre(`user.name  user.username  user.mention  user.id  user.roles
user.isStaff   user.has.rolename (true if they have that role)
message.text   message.length   channel.name
hub.name    hub.members         (server.name works too)
mention.name  mention.username  mention.mention   the first person @mentioned in the message
hub.created   when the hub was made, like 10 December 2026 (hub.createdAt works too)
hub.age       how many days old the hub is
command   args (everything after the command)   arg1 … arg9   args.count
In text, put names in { }: "Hi {user.name}"`),
      h("h4", { text: "Maths, words and checks" }),
      h("p", { class: "hint", text: "Tip: the Functions buttons in the editor insert any of these for you." }),
      pre(`+ - * / %          numbers add up ("5" from a message counts as 5)
"a" + "b"          joins text: "ab"
"You rolled {random(1, 6)}"     maths works inside { } in text too

on command "double" {           // !double 21  →  42
  reply "{arg1} doubled is {arg1 * 2}"
}`),
      h("h4", { text: "Checks (if …)" }),
      pre(`==  !=  <  >  <=  >=         (= and is mean equals, is not means !=)
x contains "word"     x not contains "word"
x starts with "a"     x ends with "z"
isnumber(x)  isempty(x)  between(x, 1, 10)
and   or   not

on command "guess" {
  if not isnumber(arg1) {
    reply "Guess a number, like !guess 7"
    stop
  }
  if arg1 == random(1, 10) { reply "🎉 Spot on!" } else { reply "Nope, try again" }
}`),
      ...Object.entries(BOT_FUNCS).filter(([g]) => g !== "Checks").map(([g, list]) => h("div", {},
        h("h4", { text: g === "Time" ? "Time (in the bot's time zone)" : g }),
        pre(list.map(([snip, what, ex]) => `${snip.padEnd(24)} ${what}${ex ? `  → ${ex}` : ""}`).join("\n")))),
      h("p", { class: "hint", text: `Limits keep everyone safe: a bot can do up to 8 things per message, scripts that run too long are stopped, bots never set off other bots, and each bot runs at most 60 times a minute.` }),
    ];
    const api = [
      h("p", { text: "Any language that can make web requests works. Send your token in the Authorization header. Each bot can make 60 requests a minute." }),
      h("h4", { text: "Endpoints" }),
      pre(`GET  ${origin}/api/bot/me
     → the bot, its server, channels and roles
GET  ${origin}/api/bot/messages?channel=general&limit=50
     → recent messages (add &after=<message id> to get only newer ones)
POST ${origin}/api/bot/messages   {"channel": "general", "content": "hi!", "replyTo": "<message id>"}
     add "card": {"title": "…", "color": "#hex"} and/or "buttons": ["A", "B"]
POST ${origin}/api/bot/reactions  {"message": "<message id>", "emoji": "👍"}`),
      h("h4", { text: "Python" }),
      pre(`import requests
TOKEN = "your-bot-token"
API = "${origin}/api/bot"
H = {"Authorization": f"Bot {TOKEN}"}

requests.post(f"{API}/messages", headers=H, json={"channel": "general", "content": "Hello from Python 🐍"})`),
      h("h4", { text: "JavaScript (Node 18+)" }),
      pre(`const H = { Authorization: "Bot " + process.env.TMC_TOKEN, "content-type": "application/json" };
await fetch("${origin}/api/bot/messages", { method: "POST", headers: H,
  body: JSON.stringify({ channel: "general", content: "Hello from JavaScript ✨" }) });`),
      h("h4", { text: "Getting events (optional)" }),
      pre(`Set an events URL and we POST this for every message and join in the server:
{"type": "message" | "command" | "join", "server": {...}, "channel": {"id", "name"},
 "message": {"id", "text"}, "user": {"id", "username", "name", "roles", "staff"},
 "command": "roll", "args": ["20"]}

Header X-TMC-Signature: sha256=<HMAC-SHA256 of the body, keyed with your signing secret>
Answer within 5 seconds with {"reply": "text"} to reply, or
{"actions": [{"type": "react", "emoji": "👍"}, {"type": "send", "channel": "general", "text": "…"}]}`),
      pre(`# Python (Flask): check the signature, then answer
import hmac, hashlib
from flask import Flask, request
app = Flask(__name__)
SECRET = b"your-signing-secret"

@app.post("/tmc")
def tmc():
    sig = "sha256=" + hmac.new(SECRET, request.get_data(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, request.headers.get("X-TMC-Signature", "")):
        return "bad signature", 401
    e = request.get_json()
    if e["type"] == "command" and e["command"] == "ping":
        return {"reply": "pong 🏓"}
    return {}`),
    ];
    const body = h("div", { class: "bot-docs" });
    const tabs = h("div", { class: "segmented" },
      ...[["script", "TMC Script"], ["api", "Bot API"]].map(([id, label]) => h("button", { class: id === tab ? "active" : "", text: label, onclick: () => { [...tabs.children].forEach((x) => x.classList.toggle("active", x.textContent === label)); fill(body, ...(id === "api" ? api : script)); } })));
    fill(body, ...(tab === "api" ? api : script));
    // shown in a floating panel so the editor underneath stays open
    $("#bot-docs-panel")?.remove();
    const panel = h("div", { id: "bot-docs-panel", class: "bot-docs-panel" },
      h("div", { class: "bot-docs-head" }, h("h3", { text: "Bot Docs" }), tabs, h("button", { class: "icon-btn", title: "Close", onclick: () => panel.remove() }, ic("x"))), body);
    document.body.append(panel);
  }

  // ---------- webhooks: let other apps post in a channel ----------
  S.webhooks = new Map(); // serverId -> list
  S.hookSecrets = new Map(); // webhook id -> token (only known right after making / resetting it)
  const hookUrl = (id) => `${location.origin}/api/webhooks/${id}/${S.hookSecrets.get(id)}`;
  let hooksOpenFor = null;
  function webhooksDialog(sv) {
    hooksOpenFor = sv.id;
    send({ type: "webhooks", serverId: sv.id });
    const textChannels = (sv.channels || []).filter((c) => (c.type || "text") === "text");
    modal(`${sv.name}: Webhooks`, [
      h("p", { class: "hint", text: "A webhook is a secret link other apps and scripts can use to post in a channel: GitHub, a game server, a bot you wrote. Anyone with the link can post, so keep it private. They work with most tools made for Discord webhooks." }),
      h("div", { class: "btn-row" }, h("button", { class: "btn brand", disabled: !textChannels.length, onclick: () => {
        busyUntil("Making a webhook…", (m) => m.type === "webhook_secret");
        send({ type: "webhook_create", serverId: sv.id, channel: (textChannels.find((c) => c.key === S.channel) || textChannels[0]).key, name: "Captain Hook" });
      } }, ic("plus"), "New Webhook")),
      h("div", { id: "hook-list", class: "hook-list" }, h("p", { class: "hint", text: "loading…" })),
    ], [{ text: "Done", cls: "brand", run: () => { hooksOpenFor = null; } }], { wide: true });
  }
  function renderWebhooks(serverId) {
    const box = $("#hook-list");
    const sv = S.servers.get(serverId);
    if (!box || hooksOpenFor !== serverId || !sv) return;
    const list = S.webhooks.get(serverId) || [];
    const textChannels = (sv.channels || []).filter((c) => (c.type || "text") === "text");
    fill(box, ...list.map((w) => {
      const name = h("input", { class: "input", maxlength: 32, value: w.name });
      const chan = h("select", { class: "input" }, ...textChannels.map((c) => h("option", { value: c.key, text: `#${c.name}`, selected: c.key === w.channel })));
      const save = () => send({ type: "webhook_update", id: w.id, name: name.value, channel: chan.value });
      name.addEventListener("change", save);
      chan.addEventListener("change", save);
      const av = avatarEl({ id: `wh:${w.id}`, displayName: w.name, avatar: w.avatar }, 48);
      av.classList.add("hook-av");
      av.title = "Change picture";
      av.addEventListener("click", () => pickHookAvatar(w));
      const known = S.hookSecrets.has(w.id);
      return h("div", { class: "hook-row", dataset: { id: w.id } }, av,
        h("div", { class: "hook-fields" },
          h("div", { class: "hook-line" }, name, chan),
          h("div", { class: "hint", text: `made by ${nameOf(userOf(w.createdBy))} · ${w.lastUsed ? `last posted ${timeAgo(w.lastUsed)}` : "hasn't posted yet"}` }),
          h("div", { class: "btn-row" },
            known ? h("button", { class: "btn small-btn brand", onclick: () => copyText(hookUrl(w.id)).then(() => toast("webhook URL copied 🪝")) }, ic("copy"), "Copy URL")
              : h("button", { class: "btn small-btn", title: "The URL is only shown once. Making a new one stops the old one working.", onclick: () => confirmAction("Make a new URL?", "The old URL stops working straight away, so anything using it needs the new one.", "New URL", () => { send({ type: "webhook_reset", id: w.id }); setTimeout(() => webhooksDialog(sv), 60); }) }, ic("refresh"), "New URL"),
            h("button", { class: "btn small-btn", onclick: () => testWebhook(w) }, "Send Test"),
            w.avatar ? h("button", { class: "btn link small-btn", text: "Remove Picture", onclick: () => api(`/api/webhooks/${w.id}/avatar`, { method: "DELETE" }).catch((e) => toast(e.message)) }) : null,
            h("button", { class: "btn outline-danger small-btn", onclick: () => confirmAction(`Delete ${w.name}?`, "Anything using its URL won't be able to post any more. Messages it already posted stay.", "Delete", () => { send({ type: "webhook_delete", id: w.id }); setTimeout(() => webhooksDialog(sv), 60); }) }, ic("trash"), "Delete")),
          known ? hookUrlBox(w.id) : null));
    }), list.length ? null : h("p", { class: "hint", text: "No webhooks yet." }));
  }
  const hookUrlBox = (id) => h("div", { class: "hook-url" }, h("input", { class: "input", readonly: true, value: hookUrl(id), onclick: (e) => e.target.select() }),
    h("p", { class: "hint", text: "Copy it now: for safety it's only shown until you reload the page. To post, send JSON like {\"content\": \"hi\"} to it with POST." }));
  async function testWebhook(w) {
    if (!S.hookSecrets.has(w.id)) { toast("make a new URL first (it's only known right after it's made)"); return; }
    const r = await fetch(hookUrl(w.id), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: `👋 Test message from **${w.name}**. This webhook works!` }) }).catch(() => null);
    toast(r && r.ok ? `test sent to #${w.channelName || "channel"} ✅` : "the test didn't go through");
  }
  function pickHookAvatar(w) {
    $("#file-pick")?.remove();
    const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: IMAGE_ACCEPT() });
    document.body.append(inp);
    inp.addEventListener("change", async () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return;
      try {
        const blob = file.type === "image/gif" ? file : await cropImage(file, "icon");
        if (blob) await api(`/api/webhooks/${w.id}/avatar`, { method: "POST", raw: blob });
      } catch (e) { toast(e.message); }
    });
    inp.click();
  }

  function renderServerBans(m) {
    const box = $("#server-bans");
    if (!box) return;
    fill(box, ...m.bans.map((b) => {
      const u = userOf(b.userId);
      return h("div", { class: "pick-row" }, avatarEl(u, 32, null),
        h("span", { class: "pick-name" }, nameOf(u), b.reason ? h("small", { class: "ban-reason", text: ` · ${b.reason}` }) : null),
        h("button", { class: "btn small-btn", text: "Unban", onclick: () => send({ type: "server_unban", id: m.id, userId: b.userId }) }));
    }), m.bans.length ? null : h("p", { class: "hint", text: "nobody's banned 😇" }));
  }

  let pendingInvite = null;
  let pendingGift = null;
  function showInvite(m) {
    if (m.error) return toast(m.error);
    const sv = m.server;
    modal("You've been invited! 🎉", [
      h("div", { class: "invite-card" }, sv.icon ? h("img", { class: "server-big", src: sv.icon, alt: "" }) : h("div", { class: "server-big", text: initials(sv.name) }), h("h2", { text: sv.name }),
        h("p", { text: `${sv.members} member${sv.members === 1 ? "" : "s"}` })),
    ], [{ text: "Not now" }, { text: m.joined ? "Open Hub" : "Join Hub", cls: "brand", run: () => send({ type: "server_join", code: m.code }) }]);
  }

  // ---------- group chats ----------
  function newGroupDialog() {
    const { list, chosen } = friendPicker([], MAX_GROUP - 1);
    const name = h("input", { class: "input", maxlength: 50, placeholder: "group name (optional)" });
    modal("New Group Chat", [h("p", { class: "hint", text: `Pick up to ${MAX_GROUP - 1} friends.` }), list, name], [
      { text: "Cancel" },
      { text: "Create", cls: "brand", run: () => {
        if (!chosen.size) { toast("pick at least one friend"); return false; }
        if (chosen.size === 1) return openChannel(dmWith([...chosen][0]));
        send({ type: "group_create", userIds: [...chosen], name: name.value });
      } },
    ]);
  }

  function groupMenu(g, anchor) {
    showMenu(anchor, [
      { icon: "pencil", text: "Rename Group", run: () => {
        const name = h("input", { class: "input", maxlength: 50, value: g.name, placeholder: groupName({ ...g, name: "" }) });
        modal("Rename Group", [name], [{ text: "Cancel" }, { text: "Save", cls: "brand", run: () => send({ type: "group_rename", groupId: g.id, name: name.value }) }]);
      } },
      { icon: "plus-circle", text: "Add Friends", run: () => {
        const { list, chosen } = friendPicker(g.members, MAX_GROUP - g.members.length);
        modal("Add friends to the group", [list], [{ text: "Cancel" }, { text: "Add", cls: "brand", run: () => chosen.size && send({ type: "group_add", groupId: g.id, userIds: [...chosen] }) }]);
      } },
      "-",
      { icon: "log-out", text: "Leave Group", danger: true, run: () => modal(`Leave ${groupName(g)}?`, [h("p", { text: "You won't see new messages unless someone adds you back." })],
        [{ text: "Cancel" }, { text: "Leave Group", cls: "danger", run: () => send({ type: "group_leave", groupId: g.id }) }]) },
    ]);
  }

  // =====================================================================
  // Friends page
  // =====================================================================
  function openFriends(tab) {
    if (isMobile() && !openingQuietly) setMobileView("chat");
    if (tab) S.friendsTab = tab;
    S.channel = "friends";
    S.lastIn.set("home", "friends");
    S.editing = null;
    history.replaceState(null, "", "#friends");
    $("#messages").classList.add("hidden");
    $(".composer-wrap").classList.add("hidden");
    $("#forum-view").classList.add("hidden");
    $("#home-view").classList.add("hidden");
    $("#tunes-view").classList.add("hidden");
    $("#friends-view").classList.remove("hidden");
    $("#call-stage").classList.add("hidden");
    $(".chat-main").classList.remove("with-call");
    $("#sidebar").classList.remove("open");
    updateScrim();
    renderChannels();
    renderMembers();
    renderFriends();
    if (S.friendsTab === "add" && innerWidth > 760) $("#add-friend-input")?.focus();
  }

  // =====================================================================
  // Home: your widgets
  // =====================================================================
  const WIDGETS = {
    recent: "Jump back in", totals: "TMC Totals", friends: "Friends online", birthdays: "Birthdays coming up",
    events: "Upcoming events", posts: "Busy forum posts", hubs: "Your hubs",
  };
  let homeEditing = false;
  function homePrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem("tmc-home") || "{}"); } catch {}
    const order = (Array.isArray(p.order) ? p.order : []).filter((k) => WIDGETS[k]);
    for (const k of Object.keys(WIDGETS)) if (!order.includes(k)) order.push(k);
    return { order, hidden: (Array.isArray(p.hidden) ? p.hidden : []).filter((k) => WIDGETS[k]) };
  }
  function saveHomePrefs(p) {
    try { localStorage.setItem("tmc-home", JSON.stringify(p)); } catch {}
    renderHome();
  }
  function openHome() {
    if (isMobile() && !openingQuietly) setMobileView("chat");
    S.channel = "home";
    S.lastIn.set("home", "home");
    S.editing = null;
    history.replaceState(null, "", "#home");
    for (const sel of ["#messages", ".composer-wrap", "#friends-view", "#forum-view", "#tunes-view", "#call-stage"]) $(sel).classList.add("hidden");
    $(".chat-main").classList.remove("with-call");
    $("#home-view").classList.remove("hidden");
    $("#sidebar").classList.remove("open");
    updateScrim();
    renderChannels();
    renderMembers();
    renderHome();
  }
  function daysUntilBirthday(bd, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), +bd.slice(0, 2) - 1, +bd.slice(3));
    if (next < today) next = new Date(now.getFullYear() + 1, +bd.slice(0, 2) - 1, +bd.slice(3));
    return Math.round((next - today) / 86400e3);
  }
  function renderHome() {
    const view = $("#home-view");
    if (!view || S.channel !== "home" || !S.me) return;
    const prefs = homePrefs();
    const hr = new Date().getHours();
    const greet = hr < 5 ? "Up late" : hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
    const friends = [...S.friends.entries()].filter(([, f]) => f.status === "friends").map(([id]) => userOf(id)).filter(Boolean);
    const empty = (t) => h("p", { class: "w-empty", text: t });
    const build = {
      recent: () => {
        const keys = [...S.dms.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).filter(validChannel).slice(0, 6);
        return [keys.length ? h("div", { class: "w-cards" }, ...keys.map((k) => {
          const u = isDm(k) ? userOf(dmPartner(k)) : null, g = groupOfChannel(k);
          const n = S.mentions.get(k);
          return h("button", { class: "w-card", onclick: () => openChannel(k) },
            h("span", { class: "w-who" }, u ? avatarEl(u, 28, u.presence) : g ? groupAvatar(g, 28) : null, h("b", { text: channelTitle(k) })),
            h("small", { text: isUnread(k) ? (n ? `${n} new` : "New messages") : `Last message ${sinceShort(S.dms.get(k))}` }));
        })) : empty(friends.length ? "Start a chat with a friend and it'll show up here." : "Your chats will show up here. Add some friends to get started.")];
      },
      totals: () => wrappedYear() ? [
        h("div", {}, h("span", { class: "w-big", text: String(wrappedYear()) })),
        h("p", { class: "w-empty", text: "Your year on TMC Chatz: messages, top chats, favourite emoji and more." }),
        h("button", { class: "btn brand", onclick: () => openWrapped() }, "See your year")]
        : [empty("Your TMC Totals arrive every December.")],
      friends: () => {
        const on = friends.filter((u) => u.presence !== "offline").slice(0, 6);
        return on.length ? on.map((u) => h("button", { class: "now-row", style: { border: 0, background: "none", font: "inherit", color: "inherit", textAlign: "left" }, onclick: () => openChannel(dmWith(u.id)) },
          avatarEl(u, 34, u.presence), h("div", {}, h("b", { text: nameOf(u) }), h("small", { text: u.activity ? activityText(u.activity, true) : u.customStatus || STATUS_INFO[u.presence]?.label || "Online" }))))
          : [empty(friends.length ? "Nobody's online right now." : "No friends yet: open Friends to add some.")];
      },
      birthdays: () => {
        const list = friends.filter((u) => u.birthday).map((u) => ({ u, d: daysUntilBirthday(u.birthday) })).filter((x) => x.d <= 31).sort((a, b) => a.d - b.d).slice(0, 4);
        return list.length ? list.map(({ u, d }) => h("button", { class: "now-row", style: { border: 0, background: "none", font: "inherit", color: "inherit", textAlign: "left" }, onclick: () => openChannel(dmWith(u.id)) },
          h("span", { class: "now-date" }, h("small", { text: d === 0 ? "TODAY" : new Date(2000, +u.birthday.slice(0, 2) - 1, 1).toLocaleDateString(window.TMC_LOCALE, { month: "short" }).toUpperCase() }), h("b", { text: String(+u.birthday.slice(3)) })),
          h("div", {}, h("b", { text: nameOf(u) }), h("small", { text: d === 0 ? "Today! Say happy birthday 🎂" : d === 1 ? "Tomorrow" : `In ${d} days` }))))
          : [empty("No friends' birthdays in the next month.")];
      },
      events: () => {
        const list = [...S.servers.values()].flatMap((sv) => (sv.events || []).map((e) => ({ e, sv }))).sort((a, b) => a.e.startsAt - b.e.startsAt).slice(0, 4);
        return list.length ? list.map(({ e, sv }) => {
          const d = new Date(e.startsAt);
          return h("button", { class: "now-row", style: { border: 0, background: "none", font: "inherit", color: "inherit", textAlign: "left" }, onclick: () => eventsDialog(sv) },
            h("span", { class: "now-date" }, h("small", { text: d.toLocaleDateString(window.TMC_LOCALE, { weekday: "short" }).toUpperCase() }), h("b", { text: String(d.getDate()) })),
            h("div", {}, h("b", { text: e.title }), h("small", { text: `${sv.name} · ${timeFmt.format(d)} · ${e.going.length} going` })));
        }) : [empty("No events coming up in your hubs.")];
      },
      posts: () => {
        const list = [...S.servers.values()].flatMap((sv) => (sv.threads || []).filter((t) => sv.channels.find((c) => c.key === t.channel)?.type === "forum").map((t) => ({ t, sv })))
          .sort((a, b) => b.t.lastTs - a.t.lastTs).slice(0, 4);
        return list.length ? list.map(({ t, sv }) => h("button", { class: "now-row", style: { border: 0, background: "none", font: "inherit", color: "inherit", textAlign: "left" }, onclick: () => { S.threads.set(t.key, { ...S.threads.get(t.key), ...t }); openChannel(t.key); } },
          h("div", {}, h("b", { text: `${t.solved ? "✅ " : ""}${t.name}` }), h("small", { text: `${sv.name} · ${t.count} repl${t.count === 1 ? "y" : "ies"} · ${sinceShort(t.lastTs)}` }))))
          : [empty("Nothing busy in your hubs' forums this week.")];
      },
      hubs: () => {
        const list = [...S.servers.values()];
        return list.length ? [h("div", { class: "w-cards" }, ...list.slice(0, 8).map((sv) => {
          const keys = sv.channels.map((c) => c.key);
          const online = sv.members.filter((id) => userOf(id)?.presence && userOf(id).presence !== "offline").length;
          return h("button", { class: "w-card", onclick: () => { const last = S.lastIn.get(sv.id); openChannel(keys.includes(last) ? last : (sv.channels.find((c) => c.type !== "voice") || sv.channels[0])?.key); } },
            h("span", { class: "w-who" }, h("span", { class: "hub-tile", style: { width: "28px", height: "28px", borderRadius: "9px", display: "grid", placeItems: "center", background: "var(--bg-4)", fontWeight: 800, fontSize: "12px", overflow: "hidden", flex: "none" } },
              sv.icon ? h("img", { src: sv.icon, alt: "", style: { width: "100%", height: "100%", objectFit: "cover" } }) : initials(sv.name)), h("b", { text: sv.name })),
            h("small", { text: keys.some(isUnread) ? "New messages" : `${online} online` }));
        }))] : [empty("You're not in any hubs yet."), h("button", { class: "btn", onclick: () => addServerDialog() }, "Create or Join a Hub")];
      },
    };
    const shown = prefs.order.filter((k) => !prefs.hidden.includes(k) && (k !== "totals" || wrappedYear()));
    const move = (k, by) => {
      const order = [...prefs.order];
      const i = order.indexOf(k), j = i + by;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      saveHomePrefs({ ...prefs, order });
    };
    const widget = (k) => h("section", { class: "widget" + (k === "recent" || k === "hubs" ? " wide" : "") + (homeEditing ? " editing" : ""), "data-widget": k },
      h("h2", {}, WIDGETS[k] === "TMC Totals" ? `Your ${wrappedYear() || ""} TMC Totals` : WIDGETS[k],
        homeEditing ? h("span", { class: "w-tools" },
          h("button", { class: "icon-btn", title: "Move up", "aria-label": `Move ${WIDGETS[k]} up`, onclick: () => move(k, -1) }, ic("chevron-left")),
          h("button", { class: "icon-btn", title: "Move down", "aria-label": `Move ${WIDGETS[k]} down`, onclick: () => move(k, 1) }, ic("chevron-right")),
          h("button", { class: "icon-btn", title: "Hide", "aria-label": `Hide ${WIDGETS[k]}`, onclick: () => saveHomePrefs({ ...prefs, hidden: [...prefs.hidden, k] }) }, ic("x"))) : null),
      ...build[k]());
    const hiddenOnes = prefs.hidden.filter((k) => k !== "totals" || wrappedYear());
    fill(view,
      h("div", { class: "hv-head" },
        h("div", {}, h("div", { class: "hv-date", text: new Date().toLocaleDateString(window.TMC_LOCALE, { weekday: "long", day: "numeric", month: "long" }) }),
          h("h1", { text: `${greet}, ${nameOf(S.me)}` })),
        h("div", { class: "hv-tools" },
          h("button", { class: "btn", onclick: () => { homeEditing = !homeEditing; renderHome(); } }, ic(homeEditing ? "check" : "pencil"), homeEditing ? "Done" : "Edit widgets"),
          h("button", { class: "btn brand", onclick: () => openFriends("add") }, ic("user-plus"), "Add Friend"))),
      h("div", { class: "hv-grid" }, ...shown.map(widget),
        homeEditing || hiddenOnes.length ? h("section", { class: "widget wide" },
          h("div", { class: "w-add" }, h("p", { text: hiddenOnes.length ? "Add a widget back to your home:" : "Every widget is on your home. Use the arrows to rearrange them." }),
            ...hiddenOnes.map((k) => h("button", { class: "btn", onclick: () => saveHomePrefs({ ...prefs, hidden: prefs.hidden.filter((x) => x !== k) }) }, ic("plus"), WIDGETS[k])))) : null));
  }

  function renderFriends() {
    if (S.channel !== "friends") return;
    const view = $("#friends-view");
    const typed = $("#add-friend-input")?.value || "";
    const all = [...S.friends.entries()].map(([id, f]) => ({ u: userOf(id), ...f }));
    const pending = all.filter((f) => f.status !== "friends");
    const tab = (key, label, extra) =>
      h("button", { class: (S.friendsTab === key ? "active " : "") + (key === "add" ? "add" : ""), onclick: () => openFriends(key) }, label, extra);
    const tabs = h("div", { class: "friends-tabs" },
      h("span", { class: "ft-title", text: "👋 Friends" }),
      tab("online", "Online"), tab("all", "All"),
      tab("pending", "Pending", pending.some((f) => f.status === "incoming") ? h("span", { class: "badge", text: pending.filter((f) => f.status === "incoming").length }) : null),
      S.me.blocked?.length ? tab("blocked", "Blocked") : null,
      tab("add", "Add Friend"));

    let body;
    if (S.friendsTab === "add") {
      const input = h("input", { id: "add-friend-input", placeholder: "Enter a username", maxlength: 33, autocomplete: "off", autocapitalize: "none", spellcheck: "false" });
      input.value = typed;
      const sendReq = () => {
        if (!input.value.trim()) return;
        send({ type: "friend_request", username: input.value.trim() });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && sendReq());
      body = h("div", { class: "add-friend" },
        h("h3", { text: "Add Friend" }),
        h("p", { text: "Add a friend with their TMC Chatz username. You can see anyone's username on their profile in #globals." }),
        h("div", { class: "add-friend-box" }, input, h("button", { class: "btn brand", text: "Send Request", onclick: sendReq })),
        h("div", { id: "add-friend-result", class: "add-friend-result" }));
    } else {
      let rows, label, empty;
      if (S.friendsTab === "blocked") {
        const list = (S.me.blocked || []).map(userOf);
        fill(view, tabs, h("div", { class: "friends-body" },
          h("div", { class: "friends-count", text: `Blocked — ${list.length}` }),
          ...list.map((u) => h("div", { class: "friend-row" }, avatarEl(u, 36, null),
            h("div", { class: "friend-info" }, h("div", { class: "friend-name" }, nameOf(u), h("small", { text: u.username })), h("div", { class: "friend-sub", text: "Blocked" })),
            h("div", { class: "friend-actions" }, h("button", { class: "btn", text: "Unblock", onclick: () => send({ type: "unblock", userId: u.id }) })))),
          list.length ? null : h("div", { class: "friends-empty" }, h("div", { class: "big", text: "😇" }), h("p", { text: "you haven't blocked anyone" }))));
        return;
      }
      if (S.friendsTab === "pending") {
        rows = pending.sort((a, b) => (a.status === "incoming" ? -1 : 1) - (b.status === "incoming" ? -1 : 1));
        label = `Pending — ${rows.length}`;
        empty = ["📭", "no pending friend requests"];
      } else {
        rows = all.filter((f) => f.status === "friends" && (S.friendsTab === "all" || f.u.presence !== "offline"));
        rows.sort((a, b) => nameOf(a.u).localeCompare(nameOf(b.u)));
        label = `${S.friendsTab === "all" ? "All Friends" : "Online"} — ${rows.length}`;
        empty = S.friends.size
          ? ["😴", S.friendsTab === "all" ? "no friends yet" : "none of your friends are online right now"]
          : ["🫂", "no friends yet. Add someone by their username!"];
      }
      body = rows.length
        ? h("div", {}, h("div", { class: "friends-count", text: label }), ...rows.map(friendRow))
        : h("div", { class: "friends-empty" }, h("div", { class: "big", text: empty[0] }), h("p", { text: empty[1] }),
            S.friendsTab !== "pending" && !all.some((f) => f.status === "friends") ? h("button", { class: "btn brand", text: "Add Friend", onclick: () => openFriends("add") }) : null);
    }
    fill(view, tabs, h("div", { class: "friends-body" }, body));
  }

  function friendRow({ u, status }) {
    const sub = status === "incoming" ? "Incoming friend request" : status === "outgoing" ? "Outgoing friend request"
      : u.customStatus || (u.presence === "offline" ? "Offline" : STATUS_INFO[u.presence]?.label || "Online");
    const btn = (cls, icon, title, fn) => h("button", { class: "round-btn " + cls, title, onclick: (e) => { e.stopPropagation(); fn(); } }, ic(icon));
    const actions = h("div", { class: "friend-actions" });
    if (status === "friends") {
      actions.append(btn("", "message", "Message", () => openChannel(dmWith(u.id))), btn("no", "x", "Remove Friend", () => removeFriendDialog(u)));
    } else if (status === "incoming") {
      actions.append(btn("ok", "check", "Accept", () => send({ type: "friend_accept", userId: u.id })), btn("no", "x", "Decline", () => send({ type: "friend_remove", userId: u.id })));
    } else {
      actions.append(btn("no", "x", "Cancel Request", () => send({ type: "friend_remove", userId: u.id })));
    }
    const row = h("div", { class: "friend-row", onclick: () => (status === "friends" ? openChannel(dmWith(u.id)) : showProfile(u.id, row)) },
      avatarEl(u, 36, status === "friends" ? u.presence : null),
      h("div", { class: "friend-info" },
        h("div", { class: "friend-name" }, nameOf(u), h("small", { text: u.username })),
        h("div", { class: "friend-sub", text: sub })),
      actions);
    return row;
  }

  function removeFriendDialog(u) {
    modal(`Remove ${nameOf(u)}?`, [h("p", { text: `Are you sure you want to remove ${nameOf(u)} as a friend? You'll still see your old messages, but you won't be able to send new ones.` })], [
      { text: "Cancel" },
      { text: "Remove Friend", cls: "danger", run: () => send({ type: "friend_remove", userId: u.id }) },
    ]);
  }

  /** block / moderate someone */
  function userMenu(u, anchor) {
    const items = [];
    const sv = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const mine = roleIn(sv, S.me.id), theirs = roleIn(sv, u.id);
    const canAct = sv && theirs && (mine === "owner" ? theirs !== "owner" : mine === "mod" && theirs === "member");
    if (canAct || (sv && mine === "mod" && theirs === "member")) {
      const until = sv.timeouts?.[u.id];
      items.push(until > Date.now()
        ? { icon: "refresh", text: "Remove Time Out", run: () => send({ type: "server_timeout", id: sv.id, userId: u.id, minutes: 0 }) }
        : { icon: "ban", text: "Time Out…", run: () => timeoutDialog(sv, u) });
    }
    if (canAct) {
      items.push({ icon: "user-minus", text: `Kick from ${sv.name}`, run: () => confirmAction(`Kick ${nameOf(u)}?`, "They can rejoin if they get a new invite.", "Kick", () => send({ type: "server_kick", id: sv.id, userId: u.id })) },
        { icon: "shield", text: `Ban from ${sv.name}`, danger: true, run: () => banDialog(u, (reason, purge) => send({ type: "server_ban", id: sv.id, userId: u.id, reason, purge }), `They won't be able to rejoin ${sv.name}.`) });
    }
    if (sv && mine === "owner" && theirs && theirs !== "owner") {
      items.push(theirs === "mod"
        ? { icon: "user-minus", text: "Remove moderator", run: () => send({ type: "server_role", id: sv.id, userId: u.id, role: "member" }) }
        : { icon: "shield", text: "Make moderator", run: () => send({ type: "server_role", id: sv.id, userId: u.id, role: "mod" }) });
    }
    if (sv && mine === "owner" && theirs && sv.roles?.length) items.push({ icon: "palette", text: "Roles…", run: () => memberRolesDialog(sv, u) });
    if (items.length) items.push("-");
    items.push(isBlocked(u.id)
      ? { icon: "check", text: "Unblock", run: () => send({ type: "unblock", userId: u.id }) }
      : { icon: "ban", text: "Block", danger: true, run: () => confirmAction(`Block ${nameOf(u)}?`, "They won't be able to message you or send you friend requests, and you'll stop being friends. Their messages in shared chats get hidden.", "Block", () => send({ type: "block", userId: u.id })) });
    if (amAdmin()) {
      items.push("-", u.banned
        ? { icon: "refresh", text: "Unban from TMC Chatz", run: () => send({ type: "admin_unban", userId: u.id }) }
        : { icon: "shield", text: "Ban from TMC Chatz", danger: true, run: () => banDialog(u, (reason, purge) => send({ type: "admin_ban", userId: u.id, reason, purge }), "They'll be logged out everywhere and can't log back in.", "Also delete their messages in #globals") });
    }
    showMenu(anchor, items);
  }

  function confirmAction(title, text, button, run) {
    modal(title, [h("p", { text })], [{ text: "Cancel" }, { text: button, cls: "danger", run }]);
  }

  // ---------- server events ----------
  const dayFmt = new Intl.DateTimeFormat(window.TMC_LOCALE || [], { weekday: "long", day: "numeric", month: "long" });
  const monthFmt = new Intl.DateTimeFormat(window.TMC_LOCALE || [], { month: "short" });
  function eventsDialog(sv) {
    modal(`📅 Events in ${sv.name}`, [h("div", { id: "events-list", dataset: { server: sv.id } })],
      [{ text: "Close", cls: "brand" }], { wide: true });
    renderEvents(sv);
  }
  function renderEvents(sv) {
    const box = $("#events-list");
    if (!box || box.dataset.server !== sv.id) return;
    const staff = isStaff(sv);
    const card = (e) => {
      const start = new Date(e.startsAt);
      const liveNow = e.startsAt <= Date.now();
      const mine = e.going.includes(S.me.id) ? "going" : e.interested.includes(S.me.id) ? "interested" : null;
      const ch = e.channel ? sv.channels.find((c) => c.key === e.channel) : null;
      const rsvp = (status) => send({ type: "event_rsvp", id: e.id, status: mine === status ? "none" : status });
      return h("div", { class: "event-card" + (liveNow ? " live" : "") },
        h("div", { class: "event-date" }, h("span", { text: monthFmt.format(start).toUpperCase() }), h("b", { text: start.getDate() })),
        h("div", { class: "event-body" },
          h("div", { class: "event-when" }, liveNow ? h("span", { class: "badge live-badge", text: "HAPPENING NOW" }) : null,
            `${dayFmt.format(start)} · ${timeFmt.format(start)}${e.endsAt ? ` – ${timeFmt.format(new Date(e.endsAt))}` : ""}`),
          h("div", { class: "event-title", text: e.title }),
          ch || e.location ? h("div", { class: "event-where" }, ic(ch?.type === "voice" ? "volume" : ch ? "hash" : "pin"),
            ch ? h("a", { href: "#", text: ch.name, onclick: (ev) => { ev.preventDefault(); $("#modal-backdrop").click(); ch.type === "voice" ? joinCall(ch.key) : openChannel(ch.key); } }) : e.location) : null,
          e.description ? h("p", { class: "event-desc" }, ...formatText(e.description, { noEmbeds: true })) : null,
          h("div", { class: "event-people" },
            h("span", { class: "event-avs" }, ...e.going.slice(0, 5).map((id) => avatarEl(userOf(id), 22, null))),
            h("span", { class: "hint", text: `${e.going.length} going${e.interested.length ? ` · ${e.interested.length} interested` : ""}` })),
          h("div", { class: "btn-row" },
            h("button", { class: "btn small-btn" + (mine === "going" ? " brand" : ""), onclick: () => rsvp("going") }, ic("check"), "Going"),
            h("button", { class: "btn small-btn" + (mine === "interested" ? " brand" : ""), onclick: () => rsvp("interested") }, ic("sparkles"), "Interested"),
            h("button", { class: "btn small-btn", title: "Download a calendar file", onclick: () => icsFor(sv, e) }, ic("download"), "Add to Calendar"),
            staff ? h("button", { class: "btn small-btn", onclick: () => eventEditor(sv, e) }, ic("pencil"), "Edit") : null,
            staff ? h("button", { class: "btn small-btn outline-danger", onclick: () => confirmAction(`Cancel ${e.title}?`, "It disappears for everyone.", "Cancel Event", () => send({ type: "event_delete", serverId: sv.id, id: e.id })) }, "Cancel") : null)));
    };
    fill(box,
      staff ? h("div", { class: "btn-row", style: { marginBottom: "12px" } }, h("button", { class: "btn brand", onclick: () => eventEditor(sv) }, ic("plus"), "Create Event")) : null,
      ...(sv.events || []).map(card),
      (sv.events || []).length ? null : h("div", { class: "friends-empty" }, h("div", { class: "big", text: "📅" }), h("p", { text: staff ? "No events yet. Plan a movie night, a game session, anything!" : "No events planned yet." })));
  }
  function eventEditor(sv, e = null) {
    const pad = (n) => String(n).padStart(2, "0");
    const start = e ? new Date(e.startsAt) : new Date(Date.now() + 86400e3);
    if (!e) start.setHours(19, 0, 0, 0);
    const title = h("input", { class: "input", maxlength: 100, value: e?.title || "", placeholder: "Movie night 🍿" });
    const date = h("input", { class: "input", type: "date", value: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}` });
    const time = h("input", { class: "input", type: "time", value: `${pad(start.getHours())}:${pad(start.getMinutes())}` });
    const lengths = [[0, "No end time"], [30, "30 minutes"], [60, "1 hour"], [120, "2 hours"], [180, "3 hours"], [360, "6 hours"]];
    const was = e?.endsAt ? Math.round((e.endsAt - e.startsAt) / 60000) : 120;
    const length = h("select", { class: "input" }, ...lengths.map(([m, t]) => h("option", { value: m, text: t, selected: m === was })));
    const where = h("select", { class: "input" }, h("option", { value: "", text: "Somewhere else" }),
      ...sv.channels.map((c) => h("option", { value: c.key, text: `${c.type === "voice" ? "🔊" : "#"} ${c.name}`, selected: e?.channel === c.key })));
    const place = h("input", { class: "input", maxlength: 100, value: e?.location || "", placeholder: "e.g. Minecraft server, Bean's house" });
    const desc = h("textarea", { class: "input", rows: 3, maxlength: 1000, placeholder: "what's the plan? (optional)" });
    desc.value = e?.description || "";
    const sync = () => place.classList.toggle("hidden", !!where.value);
    where.addEventListener("change", sync);
    sync();
    modal(e ? "Edit Event" : "Create Event", [
      field("Event Name", title),
      h("div", { class: "field event-time-row" }, h("span", { class: "field-label", text: "Starts" }), h("div", { class: "row" }, date, time)),
      field("How long", length),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Where" }), where, place),
      field("Description", desc),
    ], [{ text: "Cancel" }, { text: e ? "Save" : "Create Event", cls: "brand", run: () => {
      const startsAt = new Date(`${date.value}T${time.value || "19:00"}`).getTime();
      if (!title.value.trim()) { toast("give the event a name"); return false; }
      if (!Number.isFinite(startsAt)) { toast("pick a date and time"); return false; }
      const mins = Number(length.value);
      send({ type: "event_save", serverId: sv.id, id: e?.id, title: title.value, startsAt, endsAt: mins ? startsAt + mins * 60000 : null,
        channel: where.value || null, location: where.value ? "" : place.value, description: desc.value });
      setTimeout(() => eventsDialog(S.servers.get(sv.id)), 300);
    } }], { wide: true });
  }
  /** an .ics file, for Google/Apple/Outlook calendars */
  function icsFor(sv, e) {
    const t = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const esc = (x) => String(x || "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TMC Chatz//Events//EN", "BEGIN:VEVENT", `UID:${e.id}@tmc-chatz`, `DTSTAMP:${t(Date.now())}`,
      `DTSTART:${t(e.startsAt)}`, `DTEND:${t(e.endsAt || e.startsAt + 3600e3)}`, `SUMMARY:${esc(e.title)}`,
      `DESCRIPTION:${esc(`${e.description ? e.description + "\n\n" : ""}${sv.name} on TMC Chatz: ${location.origin}`)}`,
      `LOCATION:${esc(e.location || (e.channel ? `#${sv.channels.find((c) => c.key === e.channel)?.name || ""} in ${sv.name}` : sv.name))}`,
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([ics], { type: "text/calendar" })), download: `${e.title.replace(/[^\w -]+/g, "").trim() || "event"}.ics` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- welcome screen & self-assign roles ----------
  function welcomeScreen(sv) {
    const w = sv.welcome || {};
    const mine = new Set(sv.memberRoles?.[S.me.id] || []);
    const pickable = (sv.roles || []).filter((r) => r.selfAssign);
    const needs = sv.acceptedRules === false;
    const agree = h("input", { type: "checkbox", class: "switch" });
    const close = modal("", [
      h("div", { class: "welcome-hero" },
        sv.icon ? h("img", { class: "server-big", src: sv.icon, alt: "" }) : h("div", { class: "server-big", text: initials(sv.name) }),
        h("h2", { text: `Welcome to ${sv.name}!` }),
        w.message ? h("p", {}, ...formatText(w.message, { noEmbeds: true })) : null),
      w.rules?.length ? h("div", { class: "welcome-rules" }, h("div", { class: "field-label", text: "Hub Rules" }),
        h("ol", {}, ...w.rules.map((r) => h("li", {}, ...formatText(r, { noEmbeds: true }))))) : null,
      pickable.length ? h("div", { class: "welcome-roles" }, h("div", { class: "field-label", text: "Pick your roles" }),
        h("div", { class: "role-checks" }, ...pickable.map((r) => {
          const box = h("input", { type: "checkbox", checked: mine.has(r.id) });
          box.addEventListener("change", () => send({ type: "self_role", serverId: sv.id, roleId: r.id, on: box.checked }));
          return h("label", { class: "role-check" }, box, h("span", { class: "role-dot", style: { background: r.color || "var(--muted)" } }), r.name);
        }))) : null,
      needs ? h("label", { class: "toggle-row welcome-agree" }, h("div", {}, h("div", { class: "section-label", text: "I've read and agree to the rules" })), agree) : null,
    ], [{ text: needs ? "Accept & Continue" : "Let's Go!", cls: "brand", run: () => {
      if (needs && !agree.checked) { toast("tick the box to agree to the rules"); return false; }
      if (needs) send({ type: "accept_rules", id: sv.id });
    } }]);
    return close;
  }
  function welcomeSettings(sv) {
    const w = sv.welcome || {};
    const on = h("input", { type: "checkbox", class: "switch", checked: !!w.enabled });
    const msg = h("textarea", { class: "input", rows: 3, maxlength: 600, placeholder: "Say hi to new members! What's this hub about?" });
    msg.value = w.message || "";
    const rules = h("textarea", { class: "input", rows: 4, placeholder: "one rule per line, e.g. Be nice" });
    rules.value = (w.rules || []).join("\n");
    const must = h("input", { type: "checkbox", class: "switch", checked: !!w.requireAccept });
    return h("div", { class: "field welcome-settings" },
      h("span", { class: "field-label", text: "Welcome Screen" }),
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Show a welcome screen to new members" }),
        h("p", { text: "With your rules, and the roles people can pick themselves (turn that on per role)." })), on),
      msg, rules,
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Members must accept the rules before chatting" })), must),
      h("div", { class: "btn-row" }, h("button", { class: "btn brand", text: "Save Welcome Screen", onclick: () => {
        send({ type: "server_welcome", id: sv.id, enabled: on.checked, message: msg.value, rules: rules.value.split("\n"), requireAccept: must.checked });
        toast("welcome screen saved ✨");
      } }), h("button", { class: "btn", text: "Preview", onclick: () => welcomeScreen({ ...sv, welcome: { enabled: true, message: msg.value, rules: rules.value.split("\n").filter((x) => x.trim()) }, acceptedRules: true }) })));
  }

  // ---------- activity: "Playing Minecraft" ----------
  const ACT_ICON = { playing: "gamepad", listening: "music", watching: "tv", streaming: "video" };
  const ACT_VERB = { playing: "Playing", listening: "Listening to", watching: "Watching", streaming: "Streaming" };
  const activityText = (a, short) => `${ACT_VERB[a.type] || "Playing"} ${a.name}${a.details && !short ? `: ${a.details}` : ""}`;
  function sinceText(ts) {
    const m = Math.max(1, Math.round((Date.now() - ts) / 60000));
    return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} hr ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${Math.floor(m / 1440)} day${m >= 2880 ? "s" : ""}`;
  }
  function activityDialog() {
    const a = S.me.activity;
    const type = h("select", { class: "input" }, ...Object.entries(ACT_VERB).map(([k, v]) => h("option", { value: k, text: v, selected: a?.type === k })));
    const name = h("input", { class: "input", maxlength: 60, value: a?.name || "", placeholder: "Minecraft" });
    const details = h("input", { class: "input", maxlength: 100, value: a?.details || "", placeholder: "Building a castle (optional)" });
    modal("Set an Activity", [
      h("p", { class: "hint", text: "Shows under your name, like \"Playing Minecraft\". It's hidden while you're invisible." }),
      h("div", { class: "row activity-row" }, type, name), details,
      inDesktopApp && safe(() => TMCApp.gameDetection(), null) !== null ? h("p", { class: "hint", text: "Tip: the Windows app can do this for you when you play. Turn it on in Settings → Privacy & Safety." }) : null,
    ], [
      a ? { text: "Clear", run: () => send({ type: "set_activity", activity: null }) } : { text: "Cancel" },
      { text: "Save", cls: "brand", run: () => {
        if (!name.value.trim()) { toast("what are you doing?"); return false; }
        send({ type: "set_activity", activity: { type: type.value, name: name.value, details: details.value } });
      } },
    ]);
  }
  // the Windows app spotted a game starting or stopping
  addEventListener("tmc-activity", (e) => {
    let a = null;
    try { a = JSON.parse(e.detail); } catch {}
    send({ type: "set_activity", activity: a ? { ...a, auto: true } : null, auto: true });
  });

  // ---------- timeouts & audit log ----------
  function timeoutDialog(sv, u) {
    let minutes = 10;
    const opts = h("div", { class: "gift-opts timeout-opts" }, ...[[1, "60 seconds"], [5, "5 minutes"], [10, "10 minutes"], [60, "1 hour"], [1440, "1 day"], [10080, "1 week"]].map(([m, label]) => {
      const b = h("button", { type: "button", class: "gift-opt" + (m === minutes ? " active" : ""), onclick: () => { minutes = m; $$(".gift-opt", opts).forEach((x) => x.classList.toggle("active", x === b)); } }, h("b", { text: label }));
      return b;
    }));
    const reason = h("input", { class: "input", maxlength: 200, placeholder: "reason (optional, shows in the audit log)" });
    modal(`Time out ${nameOf(u)}?`, [h("p", { class: "hint", text: `They can still read ${sv.name}, but can't send messages, react or join voice until it ends.` }), opts, reason],
      [{ text: "Cancel" }, { text: "Time Out", cls: "danger", run: () => send({ type: "server_timeout", id: sv.id, userId: u.id, minutes, reason: reason.value }) }]);
  }
  const AUDIT_TEXT = {
    kick: "kicked", ban: "banned", unban: "unbanned", timeout: "timed out", timeout_end: "removed the time out for",
    mod_add: "made a moderator:", mod_remove: "removed moderator from", role_give: "gave a role to", role_take: "took a role from",
    role_create: "created a role", role_update: "edited a role", role_delete: "deleted a role",
    channel_create: "created a channel", channel_update: "edited a channel", channel_delete: "deleted a channel",
    category_create: "created a category", category_update: "renamed a category", category_delete: "deleted a category",
    layout: "rearranged the channels", server_rename: "renamed the hub", invite_reset: "reset the invite link", word_filter: "changed the word filter",
    message_delete: "deleted a message from", emoji_add: "added an emoji", emoji_remove: "removed an emoji", sticker_add: "added a sticker",
    sticker_remove: "removed a sticker", sound_add: "added a sound", sound_remove: "removed a sound",
    announce_on: "turned update announcements on", announce_off: "turned update announcements off", announce_post: "posted an update announcement:",
    discover_on: "listed the hub in Discover", discover_off: "took the hub off Discover", discover_hide: "hid a hub from Discover:", discover_unhide: "put a hub back in Discover:",
    automod: "was stopped by AutoMod:", automod_update: "changed AutoMod", invite_create: "made an invite", invite_delete: "deleted an invite",
    bot_create: "added a bot", bot_update: "changed a bot's script", bot_delete: "removed a bot", bot_token: "made a new Bot API token for",
    webhook_create: "made a webhook", webhook_update: "edited a webhook", webhook_reset: "reset a webhook's URL", webhook_delete: "deleted a webhook",
    admin_ban: "banned from TMC Chatz:", admin_unban: "unbanned from TMC Chatz:", admin_add: "made an admin:", admin_remove: "removed admin from",
  };
  function auditDialog(serverId, title) {
    send({ type: "audit_log", id: serverId });
    modal(title, [h("div", { id: "audit-list", class: "audit-list" }, h("p", { class: "hint", text: "loading…" }))], [{ text: "Close", cls: "brand" }], { wide: true });
  }
  function renderAudit(m) {
    const box = $("#audit-list");
    if (!box) return;
    const detail = (e) => {
      const d = e.details || {};
      const bits = [];
      if (d.role) bits.push(`@${d.role}`);
      if (d.channel) bits.push(`#${d.channel}${d.newName ? ` → #${d.newName}` : ""}`);
      if (d.category) bits.push(d.category);
      if (d.name) bits.push(e.action.startsWith("emoji") ? `:${d.name}:` : e.action.startsWith("webhook") ? `🪝 ${d.name}` : e.action.startsWith("bot") ? `🤖 ${d.name}` : d.name);
      if (d.bot) bits.push(`by 🤖 ${d.bot}`);
      if (d.rule) bits.push(`🛡️ ${d.rule}`);
      if (d.from) bits.push(`${d.from} → ${d.to}`);
      if (d.minutes) bits.push(d.minutes >= 1440 ? `${d.minutes / 1440} day${d.minutes === 1440 ? "" : "s"}` : d.minutes >= 60 ? "1 hour" : `${d.minutes} min`);
      if (d.text) bits.push(`“${d.text.slice(0, 80)}”`);
      if (d.reason) bits.push(`reason: ${d.reason}`);
      return bits.join(" · ");
    };
    fill(box, ...m.entries.map((e) => h("div", { class: "audit-row" },
      avatarEl(userOf(e.actorId), 28, null),
      h("div", { class: "audit-text" },
        h("div", {}, h("b", { text: nameOf(userOf(e.actorId)) }), ` ${AUDIT_TEXT[e.action] || e.action} `, e.targetId ? h("b", { text: nameOf(userOf(e.targetId)) }) : null),
        detail(e) ? h("div", { class: "hint", text: detail(e) }) : null),
      h("span", { class: "msg-time", text: stamp(e.at) }))),
      m.entries.length ? null : h("p", { class: "hint", text: "nothing yet" }));
  }

  // ---------- reports ----------
  const REPORT_REASONS = [["spam", "Spam or scams"], ["harassment", "Harassment or bullying"], ["hate", "Hate speech"], ["sexual", "Nudity or sexual content"],
    ["violence", "Violence or threats"], ["self-harm", "Self-harm or suicide"], ["other", "Something else"]];
  const reasonLabel = (r) => REPORT_REASONS.find(([id]) => id === r)?.[1] || r;
  function reportDialog(m) {
    let reason = null;
    const list = h("div", { class: "report-reasons" }, ...REPORT_REASONS.map(([id, label]) => {
      const radio = h("input", { type: "radio", name: "report-reason", value: id });
      radio.addEventListener("change", () => (reason = id));
      return h("label", { class: "report-reason" }, radio, h("span", { text: label }));
    }));
    const note = h("textarea", { class: "input", rows: 2, maxlength: 500, placeholder: "anything else we should know? (optional)" });
    modal("Report Message", [
      h("div", { class: "report-quote" }, h("b", { text: nameOf(userOf(m.userId)) }), h("span", { text: plainEmoji(m.text).slice(0, 200) || (m.attachments?.length ? "🖼️ image" : m.sticker ? "sticker" : "") })),
      h("p", { class: "hint", text: isServerChannel(m.channel) ? "This goes to the hub's owner and mods, and TMC Chatz admins. They won't be told who reported it." : "This goes to the TMC Chatz admins. They won't tell anyone who reported it." }),
      h("div", { class: "field-label", text: "What's wrong with it?" }), list, note,
    ], [{ text: "Cancel" }, { text: "Report", cls: "danger", run: () => {
      if (!reason) { toast("pick a reason"); return false; }
      send({ type: "report", id: m.id, reason, note: note.value });
    } }]);
  }
  S.openReports = 0;
  const canSeeReports = () => !!S.me && (S.me.admin || [...S.servers.values()].some((sv) => isStaff(sv)));
  function renderReportsTab() {
    $("#reports-tab").classList.toggle("hidden", !canSeeReports());
    const badge = $("#reports-badge");
    badge.textContent = S.openReports > 99 ? "99+" : S.openReports;
    badge.classList.toggle("hidden", !S.openReports);
  }
  function reportsTab() {
    send({ type: "reports" });
    return [h("h2", { text: "Reports" }),
      h("p", { class: "hint", text: "Messages people reported in chats you look after. Handle them to clear the list; the reporter stays anonymous." }),
      h("div", { id: "reports-list" }, h("p", { class: "hint", text: "loading…" }))];
  }
  function renderReports(list) {
    S.openReports = list.filter((r) => r.status === "open").length;
    renderReportsTab();
    const box = $("#reports-list");
    if (!box) return;
    const where = (r) => (r.channel === GLOBAL ? "#globals" : isServerChannel(r.channel) ? `#${channelTitle(r.channel)} in ${serverOfChannel(r.channel)?.name || "a hub"}`
      : isGroup(r.channel) ? channelTitle(r.channel) : isThread(r.channel) ? `a thread` : "a chat");
    const card = (r) => {
      const author = userOf(r.authorId);
      const sv = r.serverId ? S.servers.get(r.serverId) : null;
      const handle = (extra) => send({ type: "report_handle", id: r.id, ...extra });
      return h("div", { class: "report-card" + (r.status === "open" ? "" : " handled") },
        h("div", { class: "report-head" },
          h("span", { class: "report-tag", text: reasonLabel(r.reason) }),
          h("span", { class: "hint", text: `${where(r)} · ${stamp(r.created)}` })),
        h("div", { class: "report-snap" }, ...r.snapshot.map((m) => h("div", { class: "report-line" + (m.id === r.messageId ? " reported" : "") },
          h("b", { text: nameOf(userOf(m.userId)) }), h("span", { text: plainEmoji(m.text) || (m.attachments.length ? "🖼️ image" : "") })))),
        r.note ? h("p", { class: "report-note", text: `“${r.note}”` }) : null,
        r.status === "open"
          ? h("div", { class: "btn-row" },
              r.stillThere ? h("button", { class: "btn small-btn", onclick: () => { closeSettings(); jumpTo(r.channel, r.messageId); } }, "Jump to Message") : h("span", { class: "hint", text: "Message already deleted" }),
              r.stillThere ? h("button", { class: "btn small-btn danger", onclick: () => handle({ deleteMessage: true, status: "resolved" }) }, "Delete Message") : null,
              S.me.admin ? h("button", { class: "btn small-btn outline-danger", onclick: () => banDialog(author, (reason, purge) => { send({ type: "admin_ban", userId: author.id, reason, purge }); handle({ status: "resolved" }); }, "They'll be logged out everywhere and can't log back in.", "Also delete all their messages") }, "Ban from TMC Chatz")
                : sv && isStaff(sv) ? h("button", { class: "btn small-btn outline-danger", onclick: () => banDialog(author, (reason, purge) => { send({ type: "server_ban", id: sv.id, userId: author.id, reason, purge }); handle({ status: "resolved" }); }, `They won't be able to rejoin ${sv.name}.`) }, `Ban from ${sv.name}`) : null,
              h("button", { class: "btn small-btn", onclick: () => handle({ status: "resolved" }) }, "Mark Handled"),
              h("button", { class: "btn small-btn link", onclick: () => handle({ status: "dismissed" }) }, "Dismiss"))
          : h("p", { class: "hint", text: `${r.status === "dismissed" ? "Dismissed" : "Handled"}${r.outcome && r.outcome !== r.status ? ` (${r.outcome})` : ""} by ${nameOf(userOf(r.handledBy))} · ${stamp(r.handledAt)}` }));
    };
    const open = list.filter((r) => r.status === "open"), done = list.filter((r) => r.status !== "open");
    fill(box, ...open.map(card), open.length ? null : h("div", { class: "friends-empty" }, h("div", { class: "big", text: "✨" }), h("p", { text: "no open reports" })),
      done.length ? h("h3", { text: "Handled" }) : null, ...done.slice(0, 30).map(card));
  }

  function banDialog(u, run, text, purgeLabel = "Also delete their messages in this hub") {
    const reason = h("input", { class: "input", maxlength: 200, placeholder: "reason (optional)" });
    const purge = h("input", { type: "checkbox" });
    modal(`Ban ${nameOf(u)}?`, [h("p", { text }), field("Reason", reason),
      h("label", { class: "check-row" }, purge, h("span", { text: purgeLabel }))],
    [{ text: "Cancel" }, { text: "Ban", cls: "danger", run: () => run(reason.value, purge.checked) }]);
  }

  /** friend button for someone's profile card */
  function friendButton(u) {
    const st = friendStatus(u.id);
    const close = () => closePopout();
    if (st === "friends") return h("button", { class: "btn brand", text: "💬 Send Message", onclick: () => { close(); openChannel(dmWith(u.id)); } });
    if (st === "incoming") return h("button", { class: "btn add-friend-btn", text: "✓ Accept Friend Request", onclick: () => send({ type: "friend_accept", userId: u.id }) });
    if (st === "outgoing") return h("button", { class: "btn", text: "⏳ Friend Request Sent", disabled: true });
    return h("button", { class: "btn add-friend-btn", text: "👋 Add Friend", onclick: () => send({ type: "friend_request", username: u.username }) });
  }

  // =====================================================================
  // Messages
  // =====================================================================
  const box = () => $("#messages");
  const isNearBottom = (px = 150) => box().scrollHeight - box().scrollTop - box().clientHeight < px;
  const scrollToBottom = () => (box().scrollTop = box().scrollHeight);
  function stickToBottom() {
    if (isNearBottom(500)) scrollToBottom();
  }

  function renderMessages(keepScroll = false) {
    const el = box();
    // profile themes: a Turbo member's banner colour tints your DMs with them
    const partner = isDm(S.channel) ? userOf(dmPartner(S.channel)) : null;
    const tint = partner?.turbo && /^#[0-9a-f]{6}$/i.test(partner.bannerColor || "") ? partner.bannerColor : null;
    el.classList.toggle("themed", !!tint);
    if (tint) el.style.setProperty("--tint", tint);
    else el.style.removeProperty("--tint");
    const top = el.scrollTop;
    const atBottom = isNearBottom();
    const list = S.msgs.get(S.channel) || [];
    const nodes = [];
    if (S.hasMore.get(S.channel)) nodes.push(h("div", { class: "load-more", id: "load-more", text: "scroll up for older messages" }));
    else {
      if (isDm(S.channel)) {
        const u = userOf(dmPartner(S.channel));
        nodes.push(h("div", { class: "chan-welcome" },
          avatarEl(u, 80),
          h("h1", { text: nameOf(u) }),
          h("p", { text: `This is the beginning of your chat with @${u.username}. Only you two can see it.` }),
          u.turbo && u.bannerColor ? h("p", { class: "themed-note", text: `✨ Tinted with ${nameOf(u)}'s profile theme` }) : null));
      } else if (isGroup(S.channel)) {
        const g = groupOfChannel(S.channel);
        nodes.push(h("div", { class: "chan-welcome" },
          g ? groupAvatar(g, 80) : null,
          h("h1", { text: channelTitle() }),
          h("p", { text: "Welcome to the beginning of this group chat. Only the people in it can see it." })));
      } else if (isThread(S.channel) && S.starters.get(S.channel)) {
        const st = S.starters.get(S.channel), t = S.threads.get(S.channel);
        const forum = t && isForumChannel(t.channel);
        nodes.push(h("div", { class: "thread-starter" + (forum ? " forum" : "") },
          forum ? h("h1", { class: "ts-title", text: t.name }) : h("div", { class: "ts-label", text: "Thread started from" }),
          forum ? forumTagChips(t) : null,
          Object.assign(messageEl(st, false), { className: "msg starter-msg" })));
      } else if (isServerChannel(S.channel)) {
        nodes.push(h("div", { class: "chan-welcome" },
          h("div", { class: "big-hash" }, glyphEl(S.channel, isForumChannel(S.channel) ? "forum" : "text")),
          h("h1", { text: `Welcome to #${channelTitle()}!` }),
          h("p", { text: `This is the start of the #${channelTitle()} channel in ${serverOfChannel(S.channel)?.name || "this hub"}.` })));
      } else {
        nodes.push(h("div", { class: "chan-welcome" },
          h("div", { class: "big-hash" }, glyphEl(S.channel, isForumChannel(S.channel) ? "forum" : "text")),
          h("h1", { text: `Welcome to #${S.channel}!` }),
          h("p", { text: `This is the start of #${S.channel}, the one chat everyone's in. 🌍 Add friends to DM them.` })));
      }
    }
    let prev = null;
    for (const m of list) {
      if (!prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString()) {
        nodes.push(h("div", { class: "day-divider" }, h("span", { text: dayPill(m.ts) })));
        prev = null;
      }
      nodes.push(messageEl(m, isGrouped(prev, m)));
      prev = m;
    }
    for (const q of S.outbox.filter((x) => x.channel === S.channel)) {
      const row = messageEl({ id: q.id, channel: q.channel, userId: S.me.id, kind: "text", text: q.text, ts: q.ts, edited: null, reactions: {}, attachments: [], replyTo: null, pinned: false }, false);
      row.classList.add("pending");
      row.querySelector(".msg-content")?.append(h("div", { class: "pending-note" }, ic("clock"), "Waiting to send"));
      nodes.push(row);
    }
    el.replaceChildren(...nodes);
    renderSeen();
    if (keepScroll) el.scrollTop = atBottom ? el.scrollHeight : top;
  }

  /** read receipts: "Seen" under your latest DM message once they've read it */
  function renderSeen() {
    $$("#messages .seen-mark").forEach((e) => e.remove());
    const seen = isDm(S.channel) && S.seen.get(S.channel);
    if (!seen) return;
    const list = S.msgs.get(S.channel) || [];
    const last = list[list.length - 1];
    if (!last || last.userId !== S.me.id || last.ts > seen) return;
    const row = $(`#messages .msg[data-id="${CSS.escape(last.id)}"]`);
    if (!row) return;
    const nearBottom = isNearBottom();
    row.after(h("div", { class: "seen-mark", title: stamp(seen) }, ic("check"), `Seen ${timeFmt.format(new Date(seen))}`));
    if (nearBottom) scrollToBottom();
  }

  /** "Today", "Yesterday", or the date */
  function dayPill(ts) {
    const d = new Date(ts), now = new Date();
    const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400e3);
    return days === 0 ? "Today" : days === 1 ? "Yesterday" : dateFmt.format(d);
  }
  const isGrouped = (prev, m) =>
    prev && !m.replyTo && prev.userId === m.userId && prev.webhook?.name === m.webhook?.name && m.kind === "text" && prev.kind === "text" && m.ts - prev.ts < GROUP_WINDOW;

  function appendMessage(m) {
    const list = S.msgs.get(S.channel) || [];
    const prev = list[list.length - 2];
    const el = box();
    if (!prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString()) {
      el.append(h("div", { class: "day-divider" }, h("span", { text: dayPill(m.ts) })));
      el.append(messageEl(m, false));
    } else {
      el.append(messageEl(m, isGrouped(prev, m)));
    }
    renderSeen();
  }

  // ---------- Translate: messages in your language ----------
  // S.tr: message id -> { loading } | { text, hidden } (the translation into your app language)
  S.tr = new Map();
  const trLang = () => (window.TMCLang?.lang) || "en";
  const AUTO_TR = "tmc-autotr";
  const autoTrChats = () => { try { return new Set(JSON.parse(localStorage.getItem(AUTO_TR) || "[]")); } catch { return new Set(); } };
  const isAutoTr = (c) => autoTrChats().has(c);
  function setAutoTr(c, on) {
    const set = autoTrChats();
    on ? set.add(c) : set.delete(c);
    localStorage.setItem(AUTO_TR, JSON.stringify([...set].slice(-200)));
  }
  /** worth translating: has words, and isn't one of yours */
  const canTranslate = (m) => S.ai && !!m.text && m.userId !== S.me?.id && /\p{L}{2}/u.test(m.text.replace(/https?:\/\/\S+|<a?:\w+:\w+>|[@#][\w.-]+/g, "")) && !m.poll && m.kind !== "action";
  function translateMsg(m, quiet) {
    if (!canTranslate(m)) return;
    const have = S.tr.get(m.id);
    if (have?.loading) return;
    if (have && have.src === m.text) { if (!quiet) { have.hidden = !have.hidden; rerenderMessage(m.id); } return; }
    S.tr.set(m.id, { loading: true, quiet, src: m.text });
    send({ type: "translate", id: m.id, to: trLang() });
    if (!quiet) rerenderMessage(m.id);
  }
  /** what goes under the message: the translation (or a note that it's coming) */
  function translationEl(m) {
    const t = S.tr.get(m.id);
    if (!t || t.hidden || t.error) return null;
    if (t.loading) return t.quiet ? null : h("div", { class: "msg-tr loading" }, ic("languages"), h("span", { text: L("translating…") }));
    if (t.src !== m.text) { if (isAutoTr(m.channel)) setTimeout(() => translateMsg(m, true), 0); return null; }
    // already in your language: nothing to show
    if (t.text.trim().toLowerCase() === m.text.trim().toLowerCase()) return null;
    return h("div", { class: "msg-tr", lang: trLang() },
      h("div", { class: "msg-tr-text" }, ...formatText(t.text)),
      h("div", { class: "msg-tr-foot" }, ic("languages"), h("span", { text: L("Translated") }), " · ",
        h("a", { text: L("Show original"), onclick: () => { t.hidden = true; rerenderMessage(m.id); } })));
  }
  function onTranslated(d) {
    const t = S.tr.get(d.id);
    if (d.error) {
      S.tr.set(d.id, { error: true, src: t?.src });
      if (!t?.quiet) toast(d.error);
    } else S.tr.set(d.id, { text: d.text, src: t?.src ?? null });
    const list = S.msgs.get(S.channel) || [];
    const m = list.find((x) => x.id === d.id);
    if (m && S.tr.get(d.id).src == null) S.tr.get(d.id).src = m.text;
    if (m) rerenderMessage(d.id);
  }
  /** the header button: translate everything new in this chat as it arrives */
  function autoTrButton(c, textChat) {
    let b = $("#autotr-btn");
    if (!b) {
      b = h("button", { class: "icon-btn hidden", id: "autotr-btn" }, ic("languages"));
      $("#mute-chat-btn")?.after(b);
      b.addEventListener("click", () => {
        const on = !isAutoTr(S.channel);
        setAutoTr(S.channel, on);
        toast(on ? "auto-translate on for this chat 🌐" : "auto-translate off");
        renderHeader();
        renderMessages();
      });
    }
    b.classList.toggle("hidden", !(S.ai && textChat));
    b.classList.toggle("on", isAutoTr(c));
    b.title = isAutoTr(c) ? "Turn off auto-translate" : "Auto-translate this chat";
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(isAutoTr(c)));
  }

  function rerenderMessage(id) {
    const old = $(`.msg[data-id="${CSS.escape(id)}"]`);
    if (!old) return;
    const list = S.msgs.get(S.channel);
    const i = list.findIndex((x) => x.id === id);
    old.replaceWith(messageEl(list[i], isGrouped(list[i - 1], list[i]) && !old.previousElementSibling?.classList.contains("day-divider")));
  }

  function messageEl(m, grouped) {
    const u = authorOf(m);
    const mine = m.userId === S.me.id;
    if (isBlocked(m.userId) && !revealed.has(m.id)) {
      return h("div", { class: "msg blocked-msg", dataset: { id: m.id, user: m.userId } },
        h("div", { class: "gutter-icon", text: "🚫" }),
        h("div", { class: "msg-content" }, "Blocked message · ", h("a", { text: "show", onclick: () => { revealed.add(m.id); rerenderMessage(m.id); } })));
    }
    const row = h("div", {
      class: ["msg", grouped && "grouped", mine && !m.webhook && "mine", m.kind === "action" && "action", !mine && mentionsMe(m.text, m.channel, m.userId) && "mentioned"].filter(Boolean).join(" "),
      dataset: { id: m.id, user: m.userId },
    });

    if (grouped) row.append(h("div", { class: "gutter", text: timeFmt.format(new Date(m.ts)), title: stamp(m.ts) }));
    else {
      const av = avatarEl(u, 40);
      if (!m.webhook) av.addEventListener("click", () => showProfile(u.id, av));
      row.append(av);
    }

    const content = h("div", { class: "msg-content" });
    if (m.replyTo) content.append(replyLine(m.replyTo, m.channel));
    if (m.replyTo && !mine && m.replyTo.userId === S.me.id) row.classList.add("mentioned");
    if (m.pinned) row.classList.add("is-pinned");
    if (!grouped) {
      content.append(h("div", { class: "msg-head" },
        Object.assign(styledName(u, nameIn(u, m.channel), "msg-author", roleColor(u, m.channel)), { onclick: (e) => !m.webhook && showProfile(u.id, e.currentTarget) }),
        m.webhook ? h("span", { class: "bot-tag", title: m.webhook.bot ? "A bot in this hub" : "Posted by a webhook (another app)", text: "BOT" }) : null,
        !m.webhook && u.admin && baseKey(m.channel) === GLOBAL ? adminTag() : null,
        mine && !m.webhook ? h("span", { class: "you-tag", text: "YOU" }) : null,
        u.turbo ? h("span", { class: "turbo-mini", title: "TMC Turbo", text: "⚡" }) : null,
        !m.webhook && isBirthdayToday(u) ? h("span", { class: "bday-mini", title: "It's their birthday today!", text: "🎂" }) : null,
        h("span", { class: "msg-time", text: stamp(m.ts) }),
        m.pinned ? h("span", { class: "pin-mark", title: "Pinned", text: "📌" }) : null,
        isSaved(m.id) ? h("span", { class: "saved-mark", title: S.saved.get(m.id).remindAt && !S.saved.get(m.id).reminded ? `${L("Reminder")}: ${remindLabel(S.saved.get(m.id).remindAt)}` : L("Saved") }, ic(S.saved.get(m.id).remindAt && !S.saved.get(m.id).reminded ? "alarm-clock" : "bookmark")) : null));
    }

    if (S.editing === m.id) {
      content.append(editBox(m));
    } else {
      if (m.forwarded) {
        const f = m.forwarded;
        content.append(h("div", { class: "fwd-head" }, ic("forward"), "Forwarded",
          f.userId ? h("span", { text: ` from ${nameOf(userOf(f.userId))}` }) : null, f.ts ? h("span", { class: "msg-time", text: ` · ${stamp(f.ts)}` }) : null));
      }
      if (m.poll) content.append(pollEl(m));
      else if (m.text || m.kind === "action") {
        const text = h("div", { class: "msg-text" + (m.kind === "text" && isJumbo(m.text) ? " jumbo" : "") });
        if (m.kind === "action") text.append(h("b", { text: nameOf(u) + " " }));
        text.append(...formatText(m.text));
        if (m.edited) text.append(h("span", { class: "edited", title: stamp(m.edited), text: "(edited)" }));
        content.append(text);
        if (m.kind === "text") {
          if (!mine && isAutoTr(m.channel) && !S.tr.has(m.id)) setTimeout(() => translateMsg(m, true), 0);
          const tr = translationEl(m);
          if (tr) content.append(tr);
        }
      }
    }
    if (m.attachments?.length) content.append(attachmentsEl(m.attachments));
    if (m.sticker && dataSaver() && !tapLoaded.has(m.sticker.id)) {
      const ph = h("button", { type: "button", class: "att-saver sticker-saver", onclick: () => { tapLoaded.add(m.sticker.id); rerenderMessage(m.id); } },
        h("span", { class: "saver-ic", text: "✨" }), h("span", { class: "saver-text" }, h("b", { text: L("Tap to load") }), h("small", { text: m.sticker.name })));
      content.append(ph);
    } else if (m.sticker) {
      const st = h("img", { class: "sticker", src: `/api/media/${m.sticker.id}`, alt: m.sticker.name, title: m.sticker.name, loading: "lazy", onload: () => stickToBottom() });
      st.addEventListener("error", () => st.replaceWith(h("div", { class: "sticker-gone", text: `[sticker: ${m.sticker.name}]` })), { once: true });
      content.append(st);
    }
    if (m.embed) content.append(embedEl(m.embed));
    if (m.buttons?.length) content.append(botButtonsEl(m));

    const reactions = h("div", { class: "reactions" });
    for (const [emoji, who] of Object.entries(m.reactions || {})) {
      reactions.append(h("button", {
        class: "reaction" + (who.includes(S.me.id) ? " mine" : ""),
        title: who.map((id) => nameOf(userOf(id))).join(", ") + ` reacted with ${plainEmoji(emoji)}`,
        onclick: () => send({ type: "react", id: m.id, emoji }),
      }, CUSTOM_EMOJI_ONE.test(emoji) ? customEmojiEl(emoji, "cemoji react") : h("span", { text: emoji }), h("span", { text: who.length })));
    }
    if (reactions.childElementCount) content.append(reactions);
    if (m.thread) {
      const t = S.threads.get(m.thread.key) || m.thread;
      content.append(h("button", { class: "thread-pill", onclick: () => openChannel(t.key) },
        ic("message"), h("b", { text: t.name }),
        h("span", { text: t.count ? `${t.count} message${t.count === 1 ? "" : "s"} · ${timeAgo(t.lastTs)}` : "no replies yet" }), ic("chevron-right")));
    }
    row.append(content);

    const actions = h("div", { class: "msg-actions" });
    for (const emoji of S.quick.slice(0, 4)) {
      actions.append(h("button", { class: "quick-react", title: `React ${emoji}`, text: emoji, onclick: () => send({ type: "react", id: m.id, emoji }) }));
    }
    actions.append(h("button", {
      title: "Add Reaction",
      onclick: (e) => {
        actions.classList.add("pinned");
        openEmojiPicker(e.currentTarget, (emoji) => send({ type: "react", id: m.id, emoji }), () => actions.classList.remove("pinned"));
      },
    }, ic("smile-plus")));
    actions.append(h("button", { title: "Reply", onclick: () => startReply(m) }, ic("reply")));
    if (canTranslate(m)) actions.append(h("button", { title: "Translate", onclick: () => translateMsg(m) }, ic("languages")));
    if (m.kind !== "action") {
      actions.append(h("button", { title: isSaved(m.id) ? "Remove from Saved" : "Save", class: isSaved(m.id) ? "on" : "", onclick: () => toggleSave(m) }, ic("bookmark")));
      actions.append(h("button", { title: "Remind me", onclick: (e) => { e.stopPropagation(); actions.classList.add("pinned"); remindMenu(m, e.currentTarget); setTimeout(() => actions.classList.remove("pinned"), 4000); } }, ic("alarm-clock")));
    }
    if (canForward(m)) actions.append(h("button", { title: "Forward", onclick: () => forwardDialog(m) }, ic("forward")));
    if (canThread(m)) actions.append(h("button", { title: m.thread ? "Open Thread" : "Create Thread", onclick: () => threadFrom(m) }, ic("message")));
    if (canPinHere(m.channel)) actions.append(h("button", { title: m.pinned ? "Unpin" : "Pin", onclick: () => send({ type: m.pinned ? "unpin" : "pin", id: m.id }) }, ic("pin")));
    if (mine && m.kind === "text" && !m.poll) actions.append(h("button", { title: "Edit", onclick: () => startEdit(m.id) }, ic("pencil")));
    if (canRemove(m)) actions.append(h("button", { title: mine ? "Delete" : "Delete (moderator)", onclick: (e) => confirmDelete(m, e.shiftKey) }, ic("trash")));
    if (!mine && m.kind !== "action") actions.append(h("button", { title: "Report", class: "report-btn", onclick: () => reportDialog(m) }, ic("flag")));
    row.append(actions);
    // phones: long-press (Android fires "contextmenu" for it) opens the message sheet
    row.addEventListener("contextmenu", (e) => {
      if (!isTouch && !isMobile()) return;
      if (e.target.closest("a, .edit-box")) return;
      e.preventDefault();
      openMessageSheet(m, row);
    });
    return row;
  }

  // ---------- threads ----------
  const canThread = (m) => !isThread(m.channel) && !isDm(m.channel) && m.kind !== "action" && !$("#input").disabled;
  function threadFrom(m) {
    if (m.thread) return openChannel(m.thread.key);
    const name = h("input", { class: "input", maxlength: 60, value: plainEmoji(m.text || "").slice(0, 40), placeholder: "Thread name" });
    modal("Create Thread", [h("p", { class: "hint", text: "Keep a side conversation going without filling up the chat." }), field("Thread Name", name)],
      [{ text: "Cancel" }, { text: "Create", cls: "brand", run: () => send({ type: "thread_create", messageId: m.id, name: name.value }) }]);
    if (innerWidth > 760) setTimeout(() => name.select(), 50);
  }
  function timeAgo(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }

  /** phones: long-press a message for reactions, copy, edit and delete */
  function openMessageSheet(m, row) {
    const mine = m.userId === S.me.id;
    const pop = $("#popout");
    popoutFor = "msg:" + m.id;
    row?.classList.add("pressed");
    const item = (icon, label, fn, danger) =>
      h("button", { class: "menu-item" + (danger ? " danger" : ""), onclick: () => { closePopout(); setTimeout(fn, 0); } },
        menuIcon(icon), h("div", { text: label }));
    fill(pop, h("div", { class: "msg-sheet" },
      h("div", { class: "sheet-handle" }),
      h("div", { class: "sheet-preview", text: `${nameOf(authorOf(m))}: ${m.text}` }),
      h("div", { class: "sheet-reacts" },
        ...S.quick.slice(0, 7).map((emoji) => h("button", { text: emoji, onclick: () => { send({ type: "react", id: m.id, emoji }); closePopout(); } })),
        h("button", { title: "More emoji", onclick: () => { closePopout(); setTimeout(() => openEmojiPicker(document.body, (emoji) => send({ type: "react", id: m.id, emoji })), 0); } }, ic("smile-plus"))),
      h("div", { class: "sheet-group" },
        m.text ? item("copy", "Copy Text", () => copyText(m.text)) : null,
        canTranslate(m) ? item("languages", "Translate", () => translateMsg(m)) : null,
        m.kind !== "action" ? item("bookmark", isSaved(m.id) ? "Remove from Saved" : "Save", () => toggleSave(m)) : null,
        m.kind !== "action" ? item("alarm-clock", "Remind me", () => remindMenu(m, document.body)) : null,
        ...(() => {
          const imgs = (m.attachments || []).filter((a) => a.mime?.startsWith("image/"));
          return imgs.length ? [item("image", imgs.length > 1 ? "View Images" : "View Image", () => openLightbox(imgs, 0))] : [];
        })(),
        m.webhook ? null : item("user", "View Profile", () => showProfile(m.userId, document.body)),
        item("reply", "Reply", () => startReply(m)),
        canForward(m) ? item("forward", "Forward", () => forwardDialog(m)) : null,
        canThread(m) ? item("message", m.thread ? "Open Thread" : "Create Thread", () => threadFrom(m)) : null,
        canPinHere(m.channel) ? item("pin", m.pinned ? "Unpin Message" : "Pin Message", () => send({ type: m.pinned ? "unpin" : "pin", id: m.id })) : null,
        mine && m.kind === "text" ? item("pencil", "Edit Message", () => startEdit(m.id)) : null,
        canRemove(m) ? item("trash", mine ? "Delete Message" : "Delete Message (moderator)", () => confirmDelete(m, false), true) : null,
        !mine && m.kind !== "action" ? item("flag", "Report Message", () => reportDialog(m), true) : null)));
    pop.classList.remove("hidden");
    place(pop, () => {});
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = h("textarea", { style: { position: "fixed", opacity: "0" } });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast("copied 📋");
  }

  // ---------- replies ----------
  function startReply(m) {
    S.replyTo = m;
    const u = userOf(m.userId);
    fill($("#reply-bar"),
      h("span", {}, "Replying to ", h("b", { text: nameOf(u) })),
      h("span", { class: "reply-snippet", text: m.text ? plainEmoji(m.text).slice(0, 80) : m.sticker ? `sticker: ${m.sticker.name}` : m.attachments?.length ? "🖼️ image" : "" }),
      h("button", { class: "icon-btn small", title: "Cancel reply", onclick: clearReply }, ic("x")));
    $("#reply-bar").classList.remove("hidden");
    $("#input").focus();
  }
  function clearReply() {
    S.replyTo = null;
    $("#reply-bar")?.classList.add("hidden");
  }
  /** the little quote above a reply */
  function replyLine(rt, channel) {
    if (rt.missing) return h("div", { class: "reply-line missing", text: "↪ Original message was deleted" });
    const u = userOf(rt.userId);
    const av = avatarEl(u, 16);
    return h("div", { class: "reply-line", onclick: () => jumpTo(channel, rt.id) },
      h("span", { class: "reply-curve" }), av,
      h("b", { text: nameOf(u) }),
      h("span", { class: "reply-snippet", text: plainEmoji(rt.text) || (rt.attachments ? "🖼️ image" : "sticker") }));
  }

  // ---------- jumping to a message (replies, pins, search) ----------
  function flashMessage(id) {
    const el = id && $(`.msg[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1800);
  }
  function jumpTo(channel, id) {
    if (channel !== S.channel) openChannel(channel);
    if ((S.msgs.get(channel) || []).some((m) => m.id === id)) return flashMessage(id);
    send({ type: "history", channel, around: id });
  }
  function jumpToPresent() {
    S.detached.delete(S.channel);
    S.msgs.delete(S.channel);
    renderJumpBar();
    $("#messages").replaceChildren(h("div", { class: "load-more", text: "loading…" }));
    send({ type: "history", channel: S.channel });
  }
  function renderJumpBar() {
    $("#jump-present")?.classList.toggle("hidden", !S.detached.has(S.channel));
  }

  // ---------- pins ----------
  function showPins() {
    modal(`📌 Pinned in ${channelTitle()}`, [h("div", { id: "pins-list", class: "result-list" }, h("p", { class: "hint", text: "loading…" }))], [{ text: "Close", cls: "brand" }], { wide: true });
    send({ type: "pins", channel: S.channel });
  }
  function renderPins(m) {
    const box = $("#pins-list");
    if (!box) return;
    fill(box, ...m.messages.map((msg) => resultRow(msg, false, canPinHere(msg.channel) ? () => send({ type: "unpin", id: msg.id }) : null)),
      m.messages.length ? null : h("p", { class: "hint", text: "nothing pinned yet. Pin a message from its ⋯ / hover menu." }));
  }

  // ---------- search ----------
  let lastSearch = "";
  function showSearch() {
    const q = h("input", { class: "input", id: "search-input", placeholder: "search messages", autocomplete: "off", value: lastSearch });
    const scope = h("select", { class: "input search-scope" },
      h("option", { value: "chat", text: `In ${isDm(S.channel) ? "this DM" : isGroup(S.channel) ? "this group" : `#${channelTitle()}`}` }),
      h("option", { value: "all", text: "All my chats" }));
    let t;
    const go = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        lastSearch = q.value;
        send({ type: "search", query: q.value, channel: scope.value === "chat" ? S.channel : undefined });
      }, 250);
    };
    q.addEventListener("input", go);
    scope.addEventListener("change", go);
    // quick filters: tap to add them to the search
    const chip = (label, add) => h("button", { type: "button", class: "search-chip", text: label, onclick: () => {
      q.value = (q.value.trim() + " " + add).trim() + (add.endsWith(":") ? "" : " ");
      q.focus();
      go();
    } });
    const chips = h("div", { class: "search-chips" },
      chip("from: someone", "from:"), chip("from me", "from:me"), chip("mentions me", "mentions:me"), chip("in: channel", "in:#"),
      chip("has: image", "has:image"), chip("has: link", "has:link"), chip("has: poll", "has:poll"), chip("pinned", "pinned:yes"),
      chip("before: date", `before:${new Date().toISOString().slice(0, 10)}`), chip("after: date", "after:"));
    modal("🔍 Search", [h("div", { class: "search-row" }, q, scope), chips,
      h("p", { class: "hint search-help", text: "Mix filters with words, e.g. pizza from:bean has:image after:2026-12-01" }),
      h("div", { id: "search-results", class: "result-list" })], [{ text: "Close", cls: "brand" }], { wide: true });
    q.focus();
    if (q.value) go();
  }
  function renderSearch(m) {
    const box = $("#search-results");
    if (!box) return;
    const tooShort = m.query.trim().length < 2;
    fill(box, tooShort ? h("p", { class: "hint", text: "type at least 2 characters, or use a filter" }) : null,
      ...m.results.map((msg) => resultRow(msg, !m.scope, null, m.text || "")),
      !tooShort && !m.results.length ? h("p", { class: "hint", text: "no messages found 🤷" }) : null);
  }
  // ---------- mentions inbox (and Saved) ----------
  function showInbox(tab = "mentions") {
    const tabs = h("div", { class: "inbox-tabs", role: "tablist" },
      ...[["mentions", "at", "Mentions"], ["saved", "bookmark", "Saved"]].map(([id, icon, label]) =>
        h("button", { class: id === tab ? "active" : "", role: "tab", "aria-selected": String(id === tab), dataset: { tab: id }, onclick: () => pick(id) }, ic(icon), h("span", { text: label }))));
    const hint = h("p", { class: "hint" });
    const list = h("div", { id: "inbox-list", class: "result-list" });
    function pick(id) {
      tab = id;
      tabs.querySelectorAll("button").forEach((b) => { b.classList.toggle("active", b.dataset.tab === id); b.setAttribute("aria-selected", String(b.dataset.tab === id)); });
      list.dataset.tab = id;
      if (id === "mentions") {
        hint.textContent = "Where you were @mentioned or replied to in the last 30 days.";
        fill(list, h("p", { class: "hint", text: "loading…" }));
        send({ type: "mentions" });
      } else {
        hint.textContent = "Messages you saved, and the ones you asked to be reminded about.";
        renderSaved();
        send({ type: "saved" });
      }
    }
    modal("Inbox", [tabs, hint, list], [{ text: "Close", cls: "brand" }], { wide: true });
    pick(tab);
  }
  function renderInbox(m) {
    const box = $("#inbox-list");
    if (!box || box.dataset.tab === "saved") return;
    fill(box, ...m.results.map((msg) => resultRow(msg, true)), m.results.length ? null : h("div", { class: "friends-empty" }, h("div", { class: "big", text: "📭" }), h("p", { text: "no mentions yet" })));
  }
  $("#inbox-btn").addEventListener("click", showInbox);

  // ---------- Saved messages & reminders ----------
  S.saved = new Map(); // message id -> { messageId, savedAt, remindAt, reminded, message }
  function setSaved(items) {
    const before = new Set(S.saved.keys());
    S.saved = new Map(items.map((x) => [x.messageId, x]));
    renderSaved();
    // the bookmark on any message whose saved state changed
    for (const id of new Set([...before, ...S.saved.keys()])) if (before.has(id) !== S.saved.has(id)) rerenderMessage(id);
  }
  const isSaved = (id) => S.saved.has(id);
  function remindLabel(at) {
    const d = new Date(at), now = new Date();
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    const day = d.toDateString() === now.toDateString() ? L("Today") : d.toDateString() === tomorrow.toDateString() ? L("Tomorrow") : shortDate.format(d);
    return `${day} ${timeFmt.format(d)}`;
  }
  function savedRow(x) {
    const remove = h("button", { class: "icon-btn small", title: "Remove from Saved", onclick: (e) => { e.stopPropagation(); send({ type: "unsave", id: x.messageId }); } }, ic("x"));
    const chip = x.remindAt ? h("span", { class: "remind-chip" + (x.reminded ? " done" : "") }, ic("alarm-clock"),
      h("span", { text: x.reminded ? L("Reminded") : remindLabel(x.remindAt) })) : null;
    if (!x.message) {
      return h("div", { class: "result-row gone" }, h("div", { class: "result-body" },
        h("div", { class: "result-text", text: L("This message isn't there any more.") })), chip, remove);
    }
    const row = resultRow(x.message, true);
    row.append(...[chip, remove].filter(Boolean));
    return row;
  }
  function renderSaved() {
    const box = $("#inbox-list");
    if (!box || box.dataset.tab !== "saved") return;
    const items = [...S.saved.values()];
    const soon = items.filter((x) => x.remindAt && !x.reminded);
    const rest = items.filter((x) => !(x.remindAt && !x.reminded));
    fill(box,
      soon.length ? h("div", { class: "group-title", text: L("Reminders") }) : null, ...soon.map(savedRow),
      rest.length && soon.length ? h("div", { class: "group-title", text: L("Saved") }) : null, ...rest.map(savedRow),
      items.length ? null : h("div", { class: "friends-empty" }, h("div", { class: "big", text: "🔖" }),
        h("p", { text: "Nothing saved yet. Save a message or ask to be reminded about it from its menu." })));
  }
  function onReminder(item) {
    S.saved.set(item.messageId, item);
    renderSaved();
    const m = item.message;
    tmcSound("mention");
    toast(m ? `⏰ ${L("Reminder")}: ${nameOf(userOf(m.userId))}: ${(m.text || "📎").slice(0, 80)}` : `⏰ ${L("Reminder")}`, m ? { action: L("Open"), run: () => jumpTo(m.channel, m.id) } : undefined);
  }
  function toggleSave(m) {
    if (isSaved(m.id)) { send({ type: "unsave", id: m.id }); toast("removed from Saved"); }
    else { send({ type: "save", id: m.id }); toast("saved 🔖 find it in Inbox → Saved"); }
  }
  /** "remind me about this": a few quick times, or pick one */
  function remindMenu(m, anchor) {
    const at = (fn) => { const d = new Date(); fn(d); return d.getTime(); };
    const set = (t) => { send({ type: "save", id: m.id, remindAt: t }); toast(`⏰ ${L("I'll remind you")} ${remindLabel(t)}`); };
    const nineAm = (d, add) => { d.setDate(d.getDate() + add); d.setHours(9, 0, 0, 0); };
    const nextMonday = (d) => nineAm(d, ((8 - d.getDay()) % 7) || 7);
    const cur = S.saved.get(m.id);
    showMenu(anchor, [
      { icon: "alarm-clock", text: "In 20 minutes", run: () => set(Date.now() + 20 * 60e3) },
      { icon: "alarm-clock", text: "In 1 hour", run: () => set(Date.now() + 3600e3) },
      { icon: "alarm-clock", text: "In 3 hours", run: () => set(Date.now() + 3 * 3600e3) },
      { icon: "alarm-clock", text: "Tomorrow morning", run: () => set(at((d) => nineAm(d, 1))) },
      { icon: "alarm-clock", text: "Next week", run: () => set(at(nextMonday)) },
      { icon: "calendar", text: "Pick a time…", run: () => {
        const input = h("input", { class: "input", type: "datetime-local" });
        const pad = (n) => String(n).padStart(2, "0");
        const d = new Date(Date.now() + 3600e3);
        input.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        modal("Remind me", [field("When", input)], [{ text: "Cancel" }, { text: "Set Reminder", cls: "brand", run: () => {
          const t = new Date(input.value).getTime();
          if (!Number.isFinite(t) || t < Date.now() + 60e3) { toast("pick a time at least a minute from now"); return false; }
          set(t);
        } }]);
      } },
      cur?.remindAt && !cur.reminded ? { icon: "x", text: "Cancel Reminder", run: () => send({ type: "save", id: m.id }) } : null,
    ].filter(Boolean));
  }

  /** one message in the search / pins list */
  function resultRow(msg, showChat, unpin, highlight) {
    const u = userOf(msg.userId);
    const text = h("div", { class: "result-text" });
    const body = plainEmoji(msg.text) || (msg.sticker ? `sticker: ${msg.sticker.name}` : msg.attachments?.length ? "🖼️ image" : "");
    if (highlight) {
      const lower = body.toLowerCase(), q = highlight.toLowerCase();
      let i = 0, at;
      while ((at = lower.indexOf(q, i)) >= 0) {
        text.append(body.slice(i, at), h("mark", { text: body.slice(at, at + q.length) }));
        i = at + q.length;
      }
      text.append(body.slice(i));
    } else text.textContent = body;
    return h("div", { class: "result-row", onclick: () => { $("#modal-backdrop").click(); jumpTo(msg.channel, msg.id); } },
      avatarEl(u, 32),
      h("div", { class: "result-body" },
        h("div", { class: "result-head" }, h("b", { text: nameOf(u) }),
          showChat ? h("span", { class: "result-chat", text: ` in ${isDm(msg.channel) ? "@" : isGroup(msg.channel) ? "" : "#"}${channelTitle(msg.channel)}` }) : null,
          h("span", { class: "msg-time", text: ` ${stamp(msg.ts)}` })),
        text),
      unpin ? h("button", { class: "icon-btn small", title: "Unpin", onclick: (e) => { e.stopPropagation(); unpin(); e.currentTarget.closest(".result-row").remove(); } }, ic("x")) : null);
  }

  // ---------- mute ----------
  function muteMenu(target, anchor) {
    const set = (minutes) => send({ type: "mute", target, minutes });
    showMenu(anchor, [
      { icon: "bell-off", text: "For 15 minutes", run: () => set(15) },
      { icon: "bell-off", text: "For 1 hour", run: () => set(60) },
      { icon: "bell-off", text: "For 8 hours", run: () => set(480) },
      { icon: "bell-off", text: "For 24 hours", run: () => set(1440) },
      { icon: "bell-off", text: "Until I turn it back on", run: () => set(null) },
    ]);
  }

  function startEdit(id) {
    S.editing = id;
    rerenderMessage(id);
    const ta = $(`.msg[data-id="${CSS.escape(id)}"] .edit-box`);
    if (ta) {
      ta.focus();
      ta.selectionStart = ta.value.length;
    }
  }

  function editBox(m) {
    const finish = (save) => {
      if (save && ta.value.trim() && ta.value.trim() !== plainEmoji(m.text)) send({ type: "edit", id: m.id, text: withCustomEmoji(ta.value) });
      S.editing = null;
      rerenderMessage(m.id);
    };
    const ta = h("textarea", { class: "edit-box", rows: Math.min(8, m.text.split("\n").length + 1), maxlength: S.me.turbo ? 4000 : 2000 });
    ta.value = plainEmoji(m.text);
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(true); }
      if (e.key === "Escape") { e.preventDefault(); finish(false); }
    });
    return h("div", {}, ta, h("div", { class: "edit-hint" },
      "escape to ", h("a", { text: "cancel", onclick: () => finish(false) }), " • enter to ", h("a", { text: "save", onclick: () => finish(true) })));
  }

  function confirmDelete(m, skip) {
    if (skip) return send({ type: "delete", id: m.id });
    modal("Delete Message", [
      h("p", { text: "Are you sure you want to delete this message?" }),
      h("p", { class: "hint", text: "Tip: hold Shift while clicking 🗑️ to skip this." }),
    ], [{ text: "Cancel" }, { text: "Delete", cls: "danger", run: () => send({ type: "delete", id: m.id }) }]);
  }

  // load older messages when scrolling to the top
  $("#messages").addEventListener("scroll", () => {
    if (box().scrollTop < 120 && S.hasMore.get(S.channel) && !S.loadingOlder) {
      const first = (S.msgs.get(S.channel) || [])[0];
      if (!first) return;
      S.loadingOlder = true;
      send({ type: "history", channel: S.channel, before: first.ts });
    }
  });

  // =====================================================================
  // Typing indicator
  // =====================================================================
  function clearTyping(channel, userId) {
    S.typing.get(channel)?.delete(userId);
    renderTyping();
  }
  function renderTyping() {
    const map = S.typing.get(S.channel) || new Map();
    const now = Date.now();
    for (const [id, until] of map) if (until < now) map.delete(id);
    const names = [...map.keys()].map((id) => nameOf(userOf(id)));
    const el = $("#typing");
    if (!names.length) return el.replaceChildren();
    const dots = h("span", { class: "dots" }, h("i"), h("i"), h("i"));
    if (names.length > 3) return el.replaceChildren(dots, "Several people are typing…");
    const parts = [];
    names.forEach((n, i) => {
      if (i) parts.push(i === names.length - 1 ? " and " : ", ");
      parts.push(h("b", { text: n }));
    });
    el.replaceChildren(dots, ...parts, names.length > 1 ? " are typing…" : " is typing…");
  }
  setInterval(renderTyping, 1500);

  // =====================================================================
  // Composer
  // =====================================================================
  const input = $("#input");
  function autosize() {
    input.style.height = "auto";
    input.style.height = input.scrollHeight + "px";
    const max = S.me?.turbo ? 4000 : 2000;
    const left = max - input.value.length;
    const cc = $("#char-count");
    cc.textContent = left < 200 ? left : "";
    cc.classList.toggle("over", left < 0);
  }

  // =====================================================================
  // Images & GIFs
  // =====================================================================
  const MAX_FILES = 4;
  // The Android app's built-in picker (before 1.2.0) only uses the FIRST type in "accept", so a list
  // like "image/png,image/jpeg" would only let you pick PNGs. Inside the app, ask for any image instead
  // (unsupported formats get a clear message when picked).
  const IMAGE_ACCEPT = () => (inAndroidApp ? "image/*" : "image/png,image/jpeg,image/webp,image/gif");
  // picking several at once needs app 1.2.0+ (older versions only return the first)
  const canPickMany = () => !inAndroidApp || typeof window.TMCApp?.supportsMultiplePick === "function";
  /** biggest upload here: 8 MB, 50 MB with Turbo, or more in a boosted server */
  const maxBytes = () => Math.max((S.me?.turbo ? 50 : 8) * 1024 * 1024, (isServerChannel(S.channel) && serverOfChannel(S.channel)?.boost?.perks?.upload) || 0);
  const limitText = () => (maxBytes() > 8 * 1024 * 1024 ? fmtSize(maxBytes()) : "8 MB (50 MB with TMC Turbo ⚡)");
  const BLOCKED_FILES = /\.(exe|scr|bat|cmd|com|msi|msp|vbs|vbe|js|jse|wsf|wsh|ps1|psm1|jar|lnk|pif|hta|reg|cpl|dll|sys|apk|appx|msix|iso|img|vhd|vhdx|docm|xlsm|pptm)$/i;
  const isPicture = (f) => /^image\/(png|jpe?g|webp|gif)$/i.test(f.type);
  /** a file that isn't a picture: sent as it is (videos play in the chat, everything else downloads) */
  function prepareFile(file) {
    const name = file.name || "file";
    if (BLOCKED_FILES.test(name)) throw new Error(`${name}: for everyone's safety you can't send programs or scripts. Zip it first if you really need to`);
    if (!file.size) throw new Error(`${name} is empty`);
    if (file.size > maxBytes()) throw new Error(`${name} is ${fmtSize(file.size)}: the limit here is ${limitText()}`);
    return { blob: file, name, file: true };
  }
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  S.pending = []; // [{ blob, url, w, h, name }]
  let uploading = false;

  /** photos get shrunk to at most 1600px; GIFs are sent as-is so they keep animating */
  async function prepareImage(file) {
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
      const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || "");
      throw new Error(heic ? "that photo is HEIC, which browsers can't open. Set your camera to save as JPEG (\"Most compatible\") or send a screenshot of it"
        : `${file.name || "that file"}: you can send JPG, PNG, WebP or GIF images`);
    }
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      throw new Error(`couldn't read ${file.name || "that image"}`);
    }
    const w = bmp.width, hgt = bmp.height;
    const big = Math.max(w, hgt) > 1600;
    if (file.type === "image/gif" || (!big && file.size < 1_500_000)) {
      bmp.close?.();
      if (file.size > maxBytes()) throw new Error(`${file.name || "that file"} is ${fmtSize(file.size)}: the limit here is ${limitText()}`);
      return { blob: file, w, h: hgt };
    }
    const scale = Math.min(1, 1600 / Math.max(w, hgt));
    const c = h("canvas", { width: Math.round(w * scale), height: Math.round(hgt * scale) });
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
    if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return { blob, w: c.width, h: c.height };
  }

  async function addFiles(files) {
    if ($("#input").disabled) return toast("you can't send messages here");
    for (const file of [...files]) {
      if (S.pending.length >= MAX_FILES) { toast(`up to ${MAX_FILES} files per message`); break; }
      try {
        const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || "");
        const p = isPicture(file) || heic ? await prepareImage(file) : prepareFile(file);
        S.pending.push({ ...p, url: URL.createObjectURL(p.blob), name: file.name || (p.file ? "file" : "image") });
      } catch (e) {
        toast(e.message);
      }
    }
    renderTray();
    if (innerWidth > 760) input.focus();
  }

  function renderTray() {
    const tray = $("#attach-tray");
    tray.classList.toggle("hidden", !S.pending.length);
    fill(tray, ...S.pending.map((p, i) => h("div", { class: "tray-item" + (p.file ? " file" : "") },
      p.file ? h("div", { class: "tray-file" }, ic(fileIcon(p.name, p.blob.type)), h("span", { text: p.name })) : h("img", { src: p.url, alt: p.name }),
      h("button", { type: "button", class: "tray-x", title: "Remove", onclick: () => {
        URL.revokeObjectURL(p.url);
        S.pending.splice(i, 1);
        renderTray();
      } }, ic("x")),
      h("span", { class: "tray-size", text: fmtSize(p.blob.size) }))),
      uploading ? h("div", { class: "tray-status", id: "tray-status", text: "uploading…" }) : null);
  }

  /** upload with progress (fetch can't report upload progress) */
  function uploadOne(p, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/attachments?w=${p.w || ""}&h=${p.h || ""}&d=${p.d || ""}${p.file ? `&name=${encodeURIComponent(p.name)}` : ""}&channel=${encodeURIComponent(S.channel || "")}`);
      xhr.setRequestHeader("content-type", p.blob.type || "application/octet-stream");
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* not json */ }
        xhr.status < 300 ? resolve(data) : reject(new Error(data.error || `upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error("upload failed, check your connection"));
      xhr.send(p.blob);
    });
  }

  async function sendWithAttachments(text) {
    if (!isLive()) return toast("📡 files need a connection: they'll wait here until you're back");
    const channel = S.channel;
    uploading = true;
    renderTray();
    const total = S.pending.reduce((n, p) => n + p.blob.size, 0);
    let done = 0;
    const ids = [];
    try {
      for (const p of S.pending) {
        const res = await uploadOne(p, (f) => {
          const st = $("#tray-status");
          if (st) st.textContent = `uploading… ${Math.round(((done + f * p.blob.size) / total) * 100)}%`;
        });
        done += p.blob.size;
        ids.push(res.id);
      }
      send({ type: "send", channel, text, attachments: ids, replyTo: S.replyTo?.id });
      tmcSound("send");
      clearReply();
      for (const p of S.pending) URL.revokeObjectURL(p.url);
      S.pending = [];
      input.value = "";
      autosize();
    } catch (e) {
      toast(e.message);
    } finally {
      uploading = false;
      renderTray();
    }
  }

  /** link preview card */
  /** a bot's card: a title, text with formatting, and a coloured edge */
  function cardEl(e) {
    return h("div", { class: "embed-card bot-card", style: { borderLeftColor: e.color || "var(--brand)" } },
      h("div", { class: "embed-text" },
        e.title ? h("div", { class: "card-title", text: e.title }) : null,
        e.description ? h("div", { class: "card-body" }, ...formatText(e.description)) : null));
  }
  function botButtonsEl(m) {
    return h("div", { class: "bot-buttons" }, ...m.buttons.map((label) => h("button", { class: "bot-btn", onclick: (e) => {
      const btn = e.currentTarget;
      btn.classList.add("busy");
      setTimeout(() => btn.classList.remove("busy"), 1200);
      send({ type: "bot_button", id: m.id, label });
    } }, label)));
  }
  function embedEl(e) {
    if (e.card) return cardEl(e);
    const ytId = e.video && /(^|\.)(youtube\.com|youtu\.be)$/i.test(safe(() => new URL(e.url).hostname, "")) ? youtubeId(e.url) : null;
    const open = { href: e.url, target: "_blank", rel: "noopener noreferrer nofollow" };
    const big = e.image && (e.large || e.video);
    const img = e.image && !dataSaver() ? h("img", { src: e.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onload: () => stickToBottom(), onerror: (ev) => ev.target.closest(".embed-media, .embed-thumb")?.remove() }) : null;
    return h("div", { class: "embed-card" + (big ? " big" : ""), style: { borderLeftColor: e.color || "var(--bg-1)" } },
      h("div", { class: "embed-text" },
        h("div", { class: "embed-site", text: e.site || "" }),
        e.title ? h("a", { class: "embed-title", ...open, text: e.title }) : null,
        e.description ? h("div", { class: "embed-desc", text: e.description }) : null,
        big ? (ytId ? ytMedia(e, ytId, img) : h("a", { class: "embed-media", ...open }, img, e.video ? h("span", { class: "embed-play", text: "▶" }) : null)) : null),
      !big && img ? h("a", { class: "embed-thumb", ...open }, img) : null);
  }
  const ytStart = (url) => {
    const t = String(url).match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)s?/);
    return t ? Number(t[1] || 0) * 3600 + Number(t[2] || 0) * 60 + Number(t[3] || 0) : 0;
  };
  /** a YouTube video in a chat: tap to play it right here (YouTube's own player, privacy-enhanced mode) */
  function ytMedia(e, id, img) {
    const box = h("div", { class: "embed-media yt" + (/\/shorts\//.test(e.url) ? " yt-short" : "") });
    const play = () => {
      // only one video plays at a time
      document.querySelectorAll(".embed-media.yt.playing").forEach((other) => other !== box && other.stopVideo?.());
      const start = ytStart(e.url);
      const frame = h("iframe", {
        src: `${YT}/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1${start ? `&start=${start}` : ""}`,
        title: e.title || "YouTube video", allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true,
        referrerpolicy: "strict-origin-when-cross-origin",
      });
      box.classList.add("playing");
      fill(box, frame, h("div", { class: "yt-bar" },
        h("button", { class: "btn small-btn", title: "Close the player", onclick: () => box.stopVideo() }, ic("x"), "Close"),
        S.call && !LITE ? h("button", { class: "btn small-btn brand", title: "Everyone in your call watches it in sync", onclick: () => {
          box.stopVideo();
          send({ type: "watch", action: "load", videoId: id, position: start });
          toast("watching together in your call 📺");
        } }, ic("tv"), "Watch Together") : null,
        h("a", { class: "btn small-btn", href: e.url, target: "_blank", rel: "noopener noreferrer nofollow" }, "Open in YouTube")));
      stickToBottom();
    };
    const playBtn = h("button", { type: "button", class: "embed-play", title: "Play here", text: "▶", onclick: play });
    const still = img || h("div", { class: "yt-blank" });
    box.stopVideo = () => { box.classList.remove("playing"); fill(box, still, playBtn); };
    still.addEventListener("click", play);
    box.append(still, playBtn);
    return box;
  }

  /** a voice message player */
  function voiceEl(a) {
    const audio = new Audio();
    audio.preload = "none";
    audio.src = a.url;
    const fmt = (ms) => { const sec = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`; };
    const total = a.duration || 0;
    const btn = h("button", { type: "button", class: "vm-play", title: "Play", text: "▶" });
    const fillBar = h("div", { class: "vm-fill" });
    const time = h("span", { class: "vm-time", text: fmt(total) });
    const bar = h("div", { class: "vm-bar" }, fillBar);
    btn.onclick = () => (audio.paused ? audio.play().catch(() => toast("couldn't play that")) : audio.pause());
    audio.onplay = () => { btn.textContent = "⏸"; };
    audio.onpause = () => { btn.textContent = "▶"; };
    audio.ontimeupdate = () => {
      const dur = isFinite(audio.duration) ? audio.duration * 1000 : total;
      fillBar.style.width = dur ? `${Math.min(100, (audio.currentTime * 1000 / dur) * 100)}%` : "0";
      time.textContent = fmt(audio.currentTime * 1000);
    };
    audio.onended = () => { btn.textContent = "▶"; fillBar.style.width = "0"; time.textContent = fmt(total); };
    bar.onclick = (ev) => {
      const r = bar.getBoundingClientRect();
      const dur = isFinite(audio.duration) ? audio.duration : total / 1000;
      if (dur) { audio.currentTime = ((ev.clientX - r.left) / r.width) * dur; if (audio.paused) audio.play().catch(() => {}); }
    };
    const player = h("div", { class: "voice-msg" }, btn, h("span", { class: "vm-icon", text: "🎙️" }), bar, time);
    if (!S.ai || !a.id) return player;
    // "Show text": what was said, turned into text by the server
    const wrap = h("div", { class: "voice-wrap", dataset: { media: a.id } }, player);
    fillTranscript(wrap, a.id);
    return wrap;
  }
  // ---------- voice-message text ----------
  S.transcripts = new Map(); // media id -> { loading } | { text, open } | { error }
  function fillTranscript(wrap, mediaId) {
    const t = S.transcripts.get(mediaId);
    const old = wrap.querySelector(".vm-text-row");
    if (old) old.replaceWith();
    const showBtn = h("button", { type: "button", class: "vm-show-text", onclick: () => askTranscript(mediaId) }, ic("file-text"), L("Show text"));
    let row;
    if (!t || t.error || (t.text != null && !t.open)) row = h("div", { class: "vm-text-row" }, showBtn);
    else if (t.loading) row = h("div", { class: "vm-text-row" }, h("span", { class: "vm-text loading" }, ic("file-text"), L("turning it into text…")));
    else {
      row = h("div", { class: "vm-text-row" }, h("div", { class: "vm-text" },
        h("div", { text: t.text || L("(nothing was said)") }),
        h("a", { class: "vm-hide", text: L("Hide text"), onclick: () => { t.open = false; refreshTranscript(mediaId); } })));
    }
    wrap.append(row);
  }
  function refreshTranscript(mediaId) {
    $$(`.voice-wrap[data-media="${CSS.escape(mediaId)}"]`).forEach((w) => fillTranscript(w, mediaId));
  }
  function askTranscript(mediaId) {
    const t = S.transcripts.get(mediaId);
    if (t?.text != null) { t.open = true; return refreshTranscript(mediaId); }
    if (t?.loading) return;
    S.transcripts.set(mediaId, { loading: true });
    send({ type: "transcribe", mediaId });
    refreshTranscript(mediaId);
  }
  function onTranscript(d) {
    if (d.error) { S.transcripts.set(d.mediaId, { error: true }); toast(d.error); }
    else S.transcripts.set(d.mediaId, { text: d.text, open: true });
    refreshTranscript(d.mediaId);
  }

  const tapLoaded = new Set(); // data saver: pictures you tapped to load (this visit)
  function attachmentsEl(list) {
    const wrap = h("div", { class: "attachments" + (list.filter((a) => a.mime?.startsWith("image/")).length > 1 ? " multi" : "") });
    list.forEach((a, i) => {
      if (a.mime?.startsWith("audio/") && !a.name) return wrap.append(voiceEl(a));
      if (a.mime?.startsWith("video/")) {
        return wrap.append(h("div", { class: "att-video" },
          h("video", { src: a.url, controls: true, preload: dataSaver() ? "none" : "metadata", playsinline: true, onloadedmetadata: () => stickToBottom() }),
          a.name ? h("div", { class: "att-video-name" }, h("span", { text: a.name }), h("a", { href: a.url, download: a.name, title: "Download" }, ic("download"))) : null));
      }
      if (!a.mime?.startsWith("image/")) return wrap.append(fileCard(a));
      const img = h("img", { class: "att-img", src: a.url, alt: "image", loading: "lazy", onload: () => stickToBottom() });
      if (a.w && a.h) {
        // reserve the right space before it loads, so the chat doesn't jump
        img.width = a.w;
        img.height = a.h;
        img.style.aspectRatio = `${a.w} / ${a.h}`;
      }
      const images = list.filter((x) => x.mime?.startsWith("image/"));
      const shown = h("button", { type: "button", class: "att", title: "View", onclick: () => openLightbox(images, images.indexOf(a)) }, img,
        a.mime === "image/gif" ? h("span", { class: "gif-tag", text: "GIF" }) : null);
      if (dataSaver() && !tapLoaded.has(a.url)) {
        // data saver: a placeholder the same shape, until you tap it
        const ph = h("button", { type: "button", class: "att att-saver", style: a.w && a.h ? { aspectRatio: `${a.w} / ${a.h}`, width: `${Math.min(a.w, 320)}px` } : {},
          "aria-label": L("Tap to load"),
          onclick: () => { tapLoaded.add(a.url); ph.replaceWith(shown); } },
          h("span", { class: "saver-ic", text: a.mime === "image/gif" ? "GIF" : "🖼️" }),
          h("span", { class: "saver-text" }, h("b", { text: L("Tap to load") }), a.size ? h("small", { text: fmtSize(a.size) }) : null));
        return wrap.append(ph);
      }
      wrap.append(shown);
    });
    return wrap;
  }

  /** a file in a message: icon, name, size and a download button */
  function fileIcon(name, mime = "") {
    const ext = (String(name).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
    if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return "archive";
    if (/^(mp3|wav|ogg|m4a|flac|aac)$/.test(ext) || mime.startsWith("audio/")) return "music";
    if (/^(mp4|mov|webm|mkv|avi)$/.test(ext) || mime.startsWith("video/")) return "video";
    if (/^(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(ext)) return "image";
    return "file";
  }
  function fileCard(a) {
    const name = a.name || "file";
    const ext = (name.match(/\.([a-z0-9]{1,6})$/i) || [])[1]?.toUpperCase() || "FILE";
    return h("div", { class: "file-card" },
      h("div", { class: "file-ic" }, ic(fileIcon(name, a.mime)), h("span", { text: ext })),
      h("div", { class: "file-meta" }, h("a", { href: a.url, download: name, text: name }), h("span", { class: "hint", text: fmtSize(a.size || 0) })),
      h("a", { class: "icon-btn file-dl", href: a.url, download: name, title: `Download ${name}` }, ic("download")));
  }

  // full-screen viewer
  let lightbox = null;
  function openLightbox(list, index) {
    lightbox = { list, index };
    const box = $("#lightbox");
    const show = () => {
      const a = lightbox.list[lightbox.index];
      fill(box,
        h("img", { src: a.url, alt: "image" }),
        h("div", { class: "lb-bar" },
          lightbox.list.length > 1 ? h("span", { text: `${lightbox.index + 1} / ${lightbox.list.length}` }) : null,
          h("a", { href: a.url, target: "_blank", rel: "noopener", text: "Open original", onclick: (e) => e.stopPropagation() }),
          h("button", { class: "lb-close", title: "Close", onclick: closeLightbox }, ic("x"))),
        lightbox.list.length > 1 ? h("button", { class: "lb-nav prev", title: "Previous", onclick: (e) => { e.stopPropagation(); lightbox.index = (lightbox.index + lightbox.list.length - 1) % lightbox.list.length; show(); } }, ic("chevron-left")) : null,
        lightbox.list.length > 1 ? h("button", { class: "lb-nav next", title: "Next", onclick: (e) => { e.stopPropagation(); lightbox.index = (lightbox.index + 1) % lightbox.list.length; show(); } }, ic("chevron-right")) : null);
    };
    show();
    box.classList.remove("hidden");
  }
  function closeLightbox() {
    lightbox = null;
    $("#lightbox").classList.add("hidden");
  }
  $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox" || e.target.tagName === "IMG") closeLightbox(); });

  // pick, paste, or drag & drop
  $("#attach-btn").addEventListener("click", (e) => showMenu(e.currentTarget, [
    { icon: "image", text: "Upload Images", run: pickChatFiles },
    { icon: "file", text: "Upload a File", run: () => pickChatFiles(true) },
    { icon: "bar-chart", text: "Create Poll", run: pollDialog },
    { icon: "calendar", text: "Schedule a Message", run: scheduleDialog },
  ]));
  function pickChatFiles(anyFile = false) {
    $("#chat-file")?.remove();
    const f = h("input", { type: "file", id: "chat-file", class: "hidden", accept: anyFile ? "" : IMAGE_ACCEPT(), multiple: canPickMany() });
    document.body.append(f);
    f.addEventListener("change", () => { addFiles(f.files); f.remove(); });
    f.click();
  }
  input.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  });
  let dragDepth = 0;
  const dragHasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  document.addEventListener("dragenter", (e) => {
    if (!dragHasFiles(e) || !shown("#app") || $(".composer-wrap").classList.contains("hidden")) return;
    dragDepth++;
    $("#drop-hint").classList.remove("hidden");
  });
  document.addEventListener("dragleave", () => {
    if (--dragDepth <= 0) { dragDepth = 0; $("#drop-hint").classList.add("hidden"); }
  });
  document.addEventListener("dragover", (e) => dragHasFiles(e) && e.preventDefault());
  document.addEventListener("drop", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    $("#drop-hint").classList.add("hidden");
    if (shown("#app") && !$(".composer-wrap").classList.contains("hidden")) addFiles(e.dataTransfer.files);
  });

  // ---------- voice messages ----------
  let rec = null; // { recorder, stream, chunks, started, timer, cancelled }
  const MAX_VOICE_MS = 120_000;
  async function startRecording() {
    if (rec || uploading) return;
    if ($("#input").disabled) return toast("you can't send messages here");
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) return toast("voice messages aren't supported here");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return toast("couldn't use your microphone. Allow microphone access and try again 🎙️");
    }
    const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    rec = { recorder, stream, chunks: [], started: Date.now(), cancelled: false };
    recorder.ondataavailable = (e) => e.data.size && rec?.chunks.push(e.data);
    recorder.onstop = () => finishRecording();
    recorder.start(250);
    const time = h("span", { class: "rec-time", text: "0:00" });
    fill($("#recorder"),
      h("span", { class: "rec-dot" }), h("span", { text: "Recording" }), time,
      h("span", { class: "rec-spacer" }),
      h("button", { type: "button", class: "btn small-btn", text: "Cancel", onclick: () => stopRecording(true) }),
      h("button", { type: "button", class: "btn small-btn brand", text: "Send ➤", onclick: () => stopRecording(false) }));
    $("#recorder").classList.remove("hidden");
    $("#composer").classList.add("hidden");
    rec.timer = setInterval(() => {
      const ms = Date.now() - rec.started;
      time.textContent = `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
      if (ms >= MAX_VOICE_MS) stopRecording(false);
    }, 250);
  }
  function stopRecording(cancel) {
    if (!rec) return;
    rec.cancelled = cancel;
    rec.duration = Date.now() - rec.started;
    clearInterval(rec.timer);
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    else finishRecording();
  }
  async function finishRecording() {
    const r = rec;
    if (!r) return;
    rec = null;
    for (const t of r.stream.getTracks()) t.stop();
    $("#recorder").classList.add("hidden");
    $("#composer").classList.remove("hidden");
    if (r.cancelled) return;
    if ((r.duration || 0) < 700) return toast("hold on, that was too short 🎙️");
    const blob = new Blob(r.chunks, { type: (r.recorder.mimeType || "audio/webm").split(";")[0] });
    const channel = S.channel;
    uploading = true;
    toast("sending voice message…");
    try {
      const res = await uploadOne({ blob, d: r.duration }, () => {});
      send({ type: "send", channel, text: "", attachments: [res.id], replyTo: S.replyTo?.id });
      clearReply();
    } catch (e) {
      toast(e.message);
    } finally {
      uploading = false;
    }
  }
  $("#voice-btn").addEventListener("click", startRecording);

  /** ":party:" -> that server emoji (this server's first; your other hubs' with Turbo) */
  function withCustomEmoji(text) {
    const sets = customSets("emoji").filter((x) => !x.locked);
    if (!sets.length) return text;
    return text.replace(/(?<![<\w]):([A-Za-z0-9_]{2,32}):(?![A-Za-z0-9_-]*>)/g, (all, name) => {
      for (const { items } of sets) {
        const e = items.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (e) return `<:${e.name}:${e.id}>`;
      }
      return all;
    });
  }

  // ---------- soundboard ----------
  const BUILTIN_SOUNDS = [["airhorn", "Airhorn", "📯"], ["boing", "Boing", "🦘"], ["ding", "Ding", "🔔"], ["drumroll", "Ba dum tss", "🥁"], ["sad", "Sad trombone", "🎺"], ["applause", "Applause", "👏"]];
  /** the built-in sounds are made on the spot (no files needed) */
  function synth(name) {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx, now = ctx.currentTime, out = ctx.createGain();
    out.gain.value = 0.35;
    out.connect(ctx.destination);
    const tone = (type, freq, start, dur, glideTo, vol = 1) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + start);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, now + start + dur);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(vol, now + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      o.connect(g).connect(out);
      o.start(now + start);
      o.stop(now + start + dur + 0.05);
    };
    const noise = (start, dur, vol = 0.6, filterFreq = 0) => {
      const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      g.gain.value = vol;
      let node = src;
      if (filterFreq) { const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = filterFreq; node = src.connect(f); }
      node.connect(g).connect(out);
      src.start(now + start);
    };
    if (name === "airhorn") for (const [i, t] of [0, 0.32, 0.64].entries()) { tone("sawtooth", 466, t, i === 2 ? 0.7 : 0.25); tone("sawtooth", 587, t, i === 2 ? 0.7 : 0.25, null, 0.6); }
    if (name === "boing") tone("sine", 180, 0, 0.5, 720);
    if (name === "ding") { tone("sine", 1318, 0, 1.2); tone("sine", 2637, 0, 0.6, null, 0.3); }
    if (name === "drumroll") { noise(0, 0.1, 0.8, 200); noise(0.18, 0.1, 0.8, 300); tone("triangle", 120, 0, 0.15); tone("triangle", 140, 0.18, 0.15); noise(0.4, 0.6, 0.5, 6000); }
    if (name === "sad") [392, 370, 349, 330].forEach((f, i) => tone("sawtooth", f, i * 0.4, i === 3 ? 1 : 0.38, i === 3 ? 300 : null, 0.6));
    if (name === "applause") for (let i = 0; i < 24; i++) noise(i * 0.06 + Math.random() * 0.04, 0.08, 0.5, 1500 + Math.random() * 2500);
  }
  let soundNoteTimer;
  function playSound(sound, from) {
    if (!S.call || S.selfDeaf) return;
    const label = sound.builtin ? BUILTIN_SOUNDS.find(([id]) => id === sound.builtin)?.[1] : sound.name;
    try {
      if (sound.builtin) synth(sound.builtin);
      else { const a = new Audio(`/api/media/${sound.id}`); a.volume = 0.6; a.play().catch(() => {}); }
    } catch {}
    const stage = $("#call-stage");
    $(".sb-note", stage)?.remove();
    stage.append(h("div", { class: "sb-note" }, ic("music"), `${nameOf(userOf(from))} played ${label}`));
    clearTimeout(soundNoteTimer);
    soundNoteTimer = setTimeout(() => $(".sb-note")?.remove(), 2500);
  }
  function openSoundboard(anchor) {
    if (!S.call) return;
    const p = $("#emoji-picker");
    if (!p.classList.contains("hidden") && p.dataset.mode === "sounds") return closeEmojiPicker();
    pickerDone?.();
    pickerDone = null;
    p.dataset.mode = "sounds";
    const btn = (label, emoji, key, locked) => h("button", { type: "button", class: "sb-sound" + (locked ? " locked" : ""), onclick: () => {
      if (locked) { closeEmojiPicker(); return turboUpsell("Sounds from other hubs need TMC Turbo"); }
      send({ type: "sound", sound: key });
    } }, h("span", { class: "sb-emoji", text: emoji }), h("span", { text: label }));
    const here = isServerChannel(S.call.room) ? serverOfChannel(S.call.room) : null;
    const servers = [...S.servers.values()].filter((sv) => sv.sounds?.length).sort((a, b) => (a === here ? -1 : b === here ? 1 : 0));
    fill(p, h("div", { class: "sb-panel" },
      h("div", { class: "custom-set-title", text: "Soundboard" }),
      h("div", { class: "sb-grid" }, ...BUILTIN_SOUNDS.map(([id, label, em]) => btn(label, em, `builtin:${id}`, false))),
      ...servers.map((sv) => {
        const locked = sv !== here && !S.me.turbo;
        return h("div", {}, h("div", { class: "custom-set-title" }, sv.name, locked ? h("span", { class: "xt-badge" }, ic("zap"), "TURBO") : null),
          h("div", { class: "sb-grid" }, ...sv.sounds.map((x) => btn(x.name, "🔊", x.id, locked))));
      }),
      h("p", { class: "hint sb-hint", text: "Everyone in the call hears it (unless they're deafened)." })));
    p.classList.remove("hidden");
    place(p, () => {
      const r = anchor.getBoundingClientRect();
      const left = Math.min(Math.max(10, r.left + r.width / 2 - p.offsetWidth / 2), innerWidth - p.offsetWidth - 10);
      const top = r.top - p.offsetHeight - 8 > 10 ? r.top - p.offsetHeight - 8 : r.bottom + 8;
      Object.assign(p.style, { left: left + "px", top: top + "px" });
    });
  }

  // ---------- polls ----------
  const POLL_LENGTHS = [[3600e3, "1 hour"], [4 * 3600e3, "4 hours"], [8 * 3600e3, "8 hours"], [86400e3, "24 hours"], [3 * 86400e3, "3 days"], [7 * 86400e3, "1 week"], [0, "Until I end it"]];
  function pollDialog() {
    const question = h("input", { class: "input", maxlength: 200, placeholder: "What should we play tonight?" });
    const list = h("div", { class: "poll-opts" });
    const addOpt = (value = "") => {
      if (list.childElementCount >= 10) return toast("polls can have up to 10 answers");
      const inp = h("input", { class: "input", maxlength: 80, placeholder: `Answer ${list.childElementCount + 1}`, value });
      const row = h("div", { class: "poll-opt-row" }, inp, h("button", { type: "button", class: "icon-btn small", title: "Remove answer", onclick: () => {
        if (list.childElementCount <= 2) return toast("a poll needs at least 2 answers");
        row.remove();
      } }, ic("x")));
      list.append(row);
      return inp;
    };
    addOpt(); addOpt();
    const multi = h("input", { type: "checkbox", class: "switch" });
    const length = h("select", { class: "input" }, ...POLL_LENGTHS.map(([v, t]) => h("option", { value: v, text: t, selected: v === 86400e3 })));
    modal("Create a Poll", [
      field("Question", question),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Answers" }), list,
        h("button", { type: "button", class: "btn small-btn", onclick: () => addOpt()?.focus() }, ic("plus"), "Add Answer")),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Duration" }), length),
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Allow multiple answers" })), multi),
    ], [{ text: "Cancel" }, { text: "Post", cls: "brand", run: () => {
      const opts = $$("input", list).map((i) => i.value.trim()).filter(Boolean);
      if (!question.value.trim()) { toast("add a question"); return false; }
      if (new Set(opts.map((o) => o.toLowerCase())).size < 2) { toast("add at least 2 different answers"); return false; }
      send({ type: "send", channel: S.channel, poll: { question: question.value, options: opts, multi: multi.checked, duration: Number(length.value) } });
    } }]);
    if (innerWidth > 760) setTimeout(() => question.focus(), 50);
  }
  const timeLeft = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 60) return `${Math.max(1, m)}m`;
    const hr = Math.round(m / 60);
    return hr < 48 ? `${hr}h` : `${Math.round(hr / 24)}d`;
  };
  function pollEl(m) {
    const p = m.poll;
    const ended = p.ended || (p.endsAt && p.endsAt <= Date.now());
    const total = new Set(Object.values(p.votes).flat()).size;
    const mine = new Set(Object.entries(p.votes).filter(([, who]) => who.includes(S.me.id)).map(([id]) => id));
    const most = Math.max(0, ...Object.values(p.votes).map((v) => v.length));
    const showResults = ended || mine.size > 0;
    const vote = (id) => {
      if (ended) return;
      const next = p.multi ? (mine.has(id) ? [...mine].filter((x) => x !== id) : [...mine, id]) : (mine.has(id) ? [] : [id]);
      send({ type: "poll_vote", id: m.id, options: next });
    };
    const card = h("div", { class: "poll" + (ended ? " ended" : "") },
      h("div", { class: "poll-q" }, ...formatText(p.question, { noEmbeds: true })),
      h("div", { class: "poll-sub", text: p.multi ? "Select one or more answers" : "Select one answer" }),
      ...p.options.map((o) => {
        const n = p.votes[o.id]?.length || 0;
        const pct = total ? Math.round((n / total) * 100) : 0;
        const winner = ended && n > 0 && n === most;
        return h("button", {
          type: "button", class: "poll-opt" + (mine.has(o.id) ? " mine" : "") + (winner ? " winner" : ""), disabled: ended,
          title: n ? (p.votes[o.id].map((id) => nameOf(userOf(id))).join(", ")) : "", onclick: () => vote(o.id),
        },
          showResults ? h("span", { class: "poll-bar", style: { width: pct + "%" } }) : null,
          h("span", { class: "poll-check" + (p.multi ? " square" : "") }, mine.has(o.id) ? ic("check") : null),
          h("span", { class: "poll-text", text: o.text }),
          showResults ? h("span", { class: "poll-pct", text: `${n} · ${pct}%` }) : null);
      }),
      h("div", { class: "poll-foot" },
        h("span", { text: `${total} vote${total === 1 ? "" : "s"} · ${ended ? "Poll closed" : p.endsAt ? `${timeLeft(p.endsAt - Date.now())} left` : "Open until ended"}` }),
        !ended && mine.size ? h("button", { class: "btn link", text: "Remove vote", onclick: () => send({ type: "poll_vote", id: m.id, options: [] }) }) : null,
        !ended && (m.userId === S.me.id || canRemove(m)) ? h("button", { class: "btn link", text: "End poll", onclick: () => confirmAction("End this poll now?", "Nobody can vote after it ends.", "End Poll", () => send({ type: "poll_end", id: m.id })) }) : null));
    return card;
  }

  // ---------- forwarding ----------
  const canForward = (m) => m.kind !== "action" && !m.poll && (m.text || m.attachments?.length || m.sticker);
  /** every chat you can post in, most recently used first */
  function sendableChats() {
    const out = [];
    for (const [key] of [...S.dms.entries()].sort((a, b) => b[1] - a[1])) {
      if (isDm(key) && friendStatus(dmPartner(key)) === "friends") out.push({ key, label: `@${channelTitle(key)}`, icon: "at" });
      if (isGroup(key) && S.groups.has(key.slice(2))) out.push({ key, label: channelTitle(key), icon: "users" });
    }
    for (const [id, f] of S.friends) if (f.status === "friends" && !out.some((c) => c.key === dmWith(id))) out.push({ key: dmWith(id), label: `@${nameOf(userOf(id))}`, icon: "at" });
    out.push({ key: GLOBAL, label: "#globals", icon: "globe" });
    for (const sv of S.servers.values()) {
      if (sv.acceptedRules === false || sv.timeouts?.[S.me.id] > Date.now()) continue;
      for (const c of sv.channels) if (c.type === "text" && c.canSend !== false) out.push({ key: c.key, label: `#${c.name}`, sub: sv.name, icon: "hash" });
    }
    return out;
  }
  // ----- shared into the Android app from another app -----
  window.tmcShareReady = () => {
    if (!S.me || !window.TMCApp?.takeShare) return;
    let data = null;
    try { data = JSON.parse(TMCApp.takeShare() || "null"); } catch {}
    if (data) shareDialog(data);
  };
  function shareDialog(data) {
    const text = h("textarea", { class: "input", rows: 3, placeholder: "add a message (optional)" });
    text.value = [data.subject, data.text].filter(Boolean).join("\n").slice(0, 4000);
    const files = data.attachments || [];
    const search = h("input", { class: "input", placeholder: "search chats", autocomplete: "off" });
    const list = h("div", { class: "pick-list share-list" });
    const chats = sendableChats();
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      fill(list, ...chats.filter((c) => !q || `${c.label} ${c.sub || ""}`.toLowerCase().includes(q)).slice(0, 60).map((c) => h("button", { class: "pick-row share-row", onclick: () => {
        send({ type: "send", channel: c.key, text: text.value.trim(), attachments: files.map((f) => f.id) });
        $("#modal-backdrop")?.click();
        openChannel(c.key);
        toast(`shared to ${c.label} ✨`);
      } }, ic(c.icon), h("span", { class: "pick-name", text: c.label }), c.sub ? h("span", { class: "hint", text: c.sub }) : null, ic("send"))));
    };
    search.addEventListener("input", draw);
    draw();
    modal("Share to…", [
      files.length ? h("div", { class: "share-files" }, ...files.map((f) => f.mime?.startsWith("image/")
        ? h("img", { class: "share-thumb", src: f.url, alt: f.name || "" })
        : h("div", { class: "share-file" }, ic("file"), h("span", { text: f.name || "file" })))) : null,
      text, search, list,
    ].filter(Boolean), [{ text: "Cancel" }]);
  }
  // the Android home screen widget: which chats are unread
  if (window.TMCApp?.setWidget) {
    let lastWidget = "";
    setInterval(() => {
      if (!S.me || !S.unread) return;
      const keys = [...S.unread].filter((k) => isUnread(k));
      const body = JSON.stringify({ total: keys.length, chats: keys.slice(0, 8).map((k) => ({ key: k, name: safe(() => (isServerChannel(k) ? `#${channelTitle(k)} · ${serverOfChannel(k)?.name || ""}` : isDm(k) ? `@${channelTitle(k)}` : k === GLOBAL ? "#globals" : channelTitle(k)), k), mention: S.mentions?.has(k) || false })) });
      if (body !== lastWidget) { lastWidget = body; try { TMCApp.setWidget(body); } catch {} }
    }, 3000);
  }
  function forwardDialog(m) {
    const chosen = new Set();
    const search = h("input", { class: "input", placeholder: "search chats", autocomplete: "off" });
    const list = h("div", { class: "pick-list fwd-list" });
    const chats = sendableChats();
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      fill(list, ...chats.filter((c) => !q || `${c.label} ${c.sub || ""}`.toLowerCase().includes(q)).slice(0, 60).map((c) => {
        const box = h("input", { type: "checkbox", checked: chosen.has(c.key) });
        box.addEventListener("change", () => {
          if (box.checked && chosen.size >= 5) { box.checked = false; return toast("you can forward to up to 5 chats at once"); }
          box.checked ? chosen.add(c.key) : chosen.delete(c.key);
        });
        return h("label", { class: "pick-row" }, h("span", { class: "sl-icon" }, ic(c.icon)),
          h("span", { class: "pick-name" }, c.label, c.sub ? h("small", { class: "hint", text: ` ${c.sub}` }) : null), box);
      }));
    };
    search.addEventListener("input", draw);
    draw();
    const note = h("input", { class: "input", maxlength: 500, placeholder: "add a message (optional)" });
    modal("Forward To", [
      h("div", { class: "fwd-preview" }, h("b", { text: nameOf(userOf(m.forwarded?.userId || m.userId)) }),
        h("span", { text: plainEmoji(m.text).slice(0, 140) || (m.attachments?.length ? `📎 ${m.attachments.length} file${m.attachments.length === 1 ? "" : "s"}` : m.sticker ? "sticker" : "") })),
      search, list, note,
    ], [{ text: "Cancel" }, { text: "Forward", cls: "brand", run: () => {
      if (!chosen.size) { toast("pick a chat"); return false; }
      send({ type: "forward", id: m.id, to: [...chosen], note: note.value });
    } }], { wide: true });
  }

  // ---------- scheduled messages ----------
  S.scheduled = [];
  function scheduleDialog() {
    const text = h("textarea", { class: "input", rows: 3, maxlength: S.me.turbo ? 4000 : 2000, placeholder: "your message" });
    text.value = $("#input").value;
    const pad = (n) => String(n).padStart(2, "0");
    const at = new Date(Date.now() + 3600e3);
    const date = h("input", { class: "input", type: "date" }), time = h("input", { class: "input", type: "time" });
    const set = (d) => { date.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; time.value = `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    set(at);
    const quick = (label, make) => h("button", { type: "button", class: "search-chip", text: label, onclick: () => set(make()) });
    const at8 = () => { const d = new Date(); d.setHours(20, 0, 0, 0); if (d < Date.now() + 60e3) d.setDate(d.getDate() + 1); return d; };
    const at9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; };
    modal(`Schedule a message in ${isDm(S.channel) ? "@" : isServerChannel(S.channel) && !isThread(S.channel) ? "#" : ""}${channelTitle()}`, [
      text,
      h("div", { class: "search-chips" }, quick("In 1 hour", () => new Date(Date.now() + 3600e3)), quick("Tonight at 8", at8), quick("Tomorrow at 9am", at9)),
      h("div", { class: "field event-time-row" }, h("span", { class: "field-label", text: "Send at" }), h("div", { class: "row" }, date, time)),
    ], [{ text: "Cancel" }, { text: "Schedule", cls: "brand", run: () => {
      const when = new Date(`${date.value}T${time.value}`).getTime();
      if (!text.value.trim()) { toast("write something to send"); return false; }
      if (!Number.isFinite(when) || when < Date.now() + 55e3) { toast("pick a time at least a minute from now"); return false; }
      send({ type: "schedule", channel: S.channel, text: withCustomEmoji(text.value), sendAt: when });
      if (text.value === $("#input").value) { $("#input").value = ""; autosize(); }
    } }]);
  }
  function renderScheduledBar() {
    const bar = $("#scheduled-bar");
    const here = S.scheduled.filter((m) => m.channel === S.channel);
    bar.classList.toggle("hidden", !here.length);
    if (!here.length) return;
    fill(bar, ic("calendar"), h("span", { text: `${here.length} scheduled message${here.length === 1 ? "" : "s"} · next ${stamp(here[0].sendAt)}` }),
      h("button", { class: "btn link", text: "View", onclick: scheduledDialog }));
  }
  function scheduledDialog() {
    const list = () => h("div", { class: "result-list", id: "scheduled-list" }, ...S.scheduled.map((m) => h("div", { class: "result-row sched-row" },
      h("div", { class: "result-body" }, h("div", { class: "result-head" }, h("b", { text: stamp(m.sendAt) }), h("span", { class: "result-chat", text: ` in ${isDm(m.channel) ? "@" : isGroup(m.channel) ? "" : "#"}${channelTitle(m.channel)}` })),
        h("div", { class: "result-text", text: plainEmoji(m.text) })),
      h("button", { class: "btn small-btn", text: "Send Now", onclick: () => send({ type: "schedule_send_now", id: m.id }) }),
      h("button", { class: "btn small-btn outline-danger", text: "Cancel", onclick: () => send({ type: "schedule_cancel", id: m.id }) }))),
      S.scheduled.length ? null : h("p", { class: "hint", text: "nothing scheduled" }));
    modal("Scheduled Messages", [list()], [{ text: "Close", cls: "brand" }], { wide: true });
  }

  // ---------- slowmode ----------
  S.slowUntil = new Map(); // channel -> when you can send again
  const slowmodeHere = () => {
    const ch = isServerChannel(S.channel) ? serverOfChannel(S.channel)?.channels.find((x) => x.key === S.channel) : null;
    return ch?.slowmode && !isStaff(serverOfChannel(S.channel)) ? ch.slowmode : 0;
  };
  const fmtWait = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m${sec % 60 ? ` ${sec % 60}s` : ""}` : `${sec}s`);
  let slowTimer = 0;
  function renderSlowmode() {
    clearTimeout(slowTimer);
    const badge = $("#slow-badge");
    const slow = slowmodeHere();
    badge.classList.toggle("hidden", !slow);
    if (!slow) return;
    const left = Math.ceil(((S.slowUntil.get(S.channel) || 0) - Date.now()) / 1000);
    badge.textContent = left > 0 ? `🐢 ${fmtWait(left)}` : `🐢 ${fmtWait(slow)}`;
    badge.title = left > 0 ? `Slowmode: you can send again in ${fmtWait(left)}` : `Slowmode is on: one message every ${fmtWait(slow)}`;
    badge.classList.toggle("waiting", left > 0);
    if (left > 0) slowTimer = setTimeout(renderSlowmode, 1000);
  }

  function submit() {
    if (uploading) return;
    const waitLeft = Math.ceil(((S.slowUntil.get(S.channel) || 0) - Date.now()) / 1000);
    if (slowmodeHere() && waitLeft > 0) return toast(`slowmode is on: you can send again in ${fmtWait(waitLeft)} 🐢`);
    let text = input.value.trim();
    if (S.pending.length) {
      const cmd0 = text.split(/\s/)[0].toLowerCase();
      if (SLASH[cmd0]) text = (text.slice(cmd0.length).trim() + " " + SLASH[cmd0]).trim();
      if (text.length > (S.me.turbo ? 4000 : 2000)) return toast("that caption is too long");
      return sendWithAttachments(text);
    }
    if (!text) return;
    const max = S.me.turbo ? 4000 : 2000;
    if (text.length > max) {
      return toast(S.me.turbo ? "that's over 4000 characters 😅" : "over 2000 characters, TMC Turbo lets you send up to 4000 ⚡");
    }
    const cmd = text.split(/\s/)[0].toLowerCase();
    if (SLASH[cmd]) text = (text.slice(cmd.length).trim() + " " + SLASH[cmd]).trim();
    if (!isLive()) queueMessage({ channel: S.channel, text: withCustomEmoji(text), replyTo: S.replyTo?.id || null });
    else { send({ type: "send", channel: S.channel, text: withCustomEmoji(text), replyTo: S.replyTo?.id }); tmcSound("send"); }
    clearReply();
    input.value = "";
    autosize();
  }

  $("#composer").addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  // keep the keyboard open when tapping send
  $("#send-btn").addEventListener("pointerdown", (e) => e.preventDefault());
  // keyboard opening shrinks the screen: stay pinned to the newest message
  let wasAtBottom = true;
  $("#messages").addEventListener("scroll", () => (wasAtBottom = isNearBottom()), { passive: true });
  // one floating date pill at the top of the chat, showing the day you're looking at
  // (the day dividers themselves scroll with the messages, so they never pile up)
  const dayFloat = h("div", { class: "day-float hidden", "aria-hidden": "true" });
  $(".chat-main").append(dayFloat);
  let dayFloatTimer = 0;
  function updateDayFloat() {
    const box = $("#messages");
    if (box.classList.contains("hidden")) return dayFloat.classList.add("hidden");
    const boxTop = box.getBoundingClientRect().top;
    let current = null;
    for (const d of box.querySelectorAll(".day-divider")) {
      if (d.getBoundingClientRect().top - boxTop <= 4) current = d; else break;
    }
    // hide it at the very top, or when no day has scrolled past yet
    if (!current || box.scrollTop < 30) return dayFloat.classList.add("hidden");
    dayFloat.textContent = current.textContent;
    dayFloat.style.top = `${boxTop - $(".chat-main").getBoundingClientRect().top + 10}px`;
    dayFloat.classList.remove("hidden", "fading");
    clearTimeout(dayFloatTimer);
    dayFloatTimer = setTimeout(() => dayFloat.classList.add("fading"), 1600);
  }
  $("#messages").addEventListener("scroll", updateDayFloat, { passive: true });
  (window.visualViewport || window).addEventListener("resize", () => wasAtBottom && scrollToBottom());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !isTouch) {
      e.preventDefault();
      submit();
    } else if (e.key === "ArrowUp" && !input.value) {
      const mine = (S.msgs.get(S.channel) || []).filter((m) => m.userId === S.me.id && m.kind === "text").pop();
      if (mine) { e.preventDefault(); startEdit(mine.id); }
    }
  });
  // ----- bot command suggestions: type ! (or the bot's prefix) in a server channel -----
  const cmdPop = h("div", { id: "cmd-pop", class: "cmd-pop hidden", role: "listbox" });
  $("#composer").before(cmdPop);
  let cmdItems = [], cmdSel = 0;
  function updateCmdPop() {
    const sv = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const v = input.value;
    const list = sv?.botCommands || [];
    const m = list.length && !v.includes("\n") && !v.includes(" ") ? list.find((c) => v.startsWith(c.prefix)) : null;
    if (!m) { cmdPop.classList.add("hidden"); cmdItems = []; return; }
    const typed = v.slice(m.prefix.length).toLowerCase();
    cmdItems = list.filter((c) => v.startsWith(c.prefix) && c.name.startsWith(typed)).slice(0, 8);
    if (!cmdItems.length) { cmdPop.classList.add("hidden"); return; }
    cmdSel = Math.min(cmdSel, cmdItems.length - 1);
    fill(cmdPop, h("div", { class: "cmd-head", text: "Bot commands" }), ...cmdItems.map((c, i) => h("button", {
      type: "button", class: "cmd-item" + (i === cmdSel ? " sel" : ""), onmousedown: (e) => { e.preventDefault(); pickCmd(i); },
    }, c.avatar ? h("img", { class: "cmd-av", src: c.avatar, alt: "" }) : h("span", { class: "cmd-av" }, ic("bot")),
      h("b", { text: `${c.prefix}${c.name}` }), h("span", { class: "cmd-desc", text: c.desc || "" }), h("span", { class: "cmd-bot", text: c.bot }))));
    cmdPop.classList.remove("hidden");
  }
  function pickCmd(i) {
    const c = cmdItems[i];
    if (!c) return;
    input.value = `${c.prefix}${c.name} `;
    cmdPop.classList.add("hidden");
    cmdItems = [];
    input.focus();
    autosize();
  }
  input.addEventListener("keydown", (e) => {
    if (cmdPop.classList.contains("hidden") || !cmdItems.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); e.stopImmediatePropagation();
      cmdSel = (cmdSel + (e.key === "ArrowDown" ? 1 : cmdItems.length - 1)) % cmdItems.length;
      updateCmdPop();
    } else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && cmdItems.length && input.value.slice(cmdItems[0].prefix.length).toLowerCase() !== cmdItems[cmdSel].name)) {
      e.preventDefault(); e.stopImmediatePropagation();
      pickCmd(cmdSel);
    } else if (e.key === "Escape") {
      e.stopImmediatePropagation();
      cmdPop.classList.add("hidden");
    }
  }, true);
  input.addEventListener("blur", () => setTimeout(() => cmdPop.classList.add("hidden"), 150));
  input.addEventListener("input", () => {
    cmdSel = 0;
    updateCmdPop();
    autosize();
    if (input.value.trim() && Date.now() - S.lastTypingSent > 4000) {
      S.lastTypingSent = Date.now();
      send({ type: "typing", channel: S.channel });
    }
  });

  // emoji picker (used by composer and reactions)
  let pickerDone = null;
  /** emoji grid, plus a GIF search tab (when onGif is given and GIF search is set up) */
  /** custom emoji/stickers you can pick: this server's first, then your other hubs' (those need Turbo outside their server) */
  function customSets(kind) {
    const here = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const servers = [...S.servers.values()].sort((a, b) => (a === here ? -1 : b === here ? 1 : 0));
    return servers.map((sv) => ({ sv, items: sv[kind] || [], locked: sv !== here && !S.me.turbo })).filter((x) => x.items.length);
  }
  function customGrid(kind, pick) {
    const sets = customSets(kind);
    if (!sets.length) return h("p", { class: "hint picker-empty", text: kind === "stickers" ? "No stickers yet. Hub owners and mods can add them in Hub Settings." : "No hub emoji yet. Hub owners and mods can add them in Hub Settings." });
    return h("div", { class: "custom-sets" }, ...sets.map(({ sv, items, locked }) => h("div", { class: "custom-set" },
      h("div", { class: "custom-set-title" }, sv.name, locked ? h("span", { class: "xt-badge" }, ic("zap"), "TURBO") : null),
      h("div", { class: kind === "stickers" ? "sticker-grid" : "emoji-grid" }, ...items.map((e) => h("button", {
        type: "button", class: locked ? "locked" : "", title: `:${e.name}:`,
        onclick: () => { closeEmojiPicker(); if (locked) return turboUpsell(kind === "stickers" ? "Stickers from other hubs need TMC Turbo" : "Emoji from other hubs need TMC Turbo"); pick(e); },
      }, h("img", { src: `/api/media/${e.id}`, alt: e.name, loading: "lazy" })))))));
  }
  function openEmojiPicker(anchor, onPick, onClose, onGif, onSticker) {
    const p = $("#emoji-picker");
    p.dataset.mode = "emoji";
    pickerDone?.();
    pickerDone = onClose || null;
    const emojiGrid = () => h("div", { class: "emoji-grid" }, ...EMOJIS.map((em) => h("button", { type: "button", text: em, onclick: () => { onPick(em); closeEmojiPicker(); } })));
    const tabsList = [["😀 Emoji", emojiGrid]];
    if ([...S.servers.values()].some((sv) => sv.emoji?.length)) tabsList.push(["Hub", () => customGrid("emoji", (e) => onPick(`<:${e.name}:${e.id}>`))]);
    if (onSticker && [...S.servers.values()].some((sv) => sv.stickers?.length)) tabsList.push(["Stickers", () => customGrid("stickers", onSticker)]);
    if (onGif && S.gifSearch) tabsList.push(["GIFs", () => gifPanel(onGif)]);
    if (tabsList.length > 1) {
      const body = h("div", { class: "picker-body" }, emojiGrid());
      const tab = (name, make) => h("button", { type: "button", class: "picker-tab", text: name, onclick: (ev) => {
        $$(".picker-tab", p).forEach((t) => t.classList.toggle("active", t === ev.currentTarget));
        fill(body, make());
      } });
      const tabs = h("div", { class: "picker-tabs" }, ...tabsList.map(([n, make]) => tab(n, make)));
      tabs.firstChild.classList.add("active");
      fill(p, tabs, body);
    } else fill(p, emojiGrid());
    p.classList.remove("hidden");
    place(p, () => {
      const r = anchor.getBoundingClientRect();
      const left = Math.min(Math.max(10, r.right - p.offsetWidth), innerWidth - p.offsetWidth - 10);
      const top = r.top - p.offsetHeight - 8 > 10 ? r.top - p.offsetHeight - 8 : r.bottom + 8;
      Object.assign(p.style, { left: left + "px", top: top + "px" });
    });
  }
  function gifPanel(onGif) {
    const q = h("input", { class: "input gif-search", placeholder: "Search GIPHY", autocomplete: "off" });
    const grid = h("div", { class: "gif-grid" }, h("p", { class: "hint", text: "loading…" }));
    let t, n = 0;
    const load = async () => {
      const mine = ++n;
      try {
        const r = await api(`/api/gifs?q=${encodeURIComponent(q.value)}`);
        if (mine !== n) return;
        fill(grid, ...r.results.map((g) => h("button", { type: "button", class: "gif-item", title: g.title, onclick: () => { onGif(g.url); closeEmojiPicker(); } },
          h("img", { src: g.preview, alt: g.title, loading: "lazy", referrerpolicy: "no-referrer" }))),
        r.results.length ? null : h("p", { class: "hint", text: "no GIFs found" }));
      } catch (e) { fill(grid, h("p", { class: "hint", text: e.message })); }
    };
    q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(load, 300); });
    load();
    setTimeout(() => innerWidth > 760 && q.focus(), 0);
    return h("div", { class: "gif-panel" }, q, grid, h("div", { class: "tenor-credit", text: "Powered by GIPHY" }));
  }

  function closeEmojiPicker() {
    $("#emoji-picker").classList.add("hidden");
    pickerDone?.();
    pickerDone = null;
    updateScrim();
  }
  $("#emoji-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (!$("#emoji-picker").classList.contains("hidden")) return closeEmojiPicker();
    openEmojiPicker(e.currentTarget, (em) => {
      em = plainEmoji(em); // custom emoji show as :name: in the box, and turn back into the image when sent
      const pos = input.selectionStart ?? input.value.length;
      input.value = input.value.slice(0, pos) + em + input.value.slice(pos);
      input.focus();
      input.selectionStart = input.selectionEnd = pos + em.length;
      autosize();
    }, null, (gifUrl) => {
      // a GIF is sent as its own message (it shows inline)
      send({ type: "send", channel: S.channel, text: gifUrl, replyTo: S.replyTo?.id });
      clearReply();
    }, (sticker) => {
      send({ type: "send", channel: S.channel, sticker: sticker.id, replyTo: S.replyTo?.id });
      clearReply();
    });
  });

  // =====================================================================
  // Members list & user panel
  // =====================================================================
  function timedOutBadge(userId) {
    const sv = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const until = sv?.timeouts?.[userId];
    return until > Date.now() ? h("span", { class: "turbo-mini", title: `Timed out until ${stamp(until)}`, text: "⏳" }) : null;
  }
  /** TMC Chatz admins get a tag next to their name in #globals */
  const adminTag = () => h("span", { class: "admin-tag", title: "TMC Chatz admin" }, ic("shield"), "ADMIN");
  function roleBadge(userId) {
    const sv = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const r = roleIn(sv, userId);
    if (r === "owner") return h("span", { class: "turbo-mini", title: "Hub owner", text: "👑" });
    if (r === "mod") return h("span", { class: "turbo-mini", title: "Moderator", text: "🔨" });
    return userOf(userId).admin && S.channel === GLOBAL ? adminTag() : null;
  }

  function renderMembers() {
    if (!S.me) return;
    let people = [...S.users.values()].filter((u) => !u.banned || u.id === S.me.id);
    const where = baseKey(S.channel);
    if (isGroup(where)) people = people.filter((u) => groupOfChannel(where)?.members.includes(u.id));
    else if (isDm(S.channel)) people = people.filter((u) => S.channel.split(":").includes(u.id));
    else if (S.channel === "friends") people = people.filter((u) => friendStatus(u.id) === "friends" || u.id === S.me.id);
    else if (isGroup(S.channel)) people = people.filter((u) => groupOfChannel(S.channel)?.members.includes(u.id));
    else if (isServerChannel(S.channel)) people = people.filter((u) => serverOfChannel(S.channel)?.members.includes(u.id));
    const all = people.map((u) => (u.id === S.me.id ? { ...u, presence: myStatus() } : u));
    all.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    const online = all.filter((u) => u.presence !== "offline");
    const offline = all.filter((u) => u.presence === "offline");
    const row = (u) => {
      const plate = extrasOf(u).plate;
      const el = h("div", { class: "member" + (u.presence === "offline" ? " offline" : "") + (plate ? ` plate plate-${plate}` : "") },
        avatarEl(u, 32, u.presence),
        h("div", { class: "member-names" },
          h("div", { class: "member-name" }, styledName(u, nameIn(u), "", roleColor(u)),
            timedOutBadge(u.id),
            roleBadge(u.id),
            u.turbo ? h("span", { class: "turbo-mini", title: "TMC Turbo", text: "⚡" }) : null),
          u.activity ? h("div", { class: "member-status activity" }, ic(ACT_ICON[u.activity.type] || "zap"), activityText(u.activity, true))
            : u.customStatus ? h("div", { class: "member-status", text: u.customStatus }) : null));
      el.addEventListener("click", () => showProfile(u.id, el));
      return el;
    };
    // in servers, online people are grouped under their highest role (like Discord)
    const sv = isServerChannel(S.channel) ? serverOfChannel(S.channel) : null;
    const groups = [];
    let rest = online;
    if (sv?.roles?.length) {
      const top = (u) => rolesOfUser(sv, u.id)[0];
      for (const r of [...sv.roles].sort((a, b) => a.position - b.position)) {
        const people = rest.filter((u) => top(u)?.id === r.id);
        if (people.length) groups.push(h("div", { class: "group-title", text: `${r.name} — ${people.length}` }), ...people.map(row));
      }
      rest = rest.filter((u) => !top(u));
    }
    fill($("#members"), ...nowCards(sv), h("div", { class: "now-title", text: sv ? "Who's here" : "People" }), ...groups,
      rest.length || !groups.length ? h("div", { class: "group-title", text: `Online — ${rest.length}` }) : null, ...rest.map(row),
      offline.length ? h("div", { class: "group-title", text: `Offline — ${offline.length}` }) : null, ...offline.map(row),
    );
  }

  /** the top of the Now panel in a hub: who's in voice, what's next, busy posts, birthdays */
  function nowCards(sv) {
    if (!sv) return [];
    const cards = [];
    const rowBtn = (onclick, ...kids) => h("button", { class: "now-row", style: { width: "100%", border: 0, background: "none", font: "inherit", color: "inherit", textAlign: "left" }, onclick }, ...kids);
    const voice = sv.channels.filter((c) => c.type === "voice" && participantsOf(c.key).length);
    if (voice.length) {
      cards.push(h("div", { class: "now-card" }, h("div", { class: "now-label", text: "In voice" }),
        ...voice.slice(0, 3).map((c) => h("div", {},
          rowBtn(() => joinCall(c.key), glyphEl(c.key, "voice"), h("div", {}, h("b", { text: c.name }), h("small", { text: `${participantsOf(c.key).length} in voice` })),
            h("span", { class: "now-stack", style: { marginLeft: "auto" } }, ...participantsOf(c.key).slice(0, 4).map((p) => avatarEl(userOf(p.userId), 26, null))))))));
    }
    const next = (sv.events || []).slice().sort((a, b) => a.startsAt - b.startsAt)[0];
    if (next) {
      const d = new Date(next.startsAt);
      cards.push(h("div", { class: "now-card" }, h("div", { class: "now-label", text: next.startsAt <= Date.now() ? "Happening now" : "Up next" }),
        rowBtn(() => eventsDialog(sv), h("span", { class: "now-date" }, h("small", { text: d.toLocaleDateString(window.TMC_LOCALE, { weekday: "short" }).toUpperCase() }), h("b", { text: String(d.getDate()) })),
          h("div", {}, h("b", { text: next.title }), h("small", { text: `${timeFmt.format(d)} · ${next.going.length} going` })))));
    }
    const posts = (sv.threads || []).filter((t) => sv.channels.find((c) => c.key === t.channel)?.type === "forum").sort((a, b) => b.lastTs - a.lastTs).slice(0, 3);
    if (posts.length) {
      cards.push(h("div", { class: "now-card" }, h("div", { class: "now-label", text: "Busy in the forums" }),
        ...posts.map((t) => rowBtn(() => { S.threads.set(t.key, { ...S.threads.get(t.key), ...t }); openChannel(t.key); },
          h("div", {}, h("b", { text: `${t.solved ? "✅ " : ""}${t.name}` }), h("small", { text: `${t.count} repl${t.count === 1 ? "y" : "ies"} · ${sinceShort(t.lastTs)}` }))))));
    }
    const bdays = sv.members.map(userOf).filter((u) => u && isBirthdayToday(u));
    if (bdays.length) {
      cards.push(h("div", { class: "now-card" }, h("div", { class: "now-label", text: "Birthdays today" }),
        ...bdays.slice(0, 3).map((u) => rowBtn((e) => showProfile(u.id, e.currentTarget), avatarEl(u, 30, u.presence), h("div", {}, h("b", { text: nameOf(u) }), h("small", { text: "Say happy birthday 🎂" }))))));
    }
    return cards.length ? [h("div", { class: "now-title", text: "Now" }), ...cards] : [];
  }

  // desktop: your status, mic and settings live in a pill in the chat's top bar; phones keep the You tab
  function placeUserPanel() {
    const up = $(".user-panel");
    if (!up) return;
    const want = isMobile() ? $("#sidebar") : $(".chat-header");
    if (up.parentElement !== want) want.append(up);
  }
  matchMedia("(max-width: 760px)").addEventListener?.("change", placeUserPanel);
  setTimeout(placeUserPanel, 0);

  function renderUserPanel() {
    const me = S.me;
    S.users.set(me.id, { ...S.users.get(me.id), ...me });
    $("#me-button").replaceChildren(
      avatarEl(me, 32, myStatus()),
      h("div", { class: "up-names" },
        h("div", { class: "up-name", text: nameOf(me) }),
        h("div", { class: "up-sub", text: me.customStatus || STATUS_INFO[me.status]?.label || me.username })));
    $(".user-panel").style.setProperty("--ring", "var(--panel)");
    fill($("#header-me"), avatarEl(me, 30, myStatus()));
    $("#admin-tab").classList.toggle("hidden", !me.admin);
    renderMembers();
    if (mView === "list" && S.mTab === "you") renderYou();
  }

  function openStatusMenu(anchor = $("#me-button")) {
    const menu = $("#status-menu");
    if (!menu.classList.contains("hidden")) { menu.classList.add("hidden"); return updateScrim(); }
    const item = (status) =>
      h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); updateScrim(); patchMe({ status }); } },
        h("span", { class: `status-dot ${status === "invisible" ? "offline" : status}` }),
        h("div", {}, STATUS_INFO[status].label, STATUS_INFO[status].sub ? h("small", { text: STATUS_INFO[status].sub }) : null));
    fill(menu, 
      h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); setTimeout(() => showProfile(S.me.id, anchor), 0); } }, ic("user", "mi"), h("div", { text: "View Profile" })),
      h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); updateScrim(); openSettings(); } }, ic("settings", "mi"), h("div", { text: "User Settings" })),
      h("div", { class: "menu-sep" }),
      ...["online", "idle", "dnd", "invisible"].map(item),
      h("div", { class: "menu-sep" }),
      h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); updateScrim(); customStatusDialog(); } }, ic("message", "mi"),
        h("div", { text: S.me.customStatus ? "Edit Custom Status" : "Set a Custom Status" })),
      h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); updateScrim(); activityDialog(); } }, ic("zap", "mi"),
        h("div", { text: S.me.activity ? `Activity: ${activityText(S.me.activity)}` : "Set an Activity" })),
      S.me.customStatus
        ? h("button", { class: "menu-item", onclick: () => { menu.classList.add("hidden"); updateScrim(); patchMe({ customStatus: "" }); } }, ic("eraser", "mi"), h("div", { text: "Clear Custom Status" }))
        : null,
    );
    menu.classList.remove("hidden");
    place(menu, () => {
      const r = anchor.getBoundingClientRect();
      const top = r.top - menu.offsetHeight - 8 > 10 ? r.top - menu.offsetHeight - 8 : r.bottom + 8;
      const left = Math.min(r.left, innerWidth - menu.offsetWidth - 10);
      Object.assign(menu.style, { left: left + "px", top: top + "px" });
    });
  }

  function customStatusDialog() {
    const inp = h("input", { class: "input", maxlength: 128, placeholder: "what's happening? 🍕", value: S.me.customStatus || "" });
    const close = modal("Set a custom status", [h("div", { class: "field" }, h("span", { class: "field-label", text: "What's cookin'?" }), inp)], [
      { text: "Cancel" },
      { text: "Save", cls: "brand", run: () => patchMe({ customStatus: inp.value }) },
    ]);
    inp.focus();
    inp.addEventListener("keydown", (e) => e.key === "Enter" && (patchMe({ customStatus: inp.value }), close()));
  }

  async function patchMe(changes) {
    try {
      S.me = await api("/api/me", { method: "PATCH", body: changes });
      renderUserPanel();
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }

  // =====================================================================
  // Modal helper
  // =====================================================================
  function modal(title, bodyNodes, buttons = [{ text: "Close", cls: "brand" }], { onClose, wide } = {}) {
    const back = $("#modal-backdrop");
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      back.classList.add("hidden");
      document.removeEventListener("keydown", onKey, true);
      onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
    };
    const foot = h("div", { class: "modal-foot" },
      ...buttons.map((b) => h("button", {
        class: "btn " + (b.cls || "link"), text: b.text,
        onclick: async (e) => {
          if (b.run) {
            const btn = e.currentTarget;
            btn.disabled = true;
            const keep = await b.run();
            btn.disabled = false;
            if (keep === false) return;
          }
          close();
        },
      })));
    $("#modal").classList.toggle("wide", !!wide);
    $("#modal").replaceChildren(h("div", { class: "modal-head" }, h("h3", { text: title })), h("div", { class: "modal-body" }, ...bodyNodes), foot);
    back.classList.remove("hidden");
    back.onclick = (e) => {
      if (e.target === back) close(); // (no "return false": that would cancel clicks inside the dialog)
    };
    document.addEventListener("keydown", onKey, true);
    return close;
  }

  // =====================================================================
  // Phones: a list screen with a bottom tab bar (Home · Servers · Globals · You),
  // and chats that open full screen with a back button.
  // =====================================================================
  S.mTab = "home"; // home | servers | you
  S.viewSpace = null; // the space the list screen shows, without opening a chat in it
  var mView = null; // "list" | "chat" (null until the first load)
  var openingQuietly = false;
  const startInChat = /^#./.test(location.hash) && !/^#invite\//.test(location.hash);
  function setMobileView(view) {
    mView = view;
    document.body.classList.toggle("m-list", view === "list");
    document.body.classList.toggle("m-chat", view === "chat");
    document.body.dataset.mtab = S.mTab;
    $("#you-view").classList.toggle("hidden", !(view === "list" && S.mTab === "you"));
    if (view === "list") {
      closeAllPanels();
      if (S.mTab === "you") renderYou();
    }
    renderTabs();
  }
  function mobileTab(tab) {
    if (tab === "globals") return openChannel(GLOBAL);
    S.mTab = tab;
    if (tab === "home") S.viewSpace = "home";
    if (tab === "servers") {
      const cur = S.servers.has(S.viewSpace) ? S.viewSpace : spaceOf(S.channel);
      S.viewSpace = S.servers.has(cur) ? cur : [...S.servers.keys()][0] || "no-servers";
    }
    setMobileView("list");
    renderChannels();
  }
  function backToList() {
    const sp = spaceOf(S.channel);
    S.mTab = S.servers.has(sp) ? "servers" : "home";
    S.viewSpace = S.servers.has(sp) ? sp : "home";
    setMobileView("list");
    renderChannels();
  }
  let tabCounts = {};
  function renderTabs(counts) {
    if (counts) tabCounts = counts;
    const c = tabCounts;
    const active = mView === "list" ? S.mTab : spaceOf(S.channel) === "globals" ? "globals" : null;
    const tab = (id, iconName, label, n, dot) => h("button", {
      class: "btab" + (active === id ? " active" : ""), "aria-current": active === id ? "page" : null, onclick: () => mobileTab(id),
    },
      h("span", { class: "btab-ic" }, id === "you" && S.me ? avatarEl(S.me, 26, myStatus()) : ic(iconName),
        n ? h("span", { class: "btab-badge", text: n > 99 ? "99+" : n }) : dot ? h("span", { class: "btab-dot" }) : null),
      h("span", { class: "btab-label", text: label }));
    fill($("#bottom-tabs"),
      tab("home", "home", "Home", c.home, c.homeUnread),
      tab("servers", "grid", "Hubs", c.servers, c.serversUnread),
      tab("globals", "globe", "Globals", c.globals, false),
      tab("you", "user", "Me", 0, false));
  }
  /** the You tab: your profile, status and shortcuts into settings */
  // the You tab, laid out like Discord's: profile up top, Main / Activity tabs, and a floating bar for Turbo & Settings
  let youTab = "main";
  function renderYou() {
    const me = S.me;
    if (!me) return;
    const row = (iconName, label, fn, extra) => h("button", { class: "you-row", onclick: fn },
      ic(iconName), h("span", { class: "you-text", text: label }), extra === undefined ? ic("chevron-right", "you-chev") : extra);
    const status = (st) => h("button", { class: "you-row" + (me.status === st ? " active" : ""), onclick: () => patchMe({ status: st }) },
      h("span", { class: `status-dot ${st === "invisible" ? "offline" : st}` }),
      h("span", { class: "you-text" }, STATUS_INFO[st].label, STATUS_INFO[st].sub ? h("small", { text: STATUS_INFO[st].sub }) : null),
      me.status === st ? ic("check", "you-tick") : null);
    const badges = badgesOf(me);
    const tab = (id, label) => h("button", { class: "you-tab" + (youTab === id ? " active" : ""), role: "tab", "aria-selected": String(youTab === id),
      onclick: () => { youTab = id; renderYou(); } }, label);
    const main = [
      h("div", { class: "you-card2" }, h("div", { class: "you-card-label", text: "Status" }),
        h("div", { class: "you-group flat" }, ...["online", "idle", "dnd", "invisible"].map(status))),
      h("div", { class: "you-card2" }, h("div", { class: "you-card-label", text: "About Me" }),
        me.bio ? h("div", { class: "you-bio" }, ...formatText(me.bio)) : h("button", { class: "you-empty", onclick: () => openSettings("profile"), text: "Tell people about yourself: add a bio" })),
      h("div", { class: "you-card2" }, h("div", { class: "you-card-label", text: "Member Since" }),
        h("div", { class: "you-since" }, ic("calendar"), h("span", { text: dateFmt.format(new Date(me.createdAt)) }))),
    ];
    const activity = [
      h("div", { class: "you-card2" }, h("div", { class: "you-card-label", text: "Right Now" }),
        me.activity
          ? h("div", { class: "you-activity" }, h("div", { class: "you-act-ic" }, ic(me.activity.type === "listening" ? "music" : me.activity.type === "watching" ? "tv" : "gamepad")),
              h("div", { class: "you-act-text" }, h("b", { text: activityText(me.activity) }), me.activity.details ? h("span", { class: "hint", text: me.activity.details }) : null))
          : h("p", { class: "hint", text: "Nothing right now. Share what you're playing, listening to or watching." }),
        h("div", { class: "you-group flat" }, row("zap", me.activity ? "Change Activity" : "Set an Activity", activityDialog))),
    ];
    fill($("#you-view"),
      h("div", { class: "you-top" },
        h("div", { class: "you-banner", style: bannerStyle(me) }),
        h("div", { class: "you-head2" },
          h("button", { class: "you-av", title: "Set your status", onclick: (e) => { e.stopPropagation(); openStatusMenu(e.currentTarget); } }, avatarEl(me, 84, myStatus())),
          // the custom status, as a thought bubble next to your picture (like Discord)
          h("button", { class: "you-bubble" + (me.customStatus ? "" : " empty"), title: "Set a custom status", onclick: customStatusDialog },
            h("span", { class: "dot1" }), h("span", { class: "dot2" }), h("span", { class: "bubble-text", text: me.customStatus || "+ Add a status" }))),
        h("div", { class: "you-names2" },
          h("div", { class: "you-name" }, styledName(me), me.turbo ? h("span", { class: "turbo-mini", title: "TMC Turbo", text: "⚡" }) : null),
          h("div", { class: "you-sub" }, h("span", { text: me.username }), me.pronouns ? h("span", { text: ` • ${me.pronouns}` }) : null,
            badges.length ? h("span", { class: "you-badges" }, ...badges.map(([e, t]) => h("span", { title: t, text: e }))) : null)),
        h("button", { class: "btn brand you-edit", onclick: () => openSettings("profile") }, ic("pencil"), "Edit Profile")),
      wrappedYear() ? h("button", { class: "you-wrapped", onclick: () => openWrapped() },
        h("span", { class: "yw-gift", text: "🎁" }), h("span", {}, h("b", { text: `Your ${wrappedYear()} TMC Totals are here` }), h("small", { text: "Your year on TMC Chatz, in a few taps" })), ic("chevron-right")) : null,
      h("div", { class: "you-tabs", role: "tablist" }, tab("main", "Main"), tab("activity", "Activity")),
      h("div", { class: "you-pane" }, ...(youTab === "main" ? main : activity)),
      // the floating bar: like Discord's Quests / Shop / Nitro / Settings
      h("nav", { class: "you-dock", "aria-label": "More" },
        h("button", { class: "you-dock-btn turbo", onclick: () => openSettings("turbo") }, ic("zap"), h("span", { text: "Turbo" })),
        LITE ? null : h("button", { class: "you-dock-btn", onclick: () => openChannel("tunes") }, ic("music"), h("span", { text: "Tunes" })),
        h("button", { class: "you-dock-btn", onclick: () => openSettings("whatsnew") }, ic("sparkles"), h("span", { text: "What's New" })),
        h("button", { class: "you-dock-btn", onclick: () => openSettings() }, ic("settings"), h("span", { text: "Settings" }))));
  }
  $("#bottom-tabs").addEventListener("contextmenu", (e) => e.preventDefault());
  // rotating or resizing between phone and desktop layouts
  matchMedia("(max-width: 760px)").addEventListener("change", (e) => {
    if (!S.me) return;
    if (e.matches) { mView = null; setMobileView("chat"); }
    else { document.body.classList.remove("m-list", "m-chat"); $("#you-view").classList.add("hidden"); mView = null; }
    renderChannels();
  });

  // =====================================================================
  // Settings
  // =====================================================================
  let settingsTab = "account";
  let draft = null; // unsaved profile edits

  const TAB_TITLES = {
    account: "My Account", profile: "Profiles", privacy: "Privacy & Safety", appearance: "Appearance",
    notifications: "Notifications", voice: "Voice & Video", accessibility: "Accessibility", turbo: "TMC Turbo", admin: "Admin", reports: "Reports", whatsnew: "What's New", about: "About",
  };
  /** no tab on a phone: show the list of settings pages first */
  function openSettings(tab) {
    closePopout();
    $("#settings").classList.remove("hidden");
    if (!tab && isMobile()) return showSettingsList();
    showTab(tab || "account");
  }
  function showSettingsList() {
    if (draft && isDirty()) return flashSaveBar(showSettingsList);
    draft = null;
    $(".save-bar")?.remove();
    $("#settings").classList.remove("page-open");
    $$(".settings-nav button").forEach((b) => b.classList.remove("active"));
  }
  function closeSettings() {
    if (draft && isDirty()) {
      flashSaveBar(closeSettings);
      return;
    }
    draft = null;
    $(".save-bar")?.remove();
    $("#settings-msave").classList.add("hidden");
    $("#settings").classList.add("hidden");
  }
  function showTab(tab) {
    if (tab === "logout") return logoutDialog();
    if (draft && isDirty() && tab !== settingsTab) return flashSaveBar(() => showTab(tab));
    settingsTab = tab;
    draft = null;
    $(".save-bar")?.remove();
    $("#settings-msave").classList.add("hidden");
    $$(".settings-nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    $("#settings").classList.add("page-open");
    $("#settings-mtitle").textContent = TAB_TITLES[tab] || "";
    const body = $("#settings-body");
    body.dataset.tab = tab;
    $("#settings").dataset.tab = tab; // each page has its own colour
    if (tab === "turbo") setTimeout(renderMyGifts, 0);
    fill(body, ...{
      account: accountTab, profile: profileTab, privacy: privacyTab, appearance: appearanceTab, notifications: notificationsTab, voice: voiceTab,
      turbo: turboTab, admin: adminTab, whatsnew: whatsNewTab, about: aboutTab, reports: reportsTab, accessibility: accessibilityTab,
    }[tab]());
    if (tab === "profile") { updatePreview(); renderExtrasEditor(); }
    $(".settings-content").scrollTop = 0;
  }
  // a page saved before Accessibility existed: add its button (and the screen-reader roles)
  if (!$('.settings-nav button[data-tab="accessibility"]')) {
    $('.settings-nav button[data-tab="voice"]')?.after(h("button", { dataset: { tab: "accessibility" } }, ic("accessibility"), "Accessibility"));
  }
  $("#toast")?.setAttribute("role", "status");
  $("#toast")?.setAttribute("aria-live", "polite");
  if ($("#messages") && !$("#messages").getAttribute("role")) Object.entries({ role: "log", "aria-label": "Messages", "aria-live": "polite", "aria-relevant": "additions" }).forEach(([k, v]) => $("#messages").setAttribute(k, v));
  // icon-only buttons in the page itself: give them a name screen readers can say
  $$("button[title]:not([aria-label])").forEach((b) => { if (!b.textContent.trim()) b.setAttribute("aria-label", b.title); });
  $$(".settings-nav button[data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  $("#settings-close").addEventListener("click", closeSettings);
  $("#settings-mclose").addEventListener("click", closeSettings);
  $("#settings-back").addEventListener("click", showSettingsList);
  $("#settings-msave").addEventListener("click", () => saveProfile());

  /** called when the server pushes a new "me" — refresh what's safe to refresh */
  function refreshSettingsLive() {
    if ($("#settings").classList.contains("hidden") || !$("#settings").classList.contains("page-open")) return;
    if (settingsTab === "profile") {
      updatePreview();
      renderProfileImages();
      renderBannerColor();
    } else showTab(settingsTab);
  }

  function logoutDialog() {
    modal("Log Out", [h("p", { text: "Are you sure you want to log out?" })], [
      { text: "Cancel" },
      {
        text: "Log Out", cls: "danger",
        run: async () => {
          if (pushPref() === "on") { await disablePush(); localStorage.removeItem("tmc-push"); }
          await api("/api/logout", { method: "POST", body: {} }).catch(() => {});
          if (S.ws) { S.ws.onclose = null; S.ws.close(); S.ws = null; }
          draft = null;
          $(".save-bar")?.remove();
          showAuth("login");
        },
      },
    ]);
  }

  // ----- My Account -----
  function accountTab() {
    const me = S.me;
    return [
      h("h2", { text: "My Account" }),
      h("div", { class: "account-card" },
        h("div", { class: "pc-banner", style: bannerStyle(me) }),
        h("div", { class: "account-head" },
          avatarEl(me, 80, myStatus()),
          h("div", { class: "name" }, nameOf(me), me.turbo ? h("span", { title: "TMC Turbo", text: "⚡" }) : null),
          h("button", { class: "btn brand", onclick: () => showTab("profile") }, ic("pencil"), "Edit User Profile")),
        h("div", { class: "account-rows" },
          accountRow("Display Name", nameOf(me)),
          accountRow("Username", me.username),
          accountRow("Member Since", dateFmt.format(new Date(me.createdAt))))),

      h("h3", { text: "Password and Authentication" }),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Password" }), h("p", { text: "Changing it logs you out everywhere else." })),
        h("button", { class: "btn brand", text: "Change Password", onclick: changePasswordDialog })),
      h("div", { class: "pc-sep" }),
      me.twoFactor
        ? h("div", { class: "section-box" },
            h("div", {},
              h("div", { class: "section-label" }, "Authenticator App ", h("span", { class: "ok-pill", text: "✓ ENABLED" })),
              h("p", { text: `Your account asks for a code from your authenticator app when you log in. Recovery codes left: ${me.recoveryCodesLeft}.` })),
            h("button", { class: "btn outline-danger", text: "Remove 2FA", onclick: disable2faDialog }))
        : h("div", { class: "section-box" },
            h("div", {},
              h("div", { class: "section-label", text: "Two-Factor Authentication (optional)" }),
              h("p", { text: "Protect your account with an extra code from an authenticator app like Google Authenticator, Authy, 1Password or Microsoft Authenticator." })),
            h("button", { class: "btn brand", text: "Enable Authenticator App", onclick: setup2fa })),
      ...passkeysSection(),
      h("div", { class: "pc-sep" }),
      me.hasRecoveryKey
        ? h("div", { class: "section-box" },
            h("div", {}, h("div", { class: "section-label" }, "Recovery Key ", h("span", { class: "ok-pill", text: "✓ SAVED" })),
              h("p", { text: "If you forget your password, use your recovery key on the login screen (“Forgot your password?”). Each key works once." })),
            h("button", { class: "btn", text: "Make a New Key", onclick: () => makeRecoveryKey(true) }))
        : h("div", { class: "section-box warn-box" },
            h("div", {}, h("div", { class: "section-label", text: "⚠️ Recovery Key" }),
              h("p", { text: "There's no email on TMC Chatz, so a recovery key is how you get back in if you forget your password. Make one and keep it somewhere safe." })),
            h("button", { class: "btn brand", text: "Create Recovery Key", onclick: () => makeRecoveryKey(false) })),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Download Your Data" }),
          h("p", { text: "Get a ZIP with your profile, friends, hubs, every message you've sent and the files you've uploaded." })),
        h("button", { class: "btn", onclick: downloadMyData }, ic("download"), "Download")),
      h("h3", { class: "danger-title", text: "Danger Zone" }),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Delete Account" }),
          h("p", { text: "Permanently delete your account. Hubs you own are handed to their longest-standing member." })),
        h("button", { class: "btn danger", text: "Delete Account", onclick: deleteAccountDialog })),
    ];
  }

  async function downloadMyData(e) {
    // the Android app saves it with the phone's download manager
    if (window.TMCApp && TMCApp.platform !== "windows") { location.href = "/api/me/export"; return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    toast("packing up your data… 📦");
    try {
      const r = await busy("Packing up your data…", fetch("/api/me/export", { credentials: "same-origin" }), { sub: "Gathering your messages and files" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "that didn't work, try again");
      const blob = await r.blob();
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "")?.[1] || "tmc-chatz-data.zip";
      const a = h("a", { href: URL.createObjectURL(blob), download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      toast("downloaded ✅");
    } catch (err) { toast(err.message); }
    btn.disabled = false;
  }

  // ----- App Lock (Android app 3.12.0+): face / fingerprint / screen lock when you open the app -----
  const LOCK_AFTER = [[0, "Every time"], [60, "After 1 minute away"], [300, "After 5 minutes away"], [900, "After 15 minutes away"], [3600, "After 1 hour away"]];
  window.__tmcLock = (ok, message) => {
    if (message) toast(message);
    else if (ok) toast(safe(() => JSON.parse(TMCApp.appLockState()).on, false) ? "App Lock is on 🔒" : "App Lock is off");
    if (settingsTab === "privacy") showTab("privacy");
  };
  function appLockSection() {
    if (inDesktopApp) return desktopLockSection();
    if (!inAndroidApp || !window.TMCApp?.appLockState) return null;
    const st = safe(() => JSON.parse(TMCApp.appLockState()), null);
    if (!st || !("on" in st)) return null;
    const on = h("input", { type: "checkbox", class: "switch", checked: !!st.on });
    const after = h("select", { class: "input", disabled: !st.on }, ...LOCK_AFTER.map(([v, label]) => h("option", { value: v, text: label, selected: v === (st.after || 0) })));
    const apply = () => TMCApp.appLockSet(on.checked, Number(after.value));
    on.addEventListener("change", apply);
    after.addEventListener("change", apply);
    return h("div", { class: "section-box app-lock", style: { margin: "16px 0" } },
      h("label", { class: "toggle-row" },
        h("div", {}, h("div", { class: "section-label", text: "App Lock" }),
          h("p", { text: st.available
            ? "Ask for your face, fingerprint or phone PIN when you open TMC Chatz. Notifications still arrive, and the app's preview is hidden in your recent apps."
            : "Set a screen lock (PIN, pattern or password) on your phone first, then you can lock TMC Chatz with it." })),
        on),
      h("div", { class: "field", style: { marginTop: "10px" } }, h("span", { class: "field-label", text: "Lock" }), after));
  }

  // ----- App Lock in the Windows app: Windows Hello (a passkey kept on this PC), or your password -----
  const dlock = {
    get on() { return localStorage.getItem("tmc-dlock") === "on"; },
    get after() { return Number(localStorage.getItem("tmc-dlock-after") || 0); },
    get cred() { return localStorage.getItem("tmc-dlock-cred") || ""; },
    awayAt: 0, locked: false, asking: false, graceUntil: 0, unfocusedSince: 0, abort: null,
  };
  const helloAvailable = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
  /** make the "unlock" passkey for this PC (it only ever unlocks this app on this PC) */
  async function helloSetup() {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "TMC Chatz App Lock", id: location.hostname },
      user: { id: new TextEncoder().encode(`applock:${S.me.id}`), name: `${S.me.username} (App Lock)`, displayName: "TMC Chatz App Lock" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60000, attestation: "none",
    } });
    return toB64url(cred.rawId);
  }
  async function helloCheck() {
    if (!dlock.cred) return false;
    // Windows only shows the Hello prompt for the window in front: bring it forward first
    try { await TMCApp.focusWindow?.(); } catch {}
    for (let i = 0; i < 10 && !document.hasFocus(); i++) await new Promise((r) => setTimeout(r, 100));
    // only ever one Windows Hello request at a time (a second one makes Windows cancel the first)
    dlock.abort?.abort();
    dlock.abort = new AbortController();
    const got = await navigator.credentials.get({ signal: dlock.abort.signal, publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, timeout: 60000, userVerification: "required",
      allowCredentials: [{ type: "public-key", id: fromB64url(dlock.cred), transports: ["internal"] }], hints: ["client-device"],
    } });
    return !!got;
  }
  function lockDesktop() {
    if (dlock.locked) return;
    dlock.locked = true;
    try { TMCApp.setLocked?.(true); } catch {}
    const pw = h("input", { class: "input", type: "password", placeholder: "your TMC Chatz password", autocomplete: "current-password" });
    const errEl = h("p", { class: "dlock-err" });
    const unlock = () => {
      dlock.locked = false;
      dlock.awayAt = 0;
      dlock.unfocusedSince = 0;
      dlock.graceUntil = Date.now() + 5000; // the Hello prompt closing (and the window refocusing) isn't "going away"
      dlock.abort?.abort();
      try { TMCApp.setLocked?.(false); } catch {}
      cover.classList.add("leaving");
      setTimeout(() => cover.remove(), 300);
    };
    const tryHello = async () => {
      if (dlock.asking) return; // already asking: Windows is showing the prompt
      dlock.asking = true;
      errEl.textContent = "";
      try {
        if (await helloCheck()) unlock();
      } catch (e) {
        // cancelled / timed out / replaced by a newer request: nothing to say
        if (!["NotAllowedError", "AbortError"].includes(e?.name)) errEl.textContent = `Windows Hello didn't work (${e?.name || "error"}). Try again, or use your password.`;
      } finally {
        dlock.asking = false;
        dlock.graceUntil = Math.max(dlock.graceUntil, Date.now() + 1500);
      }
    };
    const tryPassword = async () => {
      errEl.textContent = "";
      try { await api("/api/me/check-password", { method: "POST", body: { password: pw.value } }); unlock(); } catch (e) { errEl.textContent = e.message; pw.select(); }
    };
    pw.addEventListener("keydown", (e) => e.key === "Enter" && tryPassword());
    const cover = h("div", { id: "dlock", class: "dlock" },
      h("div", { class: "dlock-card" },
        h("img", { class: "dlock-mark", src: logoSrc(), alt: "" }),
        h("h2", { text: "TMC Chatz is locked" }),
        dlock.cred ? h("button", { class: "btn brand big", onclick: tryHello }, ic("lock"), "Unlock with Windows Hello") : null,
        h("div", { class: "dlock-pw" }, pw, h("button", { class: "btn", onclick: tryPassword }, "Unlock")),
        errEl));
    document.body.append(cover);
    if (!dlock.cred) return setTimeout(() => pw.focus(), 100);
    // ask for Windows Hello once you're looking at the window (not while it's hidden or behind something)
    const looking = () => { try { return TMCApp.isLooking?.() !== false && !document.hidden; } catch { return !document.hidden; } };
    // asked automatically once per lock; after that, the button
    const askWhenLooking = () => {
      if (!dlock.locked) return;
      if (looking()) { window.removeEventListener("tmc-looking", askWhenLooking); window.removeEventListener("focus", askWhenLooking); tryHello(); }
    };
    window.addEventListener("tmc-looking", askWhenLooking);
    window.addEventListener("focus", askWhenLooking);
    setTimeout(askWhenLooking, 150);
  }
  setTimeout(() => { // (after the rest of the page's code has run: inDesktopApp is defined further down)
  if (inDesktopApp) {
    if (dlock.on) lockDesktop();
    else { try { TMCApp.setLocked?.(false); } catch {} }
    // "away" means really away: minimised, in the tray, or another app in front for 10+ seconds.
    // Pop-ups, notifications and the Windows Hello prompt itself take focus for a moment: they don't count.
    const AWAY_UNFOCUSED_MS = 10_000;
    const ignoring = () => dlock.locked || dlock.asking || Date.now() < dlock.graceUntil;
    setInterval(() => {
      if (!dlock.on || ignoring()) { dlock.unfocusedSince = 0; return; }
      let st = null;
      try { st = TMCApp.windowState?.(); } catch {}
      if (!st) return;
      const now = Date.now();
      if (!st.visible || st.minimized) { if (!dlock.awayAt) dlock.awayAt = now; dlock.unfocusedSince = 0; return; }
      if (!st.focused) {
        dlock.unfocusedSince ||= now;
        if (!dlock.awayAt && now - dlock.unfocusedSince >= AWAY_UNFOCUSED_MS) dlock.awayAt = dlock.unfocusedSince;
        return;
      }
      // in front again
      dlock.unfocusedSince = 0;
      if (dlock.awayAt && now - dlock.awayAt >= Math.max(dlock.after * 1000, 1)) lockDesktop();
      dlock.awayAt = 0;
    }, 1000);
  }
  }, 0);
  function desktopLockSection() {
    const on = h("input", { type: "checkbox", class: "switch", checked: dlock.on });
    const after = h("select", { class: "input", disabled: !dlock.on }, ...LOCK_AFTER.map(([v, label]) => h("option", { value: v, text: label, selected: v === dlock.after })));
    const note = h("p", { class: "hint", text: "checking for Windows Hello…" });
    helloAvailable().then((ok) => { note.textContent = ok ? "Uses Windows Hello (your face, fingerprint or PIN). Your password always works too." : "Windows Hello isn't set up on this PC, so App Lock will ask for your TMC Chatz password. (Set up Windows Hello in Windows Settings → Accounts → Sign-in options.)"; });
    on.addEventListener("change", async () => {
      if (on.checked) {
        try {
          if (await helloAvailable()) localStorage.setItem("tmc-dlock-cred", await helloSetup());
          else localStorage.removeItem("tmc-dlock-cred");
          localStorage.setItem("tmc-dlock", "on");
          toast("App Lock is on 🔒");
        } catch (e) {
          on.checked = false;
          toast(e?.name === "NotAllowedError" ? "App Lock wasn't turned on" : "Windows Hello didn't work, try again");
        }
      } else {
        // turning it off needs you to unlock first
        lockDesktop();
        const wait = setInterval(() => { if (!dlock.locked) { clearInterval(wait); localStorage.setItem("tmc-dlock", "off"); localStorage.removeItem("tmc-dlock-cred"); toast("App Lock is off"); if (settingsTab === "privacy") showTab("privacy"); } }, 300);
      }
      after.disabled = !on.checked;
    });
    after.addEventListener("change", () => localStorage.setItem("tmc-dlock-after", after.value));
    return h("div", { class: "section-box app-lock", style: { margin: "16px 0" } },
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "App Lock" }),
        h("p", { text: "Ask for Windows Hello (or your password) when you open TMC Chatz or come back to it." }), note), on),
      h("div", { class: "field", style: { marginTop: "10px" } }, h("span", { class: "field-label", text: "Lock" }), after));
  }

  // ----- Privacy & Safety -----
  function privacyTab() {
    const blocked = (S.me.blocked || []).map(userOf);
    const muted = Object.keys(S.mutes).filter(muteActive);
    const mutedName = (k) => {
      if (k.startsWith("server:")) return S.servers.get(k.slice(7))?.name || "a hub";
      return isDm(k) ? `@${channelTitle(k)}` : isGroup(k) ? channelTitle(k) : `#${channelTitle(k)}`;
    };
    const until = (k) => (S.mutes[k] === null ? "Until you turn it back on" : `Until ${stamp(new Date(S.mutes[k]))}`);
    return [
      h("h2", { text: "Privacy & Safety" }),
      h("div", { class: "info-box" }, ic("shield"),
        h("p", { text: "Only your friends can send you direct messages or add you to group chats. Blocking someone stops their messages and friend requests, and ends your friendship." })),
      inDesktopApp && safe(() => TMCApp.gameDetection(), null) !== null ? h("label", { class: "toggle-row", style: { margin: "16px 0" } },
        h("div", {}, h("div", { class: "section-label", text: "Show the game I'm playing" }),
          h("p", { text: "The Windows app looks at which programs are running and shows \"Playing …\" for known games, or the song in Spotify. Only the game's name is shared, and only while you're online." })),
        Object.assign(h("input", { type: "checkbox", class: "switch", checked: !!safe(() => TMCApp.gameDetection(), false) }), { onchange: (e) => { TMCApp.setGameDetection(e.target.checked); if (!e.target.checked) send({ type: "set_activity", activity: null, auto: true }); } })) : null,
      h("label", { class: "toggle-row", style: { margin: "16px 0" } },
        h("div", {}, h("div", { class: "section-label", text: "Read receipts" }),
          h("p", { text: "Show \"Seen\" in DMs when someone has read your message. It works both ways: you only see theirs if you share yours, and they need it on too." })),
        Object.assign(h("input", { type: "checkbox", class: "switch", checked: !!S.me.readReceipts }), {
          onchange: async (e) => { if (await patchMe({ readReceipts: e.target.checked })) { S.seen.clear(); if (isDm(S.channel)) send({ type: "history", channel: S.channel }); toast(e.target.checked ? "Read receipts on" : "Read receipts off"); } else e.target.checked = !e.target.checked; },
        })),
      appLockSection(),
      h("h3", { text: `Blocked Users — ${blocked.length}` }),
      blocked.length
        ? h("div", { class: "settings-list" }, ...blocked.map((u) => h("div", { class: "settings-list-row" },
            avatarEl(u, 32, null),
            h("div", { class: "sl-text" }, h("b", { text: nameOf(u) }), h("span", { class: "hint", text: u.username })),
            h("button", { class: "btn", text: "Unblock", onclick: () => send({ type: "unblock", userId: u.id }) }))))
        : h("p", { class: "hint", text: "You haven't blocked anyone. To block someone, open their profile menu (right-click their name, or long-press on a phone)." }),
      h("h3", { text: `Muted Chats — ${muted.length}` }),
      muted.length
        ? h("div", { class: "settings-list" }, ...muted.map((k) => h("div", { class: "settings-list-row" },
            h("span", { class: "sl-icon" }, ic(k.startsWith("server:") ? "grid" : isDm(k) ? "at" : isGroup(k) ? "users" : "hash")),
            h("div", { class: "sl-text" }, h("b", { text: mutedName(k) }), h("span", { class: "hint", text: until(k) })),
            h("button", { class: "btn", text: "Unmute", onclick: () => send({ type: "mute", target: k, minutes: 0 }) }))))
        : h("p", { class: "hint", text: "Nothing's muted." }),
    ];
  }

  // ----- Accessibility -----
  function accessibilityTab() {
    const T2 = window.TMCTheme;
    const toggle = (key, label, sub, on, value = (x) => (x ? "on" : "off")) => {
      const box = h("input", { type: "checkbox", class: "switch", checked: on });
      box.addEventListener("change", () => { T2.set(key, value(box.checked)); });
      return h("label", { class: "toggle-row a11y-row" },
        h("div", {}, h("div", { class: "section-label", text: label }), h("p", { text: sub })), box);
    };
    const motion = T2.motion;
    const motionSeg = h("div", { class: "segmented", role: "group", "aria-label": "Motion" },
      ...[["system", "Match my device"], ["reduce", "Less motion"], ["full", "Full motion"]].map(([id, label]) =>
        h("button", { class: motion === id ? "active" : "", "aria-pressed": String(motion === id), text: label,
          onclick: () => { T2.set("motion", id); showTab("accessibility"); } })));
    return [
      h("h2", { text: "Accessibility" }),
      h("p", { class: "hint", text: "Make TMC Chatz easier to see, read and use. These settings are saved on this device." }),
      h("h3", { text: "Seeing" }),
      toggle("contrast", "High contrast", "Stronger text and outlines, and no see-through glass.", T2.contrast === "on"),
      toggle("links", "Underline links", "So links stand out without relying on colour.", T2.links === "on"),
      h("h3", { text: "Reading" }),
      toggle("easyFont", "Easy-read font", "Atkinson Hyperlegible, a font made to tell letters apart easily (for Latin letters), with a little more space between letters and lines.", T2.easyFont === "on"),
      h("p", { class: "hint", text: "Text size is in Appearance → Chat Text Size." }),
      h("h3", { text: "Motion" }),
      motionSeg,
      h("p", { class: "hint", text: "Less motion turns off animations, confetti and moving profile effects." }),
      h("h3", { text: "Touch & clicks" }),
      toggle("bigTargets", "Bigger buttons", "Larger buttons and menu items that are easier to hit.", T2.bigTargets === "on"),
      h("h3", { text: "Screen readers" }),
      h("p", { class: "hint", text: "Buttons are named, new messages and pop-up notes are announced, and everything works with the keyboard (Tab to move, Enter to choose, Esc to close)." }),
    ];
  }

  // ----- Appearance -----
  function appearanceTab() {
    const theme = TMCTheme.theme, size = TMCTheme.size;
    const swatch = (id, label, sub) => h("button", {
      class: "theme-card" + (theme === id ? " active" : ""), "aria-pressed": String(theme === id),
      onclick: () => { TMCTheme.set("theme", id); showTab("appearance"); },
    },
      h("div", { class: `theme-mini ${id}` }, h("i"), h("i"), h("i")),
      h("div", { class: "theme-label" }, h("b", { text: label }), h("span", { text: sub })),
      theme === id ? h("span", { class: "theme-tick" }, ic("check")) : null);
    const sample = h("div", { class: "font-sample" },
      avatarEl(S.me, 40, null),
      h("div", {}, h("div", { class: "msg-head" }, h("span", { class: "msg-author", text: nameOf(S.me) }), h("span", { class: "msg-time", text: "Today at 4:20 PM" })),
        h("div", { class: "msg-text", text: "this is how your messages will look 👀" })));
    return [
      h("h2", { text: "Appearance" }),
      window.TMCLang ? h("div", { class: "lang-row" }, h("div", { class: "section-label", text: "Language" }), TMCLang.picker("input lang-pick"),
        h("p", { class: "hint", text: "Buttons, menus and settings change language. Messages and names stay as people wrote them." })) : null,
      h("div", { class: "section-label", text: "Theme" }),
      h("div", { class: "theme-cards" },
        swatch("dark", "Dark", "Easy on the eyes at night"),
        swatch("light", "Light", "Bright and clean"),
        swatch("system", "Match System", "Follows your device")),
      // Android app on a phone with theme colours (One UI colour palette, dynamic colours)
      safe(() => TMCApp.systemColors?.(), "") ? h("label", { class: "toggle-row", style: { margin: "16px 0" } },
        h("div", {}, h("div", { class: "section-label", text: "Logo matches my phone's colours" }),
          h("p", { text: "The TMC Chatz logo in the app takes the colours of your phone's theme. Change your theme and it follows. (The home-screen icon follows too when your phone's themed icons are on.)" })),
        Object.assign(h("input", { type: "checkbox", class: "switch", checked: matchPhone() }), {
          onchange: (e) => { localStorage.setItem("tmc-match-phone", e.target.checked ? "on" : "off"); applyPhoneColors(safe(() => TMCApp.systemColors(), "")); },
        })) : null,
      h("label", { class: "toggle-row", style: { margin: "16px 0" } },
        h("div", {}, h("div", { class: "section-label", text: "Data saver" }),
          h("p", { text: "Pictures, GIFs, stickers and link previews load when you tap them. Good for slow connections and small data plans." })),
        Object.assign(h("input", { type: "checkbox", class: "switch", checked: dataSaver() }), {
          onchange: (e) => { TMCTheme.set("dataSaver", e.target.checked ? "on" : "off"); renderMessages(true); },
        })),
      LITE ? h("p", { class: "hint lite-note", text: "You're using TMC Chatz Lite: lighter and data-saving, with glass effects and animations off to start with. Tunes, video calls, Watch Together and Listen Along are in the full app." }) : null,
      h("h3", { text: "Chat Text Size" }),
      sample,
      h("div", { class: "segmented", role: "group", "aria-label": "Chat text size" },
        ...[["small", "Small"], ["normal", "Normal"], ["large", "Large"], ["huge", "Huge"]].map(([id, label]) =>
          h("button", { class: size === id ? "active" : "", "aria-pressed": String(size === id), text: label,
            onclick: () => { TMCTheme.set("font", id); showTab("appearance"); } }))),
      h("h3", { text: "Glass Effects" }),
      h("div", { class: "segmented", role: "group", "aria-label": "Glass effects" },
        ...[["on", "Liquid Glass"], ["off", "Solid"]].map(([id, label]) =>
          h("button", { class: TMCTheme.glass === id ? "active" : "", "aria-pressed": String(TMCTheme.glass === id), text: label,
            onclick: () => { TMCTheme.set("glass", id); showTab("appearance"); } }))),
      h("p", { class: "hint", text: "Liquid Glass gives menus and panels a frosted, see-through look. Solid can be smoother on older phones." }),
      h("p", { class: "hint", text: "These settings are saved on this device." }),
    ];
  }

  // ----- What's New / About -----
  function whatsNewTab() {
    const list = whatsNew();
    return [h("h2", { text: "What's New" }), ...(list.length ? list : [h("p", { class: "hint", text: "loading…" })])];
  }
  function aboutTab() {
    return [h("h2", { text: "About" }), ...aboutSection(),
      h("p", { class: "hint about-foot", text: "TMC Chatz: a chat place for friends. Icons adapted from Lucide (ISC License)." })];
  }

  function globalsFilterBox() {
    const box = h("textarea", { class: "input", rows: 3, placeholder: "loading…", disabled: true });
    api("/api/admin/filter").then((r) => { box.value = r.words.join("\n"); box.disabled = false; box.placeholder = "one word or phrase per line"; }).catch(() => {});
    return h("div", { class: "field" }, box, h("div", { class: "btn-row" }, h("button", { class: "btn brand", text: "Save Filter", onclick: async () => {
      try { const r = await api("/api/admin/filter", { method: "POST", body: { words: box.value.split(/[\n,]/) } }); box.value = r.words.join("\n"); toast(`word filter saved (${r.words.length} words)`); } catch (e) { toast(e.message); }
    } })));
  }

  // ----- Admin (site admins only) -----
  function adminTab() {
    const search = h("input", { class: "input", id: "admin-search", placeholder: "search by username or name", autocomplete: "off" });
    let t;
    search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => send({ type: "admin_users", query: search.value }), 250); });
    setTimeout(() => { send({ type: "admin_users", query: "" }); renderAutoBackups(); renderStorage(); renderAnnounce(); }, 0);
    return [
      h("h2", { text: "Admin" }),
      h("p", { class: "hint", text: "Site admins can ban accounts, delete any message they can see (including in #globals), and make other admins." }),
      h("div", { class: "field" }, search),
      h("div", { id: "admin-users", class: "admin-users" }, h("p", { class: "hint", text: "loading…" })),
      h("div", { class: "btn-row" }, h("button", { class: "btn", onclick: () => auditDialog(null, "Site Audit Log") }, ic("menu"), "Site Audit Log")),
      h("h3", { text: "Update Announcements" }),
      h("div", { id: "announce-box", class: "section-box" }, h("p", { class: "hint", text: "checking…" })),
      h("h3", { text: "File Storage" }),
      h("div", { id: "storage-box", class: "section-box" }, h("p", { class: "hint", text: "checking…" })),
      h("h3", { text: "🎁 Gift codes" }),
      h("p", { class: "hint", text: "Make a free TMC Turbo gift link, e.g. for a giveaway. Anyone with the link can redeem it once." }),
      h("div", { class: "btn-row" }, ...[[1, "1 month"], [3, "3 months"], [12, "1 year"]].map(([m, label]) => h("button", { class: "btn", text: label, onclick: async () => {
        try {
          const g = await api("/api/admin/gifts", { method: "POST", body: { months: m } });
          modal("Gift link made 🎁", [h("div", { class: "invite-box" }, h("input", { readonly: true, value: giftLink(g.code) }),
            h("button", { class: "btn", text: "Copy", onclick: () => copyText(giftLink(g.code)) }))], [{ text: "Done", cls: "brand" }]);
        } catch (e) { toast(e.message); }
      } }))),
      h("h3", { text: "#globals word filter" }),
      h("p", { class: "hint", text: "Messages in #globals with these words or phrases are blocked (one per line). Admins aren't filtered." }),
      globalsFilterBox(),
      h("h3", { text: "💾 Backups" }),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Download a backup" }),
          h("p", { text: "Everything (accounts, messages, hubs, pictures) in one file. Keep it private: it includes password hashes." })),
        h("a", { class: "btn brand", href: "/api/admin/backup", download: "", text: "⬇️ Download" })),
      h("div", { class: "pc-sep" }),
      h("div", { class: "section-box" },
        h("div", {}, h("div", { class: "section-label", text: "Restore from a backup" }),
          h("p", { text: "Replaces EVERYTHING with the backup's contents. Everyone gets reconnected." })),
        h("button", { class: "btn outline-danger", text: "♻️ Restore…", onclick: restoreDialog })),
      h("div", { class: "pc-sep" }),
      h("div", { id: "auto-backups" }, h("p", { class: "hint", text: "checking automatic backups…" })),
    ];
  }

  function adminResetDialog(u) {
    const no2fa = h("input", { type: "checkbox" });
    modal(`Reset ${nameOf(u)}'s password?`, [
      h("p", { text: "They'll be logged out everywhere and get a temporary password from you. Tell them to change it in Settings → My Account." }),
      h("label", { class: "check-row" }, no2fa, h("span", { text: "Also turn off their 2FA (if they lost their phone)" })),
    ], [{ text: "Cancel" }, { text: "Reset Password", cls: "danger", run: () => send({ type: "admin_reset_password", userId: u.id, remove2fa: no2fa.checked }) }]);
  }

  function restoreDialog() {
    $("#file-pick")?.remove();
    const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: ".ndjson,application/x-ndjson,application/json,text/plain" });
    document.body.append(inp);
    inp.addEventListener("change", () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return;
      const confirmBox = h("input", { class: "input", placeholder: "type RESTORE" });
      const err = h("p", { class: "form-error" });
      modal("Restore this backup?", [
        h("p", { text: `${file.name} (${fmtSize(file.size)}). This replaces every account, message, hub and picture with what's in the file. It can't be undone, so download a backup of the current data first.` }),
        field("Type RESTORE to confirm", confirmBox), err,
      ], [{ text: "Cancel" }, { text: "Restore", cls: "danger", run: async () => {
        if (confirmBox.value !== "RESTORE") { err.textContent = "type RESTORE (in capitals) to confirm"; return false; }
        try {
          const r = await api("/api/admin/restore?confirm=RESTORE", { method: "POST", raw: file });
          toast(`restored ${r.rows} rows ✅ reloading…`);
          setTimeout(() => location.reload(), 1500);
        } catch (e) { err.textContent = e.message; return false; }
      } }]);
    });
    inp.click();
  }

  /** Admin → Update Announcements: the "TMC Updates" bot in #globals */
  async function renderAnnounce() {
    const box = $("#announce-box");
    if (!box) return;
    try {
      const r = await api("/api/admin/announce");
      const on = h("input", { type: "checkbox", class: "switch", checked: r.on, onchange: async (e) => {
        try { await api("/api/admin/announce", { method: "POST", body: { on: e.target.checked } }); toast(e.target.checked ? "update announcements on 📣" : "update announcements off"); } catch (ex) { toast(ex.message); }
      } });
      fill(box,
        h("label", { class: "toggle-row", style: { width: "100%" } },
          h("div", {}, h("div", { class: "section-label", text: "Post new versions in #globals" }),
            h("p", { text: "When an update goes live, the TMC Updates bot posts what's new in #globals and reminds everyone to update their apps. Each version is posted once." }),
            h("p", { class: "hint", text: `Newest version: ${r.latest || "?"} · last posted: ${r.announced || "none yet"}` })),
          on),
        h("div", { class: "btn-row" }, h("button", { class: "btn", onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { const x = await api("/api/admin/announce", { method: "POST", body: { postNow: true } }); toast(x.posted ? `posted ${x.version} in #globals 📣` : `not posted: ${x.reason}`); renderAnnounce(); } catch (ex) { toast(ex.message); }
        } }, ic("send"), "Post the Latest Update Now")));
    } catch (e) { fill(box, h("p", { class: "hint", text: e.message })); }
  }
  /** Admin → File Storage: how many files have moved to R2 */
  async function renderStorage(run = false) {
    const box = $("#storage-box");
    if (!box) return;
    try {
      const r = await api("/api/admin/storage", run ? { method: "POST", body: {} } : {});
      fill(box,
        h("div", {}, h("div", { class: "section-label", text: r.connected ? `Files are kept in R2: ${r.bucket}` : "Files are kept in the database" }),
          h("p", { text: r.connected
            ? (r.inDatabase ? `${r.inR2} of ${r.total} files moved to R2. ${r.inDatabase} still to go: they move a few at a time, and in bigger batches every night.` : `All ${r.total} files are in R2 ✓`)
            : "Connect an R2 bucket (MEDIA, or the BACKUPS one) to keep pictures and files there instead. See the README." })),
        r.connected && r.inDatabase ? h("button", { class: "btn", onclick: async (e) => { e.currentTarget.disabled = true; await renderStorage(true); } }, "Move Some Now") : null);
    } catch (e) { fill(box, h("p", { class: "hint", text: e.message })); }
  }

  async function renderAutoBackups() {
    const box = $("#auto-backups");
    if (!box) return;
    try {
      const r = await api("/api/admin/backups");
      if (!r.enabled) return fill(box, h("p", { class: "hint", text: "Automatic nightly backups are off. Connect an R2 bucket to turn them on (see the README)." }));
      fill(box,
        h("div", { class: "section-box" },
          h("div", {}, h("div", { class: "section-label", text: "Automatic backups" }), h("p", { text: "Every night, the newest 14 are kept." })),
          h("button", { class: "btn", text: "Back Up Now", onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await api("/api/admin/backups/run", { method: "POST", body: {} }); toast("backed up ✅"); renderAutoBackups(); } catch (ex) { toast(ex.message); }
          } })),
        h("div", { class: "result-list" }, ...r.backups.map((b) => h("a", { class: "result-row", href: `/api/admin/backups/${b.key}`, download: "" },
          h("span", { text: "💾" }), h("div", { class: "result-body" }, h("div", { class: "result-head", text: b.key }), h("div", { class: "hint", text: `${fmtSize(b.size)} · ${stamp(new Date(b.at).getTime())}` })))),
          r.backups.length ? null : h("p", { class: "hint", text: "no backups yet" })));
    } catch (e) {
      fill(box, h("p", { class: "hint", text: e.message }));
    }
  }

  function renderAdminUsers(users) {
    const box = $("#admin-users");
    if (!box) return;
    fill(box, ...users.map((u) => h("div", { class: "admin-row" + (u.banned ? " banned" : "") },
      avatarEl(u, 36, u.presence),
      h("div", { class: "friend-info" },
        h("div", { class: "friend-name" }, nameOf(u), h("small", { text: u.username }), u.admin ? " 🛡️" : ""),
        h("div", { class: "friend-sub", text: u.banned ? `Banned${u.banReason ? `: ${u.banReason}` : ""}` : `Joined ${shortDate.format(new Date(u.createdAt))}` })),
      u.id === S.me.id || u.envAdmin ? h("span", { class: "hint", text: u.id === S.me.id ? "you" : "admin (set in settings)" }) : h("div", { class: "friend-actions" },
        h("button", { class: "btn small-btn", text: "Reset Password", onclick: () => adminResetDialog(u) }),
        u.banned ? null : h("button", { class: "btn small-btn", text: u.admin ? "Remove Admin" : "Make Admin", onclick: () => send({ type: "admin_set_admin", userId: u.id, admin: !u.admin }) }),
        u.banned
          ? h("button", { class: "btn small-btn", text: "Unban", onclick: () => send({ type: "admin_unban", userId: u.id }) })
          : h("button", { class: "btn outline-danger small-btn", text: "Ban", onclick: () => banDialog(u, (reason, purge) => send({ type: "admin_ban", userId: u.id, reason, purge }), "They'll be logged out everywhere and can't log back in.", "Also delete their messages in #globals") }))),
    ), users.length ? null : h("p", { class: "hint", text: "no one matches" }));
  }

  // ----- app updates (Windows / Android): the app asks, the page shows it in TMC Chatz's own style -----
  /** called by the app: show the offer and send the choice back (TMCApp.updateChoice). Returns false if it can't be shown now */
  window.tmcUpdateOffer = (offer) => {
    try {
      if (!offer || typeof offer !== "object" || !window.TMCApp?.updateChoice) return false;
      if (typeof dlock !== "undefined" && dlock.locked) return false; // the app waits for the unlock
      let answered = false;
      const reply = (choice) => { if (!answered) { answered = true; TMCApp.updateChoice(String(offer.id), choice); } };
      const notes = String(offer.notes || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 12);
      modal("Update ready ⚡", [
        h("div", { class: "upd-head" },
          h("img", { class: "upd-mark", src: logoSrc(), alt: "" }),
          h("div", {}, h("b", { class: "upd-title", text: offer.title || `TMC Chatz ${offer.version}` }),
            h("div", { class: "hint", text: `You have ${offer.current}. ${offer.platform === "android" ? "It downloads, then Android asks you to install it." : "It downloads, installs and reopens TMC Chatz by itself."}` }))),
        notes.length ? h("div", { class: "upd-notes" }, ...notes.map((l) => h("p", {}, ...formatText(l.replace(/^[-•*]\s*/, "• "))))) : null,
      ].filter(Boolean), [
        { text: "Skip this version", run: () => reply("skip") },
        { text: "Later", run: () => reply("later") },
        { text: "Update", cls: "brand", run: () => reply("update") },
      ], { onClose: () => reply("later") });
      return true;
    } catch { return false; }
  };
  /** small messages from the app ("you're on the latest version"…) */
  window.tmcToast = (text) => { try { toast(String(text).slice(0, 200)); return true; } catch { return false; } };

  // ----- new versions of the site: reload into them, behind the loading screen -----
  let updateWaiting = null;
  async function checkForSiteUpdate() {
    try {
      const cfg = await fetch("/api/config", { cache: "no-store" }).then((r) => r.json());
      const n = cfg.featureVersion?.number;
      if (featureVersion?.number && n && n > featureVersion.number) updateWaiting = n;
    } catch { /* offline: try again later */ }
    applySiteUpdate();
  }
  function applySiteUpdate() {
    if (!updateWaiting) return;
    // not while you're typing, in a call, or in the middle of something
    const ae = document.activeElement;
    const typing = !!$("#input")?.value.trim() || (ae?.matches?.("input, textarea") && ae.id !== "input" && !!ae.value);
    if (typing || S.call || !$("#modal-backdrop")?.classList.contains("hidden") || loading.busy) return;
    loading.show("update", "Updating TMC Chatz…", { sub: typeof updateWaiting === "number" ? `Getting the newest version (${updateWaiting})` : "Getting the newest version", slowAfter: 15000, retry: true });
    saveOffline();
    freshShell().then(() => location.reload());
  }
  /** ask the service worker to fetch the newest app files (so the reload isn't the old copy) */
  async function freshShell() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg?.active) return;
      await new Promise((res) => {
        const t = setTimeout(res, 6000);
        const on = (e) => { if (e.data?.type === "shell-refreshed") { clearTimeout(t); navigator.serviceWorker.removeEventListener("message", on); res(); } };
        navigator.serviceWorker.addEventListener("message", on);
        reg.active.postMessage({ type: "refresh-shell" });
      });
    } catch { /* no service worker: a plain reload gets the new files anyway */ }
  }
  setInterval(checkForSiteUpdate, 5 * 60_000);
  setInterval(applySiteUpdate, 20_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkForSiteUpdate(); });

  // ----- About: the two version tracks -----
  let featureVersion = null; // from /api/config
  const appBridge = () => (window.TMCApp && typeof TMCApp.version === "function" ? TMCApp : null);

  let changelog = null;
  fetch("/changelog.json").then((r) => r.json()).then((c) => (changelog = c)).catch(() => {});

  function whatsNew() {
    if (!changelog?.releases?.length) return [];
    const [latest, ...older] = changelog.releases;
    const rel = (r, open) => h("details", { class: "release", open },
      // older entries have a version number; newer ones (see scripts/release.py) list the app versions they bring
      h("summary", {}, h("b", { text: r.version ? `${r.version} “${r.name}”` : `“${r.name}”` }),
        r.android ? h("span", { class: "rel-chip", text: `Android ${r.android}` }) : null,
        r.windows ? h("span", { class: "rel-chip", text: `Windows ${r.windows}` }) : null,
        r.lite ? h("span", { class: "rel-chip", text: `Lite ${r.lite}` }) : null,
        h("span", { class: "hint", text: ` · ${r.date}` })),
      h("ul", {}, ...r.items.map((it) => h("li", { text: it }))));
    return [rel(latest, true), ...older.map((r) => rel(r, false))];
  }

  function aboutSection() {
    const bridge = appBridge();
    const fv = featureVersion;
    return [
      h("div", { class: "about-box" },
        h("div", { class: "about-row about-version" },
          h("div", {},
            h("div", { class: "section-label", text: "Version" }),
            h("div", { class: "val", text: fullVersion() }),
            h("p", { class: "hint", text: bridge ? "app version - feature version" : "website - feature version" }))),
        h("div", { class: "about-row" },
          h("div", {},
            h("div", { class: "section-label", text: "Feature Version" }),
            h("div", { class: "val", text: fv ? `${fv.number}` : "unknown" }),
            h("p", { class: "hint", text: fv ? `Chat features, updated ${dateFmt.format(new Date(fv.deployedAt))}. These update automatically.` : "Chat features update automatically." }))),
        bridge
          ? h("div", { class: "about-row" },
              h("div", {},
                h("div", { class: "section-label", text: "App Version" }),
                h("div", { class: "val", text: safe(() => TMCApp.version(), "unknown") }),
                h("p", { class: "hint", text: LITE ? "The TMC Chatz Lite app itself. New versions are offered when you open the app." : `The ${TMCApp.platform === "windows" ? "Windows" : "Android"} app itself. New versions are offered when you open the app.` })),
              typeof TMCApp.checkForUpdates === "function"
                ? h("button", { class: "btn", onclick: () => { toast("checking for updates…"); TMCApp.checkForUpdates(); } }, ic("refresh"), "Check for Updates")
                : null)
          : inAndroidApp
            ? null
            : h("div", { class: "about-row" },
                h("div", {},
                  h("div", { class: "section-label", text: "App Version" }),
                  h("p", { class: "hint", text: "You're using the website. Get the Android or Windows app to keep TMC Chatz on your phone or PC, with notifications." })),
                h("a", { class: "btn", href: "/app" }, ic("download"), "Get the Apps"))),
    ];
  }
  /** e.g. "v1.0.4-2" in the app, "web-2" on the website */
  function fullVersion() {
    const feature = featureVersion ? featureVersion.number : "?";
    const app = appBridge() ? safe(() => TMCApp.version(), null) : null;
    return app ? `v${app}-${feature}` : `web-${feature}`;
  }
  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  async function makeRecoveryKey(replacing) {
    const go = async () => {
      let r;
      try { r = await api("/api/me/recovery-key", { method: "POST", body: {} }); } catch (e) { return toast(e.message); }
      const text = `TMC Chatz recovery key for ${S.me.username}\n\n${r.key}\n\nUse it on the login screen: “Forgot your password?”. It works once.\n`;
      modal("Your recovery key 🗝️", [
        h("p", { text: "Save this somewhere safe (a password manager, a note, a photo). It's shown only once." }),
        h("div", { class: "codes single" }, h("span", { text: r.key })),
        h("div", { class: "btn-row" },
          h("button", { class: "btn", text: "📋 Copy", onclick: () => copyText(r.key) }),
          inAndroidApp ? null : h("button", { class: "btn", text: "⬇️ Download", onclick: () => {
            const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "tmc-chatz-recovery-key.txt" });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          } })),
      ], [{ text: "I saved it", cls: "brand" }]);
    };
    if (!replacing) return go();
    modal("Make a new recovery key?", [h("p", { text: "Your old key will stop working." })], [{ text: "Cancel" }, { text: "Make New Key", cls: "brand", run: () => { setTimeout(go, 50); } }]);
  }

  function deleteAccountDialog() {
    const pw = h("input", { class: "input", type: "password", autocomplete: "current-password" });
    const code = S.me.twoFactor ? h("input", { class: "input", autocomplete: "one-time-code", placeholder: "123456" }) : null;
    const wipe = h("input", { type: "checkbox" });
    wipe.checked = true;
    const err = h("p", { class: "form-error" });
    modal("Delete your account?", [
      h("p", { text: "This can't be undone. Your profile, friends, and DMs list go away, and you'll be logged out everywhere." }),
      field("Password", pw), code ? field("2FA Code", code) : null,
      h("label", { class: "check-row" }, wipe, h("span", { text: "Also delete every message I've sent" })),
      err,
    ].filter(Boolean), [
      { text: "Cancel" },
      { text: "Delete Account", cls: "danger", run: async () => {
        try {
          await api("/api/me/delete", { method: "POST", body: { password: pw.value, code: code?.value, deleteMessages: wipe.checked } });
        } catch (e) { err.textContent = e.message; return false; }
        if (S.call) leaveCall(false);
        if (S.ws) { S.ws.onclose = null; S.ws.close(); S.ws = null; }
        $("#settings").classList.add("hidden");
        showAuth("login");
        $("#login-form .form-error").textContent = "your account has been deleted. Bye 👋";
      } },
    ]);
  }

  const accountRow = (label, val) =>
    h("div", { class: "account-row" }, h("div", {}, h("div", { class: "section-label", text: label }), h("div", { class: "val", text: val })));

  function changePasswordDialog() {
    const cur = h("input", { class: "input", type: "password", autocomplete: "current-password" });
    const next = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8 });
    const again = h("input", { class: "input", type: "password", autocomplete: "new-password" });
    const err = h("p", { class: "form-error" });
    modal("Update your password", [
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Current Password" }), cur),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "New Password" }), next),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Confirm New Password" }), again),
      err,
    ], [
      { text: "Cancel" },
      {
        text: "Done", cls: "brand",
        run: async () => {
          if (next.value !== again.value) { err.textContent = "the new passwords don't match"; return false; }
          try {
            await api("/api/me/password", { method: "POST", body: { current: cur.value, next: next.value } });
            toast("password changed 🔒");
          } catch (e) { err.textContent = e.message; return false; }
        },
      },
    ]);
    cur.focus();
  }

  async function setup2fa() {
    let r;
    try { r = await api("/api/me/2fa/setup", { method: "POST", body: {} }); } catch (e) { return toast(e.message); }
    const qr = qrcode(0, "M");
    qr.addData(r.uri);
    qr.make();
    const code = h("input", { class: "input", inputmode: "numeric", autocomplete: "one-time-code", placeholder: "123456", maxlength: 7 });
    const err = h("p", { class: "form-error" });
    modal("Enable Authenticator App", [
      h("div", { class: "qr-box" },
        h("img", { src: qr.createDataURL(4, 2), alt: "QR code for your authenticator app" }),
        h("div", {},
          h("p", { class: "hint", text: "1. Open your authenticator app and scan this QR code." }),
          h("p", { class: "hint", style: { marginTop: "8px" }, text: "Can't scan it? Type this key in instead:" }),
          h("div", { class: "secret", text: r.secret.match(/.{1,4}/g).join(" ") }))),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "2. Enter the 6-digit code it shows" }), code),
      err,
    ], [
      { text: "Cancel" },
      {
        text: "Activate", cls: "brand",
        run: async () => {
          try {
            const res = await api("/api/me/2fa/enable", { method: "POST", body: { code: code.value } });
            S.me = res.me;
            setTimeout(() => showRecoveryCodes(res.recoveryCodes), 50);
            if (settingsTab === "account") showTab("account");
          } catch (e) { err.textContent = e.message; return false; }
        },
      },
    ]);
    code.focus();
  }

  function showRecoveryCodes(codes) {
    const text = `TMC Chatz recovery codes for ${S.me.username}\nEach code works once.\n\n${codes.join("\n")}\n`;
    modal("Save your recovery codes! 🔑", [
      h("p", { text: "2FA is on ✅. If you ever lose your phone, these codes are the only way back into your account. Each one works once. Save them somewhere safe." }),
      h("div", { class: "codes" }, ...codes.map((c) => h("span", { text: c }))),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", text: "📋 Copy", onclick: () => navigator.clipboard.writeText(text).then(() => toast("copied!")) }),
        inAndroidApp ? null : h("button", {
          class: "btn", text: "⬇️ Download",
          onclick: () => {
            const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "tmc-chatz-recovery-codes.txt" });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          },
        })),
    ], [{ text: "I saved them", cls: "brand" }]);
  }

  function disable2faDialog() {
    const code = h("input", { class: "input", autocomplete: "one-time-code", placeholder: "123456 or a recovery code" });
    const err = h("p", { class: "form-error" });
    modal("Remove 2FA", [
      h("p", { text: "Enter a code from your authenticator app (or a recovery code) to turn two-factor authentication off." }),
      h("div", { class: "field" }, code), err,
    ], [
      { text: "Cancel" },
      {
        text: "Remove 2FA", cls: "danger",
        run: async () => {
          try {
            S.me = await api("/api/me/2fa/disable", { method: "POST", body: { code: code.value } });
            toast("2FA removed");
            showTab("account");
          } catch (e) { err.textContent = e.message; return false; }
        },
      },
    ]);
    code.focus();
  }

  // ----- Profiles -----
  const PROFILE_FIELDS = ["displayName", "pronouns", "bio", "customStatus", "bannerColor", "extras", "birthday"];
  const sameVal = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
  let profileSub = "main"; // Profiles page: "main" | "server"
  const currentProfile = () => ({
    displayName: S.me.displayName || "",
    pronouns: S.me.pronouns || "",
    bio: S.me.bio || "",
    customStatus: S.me.customStatus || "",
    bannerColor: S.me.turbo ? S.me.savedBannerColor || null : null,
    extras: normExtras(S.me.turbo ? S.me.savedExtras || {} : {}),
    birthday: S.me.birthday || "",
  });
  const birthdayHint = "Only the day and month. Friends see a 🎂 on your birthday, and hubs with Birthdays on will wish you happy birthday.";
  const isDirty = () => draft && PROFILE_FIELDS.some((k) => !sameVal(draft[k], currentProfile()[k]));

  function profileTabs(mainLabel) {
    const tab = (id, label) => h("button", { class: profileSub === id ? "active" : "", onclick: () => {
      if (profileSub === id) return;
      const go = () => { profileSub = id; draft = null; $(".save-bar")?.remove(); showTab("profile"); };
      draft && isDirty() ? flashSaveBar(go) : go();
    } }, label);
    return h("div", { class: "pe-tabs" + (isMobile() ? " mp-tabs" : "") }, tab("main", mainLabel), tab("server", "Per-hub Profiles"));
  }
  function profileTab() {
    if (profileSub === "server") { draft = null; return serverProfilesTab(); }
    if (isMobile()) return mobileProfileTab();
    draft = currentProfile();
    const text = (key, label, max, opts = {}) => {
      const inp = h(opts.area ? "textarea" : "input", { maxlength: max, placeholder: opts.placeholder || "" });
      inp.value = draft[key];
      const counter = opts.area ? h("div", { class: "counter", text: `${max - inp.value.length}` }) : null;
      inp.addEventListener("input", () => {
        draft[key] = inp.value;
        if (counter) counter.textContent = max - inp.value.length;
        onDraftChange();
      });
      inp.dataset.key = key;
      return h("div", { class: "field" }, h("span", { class: "field-label", text: label }), inp, counter, opts.hint ? h("p", { class: "hint", text: opts.hint }) : null);
    };

    // laid out like Discord's profile editor: settings on the left, a live preview on the right
    const sep = () => h("div", { class: "pe-sep" });
    return [
      h("h2", { text: "Profiles" }),
      profileTabs("User Profile"),
      h("div", { class: "profile-editor" },
        h("div", { class: "pe-form" },
          text("displayName", "Display Name", 32, { placeholder: S.me.username }),
          sep(),
          text("pronouns", "Pronouns", 40, { placeholder: "Add your pronouns" }),
          sep(),
          h("div", { class: "field" }, h("span", { class: "field-label", text: "Avatar" }), h("div", { id: "avatar-controls", class: "btn-row" })),
          sep(),
          h("div", { class: "field" }, h("span", { class: "field-label", text: "Profile Banner" }), h("div", { id: "banner-controls", class: "btn-row" }),
            h("p", { class: "hint", text: "JPG, PNG or WebP, up to 1.5 MB. Animated GIFs need TMC Turbo." })),
          sep(),
          h("div", { class: "field", id: "banner-color-field" }),
          sep(),
          text("bio", "About Me", 190, { area: true, placeholder: "tell everyone how cool you are", hint: "You can use **bold**, _italics_ and links." }),
          sep(),
          text("customStatus", "Custom Status", 128, { placeholder: "what's happening? 🍕" }),
          sep(),
          h("div", { class: "field" }, h("span", { class: "field-label", text: "Birthday" }),
            birthdayPicker(draft.birthday, (v) => { draft.birthday = v; onDraftChange(); }), h("p", { class: "hint", text: birthdayHint })),
          sep(),
          h("div", { id: "extras-editor", class: "extras-editor" })),
        h("div", { class: "preview" },
          h("div", { class: "field-label pe-preview-label", text: "Preview" }),
          h("div", { id: "profile-preview" }),
          h("p", { class: "hint pe-tip", text: "Tip: click your avatar or banner in the preview to change it." }))),
    ];
  }

  function onDraftChange() {
    updatePreview();
    const dirty = isDirty();
    if (isMobile()) {
      // phones: a Save button in the top bar, like Discord's app
      $("#settings-msave").classList.toggle("hidden", !dirty);
      return;
    }
    const bar = $(".save-bar");
    if (dirty && !bar) {
      document.body.append(h("div", { class: "save-bar" },
        h("span", { text: "Careful — you have unsaved changes!" }),
        h("button", { class: "btn link", text: "Reset", onclick: () => showTab("profile") }),
        h("button", { class: "btn", style: { background: "var(--green)", color: "#fff" }, text: "Save Changes", onclick: saveProfile })));
    } else if (!dirty && bar) bar.remove();
  }

  function flashSaveBar(then) {
    if (isMobile()) {
      // phones: no save bar, so ask
      return modal("Unsaved changes", [h("p", { text: "You changed your profile but didn't save it." })], [
        { text: "Discard", cls: "outline-danger", run: () => { draft = null; $("#settings-msave").classList.add("hidden"); setTimeout(() => then?.(), 0); } },
        { text: "Save", cls: "brand", run: () => { saveProfile(); } },
      ]);
    }
    const bar = $(".save-bar");
    if (!bar) return;
    bar.animate([{ transform: "translate(-50%, 0)" }, { transform: "translate(-52%, 0)" }, { transform: "translate(-48%, 0)" }, { transform: "translate(-50%, 0)" }], { duration: 300 });
    bar.style.background = "#da373c";
    setTimeout(() => (bar.style.background = ""), 800);
  }

  async function saveProfile() {
    const changes = {};
    const cur = currentProfile();
    for (const k of PROFILE_FIELDS) if (!sameVal(draft[k], cur[k])) changes[k] = draft[k];
    if (changes.extras && !S.me.turbo && Object.keys(changes.extras).length) {
      // trying them out is free; keeping them needs Turbo
      delete changes.extras;
      draft.extras = cur.extras;
      turboUpsell("Those profile extras are part of TMC Turbo");
      if (!Object.keys(changes).length) { onDraftChange(); updatePreview(); renderExtrasEditor(); return; }
    }
    if (await patchMe(changes)) {
      $(".save-bar")?.remove();
      $("#settings-msave").classList.add("hidden");
      draft = currentProfile();
      toast("profile saved ✨");
      showTab("profile");
    }
  }

  function updatePreview() {
    if ($("#mp-hero")) { renderMobileHero(); renderBannerColor(); return; }
    const box = $("#profile-preview");
    if (!box || !draft) return;
    const u = {
      ...S.me,
      displayName: draft.displayName.trim() || S.me.username,
      pronouns: draft.pronouns.trim(),
      bio: draft.bio.trim(),
      customStatus: draft.customStatus.trim(),
      bannerColor: S.me.turbo ? draft.bannerColor : null,
      extras: draft.extras,
    };
    box.replaceChildren(profileCard(u, { preview: true }));
    // tap the avatar or banner in the preview to change it
    const banner = $(".pc-banner", box), av = $(".pc-top .av", box);
    for (const [el, kind, label] of [[banner, "banner", "Change Banner"], [av, "avatar", "Change Avatar"]]) {
      if (!el) continue;
      el.classList.add("pe-editable");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", label);
      el.tabIndex = 0;
      el.append(h("span", { class: "pe-hover" }, ic("pencil"), h("span", { text: label })));
      el.onclick = (e) => { e.stopPropagation(); pickImage(kind); };
      el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickImage(kind); } };
    }
    renderProfileImages();
    renderBannerColor();
  }

  function renderProfileImages() {
    const ac = $("#avatar-controls"), bc = $("#banner-controls");
    if (!ac) return;
    fill(ac,
      h("button", { class: "btn brand", text: "Change Avatar", onclick: () => pickImage("avatar") }),
      S.me.avatar ? h("button", { class: "btn link", text: "Remove Avatar", onclick: () => removeImage("avatar") }) : null);
    fill(bc,
      h("button", { class: "btn brand", text: "Change Banner", onclick: () => pickImage("banner") }),
      S.me.banner ? h("button", { class: "btn link", text: "Remove Banner", onclick: () => removeImage("banner") }) : null);
  }

  // ----- the phone profile editor: big preview on top, then a card of fields (like Discord's app) -----
  const draftUser = () => ({
    ...S.me,
    displayName: draft.displayName.trim() || S.me.username,
    pronouns: draft.pronouns.trim(),
    customStatus: draft.customStatus.trim(),
    bannerColor: S.me.turbo ? draft.bannerColor : null,
    extras: draft.extras,
  });
  function imageMenu(kind, anchor) {
    const has = kind === "avatar" ? S.me.avatar : S.me.banner;
    const items = [{ icon: "image", text: kind === "avatar" ? "Change Avatar" : "Change Banner Image", run: () => pickImage(kind) }];
    if (has) items.push({ icon: "trash", text: kind === "avatar" ? "Remove Avatar" : "Remove Banner Image", danger: true, run: () => removeImage(kind) });
    if (kind === "banner") items.push({ icon: "palette", text: "Banner Colour", run: () => $("#banner-color-field")?.scrollIntoView({ behavior: "smooth", block: "center" }) });
    showMenu(anchor, items);
  }
  function badgesOf(u) {
    const list = [];
    if (u.admin) list.push(["🛡️", "TMC Chatz admin"]);
    if (u.turbo) list.push(["⚡", "TMC Turbo"]);
    if (isBirthdayToday(u)) list.push(["🎂", "Birthday today"]);
    return list;
  }
  function renderMobileHero() {
    const hero = $("#mp-hero");
    if (!hero || !draft) return;
    const ta = $("#mp-thumb-avatar"), tb = $("#mp-thumb-banner");
    if (ta) fill(ta, avatarEl(S.me, 36, null));
    if (tb) Object.assign(tb.style, { backgroundImage: "", ...bannerStyle(S.me) });
    for (const [kind, has] of [["avatar", S.me.avatar], ["banner", S.me.banner]]) {
      const t = $(`#mp-thumb-${kind}`)?.nextElementSibling;
      if (t) t.textContent = has ? "Change or remove" : kind === "avatar" ? "Upload an avatar" : "Upload a banner image";
    }
    const u = draftUser();
    const badges = badgesOf(u);
    fill(hero,
      h("button", { class: "mp-banner" + (u.banner ? " has-image" : ""), style: bannerStyle(u), "aria-label": "Change banner", onclick: (e) => imageMenu("banner", e.currentTarget) },
        h("span", { class: "mp-pencil" }, ic("pencil"))),
      h("div", { class: "mp-head" },
        h("button", { class: "mp-av", "aria-label": "Change avatar", onclick: (e) => imageMenu("avatar", e.currentTarget) },
          avatarEl(u, 96, myStatus()), h("span", { class: "mp-av-pencil" }, ic("pencil"))),
        h("button", { class: "mp-bubble" + (u.customStatus ? "" : " empty"), onclick: () => { const i = $('[data-key="customStatus"]'); i?.focus(); i?.scrollIntoView({ block: "center" }); } },
          u.customStatus || "+ Add Status")),
      h("div", { class: "mp-name" }, styledName(u, u.displayName)),
      h("div", { class: "mp-sub" },
        h("span", { text: u.username + (u.pronouns ? ` • ${u.pronouns}` : "") }),
        badges.length ? h("span", { class: "mp-badges" }, ...badges.map(([e, t]) => h("span", { title: t, text: e }))) : null));
    const fx = effectLayer(extrasOf(u).effect);
    if (fx) hero.append(fx);
  }
  function mobileProfileTab() {
    draft = currentProfile();
    const field = (key, label, max, opts = {}) => {
      const inp = h(opts.area ? "textarea" : "input", { maxlength: max, placeholder: opts.placeholder || "", rows: opts.area ? 4 : null });
      inp.value = draft[key];
      inp.dataset.key = key;
      const counter = opts.area ? h("span", { class: "mp-count", text: `${max - inp.value.length}` }) : null;
      const clear = opts.area ? null : h("button", { type: "button", class: "mp-clear", "aria-label": `Clear ${label}`, onclick: () => { inp.value = ""; inp.dispatchEvent(new Event("input")); inp.focus(); } }, ic("x"));
      const sync = () => {
        draft[key] = inp.value;
        if (counter) counter.textContent = max - inp.value.length;
        clear?.classList.toggle("hidden", !inp.value);
        onDraftChange();
      };
      inp.addEventListener("input", sync);
      clear?.classList.toggle("hidden", !inp.value);
      return h("div", { class: "mp-field" },
        h("label", { class: "mp-label", text: label }),
        h("div", { class: "mp-input" + (opts.area ? " area" : "") }, inp, clear, counter),
        opts.hint ? h("p", { class: "hint", text: opts.hint }) : null);
    };
    const row = (iconEl, label, value, onclick) => h("button", { class: "mp-row", onclick },
      iconEl, h("span", { class: "mp-row-text", text: value }), ic("chevron-right", "mp-chev"));
    const badges = badgesOf(S.me);
    const thumb = (kind) => h("span", { class: "mp-thumb" + (kind === "avatar" ? " round" : ""), id: `mp-thumb-${kind}` });
    return [
      profileTabs("Main Profile"),
      h("div", { id: "mp-hero", class: "mp-hero" }),
      h("div", { class: "mp-card" },
        field("displayName", "Display Name", 32, { placeholder: S.me.username }),
        field("pronouns", "Pronouns", 40, { placeholder: "Add your pronouns" }),
        field("customStatus", "Custom Status", 128, { placeholder: "what's happening? 🍕" }),
        h("div", { class: "mp-field" }, h("label", { class: "mp-label", text: "Badges" }),
          h("div", { class: "mp-row static" },
            badges.length
              ? h("span", { class: "mp-badge-list" }, ...badges.map(([e, t]) => h("span", { class: "mp-badge" }, h("b", { text: e }), t)))
              : h("span", { class: "mp-row-text muted", text: "No badges yet. Get TMC Turbo for the ⚡ badge" }))),
        field("bio", "Bio", 190, { area: true, placeholder: "tell everyone how cool you are", hint: "You can use **bold**, _italics_ and links." }),
        h("div", { class: "mp-field" }, h("label", { class: "mp-label", text: "Birthday" }),
          birthdayPicker(draft.birthday, (v) => { draft.birthday = v; onDraftChange(); }), h("p", { class: "hint", text: birthdayHint })),
        h("div", { class: "mp-field" }, h("label", { class: "mp-label", text: "Avatar" }),
          row(thumb("avatar"), "Avatar", S.me.avatar ? "Change or remove" : "Upload an avatar", (e) => imageMenu("avatar", e.currentTarget))),
        h("div", { class: "mp-field" }, h("label", { class: "mp-label", text: "Profile Banner" }),
          row(thumb("banner"), "Banner", S.me.banner ? "Change or remove" : "Upload a banner image", (e) => imageMenu("banner", e.currentTarget))),
        h("div", { class: "mp-field", id: "banner-color-field" }),
        h("div", { id: "extras-editor", class: "extras-editor" })),
      S.me.turbo ? null : h("div", { class: "mp-promo" },
        h("p", { text: "See what your profile could look like with TMC Turbo! Custom banner colours, animated avatars and a ⚡ badge." }),
        h("button", { class: "btn turbo big", onclick: () => showTab("turbo") }, ic("zap"), "Get TMC Turbo")),
    ];
  }

  // ----- TMC Turbo extras in the profile editor (anyone can try them in the preview; saving needs Turbo) -----
  const NAME_COLORS = ["#ff7a59", "#ff3d9a", "#c46bff", "#5865f2", "#00a8fc", "#1abc9c", "#23a55a", "#f0b232", "#ffffff"];
  function renderExtrasEditor() {
    const box = $("#extras-editor");
    if (!box || !draft) return;
    const x = draft.extras || {};
    const setX = (patch, live) => {
      draft.extras = normExtras({ ...draft.extras, ...patch });
      onDraftChange();
      updatePreview();
      if (!live) renderExtrasEditor(); // (not while a colour picker is being dragged)
    };
    const me = { ...S.me, displayName: draft.displayName?.trim() || S.me.username };
    const tile = (selected, onclick, ...kids) => h("button", { type: "button", class: "xt-tile" + (selected ? " selected" : ""), "aria-pressed": String(selected), onclick }, ...kids);
    const none = (selected, onclick) => tile(selected, onclick, h("span", { class: "xt-none" }, ic("ban")), h("small", { text: "None" }));
    const colors = x.nameColors || [];
    const swatch = (c, selected, onclick, title) => h("button", { type: "button", class: "xt-swatch" + (selected ? " selected" : ""), title, style: c ? { background: c } : {}, onclick },
      c ? null : ic("ban"));
    const custom = (idx) => {
      const inp = h("input", { type: "color", class: "xt-color-input", value: colors[idx] || "#ff3d9a", "aria-label": idx ? "Gradient colour" : "Name colour" });
      const apply = (live) => { const c = [...(draft.extras.nameColors || [])]; c[idx] = inp.value; if (!c[0]) c[0] = inp.value; setX({ nameColors: c.filter(Boolean) }, live); };
      inp.addEventListener("input", () => apply(true));
      inp.addEventListener("change", () => apply(false));
      return h("label", { class: "xt-swatch custom", title: "Pick any colour" }, ic("palette"), inp);
    };
    const section = (title, ...kids) => h("div", { class: "xt-section" }, h("div", { class: "field-label xt-title", text: title }), ...kids);
    fill(box,
      h("div", { class: "xt-head" },
        h("span", { class: "xt-badge" }, ic("zap"), "TURBO EXTRAS"),
        S.me.turbo ? null : h("span", { class: "hint", text: "Try them on in the preview. Saving them needs TMC Turbo." })),
      section("Display Name Style",
        h("div", { class: "xt-fonts" }, ...NAME_FONTS.map(([id, label]) => {
          const sel = (x.nameFont || "default") === id;
          return tile(sel, () => setX({ nameFont: id }), h("span", { class: `xt-font-sample${id === "default" ? "" : " nf-" + id}`, text: me.displayName.slice(0, 14) }), h("small", { text: label }));
        })),
        h("div", { class: "xt-colors" },
          h("span", { class: "xt-sub", text: "Colour" }),
          swatch(null, !colors.length, () => setX({ nameColors: [] }), "Default colour"),
          ...NAME_COLORS.map((c) => swatch(c, colors[0] === c, () => setX({ nameColors: [c, ...colors.slice(1)] }), c)), custom(0)),
        h("div", { class: "xt-colors" },
          h("span", { class: "xt-sub", text: "Gradient" }),
          swatch(null, colors.length < 2, () => setX({ nameColors: colors.slice(0, 1) }), "No gradient"),
          ...NAME_COLORS.map((c) => swatch(c, colors[1] === c, () => setX({ nameColors: [colors[0] || "#ffffff", c] }), c)), custom(1))),
      section("Avatar Decoration",
        h("div", { class: "xt-grid" }, none(!x.deco, () => setX({ deco: null })),
          ...AVATAR_DECOS.map(([id, label]) => tile(x.deco === id, () => setX({ deco: id }), avatarEl({ ...me, extras: { deco: id } }, 44, null), h("small", { text: label }))))),
      section("Profile Effect",
        h("div", { class: "xt-grid" }, none(!x.effect, () => setX({ effect: null })),
          ...PROFILE_EFFECTS.map(([id, label, emoji]) => tile(x.effect === id, () => setX({ effect: id }), h("span", { class: "xt-emoji", text: emoji }), h("small", { text: label }))))),
      section("Nameplate",
        h("p", { class: "hint", text: "A background behind your name in member lists and DMs." }),
        h("div", { class: "xt-plates" }, none(!x.plate, () => setX({ plate: null })),
          ...NAMEPLATES.map(([id, label]) => tile(x.plate === id, () => setX({ plate: id }),
            h("span", { class: `xt-plate plate plate-${id}` }, avatarEl(me, 20, null), h("b", { text: me.displayName.slice(0, 12) })), h("small", { text: label }))))));
  }

  function turboUpsell(title) {
    modal(title, [
      h("p", { text: "Get TMC Turbo to keep name styles, avatar decorations, profile effects, nameplates, per-hub profiles and more." }),
    ], [{ text: "Not now" }, { text: "See TMC Turbo", cls: "turbo", run: () => setTimeout(() => showTab("turbo"), 0) }]);
  }

  // ----- Per-server Profiles (TMC Turbo): a different nickname, pronouns and bio in each server -----
  let serverProfileId = null;
  function serverProfilesTab() {
    const servers = [...S.servers.values()];
    const head = [isMobile() ? null : h("h2", { text: "Profiles" }), profileTabs(isMobile() ? "Main Profile" : "User Profile")];
    if (!servers.length) return [...head, h("p", { class: "hint", text: "Join or create a hub to give yourself a different name, pronouns and bio there." })];
    if (!S.servers.has(serverProfileId)) serverProfileId = servers[0].id;
    const sv = S.servers.get(serverProfileId);
    const mine = sv.profiles?.[S.me.id] || {};
    const locked = !S.me.turbo;
    const pick = h("select", { class: "input", "aria-label": "Hub" }, ...servers.map((x) => h("option", { value: x.id, text: x.name, selected: x.id === sv.id })));
    pick.addEventListener("change", () => { serverProfileId = pick.value; showTab("profile"); });
    const nick = h("input", { class: "input", maxlength: 32, placeholder: nameOf(S.me), value: mine.nick || "", disabled: locked });
    const pronouns = h("input", { class: "input", maxlength: 40, placeholder: S.me.pronouns || "Add your pronouns", value: mine.pronouns || "", disabled: locked });
    const bio = h("textarea", { class: "input", maxlength: 190, rows: 4, placeholder: S.me.bio || "Your bio in this hub", disabled: locked });
    bio.value = mine.bio || "";
    const save = (clear) => {
      if (clear) { nick.value = pronouns.value = bio.value = ""; }
      send({ type: "server_profile", id: sv.id, nick: nick.value, pronouns: pronouns.value, bio: bio.value });
      toast(clear ? "server profile reset" : `saved your profile in ${sv.name} ✨`);
    };
    return [...head,
      h("p", { class: "hint xt-intro", text: "Show up differently in each hub. Leave a box empty to use your main profile." }),
      locked ? h("div", { class: "locked-box" }, h("p", {}, "Per-hub profiles are part of ", h("b", { text: "TMC Turbo" }), "."),
        h("button", { class: "btn turbo", onclick: () => showTab("turbo") }, ic("zap"), "Get Turbo")) : null,
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Hub" }), pick),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Hub Nickname" }), nick),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Pronouns" }), pronouns),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Bio" }), bio),
      h("div", { class: "btn-row" },
        h("button", { class: "btn brand", disabled: locked, onclick: () => save(false) }, "Save"),
        mine.nick || mine.pronouns || mine.bio ? h("button", { class: "btn link", onclick: () => save(true) }, "Reset to main profile") : null),
    ];
  }

  function renderBannerColor() {
    const f = $("#banner-color-field");
    if (!f) return;
    const label = h("span", { class: "field-label" }, "Banner Color ", h("span", { class: "turbo-mini", title: "TMC Turbo perk", text: "⚡" }));
    const def = hashColor(S.me.id, BANNER_COLORS);
    const custom = S.me.turbo ? draft?.bannerColor : null;
    const picker = h("input", { type: "color", class: "pe-color-input", value: custom || def, tabindex: -1, "aria-hidden": "true" });
    picker.addEventListener("input", () => {
      draft.bannerColor = picker.value;
      onDraftChange();
    });
    const swatch = (kind, color, selected, onclick, extra) => h("div", { class: "pe-swatch-wrap" },
      h("button", { class: "pe-swatch" + (selected ? " selected" : ""), style: { background: color }, "aria-pressed": String(selected), title: kind, onclick },
        selected ? h("span", { class: "pe-swatch-tick" }, ic("check")) : null, extra),
      h("span", { class: "pe-swatch-label", text: kind }));
    f.replaceChildren(label,
      h("div", { class: "pe-swatches" },
        swatch("Default", def, !custom, () => { if (!draft.bannerColor) return; draft.bannerColor = null; onDraftChange(); }),
        swatch("Custom", custom || "var(--bg-4)", !!custom, () => (S.me.turbo ? picker.click() : showTab("turbo")),
          S.me.turbo ? h("span", { class: "pe-swatch-ic" }, ic("pencil")) : h("span", { class: "pe-swatch-ic" }, ic("lock"))),
        picker),
      S.me.turbo
        ? h("p", { class: "hint", text: custom ? `Custom colour ${custom.toUpperCase()}. Shown when you don't have a banner image.` : "Shown when you don't have a banner image." })
        : h("p", { class: "hint" }, "Pick any colour you like with ", h("a", { href: "#", onclick: (e) => { e.preventDefault(); showTab("turbo"); }, text: "TMC Turbo" }), "."));
  }

  function pickImage(kind) {
    $("#file-pick")?.remove();
    const inp = h("input", { type: "file", id: "file-pick", class: "hidden", accept: IMAGE_ACCEPT() });
    document.body.append(inp);
    inp.addEventListener("change", async () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return;
      try {
        const keepGif = file.type === "image/gif" && S.me.turbo;
        if (file.type === "image/gif" && !S.me.turbo) toast("GIFs stay still without TMC Turbo, using the first frame");
        if (keepGif) toast("animated GIFs upload as they are, so they keep moving ✨");
        const blob = keepGif ? file : await cropImage(file, kind);
        if (!blob) return; // cancelled
        if (blob.size > 1_500_000) throw new Error("that image is too big (max 1.5 MB)");
        S.me = await api(`/api/me/${kind}`, { method: "POST", raw: blob });
        renderUserPanel();
        updatePreview();
        toast(kind === "avatar" ? "looking good 😎" : "banner updated 🖼️");
      } catch (e) {
        toast(e.message);
      }
    });
    inp.click();
  }

  async function removeImage(kind) {
    try {
      S.me = await api(`/api/me/${kind}`, { method: "DELETE" });
      renderUserPanel();
      updatePreview();
    } catch (e) {
      toast(e.message);
    }
  }

  // =====================================================================
  // Image cropper: drag to move, pinch / scroll / slider to zoom
  // =====================================================================
  const CROP = {
    avatar: { title: "Edit Avatar", w: 256, h: 256, round: true },
    icon: { title: "Edit Hub Icon", w: 256, h: 256, round: true },
    banner: { title: "Edit Banner", w: 960, h: 384, round: false },
  };

  async function cropImage(file, kind) {
    const spec = CROP[kind];
    let img;
    try {
      img = await createImageBitmap(file);
    } catch {
      throw new Error("couldn't read that image");
    }

    // the frame on screen has the same shape as the final picture
    const frameW = Math.min(spec.round ? 300 : 400, innerWidth - 64);
    const frameH = Math.round((frameW * spec.h) / spec.w);
    const dpr = window.devicePixelRatio || 1;
    const canvas = h("canvas", { width: Math.round(frameW * dpr), height: Math.round(frameH * dpr) });
    canvas.style.width = frameW + "px";
    canvas.style.height = frameH + "px";
    const ctx = canvas.getContext("2d");

    const minScale = Math.max(frameW / img.width, frameH / img.height); // image always covers the frame
    const maxScale = minScale * 5;
    let scale = minScale;
    let x = (frameW - img.width * scale) / 2;
    let y = (frameH - img.height * scale) / 2;

    const clamp = () => {
      scale = Math.min(maxScale, Math.max(minScale, scale));
      x = Math.min(0, Math.max(frameW - img.width * scale, x));
      y = Math.min(0, Math.max(frameH - img.height * scale, y));
    };
    const draw = () => {
      clamp();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#1e1f22";
      ctx.fillRect(0, 0, frameW, frameH);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
      slider.value = String(Math.round(((scale - minScale) / (maxScale - minScale)) * 100));
    };
    /** zoom to `next`, keeping the point (cx, cy) in the frame still */
    const zoomTo = (next, cx = frameW / 2, cy = frameH / 2) => {
      next = Math.min(maxScale, Math.max(minScale, next));
      x = cx - ((cx - x) * next) / scale;
      y = cy - ((cy - y) * next) / scale;
      scale = next;
      draw();
    };

    const slider = h("input", { type: "range", min: 0, max: 100, value: 0, class: "crop-zoom", "aria-label": "Zoom" });
    slider.addEventListener("input", () => zoomTo(minScale + (maxScale - minScale) * (slider.value / 100)));

    // dragging + pinching with pointer events (works for mouse and touch)
    const frame = h("div", { class: "crop-frame" + (spec.round ? " round" : ""), style: { width: frameW + "px", height: frameH + "px" } },
      canvas, h("div", { class: "crop-mask" }));
    const pointers = new Map();
    let pinch = null;
    const local = (e) => {
      const r = frame.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    frame.addEventListener("pointerdown", (e) => {
      frame.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale };
      }
    });
    frame.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      const now = local(e);
      pointers.set(e.pointerId, now);
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        zoomTo(pinch.scale * (dist / pinch.dist), (a.x + b.x) / 2, (a.y + b.y) / 2);
      } else if (pointers.size === 1) {
        x += now.x - prev.x;
        y += now.y - prev.y;
        draw();
      }
    });
    const lift = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
    };
    frame.addEventListener("pointerup", lift);
    frame.addEventListener("pointercancel", lift);
    frame.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = local(e);
      zoomTo(scale * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    }, { passive: false });

    draw();

    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (!done) {
          done = true;
          img.close?.();
          resolve(v);
        }
      };
      modal(spec.title, [
        h("div", { class: "crop-wrap" }, frame),
        h("div", { class: "crop-controls" },
          h("span", { text: "🔍" }), slider,
          h("button", { class: "btn link", type: "button", text: "Reset", onclick: () => { scale = minScale; x = (frameW - img.width * scale) / 2; y = (frameH - img.height * scale) / 2; draw(); } })),
        h("p", { class: "hint crop-hint", text: "Drag to move · pinch, scroll or use the slider to zoom" }),
      ], [
        { text: "Cancel" },
        {
          text: "Apply", cls: "brand",
          run: async () => {
            // map the frame back onto the original image at full quality
            const out = h("canvas", { width: spec.w, height: spec.h });
            const o = out.getContext("2d");
            o.imageSmoothingQuality = "high";
            o.drawImage(img, -x / scale, -y / scale, frameW / scale, frameH / scale, 0, 0, spec.w, spec.h);
            let blob = await new Promise((r) => out.toBlob(r, "image/webp", 0.88));
            if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => out.toBlob(r, "image/jpeg", 0.88));
            finish(blob);
          },
        },
      ], { onClose: () => finish(null), wide: !spec.round });
    });
  }

  /** center-crop + resize in the browser so uploads stay small */
  async function resizeImage(file, [w, hgt]) {
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      throw new Error("couldn't read that image");
    }
    const c = h("canvas", { width: w, height: hgt });
    const scale = Math.max(w / bmp.width, hgt / bmp.height);
    const sw = w / scale, sh = hgt / scale;
    c.getContext("2d").drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, w, hgt);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.88));
    if (blob && blob.type === "image/webp") return blob;
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
  }

  // ----- Turbo -----
  function turboTab() {
    const me = S.me;
    const demoMe = (extras) => ({ ...me, extras });
    const cta = (big) => me.turbo
      ? h("button", { class: "btn tb-cta" + (big ? " tb-big" : ""), onclick: () => showTab("profile") }, ic("pencil"), "Customise Your Profile")
      : S.turboPaid
        ? h("button", { class: "btn tb-cta" + (big ? " tb-big" : ""), onclick: subscribeTurbo }, ic("zap"), `Subscribe${S.turboPrice ? ` · ${S.turboPrice}` : ""}`)
        : h("button", { class: "btn tb-cta" + (big ? " tb-big" : ""), onclick: activateTurbo }, ic("zap"), "Get Turbo, free for now");
    // live demos for the perk cards
    const nameDemo = () => {
      const el = h("div", { class: "tb-demo-name" });
      const styles = [{ nameFont: "script", nameColors: ["#ff7a59", "#ff3d9a"] }, { nameFont: "bold", nameColors: ["#00a8fc", "#c46bff"] },
        { nameFont: "pixel", nameColors: ["#23a55a", "#f0b232"] }, { nameFont: "serif", nameColors: ["#ffffff", "#ff3d9a"] }];
      let i = 0;
      const show = () => { if (!el.isConnected && i) return; fill(el, styledName(demoMe(styles[i % styles.length]))); i++; setTimeout(show, 1600); };
      show();
      return el;
    };
    const decoDemo = () => h("div", { class: "tb-demo-avs" },
      avatarEl(demoMe({ deco: "rainbow" }), 56, null), avatarEl(demoMe({ deco: "crown" }), 56, null), avatarEl(demoMe({ deco: "sparkles" }), 56, null));
    const fxDemo = () => {
      const card = h("div", { class: "tb-demo-fx" }, avatarEl(me, 40, null), styledName(me));
      card.append(effectLayer("confetti"));
      return card;
    };
    const plateDemo = () => h("div", { class: "tb-demo-plates" },
      ...["galaxy", "sunset", "ocean"].map((p) => h("div", { class: `member plate plate-${p}` }, avatarEl(me, 28, null), h("span", { class: "member-name", text: nameOf(me) }))));
    const serverDemo = () => h("div", { class: "tb-demo-servers" },
      ...[["🎮", "Gamers", "xX_" + nameOf(me).slice(0, 8) + "_Xx"], ["📚", "Study Group", nameOf(me).slice(0, 10) + " (they/them)"]].map(([e, sv, n]) =>
        h("div", { class: "tb-demo-sv" }, h("span", { class: "tb-sv-ic", text: e }), h("div", {}, h("small", { text: sv }), h("b", { text: n })))));
    const big = [
      ["Display name styles", "Pick a font and colours (even a gradient) for your name in chats, member lists and your profile.", nameDemo],
      ["Avatar decorations", "Neon, rainbow, crowns, halos, sparkles and more around your profile picture, everywhere it shows.", decoDemo],
      ["Profile effects", "Confetti, snow, hearts, stars, bubbles or sakura petals floating across your profile card.", fxDemo],
      ["Nameplates", "A colourful background behind your name in member lists and DMs.", plateDemo],
      ["Per-hub profiles", "A different nickname, pronouns and bio in every hub you're in.", serverDemo],
    ];
    const small = [
      ["🎨", "Custom banner colour", "Any colour for your profile banner."],
      ["💬", "Profile theme", "Your banner colour tints your chats with friends, so they look like you."],
      ["🎞️", "Animated avatar & banner", "Upload GIFs that actually move."],
      ["⚡", "Turbo badge", "A shiny ⚡ by your name and a glowing profile card."],
      ["📝", "Longer messages", "Up to 4,000 characters instead of 2,000."],
      ["🖼️", "Bigger uploads", "Send pictures, videos and files up to 50 MB instead of 8 MB."],
      ["🚀", "2 Hub Boosts", "Boost your favourite hubs to unlock more emoji, bigger uploads and a custom invite link for everyone there."],
    ];
    const rows = [
      ["Display name styles", false, true], ["Avatar decorations", false, true], ["Profile effects", false, true], ["Nameplates", false, true],
      ["Per-hub profiles", false, true], ["Custom banner colour", false, true], ["Animated avatar & banner", false, true],
      ["Message length", "2,000", "4,000"], ["Upload size", "8 MB", "50 MB"], ["Turbo badge", false, true], ["Hub Boosts", false, "2"],
      ["Chats, hubs, calls & screen share", true, true],
    ];
    const cell = (v) => h("td", {}, v === true ? h("span", { class: "tb-yes" }, ic("check")) : v === false ? h("span", { class: "tb-no" }, ic("x")) : h("b", { text: v }));
    return [
      h("div", { class: "tb-hero" + (me.turbo ? " active" : "") },
        h("div", { class: "tb-stars", "aria-hidden": "true" }, ...["⚡", "✨", "⭐", "💫", "⚡", "✨"].map((e, i) => h("span", { text: e, style: { "--i": i } }))),
        h("div", { class: "tb-wordmark" }, ic("zap"), "TMC TURBO"),
        h("h1", { text: me.turbo ? "You've got Turbo!" : "Unleash more fun with Turbo" }),
        h("p", { text: me.turbo
          ? me.turboGiftUntil && !me.turboBilling ? `Your gifted Turbo lasts until ${dateFmt.format(new Date(me.turboGiftUntil))} 🎁`
          : `Active since ${dateFmt.format(new Date(me.turboSince))}. Thanks for supporting the chat 💖`
          : "Show off with name styles, avatar decorations, profile effects and more. Plus longer messages and bigger uploads." }),
        h("div", { class: "tb-hero-btns" }, cta(true),
          me.turbo && me.turboBilling ? h("button", { class: "btn tb-ghost", onclick: manageBilling }, ic("credit-card"), "Manage Billing") : null,
          S.turboGift ? h("button", { class: "btn tb-ghost", onclick: giftDialog }, ic("gift"), "Gift Turbo") : null),
        !me.turbo ? h("div", { class: "tb-fine", text: S.turboPaid ? "Secure checkout by Stripe. Cancel any time." : "Monthly subscription, FREE for now. One click, no card needed." }) : null),
      h("div", { id: "my-gifts" }),
      h("h2", { class: "tb-h2", text: "Popular Turbo perks" }),
      h("div", { class: "tb-perks" }, ...big.map(([title, desc, demo]) =>
        h("div", { class: "tb-perk" }, h("div", { class: "tb-perk-art" }, demo()), h("h3", { text: title }), h("p", { text: desc })))),
      h("div", { class: "tb-small" }, ...small.map(([e, t, d]) => h("div", { class: "tb-small-perk" }, h("span", { class: "tb-small-ic", text: e }), h("div", {}, h("b", { text: t }), h("p", { text: d }))))),
      h("h2", { class: "tb-h2", text: "Free vs Turbo" }),
      h("table", { class: "tb-table" },
        h("thead", {}, h("tr", {}, h("th", { text: "" }), h("th", { text: "Free" }), h("th", { class: "tb-col" }, ic("zap"), "Turbo"))),
        h("tbody", {}, ...rows.map(([label, free, turbo]) => h("tr", {}, h("th", { text: label }), cell(free), cell(turbo))))),
      h("div", { class: "tb-bottom" },
        h("h2", { text: me.turbo ? "Make your profile pop" : "Ready to go Turbo?" }), cta(false),
        me.turbo && !me.turboBilling ? h("button", { class: "btn link tb-cancel", text: "Cancel Turbo", onclick: cancelTurboDialog }) : null),
    ];
  }

  // ---------- gift Turbo ----------
  function giftDialog() {
    let months = 1;
    const opts = h("div", { class: "gift-opts" }, ...[[1, "1 month"], [3, "3 months"], [12, "1 year"]].map(([m, label]) => {
      const b = h("button", { type: "button", class: "gift-opt" + (m === 1 ? " active" : ""), onclick: () => {
        months = m;
        $$(".gift-opt", opts).forEach((x) => x.classList.toggle("active", x === b));
      } }, h("b", { text: label }), S.turboGiftPrice ? h("span", { text: m === 1 ? S.turboGiftPrice : `${m} × ${S.turboGiftPrice}` }) : null);
      return b;
    }));
    modal("Gift TMC Turbo 🎁", [h("p", { text: "Pay once, get a gift link, and send it to a friend. It doesn't renew." }), opts], [{ text: "Cancel" },
      { text: "Continue to Payment", cls: "turbo", run: async () => {
        try {
          const r = await api("/api/gifts/checkout", { method: "POST", body: { months } });
          if (inAndroidApp) toast("opening Stripe checkout in your browser…");
          location.href = r.url;
        } catch (e) { toast(e.message); }
      } }]);
  }
  const giftLink = (code) => `${location.origin}/#gift/${code}`;
  async function renderMyGifts() {
    const box = $("#my-gifts");
    if (!box) return;
    let gifts = [];
    try { gifts = (await api("/api/gifts")).gifts; } catch { return; }
    if (!gifts.length || !$("#my-gifts")) return;
    fill(box, h("h2", { class: "tb-h2", text: "Your gifts" }), h("div", { class: "settings-list" }, ...gifts.map((g) => h("div", { class: "settings-list-row" },
      h("span", { class: "sl-icon" }, ic("gift")),
      h("div", { class: "sl-text" }, h("b", { text: `${g.months === 12 ? "1 year" : `${g.months} month${g.months === 1 ? "" : "s"}`} of Turbo` }),
        h("span", { class: "hint", text: g.redeemedBy ? `Redeemed by ${nameOf(userOf(g.redeemedBy))} · ${stamp(g.redeemedAt)}` : "Not redeemed yet" })),
      g.redeemedBy ? null : h("div", { class: "btn-row" },
        h("button", { class: "btn small-btn", text: "Copy Link", onclick: () => copyText(giftLink(g.code)) }),
        h("button", { class: "btn small-btn brand", text: "Send to a Friend", onclick: () => sendGiftDialog(g) }))))));
  }
  function sendGiftDialog(g) {
    const { list, chosen } = friendPicker([], 1);
    modal("Send your gift", [h("p", { class: "hint", text: "Pick a friend: they'll get the gift link in your DMs." }), list], [{ text: "Cancel" },
      { text: "Send", cls: "brand", run: () => {
        const [id] = [...chosen];
        if (!id) { toast("pick a friend"); return false; }
        send({ type: "send", channel: dmWith(id), text: `🎁 I got you TMC Turbo! ${giftLink(g.code)}` });
        toast("gift sent 🎁");
      } }]);
  }
  /** someone's gift link was opened */
  async function showGift(code) {
    let g;
    try { g = await api(`/api/gifts/${code}`); } catch (e) { return toast(e.message); }
    const len = g.months === 12 ? "1 year" : `${g.months} month${g.months === 1 ? "" : "s"}`;
    modal(g.redeemed ? "Gift already claimed" : "You've got a gift! 🎁", [
      h("div", { class: "gift-hero" }, h("div", { class: "gift-box", text: "🎁" }),
        h("b", { text: `${len} of TMC Turbo` }), h("span", { text: g.yours ? "This is a gift you bought. Send the link to a friend!" : `from ${g.fromName}` })),
      g.redeemed ? h("p", { class: "hint", text: g.mine ? "You already redeemed this one ⚡" : "Someone already redeemed this gift." }) : null,
    ], g.redeemed || g.yours ? [{ text: "Close", cls: "brand" }] : [{ text: "Not now" }, { text: "Redeem", cls: "turbo", run: async () => {
      try {
        const r = await api(`/api/gifts/${code}/redeem`, { method: "POST", body: {} });
        S.me = r.me;
        renderUserPanel();
        confetti(["🎁", "⚡", "✨", "💖", "🎉"]);
        toast(`TMC Turbo is on for ${len} ⚡ enjoy!`);
      } catch (e) { toast(e.message); }
    } }]);
  }

  async function subscribeTurbo() {
    try {
      const r = await api("/api/turbo/checkout", { method: "POST", body: {} });
      if (inAndroidApp) toast("opening Stripe checkout in your browser…");
      location.href = r.url; // Stripe's page (the app opens it in your browser)
    } catch (e) {
      toast(e.message);
    }
  }
  async function manageBilling() {
    try {
      const r = await api("/api/turbo/portal", { method: "POST", body: {} });
      location.href = r.url;
    } catch (e) {
      toast(e.message);
    }
  }

  async function activateTurbo() {
    try {
      S.me = await api("/api/turbo", { method: "POST", body: { active: true } });
      renderUserPanel();
      confetti(["⚡", "✨", "💖", "🎉", "🚀"]);
      toast("TMC Turbo activated! ⚡ enjoy the perks");
      showTab("turbo");
    } catch (e) {
      toast(e.message);
    }
  }

  function cancelTurboDialog() {
    modal("Cancel TMC Turbo?", [
      h("p", { text: "You'll lose your name style, avatar decoration, profile effect, nameplate, per-hub profiles, custom banner colour, the ⚡ badge and longer messages. Your choices are remembered if you come back." }),
    ], [
      { text: "Keep Turbo", cls: "brand" },
      {
        text: "Cancel Turbo", cls: "danger",
        run: async () => {
          try {
            S.me = await api("/api/turbo", { method: "POST", body: { active: false } });
            renderUserPanel();
            showTab("turbo");
          } catch (e) { toast(e.message); }
        },
      },
    ]);
  }

  // =====================================================================
  // Notifications when you're away: Web Push in browsers, Firebase in the app
  // =====================================================================
  const pushInfo = { publicKey: null, fcm: false };
  const appPush = () => (window.TMCApp && typeof TMCApp.pushToken === "function" ? TMCApp : null);
  const webPushSupported = () => !inAndroidApp && !inDesktopApp && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // ---------- Windows app: notifications while it's running (it stays in the tray) ----------
  let awayPings = 0; // notifications since you last looked (they count on the taskbar dot too)
  for (const ev of ["focus", "tmc-looking"]) window.addEventListener(ev, () => { if (awayPings) { awayPings = 0; renderRail(); } });
  const appLooking = () => safe(() => TMCApp.isLooking(), !document.hidden && document.hasFocus());
  // ---------- TMC sounds: our own, made with Web Audio (no files) ----------
  const soundsOn = () => localStorage.getItem("tmc-sounds") !== "off";
  let soundCtx = null, lastSound = 0;
  function tmcSound(kind) {
    if (!soundsOn() || (kind !== "send" && myStatus() === "dnd")) return;
    const nowMs = Date.now();
    if (nowMs - lastSound < 700) return;
    lastSound = nowMs;
    try {
      soundCtx ||= new (window.AudioContext || window.webkitAudioContext)();
      soundCtx.resume?.();
      const t0 = soundCtx.currentTime;
      const note = (f, at, len, vol, type = "sine", glideTo) => {
        const o = soundCtx.createOscillator(), g = soundCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t0 + at);
        if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + at + len * 0.8);
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
        o.connect(g).connect(soundCtx.destination);
        o.start(t0 + at);
        o.stop(t0 + at + len + 0.02);
      };
      if (kind === "send") note(620, 0, 0.09, 0.05, "sine", 940); // a quick rising tick
      else if (kind === "mention") { note(784, 0, 0.16, 0.08, "triangle"); note(1047, 0.09, 0.16, 0.08, "triangle"); note(1319, 0.18, 0.28, 0.07, "triangle"); }
      else { note(880, 0, 0.14, 0.07, "triangle"); note(1175, 0.08, 0.26, 0.06, "triangle"); } // the TMC "bloop"
    } catch { /* no Web Audio */ }
  }
  function desktopNotify(title, body, hash, always = false) {
    if (!inDesktopApp || (!always && appLooking())) return;
    if (!always && myStatus() === "dnd") return;
    safe(() => TMCApp.notify(title, body, hash));
  }
  function desktopMessageNotice(msg) {
    if (!inDesktopApp || msg.userId === S.me.id || appLooking() || msg.kind === "action") return;
    if (S.me.blocked?.includes(msg.userId)) return;
    const personal = isDm(msg.channel) || isGroup(msg.channel);
    const pingsMe = mentionsMe(msg.text, msg.channel, msg.userId) || msg.replyTo?.userId === S.me.id;
    if (!((personal && !isMuted(msg.channel)) || pingsMe)) return;
    const who = nameOf(userOf(msg.userId));
    const where = isDm(msg.channel) ? "" : isGroup(msg.channel) ? ` in ${channelTitle(msg.channel)}` : ` in #${channelTitle(msg.channel)}`;
    const body = msg.text ? msg.text.slice(0, 200) : msg.attachments?.some((x) => x.mime?.startsWith("audio/")) ? "sent a voice message" : msg.attachments?.length ? "sent an image" : "";
    desktopNotify(who + where, body, "#" + encodeURIComponent(msg.channel));
    if (msg.channel === S.channel) { awayPings++; setTimeout(renderRail, 0); }
  }
  function desktopSection() {
    const notify = safe(() => TMCApp.notificationsEnabled(), true), auto = safe(() => TMCApp.startsWithWindows(), false);
    const toggle = (label, sub, on, set) => h("label", { class: "toggle-row" },
      h("div", {}, h("div", { class: "section-label", text: label }), h("p", { text: sub })),
      h("input", { type: "checkbox", class: "switch", checked: on, onchange: (e) => { set(e.target.checked); toast(e.target.checked ? `${label}: on` : `${label}: off`); } }));
    return [
      toggle("Windows notifications", "DMs, group chats, @mentions, replies, friend requests and calls, while TMC Chatz is running. Closing the window keeps it running in the system tray. Muted chats stay quiet, and Do Not Disturb silences everything but calls.",
        notify, (v) => TMCApp.setNotificationsEnabled(v)),
      h("div", { class: "pc-sep" }),
      toggle("Start with Windows", "Open TMC Chatz in the tray when you sign in to Windows, so you never miss a message.", auto, (v) => TMCApp.setStartsWithWindows(v)),
    ];
  }
  const pushPref = () => localStorage.getItem("tmc-push"); // "on" | "off" | null (never asked)
  const b64ToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const pushPossible = () => webPushSupported() || !!appPush()?.pushAvailable?.();

  async function enablePush(quiet = false) {
    try {
      const app = appPush();
      if (app) {
        if (!app.pushAvailable()) { if (!quiet) toast("notifications in the app aren't set up yet (ask your TMC Chatz admin)"); return false; }
        app.requestNotificationPermission?.();
        let token = app.pushToken();
        for (let i = 0; !token && i < 10; i++) { await new Promise((r) => setTimeout(r, 500)); token = app.pushToken(); }
        if (!token) { if (!quiet) toast("still getting ready… try again in a moment"); return false; }
        await api("/api/push/subscribe", { method: "POST", body: { kind: "fcm", token } });
      } else {
        if (!webPushSupported()) { if (!quiet) toast("this browser can't show notifications"); return false; }
        const perm = quiet ? Notification.permission : await Notification.requestPermission();
        if (perm !== "granted") { if (!quiet) toast("notifications are blocked. Allow them in your browser's site settings 🔔"); return false; }
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        if (!pushInfo.publicKey) Object.assign(pushInfo, await api("/api/push/key"));
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushInfo.publicKey) });
        await api("/api/push/subscribe", { method: "POST", body: { kind: "web", ...sub.toJSON() } });
      }
      localStorage.setItem("tmc-push", "on");
      return true;
    } catch (e) {
      if (!quiet) toast(`couldn't turn on notifications: ${e.message}`);
      return false;
    }
  }

  async function disablePush() {
    try {
      const app = appPush();
      if (app) {
        const t = app.pushToken();
        if (t) await api("/api/push/unsubscribe", { method: "POST", body: { id: `fcm:${t}` } });
      } else if (webPushSupported()) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await api("/api/push/unsubscribe", { method: "POST", body: { id: sub.endpoint } }).catch(() => {});
          await sub.unsubscribe();
        }
      }
    } catch { /* already off */ }
    localStorage.setItem("tmc-push", "off");
  }

  /** first time on a device: offer to turn notifications on */
  function maybeOfferPush() {
    if (pushPref() || !pushPossible() || $("#push-offer")) return;
    const close = () => card.remove();
    const card = h("div", { class: "push-offer", id: "push-offer" },
      h("div", { class: "po-text" }, h("b", { text: "🔔 Don't miss messages" }), h("span", { text: "Get notified about DMs, mentions and calls when TMC Chatz is closed." })),
      h("div", { class: "btn-row" },
        h("button", { class: "btn link", text: "Not now", onclick: () => { localStorage.setItem("tmc-push", "off"); close(); } }),
        h("button", { class: "btn brand", text: "Turn on", onclick: async () => { close(); if (await enablePush()) toast("notifications on 🔔"); } })));
    document.body.append(card);
  }

  function soundsToggle() {
    return h("label", { class: "toggle-row", style: { margin: "12px 0 16px" } },
      h("div", {}, h("div", { class: "section-label", text: "TMC sounds" }),
        h("p", { text: "A soft bloop for new messages, a chime when you're mentioned and a tick when you send. Quiet while you're on Do Not Disturb." })),
      Object.assign(h("input", { type: "checkbox", class: "switch", checked: soundsOn() }), {
        onchange: (e) => { localStorage.setItem("tmc-sounds", e.target.checked ? "on" : "off"); if (e.target.checked) { lastSound = 0; tmcSound("message"); } },
      }));
  }
  function notificationsTab() {
    const on = pushPref() === "on";
    if (inDesktopApp) return [h("h2", { text: "Notifications" }), soundsToggle(), ...desktopSection(), ...mutedNote()];
    return [
      h("h2", { text: "Notifications" }),
      soundsToggle(),
      h("div", { class: "section-box" },
        h("div", {},
          h("div", { class: "section-label" }, "Notifications on this device ", on ? h("span", { class: "ok-pill", text: "✓ ON" }) : null),
          h("p", { text: !pushPossible()
            ? (inAndroidApp ? "Notifications in the app need setting up by your TMC Chatz admin (see the README)." : "This browser can't show notifications.")
            : "DMs, group chats, @mentions, replies, friend requests and calls, when TMC Chatz isn't open. Muted chats stay quiet." })),
        pushPossible() ? h("div", { class: "btn-row" },
          on ? h("button", { class: "btn", text: "Send a Test", onclick: async () => {
            try { const r = await api("/api/push/test", { method: "POST", body: {} }); toast(`test sent to ${r.devices} device${r.devices === 1 ? "" : "s"} 🔔 (it shows when the app isn't open)`); } catch (e) { toast(e.message); }
          } }) : null,
          on ? h("button", { class: "btn outline-danger", text: "Turn Off", onclick: async () => { await disablePush(); showTab("notifications"); } })
            : h("button", { class: "btn brand", text: "Turn On", onclick: async () => { if (await enablePush()) { toast("notifications on 🔔"); showTab("notifications"); } } })) : null),
      ...mutedNote(),
    ];
  }

  function mutedNote() {
    return [
      h("div", { class: "pc-sep" }),
      h("div", { class: "section-box" },
        h("div", {},
          h("div", { class: "section-label", text: "Muted chats" }),
          h("p", { text: "Muted chats and hubs don't notify you unless someone @mentions you. Mute a chat from the bell at the top of it; see your muted chats in Privacy & Safety." })),
        h("button", { class: "btn", onclick: () => showTab("privacy") }, ic("bell-off"), "Muted Chats")),
    ];
  }

  // tapping a notification while a tab is open: go to that chat
  // the service worker keeps a copy of the app (fast start, works offline) and tells us when there's a newer one
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  navigator.serviceWorker?.addEventListener("message", (e) => {
    if (e.data?.type === "shell-updated") { updateWaiting ||= "files"; applySiteUpdate(); }
    if (e.data?.type === "open") {
      const hash = new URL(e.data.url).hash;
      if (hash) location.hash = hash;
    }
  });
  // tell the server whether you're looking (no notifications while you are)
  const reportFocus = () => send({ type: "focus", visible: !document.hidden });
  document.addEventListener("visibilitychange", reportFocus);

  // =====================================================================
  // Calls: voice channels in servers, and calls in DMs / group chats.
  // Audio and video go directly between people (WebRTC, one connection per
  // person). The server only says who's in a call and passes the
  // connection setup messages ("rtc") between them.
  // =====================================================================
  const CAM = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 }, facingMode: "user" };
  S.voice = new Map(); // room -> participants [{ userId, muted, deaf, video, screen, since }]
  S.call = null; // the call you're in
  S.speaking = new Set();
  S.selfMute = localStorage.getItem("tmc-mute") === "1";
  S.selfDeaf = localStorage.getItem("tmc-deaf") === "1";
  let stageFocus = null;
  const canShareScreen = !!navigator.mediaDevices?.getDisplayMedia && !isTouch;
  const isVoiceChannel = (key) => isServerChannel(key) && serverOfChannel(key)?.channels.find((c) => c.key === key)?.type === "voice";
  const roomTitle = (room) => (isVoiceChannel(room) ? `🔊 ${channelTitle(room)}` : isDm(room) ? `@${channelTitle(room)}` : channelTitle(room));
  const participantsOf = (room) => S.voice.get(room) || [];
  const callBridge = () => (window.TMCApp && typeof TMCApp.callStarted === "function" ? TMCApp : null);

  async function joinCall(room, { video = false } = {}) {
    if (S.call?.room === room) return openChannel(room);
    if (S.call) leaveCall();
    if (!navigator.mediaDevices?.getUserMedia) return toast("calls need a secure (https) connection");
    let local;
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(), video: video ? camConstraints() : false });
      local = await prepareLocal(local);
    } catch (e) {
      if (video) {
        try {
          local = await prepareLocal(await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }));
          toast("couldn't use your camera, joining with voice only");
        } catch { /* handled below */ }
      }
      if (!local) return toast("couldn't use your microphone. Allow microphone access for TMC Chatz and try again 🎙️");
    }
    let ice = [{ urls: "stun:stun.l.google.com:19302" }];
    try { ice = (await api("/api/ice")).iceServers; } catch { /* STUN only */ }
    S.call = {
      room, local, ice, peers: new Map(), chains: new Map(), cleanup: local.cleanup,
      camTrack: local.getVideoTracks()[0] || null, screenTrack: null, facing: "user",
    };
    applyLocalAudio();
    startMeter(S.me.id, new MediaStream(local.getAudioTracks()));
    send({ type: "voice_join", room, video: !!S.call.camTrack, muted: S.selfMute, deaf: S.selfDeaf });
    callBridge()?.callStarted(roomTitle(room));
    stopRing();
    openChannel(room, true);
    renderCallUI();
  }

  function leaveCall(tellServer = true) {
    if (!S.call) return;
    watch.state = null;
    $("#watch-panel")?.remove();
    watch.frame = null;
    if (tellServer) send({ type: "voice_leave" });
    for (const id of [...S.call.peers.keys()]) closePeer(id);
    for (const t of S.call.local.getTracks()) t.stop();
    S.call.cleanup?.();
    S.call.camTrack?.stop();
    S.call.screenTrack?.stop();
    stopMeter(S.me.id);
    S.call = null;
    S.speaking.clear();
    stageFocus = null;
    callBridge()?.callEnded();
    renderCallUI();
  }

  // ---------- Voice & Video settings (saved on this device) ----------
  const AV_DEFAULTS = { mic: "", cam: "", noise: "standard", mode: "voice", pttKey: "Backquote", pttDelay: 200, blur: false };
  const avPrefs = () => { try { return { ...AV_DEFAULTS, ...JSON.parse(localStorage.getItem("tmc-av") || "{}") }; } catch { return { ...AV_DEFAULTS }; } };
  const setAv = (patch) => localStorage.setItem("tmc-av", JSON.stringify({ ...avPrefs(), ...patch }));
  function micConstraints() {
    const p = avPrefs();
    const on = p.noise !== "off";
    return { echoCancellation: true, noiseSuppression: on, autoGainControl: true, ...(p.mic ? { deviceId: { ideal: p.mic } } : {}) };
  }
  function camConstraints(facing = "user") {
    const p = avPrefs();
    return { ...CAM, facingMode: facing, ...(p.cam && facing === "user" ? { deviceId: { ideal: p.cam } } : {}) };
  }
  /** "Strong": a low-rumble filter and a noise gate on top of the browser's own noise suppression */
  async function prepareLocal(stream) {
    const out = new MediaStream(stream.getVideoTracks());
    for (const v of stream.getVideoTracks()) { stream.removeTrack(v); out.removeTrack(v); out.addTrack(await blurred(v)); }
    const mic = stream.getAudioTracks()[0];
    if (!mic || avPrefs().noise !== "strong" || !window.AudioWorkletNode) {
      if (mic) out.addTrack(mic);
      return out;
    }
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.audioWorklet.addModule("/gate-worklet.js");
      const src = ctx.createMediaStreamSource(new MediaStream([mic]));
      const lowCut = ctx.createBiquadFilter();
      lowCut.type = "highpass";
      lowCut.frequency.value = 90;
      const gate = new AudioWorkletNode(ctx, "tmc-noise-gate");
      const dest = ctx.createMediaStreamDestination();
      src.connect(lowCut).connect(gate).connect(dest);
      ctx.resume?.();
      out.addTrack(dest.stream.getAudioTracks()[0]);
      out.cleanup = () => { mic.stop(); ctx.close().catch(() => {}); };
    } catch {
      out.addTrack(mic);
    }
    return out;
  }
  /** background blur: the device's own (Windows Studio Effects, macOS, ChromeOS) if it has it, otherwise soft edges */
  async function blurred(track) {
    if (!track || !avPrefs().blur) return track;
    try {
      if (track.getCapabilities?.().backgroundBlur?.includes?.(true)) {
        await track.applyConstraints({ advanced: [{ backgroundBlur: true }] });
        return track;
      }
    } catch { /* fall back below */ }
    const video = h("video", { muted: true, playsinline: true, autoplay: true });
    video.muted = true;
    video.srcObject = new MediaStream([track]);
    await video.play().catch(() => {});
    const { width = 1280, height = 720 } = track.getSettings();
    const canvas = h("canvas", { width: Math.round(width / 2), height: Math.round(height / 2) });
    const g = canvas.getContext("2d");
    let on = true;
    const draw = () => {
      if (!on) return;
      const W = canvas.width, H = canvas.height;
      g.filter = "blur(14px)";
      g.drawImage(video, 0, 0, W, H);
      g.filter = "none";
      g.save();
      g.beginPath();
      g.ellipse(W / 2, H * 0.52, W * 0.24, H * 0.46, 0, 0, Math.PI * 2);
      g.clip();
      g.drawImage(video, 0, 0, W, H);
      g.restore();
      requestAnimationFrame(draw);
    };
    draw();
    const out = canvas.captureStream(24).getVideoTracks()[0];
    const stop = out.stop.bind(out);
    out.stop = () => { on = false; track.stop(); stop(); };
    return out;
  }
  // push-to-talk: hold your key (or the button on a phone) to talk
  let pttDown = false, pttTimer = 0;
  function setPtt(down) {
    clearTimeout(pttTimer);
    if (down) { pttDown = true; applyLocalAudio(); $(".ptt-btn")?.classList.add("on"); }
    else pttTimer = setTimeout(() => { pttDown = false; applyLocalAudio(); $(".ptt-btn")?.classList.remove("on"); }, avPrefs().pttDelay);
  }
  const typingIn = (e) => e.target.closest?.("input, textarea, [contenteditable]") && e.key.length === 1;
  addEventListener("keydown", (e) => { if (S.call && avPrefs().mode === "ptt" && e.code === avPrefs().pttKey && !e.repeat && !typingIn(e)) setPtt(true); });
  addEventListener("keyup", (e) => { if (S.call && avPrefs().mode === "ptt" && e.code === avPrefs().pttKey) setPtt(false); });
  addEventListener("blur", () => { if (pttDown) setPtt(false); });
  // the Windows app's global mute shortcut (Ctrl+Shift+M)
  addEventListener("tmc-toggle-mute", () => { if (S.call) toggleMute(); });
  function pttButton() {
    const b = h("button", { class: "ctrl ptt-btn" + (pttDown ? " on" : ""), title: "Hold to talk", "aria-label": "Hold to talk" }, ic("mic"), h("span", { text: "Hold to talk" }));
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); setPtt(true); });
    for (const ev of ["pointerup", "pointercancel"]) b.addEventListener(ev, () => setPtt(false));
    return b;
  }
  const keyName = (code) => code.replace(/^Key/, "").replace(/^Digit/, "").replace("Backquote", "` (backtick)").replace(/^(Shift|Control|Alt)(Left|Right)$/, "$2 $1");
  function voiceTab() {
    const p = avPrefs();
    const micSel = h("select", { class: "input" }, h("option", { value: "", text: "Default microphone" }));
    const camSel = h("select", { class: "input" }, h("option", { value: "", text: "Default camera" }));
    navigator.mediaDevices?.enumerateDevices?.().then((list) => {
      for (const d of list) {
        if (d.kind === "audioinput" && d.deviceId !== "default") micSel.append(h("option", { value: d.deviceId, text: d.label || "Microphone", selected: d.deviceId === p.mic }));
        if (d.kind === "videoinput") camSel.append(h("option", { value: d.deviceId, text: d.label || "Camera", selected: d.deviceId === p.cam }));
      }
    }).catch(() => {});
    micSel.addEventListener("change", () => { setAv({ mic: micSel.value }); toast("microphone saved (used next time you join a call)"); });
    camSel.addEventListener("change", () => setAv({ cam: camSel.value }));
    const choice = (key, value, title, sub) => h("label", { class: "type-choice" },
      h("span", { class: "tc-text" }, h("b", { text: title }), sub ? h("small", { text: sub }) : null),
      Object.assign(h("input", { type: "radio", name: `av-${key}`, checked: p[key] === value }), { onchange: () => { setAv({ [key]: value }); showTab("voice"); if (S.call) { applyLocalAudio(); renderCallUI(); } } }));
    // mic test: a live level meter
    const meter = h("div", { class: "mic-meter" }, h("div", { class: "mic-level" }));
    let testing = null;
    const test = h("button", { class: "btn", text: "Let's Check", onclick: async () => {
      if (testing) { testing(); return; }
      try {
        const raw = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
        const st = await prepareLocal(raw);
        const ctx = new AudioContext(), an = ctx.createAnalyser();
        ctx.createMediaStreamSource(st).connect(an);
        const buf = new Float32Array(an.fftSize);
        let raf;
        const tick = () => { an.getFloatTimeDomainData(buf); const rms = Math.sqrt(buf.reduce((n, x) => n + x * x, 0) / buf.length); $(".mic-level", meter).style.width = Math.min(100, rms * 400) + "%"; raf = requestAnimationFrame(tick); };
        tick();
        test.textContent = "Stop Testing";
        testing = () => { cancelAnimationFrame(raf); st.getTracks().forEach((t) => t.stop()); st.cleanup?.(); ctx.close(); testing = null; test.textContent = "Let's Check"; $(".mic-level", meter).style.width = "0"; };
      } catch { toast("couldn't use your microphone"); }
    } });
    const keyBtn = h("button", { class: "btn", text: keyName(p.pttKey), onclick: () => {
      keyBtn.textContent = "press a key…";
      const grab = (e) => { e.preventDefault(); setAv({ pttKey: e.code }); removeEventListener("keydown", grab, true); keyBtn.textContent = keyName(e.code); };
      addEventListener("keydown", grab, true);
    } });
    const delay = h("input", { type: "range", min: 0, max: 1000, step: 50, value: p.pttDelay, class: "range" });
    const delayVal = h("span", { class: "hint", text: `${p.pttDelay} ms` });
    delay.addEventListener("input", () => { setAv({ pttDelay: Number(delay.value) }); delayVal.textContent = `${delay.value} ms`; });
    return [
      h("h2", { text: "Voice & Video" }),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Microphone" }), micSel),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Mic Test" }), h("div", { class: "row mic-test" }, test, meter),
        h("p", { class: "hint", text: "Talk and watch the bar. With Strong noise suppression, background noise should barely move it." })),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Noise Suppression" }),
        choice("noise", "off", "Off", "Your mic as it is"),
        choice("noise", "standard", "Standard", "Your browser's built-in noise suppression"),
        choice("noise", "strong", "Strong", "Also cuts low rumble and silences keyboard clicks and background noise between words")),
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Input Mode" }),
        choice("mode", "voice", "Voice Activity", "Your mic is on whenever you're not muted"),
        choice("mode", "ptt", "Push to Talk", "Hold a key (or the Hold to talk button on a phone) to talk")),
      p.mode === "ptt" ? h("div", { class: "field ptt-settings" },
        h("div", { class: "row" }, h("span", { class: "field-label", text: "Shortcut" }), keyBtn),
        h("div", { class: "row" }, h("span", { class: "field-label", text: "Release delay" }), delay, delayVal),
        h("p", { class: "hint", text: "Push to talk works while TMC Chatz is the window you're using." })) : null,
      h("div", { class: "field" }, h("span", { class: "field-label", text: "Camera" }), camSel),
      h("label", { class: "toggle-row" }, h("div", {}, h("div", { class: "section-label", text: "Blur my background" }),
        h("p", { text: "Uses your device's own background blur if it has one (like Windows Studio Effects); otherwise it softly blurs everything around the middle of the picture." })),
        Object.assign(h("input", { type: "checkbox", class: "switch", checked: p.blur }), { onchange: (e) => { setAv({ blur: e.target.checked }); toast("used next time you turn your camera on"); } })),
      inDesktopApp ? h("p", { class: "hint", style: { marginTop: "16px" }, text: "Windows app: press Ctrl+Shift+M anywhere (even in a game) to mute or unmute yourself in a call." }) : null,
    ];
  }

  const currentVideo = () => S.call?.screenTrack || S.call?.camTrack || null;
  function applyLocalAudio() {
    for (const t of S.call?.local.getAudioTracks() || []) t.enabled = !(S.selfMute || S.selfDeaf) && (avPrefs().mode !== "ptt" || pttDown);
    for (const p of S.call?.peers.values() || []) p.audio.muted = S.selfDeaf;
  }
  function pushMyVoiceState() {
    if (!S.call) return;
    send({ type: "voice_update", muted: S.selfMute, deaf: S.selfDeaf, video: !!S.call.camTrack, screen: !!S.call.screenTrack });
  }
  async function swapVideo() {
    const track = currentVideo();
    for (const p of S.call.peers.values()) await p.videoT?.sender.replaceTrack(track).catch(() => {});
    pushMyVoiceState();
    renderCallUI();
  }

  function toggleMute() {
    if (S.selfDeaf) { S.selfDeaf = false; S.selfMute = false; } else S.selfMute = !S.selfMute;
    localStorage.setItem("tmc-mute", S.selfMute ? "1" : "0");
    localStorage.setItem("tmc-deaf", S.selfDeaf ? "1" : "0");
    applyLocalAudio();
    pushMyVoiceState();
    renderCallUI();
  }
  function toggleDeafen() {
    S.selfDeaf = !S.selfDeaf;
    localStorage.setItem("tmc-deaf", S.selfDeaf ? "1" : "0");
    applyLocalAudio();
    pushMyVoiceState();
    renderCallUI();
  }
  async function toggleCamera() {
    if (!S.call) return;
    if (S.call.camTrack) {
      S.call.camTrack.stop();
      S.call.camTrack = null;
    } else {
      try {
        S.call.camTrack = await blurred((await navigator.mediaDevices.getUserMedia({ video: camConstraints(S.call.facing) })).getVideoTracks()[0]);
      } catch {
        return toast("couldn't use your camera. Allow camera access and try again 📷");
      }
    }
    await swapVideo();
  }
  async function flipCamera() {
    if (!S.call?.camTrack) return;
    S.call.facing = S.call.facing === "user" ? "environment" : "user";
    S.call.camTrack.stop();
    try {
      S.call.camTrack = await blurred((await navigator.mediaDevices.getUserMedia({ video: { ...CAM, facingMode: S.call.facing } })).getVideoTracks()[0]);
    } catch {
      S.call.camTrack = null;
    }
    await swapVideo();
  }
  async function toggleScreen() {
    if (!S.call) return;
    if (S.call.screenTrack) {
      S.call.screenTrack.stop();
      S.call.screenTrack = null;
    } else {
      try {
        S.call.screenTrack = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false })).getVideoTracks()[0];
        S.call.screenTrack.onended = () => { if (S.call?.screenTrack) { S.call.screenTrack = null; swapVideo(); } };
      } catch {
        return; // picker cancelled
      }
    }
    await swapVideo();
  }

  // ---------- connections to each person ----------
  function createPeer(peerId, offerer) {
    const pc = new RTCPeerConnection({ iceServers: S.call.ice });
    const peer = { pc, offerer, stream: new MediaStream(), audio: new Audio(), audioT: null, videoT: null };
    peer.audio.autoplay = true;
    peer.audio.srcObject = peer.stream;
    peer.audio.muted = S.selfDeaf;
    pc.onicecandidate = (e) => e.candidate && send({ type: "rtc", to: peerId, data: { candidate: e.candidate.toJSON() } });
    pc.ontrack = (e) => {
      peer.stream.addTrack(e.track);
      if (e.track.kind === "audio") {
        peer.audio.play().catch(() => {});
        startMeter(peerId, new MediaStream([e.track]));
      }
      e.track.onunmute = () => renderStage();
      renderStage();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" && offerer) {
        pc.restartIce();
        makeOffer(peerId);
      }
      renderStage();
      renderVoicePanel();
    };
    S.call.peers.set(peerId, peer);
    if (offerer) {
      const mic = S.call.local.getAudioTracks()[0];
      peer.audioT = pc.addTransceiver(mic || "audio", { direction: "sendrecv" });
      peer.videoT = pc.addTransceiver(currentVideo() || "video", { direction: "sendrecv" });
      makeOffer(peerId);
    }
    return peer;
  }
  async function makeOffer(peerId) {
    const peer = S.call?.peers.get(peerId);
    if (!peer) return;
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    send({ type: "rtc", to: peerId, data: { sdp: peer.pc.localDescription.toJSON() } });
  }
  function closePeer(peerId) {
    const peer = S.call?.peers.get(peerId);
    if (!peer) return;
    peer.pc.close();
    peer.audio.srcObject = null;
    S.call.peers.delete(peerId);
    stopMeter(peerId);
    S.speaking.delete(peerId);
  }
  /** connection messages from one person are handled strictly in order */
  function onRtc(from, data) {
    if (!S.call) return;
    const prev = S.call.chains.get(from) || Promise.resolve();
    const next = prev.then(() => handleRtc(from, data)).catch((e) => console.warn("rtc", e));
    S.call.chains.set(from, next);
  }
  async function handleRtc(from, data) {
    if (!S.call) return;
    let peer = S.call.peers.get(from);
    if (data.sdp?.type === "offer") {
      // a fresh offer (they joined or reconnected) replaces any old connection
      if (peer) closePeer(from);
      peer = createPeer(from, false);
      await peer.pc.setRemoteDescription(data.sdp);
      for (const t of peer.pc.getTransceivers()) {
        t.direction = "sendrecv";
        if (t.receiver.track.kind === "audio" && !peer.audioT) {
          peer.audioT = t;
          await t.sender.replaceTrack(S.call.local.getAudioTracks()[0] || null);
        } else if (t.receiver.track.kind === "video" && !peer.videoT) {
          peer.videoT = t;
          await t.sender.replaceTrack(currentVideo());
        }
      }
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      send({ type: "rtc", to: from, data: { sdp: peer.pc.localDescription.toJSON() } });
    } else if (data.sdp?.type === "answer") {
      if (peer && peer.pc.signalingState === "have-local-offer") await peer.pc.setRemoteDescription(data.sdp);
    } else if (data.candidate && peer) {
      await peer.pc.addIceCandidate(data.candidate).catch(() => {});
    }
  }

  // ---------- who's talking ----------
  let audioCtx = null;
  const meters = new Map();
  function startMeter(id, stream) {
    try {
      audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
      audioCtx.resume?.();
      stopMeter(id);
      const src = audioCtx.createMediaStreamSource(stream);
      const an = audioCtx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      meters.set(id, { an, src, buf: new Uint8Array(an.fftSize), level: 0 });
    } catch { /* no Web Audio: no speaking rings */ }
  }
  function stopMeter(id) {
    const m = meters.get(id);
    if (m) { try { m.src.disconnect(); } catch { /* ok */ } meters.delete(id); }
  }
  setInterval(() => {
    if (!S.call) return;
    let changed = false;
    for (const [id, m] of meters) {
      m.an.getByteTimeDomainData(m.buf);
      let sum = 0;
      for (const v of m.buf) { const x = (v - 128) / 128; sum += x * x; }
      m.level = m.level * 0.6 + Math.sqrt(sum / m.buf.length) * 0.4;
      const silenced = id === S.me.id ? S.selfMute || S.selfDeaf : participantsOf(S.call.room).find((p) => p.userId === id)?.muted;
      const talking = m.level > 0.025 && !silenced;
      if (talking !== S.speaking.has(id)) { talking ? S.speaking.add(id) : S.speaking.delete(id); changed = true; }
    }
    if (changed) for (const el of $$("[data-speaker]")) el.classList.toggle("speaking", S.speaking.has(el.dataset.speaker));
  }, 120);

  // ---------- ringing (DM & group calls) ----------
  let ringTimer = null, ringStop = null;
  function showRing(room, from, video) {
    if (S.call?.room === room) return;
    const u = userOf(from);
    desktopNotify(nameOf(u), `is calling you${isGroup(room) ? ` in ${channelTitle(room)}` : ""} (${video ? "video" : "voice"})`, "#" + encodeURIComponent(room), true);
    const box = $("#ring");
    fill(box,
      avatarEl(u, 56, null),
      h("div", { class: "ring-text" }, h("b", { text: nameOf(u) }), h("span", { text: `${video ? "📹 video" : "📞"} call${isGroup(room) ? ` in ${channelTitle(room)}` : ""}` })),
      h("div", { class: "ring-btns" },
        h("button", { class: "round-btn no big", title: "Decline", onclick: stopRing }, ic("x")),
        h("button", { class: "round-btn ok big", title: "Join (voice)", onclick: () => joinCall(room) }, ic("phone")),
        video ? h("button", { class: "round-btn ok big", title: "Join with video", onclick: () => joinCall(room, { video: true }) }, ic("video")) : null));
    box.dataset.room = room;
    box.classList.remove("hidden");
    // a gentle two-tone ring, every 2.5s, for up to 30s
    clearInterval(ringTimer);
    clearTimeout(ringStop);
    const beep = () => {
      try {
        audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
        const now = audioCtx.currentTime;
        for (const [f, t] of [[880, 0], [1175, 0.12], [1397, 0.24], [1175, 0.5], [1397, 0.62]]) {
          const o = audioCtx.createOscillator(), g = audioCtx.createGain();
          o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, now + t);
          g.gain.exponentialRampToValueAtTime(0.15, now + t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.3);
          o.connect(g).connect(audioCtx.destination);
          o.start(now + t);
          o.stop(now + t + 0.32);
        }
      } catch { /* no sound, the pop-up still shows */ }
    };
    beep();
    ringTimer = setInterval(beep, 2500);
    ringStop = setTimeout(stopRing, 30000);
  }
  function stopRing() {
    clearInterval(ringTimer);
    clearTimeout(ringStop);
    $("#ring").classList.add("hidden");
  }

  // ---------- incoming server messages about calls ----------
  function onVoiceMessage(m) {
    if (m.type === "voice_joined") {
      S.voice.set(m.room, m.participants);
      for (const p of m.participants) if (p.userId !== S.me.id && !S.call?.peers.has(p.userId)) createPeer(p.userId, true);
    } else if (m.type === "voice_state") {
      if (m.participants.length) S.voice.set(m.room, m.participants);
      else S.voice.delete(m.room);
      if (S.call?.room === m.room) {
        const ids = new Set(m.participants.map((p) => p.userId));
        for (const id of [...S.call.peers.keys()]) if (!ids.has(id)) closePeer(id);
      }
      if ($("#ring").dataset.room === m.room && !m.participants.length) stopRing();
    } else if (m.type === "voice_kicked") {
      if (S.call?.room === m.room) { leaveCall(false); toast(m.text || "you were removed from the call"); }
    } else if (m.type === "call_ring") {
      showRing(m.room, m.from, m.video);
    } else if (m.type === "rtc") {
      onRtc(m.from, m.data);
    }
    renderCallUI();
  }

  // ---------- drawing it all ----------
  function renderCallUI() {
    renderChannels();
    renderStage();
    renderVoicePanel();
    renderVoiceButtons();
  }

  function renderVoiceButtons() {
    const mute = $("#mute-btn"), deaf = $("#deaf-btn");
    mute.classList.toggle("off", S.selfMute || S.selfDeaf);
    fill(mute, ic(S.selfMute || S.selfDeaf ? "mic-off" : "mic"));
    fill(deaf, ic(S.selfDeaf ? "headphones-off" : "headphones"));
    mute.title = S.selfMute || S.selfDeaf ? "Unmute" : "Mute";
    deaf.classList.toggle("off", S.selfDeaf);
    deaf.title = S.selfDeaf ? "Undeafen" : "Deafen";
    // call buttons in DM / group headers
    const room = S.channel;
    const can = (isDm(room) && friendStatus(dmPartner(room)) === "friends") || isGroup(room);
    $("#call-voice-btn").classList.toggle("hidden", !can);
    $("#call-video-btn").classList.toggle("hidden", !can || LITE);
  }

  function renderVoicePanel() {
    const panel = $("#voice-panel");
    panel.classList.toggle("hidden", !S.call);
    if (!S.call) return;
    const peers = [...S.call.peers.values()];
    const connecting = peers.some((p) => !["connected", "completed"].includes(p.pc.connectionState));
    fill(panel,
      h("div", { class: "vp-info", onclick: () => openChannel(S.call.room) },
        h("div", { class: "vp-status" + (connecting ? " connecting" : ""), text: connecting ? "Connecting…" : "Voice Connected" }),
        h("div", { class: "vp-room", text: roomTitle(S.call.room) })),
      h("div", { class: "vp-btns" },
        h("button", { class: "icon-btn" + (S.call.camTrack ? " on" : ""), title: S.call.camTrack ? "Turn off camera" : "Turn on camera", onclick: toggleCamera }, ic("video")),
        canShareScreen ? h("button", { class: "icon-btn" + (S.call.screenTrack ? " on" : ""), title: S.call.screenTrack ? "Stop sharing" : "Share your screen", onclick: toggleScreen }, ic("screen")) : null,
        h("button", { class: "icon-btn sb-btn", title: "Soundboard", onclick: (e) => openSoundboard(e.currentTarget) }, ic("music")),
        h("button", { class: "icon-btn hangup", title: "Disconnect", onclick: () => leaveCall() }, ic("phone-off"))));
  }

  /** the call screen: a grid of people, like a voice channel on Discord */
  const tiles = new Map(); // userId -> { el, video }
  function renderStage() {
    const stage = $("#call-stage");
    const room = S.channel;
    const full = isVoiceChannel(room);
    const people = participantsOf(room);
    const inThis = S.call?.room === room;
    const show = full || ((isDm(room) || isGroup(room)) && (people.length || inThis));
    stage.classList.toggle("hidden", !show);
    stage.classList.toggle("full", full);
    $(".chat-main").classList.toggle("with-call", !!show && !full);
    if (!show) return;

    if (!inThis) {
      // not in this call: preview of who's there + join buttons
      for (const t of tiles.values()) t.video.srcObject = null;
      tiles.clear();
      fill(stage, h("div", { class: "stage-join" },
        h("div", { class: "stage-avatars" }, ...people.map((p) => avatarEl(userOf(p.userId), 64, null))),
        h("h2", { text: people.length ? `${people.length} ${people.length === 1 ? "person is" : "people are"} in ${full ? "this voice channel" : "the call"}` : `🔊 ${channelTitle(room)}` }),
        h("p", { text: people.length ? people.map((p) => nameOf(userOf(p.userId))).join(", ") : "No one's here yet. Hop in and others can join you." }),
        h("div", { class: "btn-row" },
          h("button", { class: "btn green", text: full ? "🎙️ Join Voice" : "📞 Join Call", onclick: () => joinCall(room) }),
          LITE ? null : h("button", { class: "btn", text: "📹 Join with Video", onclick: () => joinCall(room, { video: true }) }))));
      return;
    }

    // in this call: tiles (reused so video keeps playing) + controls
    const ids = people.map((p) => p.userId);
    if (!ids.includes(S.me.id)) ids.unshift(S.me.id);
    for (const [id, t] of tiles) if (!ids.includes(id)) { t.video.srcObject = null; tiles.delete(id); }
    if (stageFocus && !ids.includes(stageFocus)) stageFocus = null;
    const grid = $(".stage-grid", stage) || h("div", { class: "stage-grid" });
    const els = ids.map((id) => tileFor(id));
    grid.replaceChildren(...els);
    const n = ids.length;
    grid.style.setProperty("--cols", stageFocus ? 1 : n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4);
    grid.classList.toggle("focused", !!stageFocus);
    const ctrl = (icon, title, on, fn, cls = "") => h("button", { class: `ctrl ${cls}${on ? " on" : ""}`, title, "aria-label": title, onclick: fn }, ic(icon));
    const controls = h("div", { class: "stage-controls" },
      LITE ? null : ctrl(S.call.camTrack ? "video" : "video-off", S.call.camTrack ? "Turn off camera" : "Turn on camera", !!S.call.camTrack, toggleCamera),
      S.call.camTrack && isTouch ? ctrl("refresh", "Flip camera", false, flipCamera) : null,
      canShareScreen && !LITE ? ctrl("screen", S.call.screenTrack ? "Stop sharing" : "Share your screen", !!S.call.screenTrack, toggleScreen) : null,
      ctrl(S.selfMute || S.selfDeaf ? "mic-off" : "mic", S.selfMute || S.selfDeaf ? "Unmute" : "Mute", false, toggleMute, S.selfMute || S.selfDeaf ? "muted" : ""),
      ctrl(S.selfDeaf ? "headphones-off" : "headphones", S.selfDeaf ? "Undeafen" : "Deafen", false, toggleDeafen, S.selfDeaf ? "muted" : ""),
      avPrefs().mode === "ptt" ? pttButton() : null,
      ctrl("music", "Soundboard", false, (e) => openSoundboard(e.currentTarget), "sb-btn"),
      LITE ? null : ctrl("tv", watch.state ? "Watch Together: change video" : "Watch Together", !!watch.state, () => watchDialog()),
      ctrl("phone-off", "Disconnect", false, () => leaveCall(), "hangup"));
    if (!stage.contains(grid)) fill(stage, grid, controls);
    else stage.replaceChild(controls, $(".stage-controls", stage));
    renderWatch(stage);
  }

  // ---------- Watch Together: a YouTube video, in sync for everyone in the call ----------
  const YT = "https://www.youtube-nocookie.com";
  const watch = { state: null, offset: 0, frame: null, videoId: null, time: 0, duration: 0, title: "", playerState: -1, ready: false, ignoreUntil: 0 };
  /** youtu.be/ID, youtube.com/watch?v=ID, /shorts/ID, /embed/ID, or just the ID */
  function youtubeId(text) {
    const t = String(text || "").trim();
    const m = t.match(/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/) || t.match(/^([A-Za-z0-9_-]{11})$/);
    return m ? m[1] : null;
  }
  function watchDialog() {
    const link = h("input", { class: "input", placeholder: "paste a YouTube link", autocomplete: "off" });
    modal("📺 Watch Together", [h("p", { class: "hint", text: "Everyone in the call watches the same YouTube video, in sync. Anyone can play, pause or skip." }), link,
      watch.state ? h("button", { class: "btn outline-danger", style: { marginTop: "10px" }, text: "Stop Watching", onclick: () => { send({ type: "watch", action: "stop" }); $("#modal-backdrop").click(); } }) : null],
    [{ text: "Cancel" }, { text: "Watch", cls: "brand", run: () => {
      const id = youtubeId(link.value);
      if (!id) { toast("that doesn't look like a YouTube link"); return false; }
      const t = link.value.match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)s?/);
      const start = t ? (Number(t[1] || 0) * 3600 + Number(t[2] || 0) * 60 + Number(t[3] || 0)) : 0;
      send({ type: "watch", action: "load", videoId: id, position: start });
    } }]);
    if (innerWidth > 760) setTimeout(() => link.focus(), 50);
  }
  const ytCommand = (func, args = []) => watch.frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YT);
  const watchExpected = () => {
    const st = watch.state;
    if (!st) return 0;
    return st.position + (st.playing ? Math.max(0, (Date.now() + watch.offset - st.at) / 1000) : 0);
  };
  function applyWatch() {
    if (!watch.state || !watch.ready) return;
    const want = watchExpected();
    if (Math.abs(watch.time - want) > 2) ytCommand("seekTo", [want, true]);
    if (watch.state.playing && watch.playerState !== 1) ytCommand("playVideo");
    if (!watch.state.playing && watch.playerState === 1) ytCommand("pauseVideo");
  }
  setInterval(() => { if (watch.state && watch.frame?.isConnected) applyWatch(); }, 4000);
  window.addEventListener("message", (e) => {
    if (e.origin !== YT || e.source !== watch.frame?.contentWindow) return;
    let d;
    try { d = JSON.parse(e.data); } catch { return; }
    if (d.event === "onReady") { watch.ready = true; ytCommand("setVolume", [80]); applyWatch(); }
    if (d.event === "infoDelivery" && d.info) {
      if (typeof d.info.currentTime === "number") watch.time = d.info.currentTime;
      if (typeof d.info.duration === "number" && d.info.duration) watch.duration = d.info.duration;
      if (typeof d.info.playerState === "number") watch.playerState = d.info.playerState;
      if (d.info.videoData?.title) watch.title = d.info.videoData.title;
      drawWatchBar();
    }
  });
  const fmtClock = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60; return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(x).padStart(2, "0")}`; };
  function drawWatchBar() {
    const bar = $("#watch-panel .watch-bar");
    if (!bar || !watch.state) return;
    const t = watch.ready ? watch.time : watchExpected();
    $(".watch-fill", bar).style.width = watch.duration ? `${Math.min(100, (t / watch.duration) * 100)}%` : "0%";
    $(".watch-time", bar).textContent = `${fmtClock(t)}${watch.duration ? " / " + fmtClock(watch.duration) : ""}`;
    $(".watch-title", bar.parentElement).textContent = watch.title || "YouTube";
    fill($(".watch-play", bar), ic(watch.state.playing ? "pause" : "play"));
  }
  function renderWatch(stage) {
    let panel = $("#watch-panel", stage);
    const st = watch.state;
    if (!st || !S.call || st.room !== S.call.room) { panel?.remove(); if (watch.frame && !watch.frame.isConnected) watch.frame = null; return; }
    if (!panel) {
      const scrub = h("div", { class: "watch-track", title: "Jump to", onclick: (e) => {
        if (!watch.duration) return;
        const r = e.currentTarget.getBoundingClientRect();
        send({ type: "watch", action: "seek", position: ((e.clientX - r.left) / r.width) * watch.duration });
      } }, h("div", { class: "watch-fill" }));
      panel = h("div", { id: "watch-panel", class: "watch-panel" },
        h("div", { class: "watch-frame" }),
        h("div", { class: "watch-title" }),
        h("div", { class: "watch-bar" },
          h("button", { class: "icon-btn watch-play", title: "Play / pause", onclick: () => send({ type: "watch", action: watch.state?.playing ? "pause" : "play", position: watch.ready ? watch.time : watchExpected() }) }),
          h("button", { class: "icon-btn", title: "Back 10 seconds", onclick: () => send({ type: "watch", action: "seek", position: Math.max(0, (watch.ready ? watch.time : watchExpected()) - 10) }) }, ic("chevron-left")),
          h("button", { class: "icon-btn", title: "Forward 10 seconds", onclick: () => send({ type: "watch", action: "seek", position: (watch.ready ? watch.time : watchExpected()) + 10 }) }, ic("chevron-right")),
          scrub, h("span", { class: "watch-time" }),
          h("button", { class: "icon-btn", title: "Stop watching", onclick: () => send({ type: "watch", action: "stop" }) }, ic("x"))));
      stage.prepend(panel);
    }
    if (watch.videoId !== st.videoId || !watch.frame || !watch.frame.isConnected) {
      watch.videoId = st.videoId;
      watch.ready = false;
      watch.time = 0;
      watch.duration = 0;
      watch.title = "";
      // the YouTube player in a frame; we steer it with messages (no YouTube scripts on our page)
      watch.frame = h("iframe", {
        src: `${YT}/embed/${st.videoId}?enablejsapi=1&controls=0&disablekb=1&playsinline=1&rel=0&modestbranding=1&origin=${encodeURIComponent(location.origin)}&start=${Math.floor(watchExpected())}`,
        allow: "autoplay; encrypted-media; picture-in-picture", referrerpolicy: "strict-origin-when-cross-origin", title: "YouTube video",
      });
      watch.frame.addEventListener("load", () => watch.frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "tmc", channel: "widget" }), YT));
      fill($(".watch-frame", panel), watch.frame, h("div", { class: "watch-shield", title: "Use the controls below so everyone stays in sync" }));
    }
    drawWatchBar();
    applyWatch();
  }

  function tileFor(id) {
    const u = userOf(id);
    const me = id === S.me.id;
    const p = participantsOf(S.call.room).find((x) => x.userId === id) || {};
    const showVideo = me ? !!currentVideo() : p.video || p.screen;
    let t = tiles.get(id);
    if (!t) {
      const video = h("video", { autoplay: true, playsinline: true, muted: true });
      video.muted = true; // audio plays separately
      t = { el: h("div", { class: "tile", dataset: { speaker: id }, onclick: () => { stageFocus = stageFocus === id ? null : id; renderStage(); } }), video };
      tiles.set(id, t);
    }
    // video source
    const stream = me ? (currentVideo() ? new MediaStream([currentVideo()]) : null) : S.call.peers.get(id)?.stream || null;
    if (me) {
      const cur = t.video.srcObject?.getVideoTracks?.()[0];
      if (cur !== currentVideo()) t.video.srcObject = stream;
    } else if (t.video.srcObject !== stream) t.video.srcObject = stream;
    t.video.classList.toggle("mirror", me && !!S.call.camTrack && !S.call.screenTrack && S.call.facing === "user");
    const muted = me ? S.selfMute || S.selfDeaf : p.muted;
    const deaf = me ? S.selfDeaf : p.deaf;
    const peer = S.call.peers.get(id);
    const connecting = !me && peer && !["connected", "completed"].includes(peer.pc.connectionState);
    t.el.className = "tile" + (S.speaking.has(id) ? " speaking" : "") + (stageFocus === id ? " focus" : "") + (stageFocus && stageFocus !== id ? " mini" : "");
    t.el.style.background = u.bannerColor || hashColor(u.id, BANNER_COLORS);
    fill(t.el,
      showVideo ? t.video : h("div", { class: "tile-av" }, avatarEl(u, 88, null)),
      h("div", { class: "tile-name" }, deaf ? "🔇 " : muted ? "🎙️̸ " : "", nameOf(u), (me ? S.call.screenTrack : p.screen) ? " · 🖥️ sharing" : ""),
      connecting ? h("div", { class: "tile-wait", text: "connecting…" }) : null);
    if (showVideo) t.video.play?.().catch(() => {});
    return t.el;
  }

  /** a voice channel in the server sidebar, with who's in it underneath */
  function voiceChannelRow(sv, c) {
    const people = participantsOf(c.key);
    return h("li", { class: "voice-row" },
      h("div", { class: "voice-ch" + (c.key === S.channel ? " active" : ""), title: `Join ${c.name}`, onclick: () => (S.call?.room === c.key ? openChannel(c.key) : joinCall(c.key)) },
        h("span", { class: "ch-hash" }, glyphEl(c.key, "voice")), h("span", { class: "ch-name", text: c.name }),
        owns(sv) ? h("button", { class: "ch-gear", title: "Edit Channel", onclick: (e) => { e.stopPropagation(); channelEditDialog(sv, c); } }, ic("settings")) : null),
      people.length ? h("ul", { class: "voice-people" }, ...people.map((p) => {
        const u = userOf(p.userId);
        const av = avatarEl(u, 24, null);
        av.dataset.speaker = p.userId;
        if (S.speaking.has(p.userId)) av.classList.add("speaking");
        return h("li", { onclick: (e) => showProfile(u.id, e.currentTarget) }, av, h("span", { class: "vp-name", text: nameOf(u) }),
          p.video ? h("span", { class: "vp-ic", title: "Camera on" }, ic("video")) : null,
          p.screen ? h("span", { class: "vp-ic", title: "Sharing screen" }, ic("screen")) : null,
          p.deaf ? h("span", { class: "vp-ic", title: "Deafened" }, ic("headphones-off")) : p.muted ? h("span", { class: "vp-ic", title: "Muted" }, ic("mic-off")) : null);
      })) : null);
  }

  // ---------- tooltips: say what each icon button does (mouse only, phones use labels) ----------
  (function tooltips() {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const TIPPED = "button, .rail-item, .in-call, .vp-ic, .pc-badge, .turbo-mini, .pin-mark";
    let tip = null, target = null, timer = 0;
    // the title moves to data-tip while hovered (so the browser's own tooltip doesn't double up), then comes back
    const hide = () => {
      clearTimeout(timer);
      tip?.remove();
      if (target && !target.hasAttribute("title") && target.dataset.tip) target.title = target.dataset.tip;
      tip = null;
      target = null;
    };
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const el = e.target.closest?.("[title], [data-tip]");
      if (el === target) return;
      hide();
      if (!el || !el.matches(TIPPED)) return;
      if (el.title) { el.dataset.tip = el.title; el.removeAttribute("title"); }
      if (!el.dataset.tip) return;
      if (el.matches("button") && !el.textContent.trim()) el.setAttribute("aria-label", el.dataset.tip);
      target = el;
      timer = setTimeout(() => {
        if (!target?.isConnected) return hide();
        tip = h("div", { class: "tip", role: "tooltip", text: target.dataset.tip });
        document.body.append(tip);
        const r = target.getBoundingClientRect();
        let x, y;
        if (target.closest(".rail")) { x = r.right + 12; y = r.top + r.height / 2 - tip.offsetHeight / 2; }
        else { x = r.left + r.width / 2 - tip.offsetWidth / 2; y = r.top - tip.offsetHeight - 8; if (y < 6) y = r.bottom + 8; }
        tip.style.left = Math.max(6, Math.min(x, innerWidth - tip.offsetWidth - 6)) + "px";
        tip.style.top = Math.max(6, y) + "px";
      }, 220);
    });
    document.addEventListener("pointerout", (e) => { if (target && !target.contains(e.relatedTarget)) hide(); });
    for (const ev of ["pointerdown", "keydown", "wheel"]) addEventListener(ev, hide, true);
  })();

  $("#mute-btn").addEventListener("click", toggleMute);
  $("#search-btn").addEventListener("click", showSearch);
  $("#pins-btn").addEventListener("click", showPins);
  $("#jump-present-btn").addEventListener("click", jumpToPresent);
  $("#mute-chat-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (isMuted(S.channel) && muteActive(S.channel)) send({ type: "mute", target: S.channel, minutes: 0 });
    else if (isMuted(S.channel)) toast("the whole hub is muted: unmute it from the hub menu");
    else muteMenu(S.channel, e.currentTarget);
  });
  $("#deaf-btn").addEventListener("click", toggleDeafen);
  $("#call-voice-btn").addEventListener("click", () => joinCall(S.channel));
  $("#call-video-btn").addEventListener("click", () => joinCall(S.channel, { video: true }));
  window.addEventListener("pagehide", () => S.call && send({ type: "voice_leave" }));

  // =====================================================================
  // Global UI wiring
  // =====================================================================
  $("#settings-btn").addEventListener("click", () => openSettings());
  $("#rail-turbo").addEventListener("click", () => openSettings("turbo"));
  $("#rail-add").addEventListener("click", addServerDialog);
  $("#rail-discover").addEventListener("click", () => discoverDialog());
  $("#rail-tunes")?.addEventListener("click", () => openChannel("tunes"));
  if (LITE) $("#rail-tunes")?.closest(".rail-item")?.classList.add("hidden");
  $("#me-button").addEventListener("click", (e) => { e.stopPropagation(); openStatusMenu($("#me-button")); });
  $("#header-me").addEventListener("click", (e) => { e.stopPropagation(); openStatusMenu($("#header-me")); });
  $("#menu-btn").addEventListener("click", () => backToList());
  $("#members-btn").addEventListener("click", () => {
    const m = $("#members");
    if (innerWidth <= 1000) m.classList.toggle("show");
    else m.classList.toggle("hidden");
    updateScrim();
  });
  $("#scrim").addEventListener("click", closeAllPanels);

  // phones: swipe right to go back to your chats, swipe left for members
  let touch = null;
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    touch = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!touch || !isMobile() || !shown("#app") || shown("#settings") || shown("#modal-backdrop")) return;
    if (e.target.closest("#popout, #emoji-picker, #status-menu, .composer, .edit-box, code")) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    const sidebar = $("#sidebar").classList.contains("open"), members = $("#members").classList.contains("show");
    if (mView === "list") return;
    if (dx > 0) {
      if (members) $("#members").classList.remove("show");
      else if (sidebar) return;
      else return backToList();
    } else {
      if (sidebar) $("#sidebar").classList.remove("open");
      else if (!$("#members-btn").classList.contains("hidden")) $("#members").classList.add("show");
    }
    updateScrim();
  }, { passive: true });

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#popout, .av, .msg-author, .member, .mention-chip, #status-menu, .modal-backdrop")) closePopout();
    if (!e.target.closest("#status-menu, #me-button, #header-me, #server-header, #chan-menu-btn, #mute-chat-btn, #attach-btn")) $("#status-menu").classList.add("hidden");
    updateScrim();
    if (!e.target.closest("#emoji-picker, #emoji-btn, .msg-actions, .sb-btn")) closeEmojiPicker();
  });
  document.addEventListener("keydown", (e) => {
    if (lightbox && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      $(`#lightbox .lb-nav.${e.key === "ArrowRight" ? "next" : "prev"}`)?.click();
      return;
    }
    if (e.key !== "Escape") return;
    if (lightbox) return closeLightbox();
    if (!$("#modal-backdrop").classList.contains("hidden")) return;
    if (!$("#emoji-picker").classList.contains("hidden")) return closeEmojiPicker();
    if (!$("#popout").classList.contains("hidden")) return closePopout();
    if (!$("#settings").classList.contains("hidden")) return isMobile() && $("#settings").classList.contains("page-open") ? showSettingsList() : closeSettings();
  });
  // Android app: the back button closes the top-most thing. Returns true if it closed something.
  window.tmcBack = () => {
    const visible = (sel) => !$(sel).classList.contains("hidden");
    if (visible("#lightbox")) { closeLightbox(); return true; }
    if (stageFocus) { stageFocus = null; renderStage(); return true; }
    if (S.replyTo) { clearReply(); return true; }
    if (rec) { stopRecording(true); return true; }
    if (visible("#modal-backdrop")) { $("#modal-backdrop").click(); return true; }
    if (visible("#emoji-picker")) { closeEmojiPicker(); return true; }
    if (visible("#status-menu")) { $("#status-menu").classList.add("hidden"); updateScrim(); return true; }
    if (visible("#popout")) { closePopout(); return true; }
    if (visible("#settings")) { if (isMobile() && $("#settings").classList.contains("page-open")) showSettingsList(); else closeSettings(); return true; }
    if ($("#members").classList.contains("show")) { $("#members").classList.remove("show"); updateScrim(); return true; }
    if ($("#sidebar").classList.contains("open")) { $("#sidebar").classList.remove("open"); updateScrim(); return true; }
    if (S.editing) { const id = S.editing; S.editing = null; rerenderMessage(id); return true; }
    if (isMobile() && mView === "chat" && shown("#app")) { backToList(); return true; }
    if (isMobile() && mView === "list" && S.mTab !== "home" && shown("#app")) { mobileTab("home"); return true; }
    if (visible("#totp-form") || visible("#register-form")) { showAuth("login"); return true; }
    return false;
  };
  const inAndroidApp = navigator.userAgent.includes("TMCChatzApp");
  const inDesktopApp = navigator.userAgent.includes("TMCChatzDesktop") && typeof window.TMCApp?.notify === "function";

  window.addEventListener("hashchange", () => {
    const c = decodeURIComponent(location.hash.slice(1));
    const giftHash = c.match(/^gift\/([A-Za-z0-9]{8,24})$/);
    if (giftHash) { history.replaceState(null, "", "#" + encodeURIComponent(S.channel)); return showGift(giftHash[1]); }
    if (c === "reports") { history.replaceState(null, "", "#" + encodeURIComponent(S.channel)); return openSettings("reports"); }
    const invite = c.match(/^invite\/([a-z0-9-]{3,24})$/i);
    if (invite) return send({ type: "invite_info", code: invite[1] });
    if (c && c !== S.channel && validChannel(c)) openChannel(c);
  });

  // =====================================================================
  // Boot
  // =====================================================================
  (async () => {
    const back = location.hash.match(/^#turbo-(success|cancel)$/);
    if (back) {
      history.replaceState(null, "", "#globals");
      setTimeout(() => toast(back[1] === "success" ? "thanks for subscribing! ⚡ Turbo switches on in a moment" : "checkout cancelled, no charge made"), 1200);
      if (back[1] === "success") setTimeout(() => confetti(["⚡", "✨", "💖", "🎉", "🚀"]), 1500);
    }
    const giftAt = location.hash.match(/^#gift\/([A-Za-z0-9]{8,24})$/);
    if (giftAt) { history.replaceState(null, "", "#globals"); pendingGift = giftAt[1]; }
    if (location.hash === "#gift-success") {
      history.replaceState(null, "", "#globals");
      setTimeout(() => { toast("thanks! your gift link is ready in Settings → TMC Turbo 🎁"); openSettings("turbo"); }, 1500);
    }
    const inv = decodeURIComponent(location.hash.slice(1)).match(/^invite\/([a-z0-9-]{3,24})$/i);
    if (inv) pendingInvite = inv[1];
    if (inAndroidApp || inDesktopApp) $$(".android-link").forEach((e) => e.classList.add("hidden"));
    let fromCache = false;
    try {
      // saved chats first (instant start), then the live ones
      try {
        const uid = localStorage.getItem("tmc-uid");
        const snap = uid && (await offlineDB.get(`snap:${uid}`));
        if (snap?.me?.id === uid) { bootFromCache(snap, await offlineDB.get(`msgs:${uid}`)); fromCache = true; }
      } catch { /* nothing saved */ }
      const cfg = await api("/api/config");
      featureVersion = cfg.featureVersion || null;
      S.gifSearch = !!cfg.gifSearch;
      S.turboPaid = !!cfg.turboPaid;
      S.turboPrice = cfg.turboPrice;
      S.turboGift = !!cfg.turboGift;
      S.turboGiftPrice = cfg.turboGiftPrice;
      S.spotifyClientId = cfg.spotifyClientId || null;
      S.ai = !!cfg.ai;
      if (await spotifyCallback()) setTimeout(() => S.me && openChannel("tunes"), 1600);
      $("#register-form .invite").classList.toggle("hidden", !cfg.inviteRequired);
      $("#register-form [name=invite]").required = !!cfg.inviteRequired;
    } catch { /* ignore */ }
    try {
      const me = await api("/api/me");
      if (fromCache && me.id === S.me?.id) { S.me = { ...S.me, ...me }; connect(); }
      else enterApp(me);
    } catch (e) {
      // offline with saved chats: keep showing them and keep trying (connect retries by itself)
      if (fromCache && !e.status) connect();
      else showAuth("login");
    }
  })();
})();
