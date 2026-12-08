(() => {
  "use strict";

  const AVATARS = ["🐸", "🦊", "🐱", "🐶", "🐼", "🦄", "🐙", "👽", "🤖", "💀", "🍕", "🌮", "🦖", "🐧", "🐝", "🍄", "👻", "🤠", "🥑", "🦆"];
  const COLORS = ["#ff6b9d", "#ffd166", "#4ee6c1", "#7aa2ff", "#c792ea", "#ff9f43", "#9cff57", "#ff5e5e"];
  const EMOJIS = "😂 🤣 😭 💀 🔥 😎 🥲 🫠 🤔 🙄 😤 🥺 😳 🤯 🫡 🤝 👍 👎 👀 🙏 💯 ✨ 🎉 ❤️ 💔 🧠 🗿 🐐 🍿 ☕ 🍕 🎮 🎵 📈 📉 🚀 🤡 👑 🫶 😴".split(" ");
  const CHANNEL_EMOJI = { general: "💬", memes: "🐸", random: "🎲", gaming: "🎮", music: "🎵" };
  const SLASH = {
    "/shrug": "¯\\_(ツ)_/¯",
    "/tableflip": "(╯°□°)╯︵ ┻━┻",
    "/unflip": "┬─┬ ノ( ゜-゜ノ)",
    "/lenny": "( ͡° ͜ʖ ͡°)",
    "/party": "🎉🎉 PARTY TIME 🎉🎉",
  };

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ---------------- state ----------------
  let profile = JSON.parse(localStorage.getItem("tmc-profile") || "null");
  let channel = (location.hash.slice(1) || "general").toLowerCase();
  let channels = [];
  let ws = null;
  let me = null;
  let quickReactions = ["😂", "🔥", "💀", "👍", "❤️", "🫡"];
  let retry = 0;
  let lastTyping = 0;
  const typers = new Map();
  const messagesEl = $("messages");

  // ---------------- login ----------------
  function buildPicker(container, items, current, render, onPick) {
    container.replaceChildren();
    items.forEach((item) => {
      const b = el("button");
      b.type = "button";
      render(b, item);
      if (item === current) b.classList.add("selected");
      b.onclick = () => {
        container.querySelectorAll("button").forEach((x) => x.classList.remove("selected"));
        b.classList.add("selected");
        onPick(item);
      };
      container.append(b);
    });
  }

  function showLogin() {
    const draft = profile ? { ...profile } : { name: "", avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: COLORS[Math.floor(Math.random() * COLORS.length)] };
    $("nick").value = draft.name;
    buildPicker($("avatar-picker"), AVATARS, draft.avatar, (b, a) => (b.textContent = a), (a) => (draft.avatar = a));
    buildPicker($("color-picker"), COLORS, draft.color, (b, c) => (b.style.background = c), (c) => (draft.color = c));
    $("login").classList.remove("hidden");
    $("app").classList.add("hidden");
    $("nick").focus();
    $("login-form").onsubmit = (e) => {
      e.preventDefault();
      const name = $("nick").value.trim();
      if (!name) return;
      profile = { ...draft, name };
      localStorage.setItem("tmc-profile", JSON.stringify(profile));
      start();
    };
  }

  function start() {
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("me-avatar").textContent = profile.avatar;
    $("me-avatar").style.background = profile.color + "33";
    $("me-name").textContent = profile.name;
    $("me-name").style.color = profile.color;
    loadChannels().then(() => connect());
  }

  // ---------------- channels ----------------
  async function loadChannels() {
    try {
      const res = await fetch("/api/channels");
      channels = await res.json();
    } catch {
      channels = ["general"];
    }
    if (!channels.includes(channel)) channel = "general";
    renderChannels();
  }

  function renderChannels() {
    const ul = $("channels");
    ul.replaceChildren();
    channels.forEach((c) => {
      const li = el("li", c === channel ? "active" : "", `${CHANNEL_EMOJI[c] || "#"} ${c}`);
      li.onclick = () => switchChannel(c);
      ul.append(li);
    });
    $("channel-title").textContent = `${CHANNEL_EMOJI[channel] || "#"} ${channel}`;
    document.title = `#${channel} · TMC Chatz`;
  }

  function switchChannel(c) {
    $("sidebar").classList.remove("open");
    if (c === channel && ws) return;
    channel = c;
    location.hash = c;
    renderChannels();
    connect();
  }

  $("add-channel").onclick = async () => {
    const name = prompt("new channel name (a-z, 0-9, dashes):");
    if (!name) return;
    const res = await fetch("/api/channels", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) return toast(data.error || "couldn't make that channel");
    channels = data;
    switchChannel(name.toLowerCase().trim().replace(/\s+/g, "-"));
  };

  window.addEventListener("hashchange", () => {
    const c = location.hash.slice(1).toLowerCase();
    if (c && c !== channel && channels.includes(c)) switchChannel(c);
  });

  // ---------------- websocket ----------------
  function connect() {
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    messagesEl.replaceChildren();
    typers.clear();
    renderTyping();
    setStatus("connecting…", false);

    const proto = location.protocol === "https:" ? "wss" : "ws";
    const sock = new WebSocket(`${proto}://${location.host}/api/ws/${encodeURIComponent(channel)}`);
    ws = sock;

    sock.onopen = () => {
      retry = 0;
      sock.send(JSON.stringify({ type: "join", ...profile }));
    };
    sock.onmessage = (e) => handle(JSON.parse(e.data));
    sock.onclose = () => {
      if (ws !== sock) return;
      setStatus("reconnecting…", false);
      const wait = Math.min(1000 * 2 ** retry++, 15000);
      setTimeout(() => ws === sock && connect(), wait);
    };
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  function handle(msg) {
    switch (msg.type) {
      case "welcome":
        me = msg.you;
        if (msg.quickReactions) quickReactions = msg.quickReactions;
        messagesEl.replaceChildren();
        if (!msg.history.length) addSystem(`this is the very start of #${channel}. say hi 👋`);
        msg.history.forEach((m) => addMessage(m, false));
        renderUsers(msg.users);
        setStatus("● live", true);
        scrollDown(true);
        break;
      case "message":
        typers.delete(msg.message.user.id);
        renderTyping();
        addMessage(msg.message, true);
        break;
      case "reactions":
        updateReactions(msg.id, msg.reactions);
        break;
      case "users":
        renderUsers(msg.users);
        break;
      case "system":
        addSystem(msg.text);
        break;
      case "typing":
        typers.set(msg.id, { name: msg.name, until: Date.now() + 3500 });
        renderTyping();
        break;
      case "error":
        toast(msg.text);
        break;
    }
  }

  function setStatus(text, ok) {
    const s = $("status");
    s.textContent = text;
    s.classList.toggle("ok", ok);
  }

  // ---------------- rendering ----------------
  function renderUsers(users) {
    const ul = $("users");
    ul.replaceChildren();
    users.forEach((u) => {
      const li = el("li");
      const av = el("span", "avatar", u.avatar);
      av.style.background = u.color + "33";
      const name = el("span", "", u.name);
      name.style.color = u.color;
      li.append(av, name);
      ul.append(li);
    });
    $("online-count").textContent = users.length;
  }

  function renderTyping() {
    const now = Date.now();
    for (const [id, t] of typers) if (t.until < now) typers.delete(id);
    const names = [...typers.values()].map((t) => t.name);
    $("typing").textContent =
      names.length === 0 ? "" :
      names.length === 1 ? `${names[0]} is typing…` :
      names.length < 4 ? `${names.join(" & ")} are typing…` :
      "a whole bunch of people are typing 😳";
  }
  setInterval(renderTyping, 1000);

  const timeFmt = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat([], { weekday: "short", month: "short", day: "numeric" });
  function when(ts) {
    const d = new Date(ts);
    const today = new Date().toDateString() === d.toDateString();
    return today ? timeFmt.format(d) : `${dayFmt.format(d)}, ${timeFmt.format(d)}`;
  }

  function addSystem(text) {
    const atBottom = nearBottom();
    messagesEl.append(el("div", "system", text));
    scrollDown(atBottom);
  }

  function addMessage(m, live) {
    const atBottom = nearBottom();
    const prev = messagesEl.lastElementChild;
    const cont =
      prev && prev.dataset.user === m.user.id && m.ts - Number(prev.dataset.ts) < 5 * 60 * 1000 && m.kind === "text" && prev.dataset.kind === "text";

    const row = el("div", "msg");
    row.dataset.id = m.id;
    row.dataset.user = m.user.id;
    row.dataset.ts = m.ts;
    row.dataset.kind = m.kind;
    if (cont) row.classList.add("cont");
    if (m.kind === "me") row.classList.add("me-action");
    if (m.kind === "roll") row.classList.add("roll");

    const av = el("span", "avatar", m.user.avatar);
    av.style.background = m.user.color + "33";

    const body = el("div", "msg-body");
    const meta = el("div", "meta");
    const name = el("span", "name", m.user.name);
    name.style.color = m.user.color;
    meta.append(name, el("span", "time", when(m.ts)));

    const text = el("div", "text");
    if (m.kind === "me" || m.kind === "roll") {
      const who = el("b", "", m.user.name + " ");
      who.style.color = m.user.color;
      text.append(who);
    }
    formatInto(text, m.text);
    if (isOnlyEmoji(m.text)) text.classList.add("big-emoji");
    if (me && new RegExp(`@${escapeRe(me.name)}\\b`, "i").test(m.text)) row.classList.add("mention");

    const reactions = el("div", "reactions");
    body.append(meta, text, reactions);

    const bar = el("div", "react-bar");
    quickReactions.forEach((emoji) => {
      const b = el("button", "", emoji);
      b.title = "react " + emoji;
      b.onclick = () => send({ type: "react", id: m.id, emoji });
      bar.append(b);
    });

    row.append(av, body, bar);
    messagesEl.append(row);
    renderReactions(reactions, m.id, m.reactions);

    if (live) {
      if (m.text.includes("PARTY TIME")) confetti();
      if (row.classList.contains("mention")) row.classList.add("wiggle");
    }
    scrollDown(atBottom || (live && me && m.user.id === me.id));
  }

  function renderReactions(container, id, reactions) {
    container.replaceChildren();
    Object.entries(reactions || {}).forEach(([emoji, who]) => {
      const b = el("button", "reaction", `${emoji} ${who.length}`);
      if (profile && who.includes(profile.name)) b.classList.add("mine");
      b.title = who.join(", ");
      b.onclick = () => send({ type: "react", id, emoji });
      container.append(b);
    });
  }

  function updateReactions(id, reactions) {
    const row = messagesEl.querySelector(`.msg[data-id="${CSS.escape(id)}"]`);
    if (row) renderReactions(row.querySelector(".reactions"), id, reactions);
  }

  // Safe formatting: builds DOM nodes, never innerHTML
  const URL_RE = /https?:\/\/[^\s<>"]+/g;
  const STYLE_RE = /(\*\*[^*\n]+\*\*|(?<![\w\\])_[^_\n]+_(?!\w)|`[^`\n]+`)/g;

  function formatInto(container, text) {
    let last = 0;
    for (const match of text.matchAll(URL_RE)) {
      styled(container, text.slice(last, match.index));
      const url = match[0].replace(/[).,!?]+$/, "");
      const a = el("a", "", url);
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";
      container.append(a);
      if (/^https:\/\/.+\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)) {
        const img = el("img", "embed");
        img.src = url;
        img.loading = "lazy";
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        img.onload = () => scrollDown(nearBottom(400));
        container.append(img);
      }
      last = match.index + url.length;
    }
    styled(container, text.slice(last));
  }

  function styled(container, text) {
    text.split(STYLE_RE).forEach((part) => {
      if (!part) return;
      if (/^\*\*.+\*\*$/.test(part)) container.append(el("b", "", part.slice(2, -2)));
      else if (/^_.+_$/.test(part)) container.append(el("i", "", part.slice(1, -1)));
      else if (/^`.+`$/.test(part)) container.append(el("code", "", part.slice(1, -1)));
      else container.append(document.createTextNode(part));
    });
  }

  function isOnlyEmoji(t) {
    return t.length <= 16 && /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u.test(t);
  }
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function nearBottom(px = 120) {
    return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < px;
  }
  function scrollDown(should) {
    if (should) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  // ---------------- composer ----------------
  const input = $("input");

  $("composer").onsubmit = (e) => {
    e.preventDefault();
    let text = input.value.trim();
    if (!text) return;
    const cmd = text.split(/\s/)[0].toLowerCase();
    if (SLASH[cmd]) text = (text.slice(cmd.length).trim() + " " + SLASH[cmd]).trim();
    send({ type: "message", text });
    input.value = "";
    autosize();
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("composer").requestSubmit();
    }
  });

  input.addEventListener("input", () => {
    autosize();
    if (Date.now() - lastTyping > 2500 && input.value.trim()) {
      lastTyping = Date.now();
      send({ type: "typing" });
    }
  });

  function autosize() {
    input.style.height = "auto";
    input.style.height = input.scrollHeight + "px";
  }

  // emoji panel
  const panel = $("emoji-panel");
  EMOJIS.forEach((emoji) => {
    const b = el("button", "", emoji);
    b.type = "button";
    b.onclick = () => {
      const pos = input.selectionStart ?? input.value.length;
      input.value = input.value.slice(0, pos) + emoji + input.value.slice(pos);
      input.focus();
      input.selectionStart = input.selectionEnd = pos + emoji.length;
    };
    panel.append(b);
  });
  $("emoji-btn").onclick = (e) => {
    e.stopPropagation();
    panel.classList.toggle("hidden");
  };
  document.addEventListener("click", (e) => {
    if (!panel.contains(e.target)) panel.classList.add("hidden");
  });

  // misc
  $("menu").onclick = () => $("sidebar").classList.toggle("open");
  $("logout").onclick = () => {
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    showLogin();
  };

  let toastTimer;
  function toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), 3000);
  }

  function confetti() {
    const bits = ["🎉", "🎊", "✨", "🥳", "💖", "⭐"];
    for (let i = 0; i < 40; i++) {
      const c = el("div", "confetti", bits[i % bits.length]);
      c.style.left = Math.random() * 100 + "vw";
      c.style.animationDuration = 2 + Math.random() * 2 + "s";
      c.style.animationDelay = Math.random() * 0.6 + "s";
      document.body.append(c);
      setTimeout(() => c.remove(), 5000);
    }
  }

  // go!
  if (profile) start();
  else showLogin();
})();
