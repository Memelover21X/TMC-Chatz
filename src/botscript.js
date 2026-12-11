// TMC Script: the little language server bots are written in.
//
//   on command "roll" {
//     set n = random(1, 6)
//     reply "🎲 {user.name} rolled {n}"
//   }
//   on message contains "hello" in #general {
//     react "👋"
//   }
//   on join {
//     send #welcome "Welcome {user.mention}!"
//     give role "Member"
//   }
//
// It runs inside the chat server, so it's deliberately small and safe: no
// network, no files, a step limit, a cap on what one event can do, and loops
// that can't run away. The parser turns a script into a tree once (when it's
// saved); run() walks that tree for each event and returns a list of actions
// for the Hub to carry out.

export const LIMITS = { steps: 5000, actions: 8, repeat: 25, text: 2000, storeKeys: 200, storeValue: 500, scriptChars: 20000 };

const KEYWORDS = new Set(["on", "message", "command", "join", "contains", "starts", "with", "is", "in", "reply", "send", "react", "delete",
  "give", "take", "role", "timeout", "minutes", "minute", "set", "save", "if", "else", "stop", "repeat", "times", "and", "or", "not", "true", "false"]);

export class ScriptError extends Error {
  constructor(message, line) {
    super(line ? `line ${line}: ${message}` : message);
    this.line = line;
  }
}

// ---------- tokens ----------
function tokenize(src) {
  if (src.length > LIMITS.scriptChars) throw new ScriptError(`scripts can be up to ${LIMITS.scriptChars} characters`);
  const out = [];
  let i = 0, line = 1;
  const push = (type, value) => out.push({ type, value, line });
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { push("nl"); line++; i++; continue; }
    if (c === " " || c === "\t" || c === "\r" || c === ";") { if (c === ";") push("nl"); i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === '"' || c === "'" || c === "“" || c === "”") {
      const close = c === "“" ? "”" : c;
      let s = "";
      i++;
      while (i < src.length && src[i] !== close && !(close === "”" && src[i] === '"')) {
        if (src[i] === "\n") throw new ScriptError("a piece of text is missing its closing quote", line);
        if (src[i] === "\\" && i + 1 < src.length) {
          const n = src[i + 1];
          s += n === "n" ? "\n" : n === "t" ? "\t" : n;
          i += 2;
          continue;
        }
        s += src[i++];
      }
      if (i >= src.length) throw new ScriptError("a piece of text is missing its closing quote", line);
      i++;
      push("str", s);
      continue;
    }
    const time = src.slice(i).match(/^([01]?\d|2[0-3]):([0-5]\d)(?![0-9])/);
    if (time) { push("time", `${time[1].padStart(2, "0")}:${time[2]}`); i += time[0].length; continue; }
    if (/[0-9]/.test(c)) {
      let n = "";
      while (i < src.length && /[0-9.]/.test(src[i])) n += src[i++];
      if (!/^\d+(\.\d+)?$/.test(n)) throw new ScriptError(`"${n}" isn't a number`, line);
      push("num", Number(n));
      continue;
    }
    if (c === "#") {
      let n = "";
      i++;
      while (i < src.length && /[a-z0-9-]/i.test(src[i])) n += src[i++];
      if (!n) throw new ScriptError("put a channel name after # (like #general)", line);
      push("chan", n.toLowerCase());
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let n = "";
      while (i < src.length && /[A-Za-z0-9_.]/.test(src[i])) n += src[i++];
      n = n.replace(/\.+$/, "");
      const lower = n.toLowerCase();
      push(KEYWORDS.has(lower) ? "kw" : "id", KEYWORDS.has(lower) ? lower : n);
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["==", "!=", "<=", ">="].includes(two)) { push("op", two); i += 2; continue; }
    if ("{}(),=<>+-*/%".includes(c)) { push("op", c); i++; continue; }
    throw new ScriptError(`unexpected "${c}"`, line);
  }
  push("eof");
  return out;
}

// ---------- parser ----------
export function parse(src) {
  let t = tokenize(String(src ?? ""));
  let p = 0;
  const peek = () => t[p];
  const next = () => t[p++];
  const skipNl = () => { while (peek().type === "nl") p++; };
  const is = (type, value) => peek().type === type && (value === undefined || peek().value === value);
  const accept = (type, value) => (is(type, value) ? next() : null);
  const word = (w) => (peek().type === "id" || peek().type === "kw") && String(peek().value).toLowerCase() === w;
  const acceptWord = (...ws) => { for (const w of ws) if (word(w)) return next(); return null; };
  const expect = (type, value, what) => {
    if (is(type, value)) return next();
    const got = peek();
    throw new ScriptError(`expected ${what || value || type}${got.type === "eof" ? " before the end" : ""}`, got.line);
  };

  function handler() {
    const on = expect("kw", "on", '"on" (every block starts with on message, on command or on join)');
    const ev = { line: on.line };
    if (accept("kw", "message")) {
      ev.event = "message";
      if (accept("kw", "contains")) ev.match = { how: "contains", value: expr() };
      else if (accept("kw", "starts")) { expect("kw", "with", '"with"'); ev.match = { how: "starts", value: expr() }; }
      else if (accept("kw", "is")) ev.match = { how: "is", value: expr() };
      else if (is("str")) ev.match = { how: "is", value: { k: "str", v: next().value } };
    } else if (accept("kw", "command")) {
      ev.event = "command";
      const name = expect("str", undefined, 'the command\'s name in quotes, like on command "roll"').value.replace(/^[!/]/, "").toLowerCase();
      if (!/^[a-z0-9_-]{1,32}$/.test(name)) throw new ScriptError("command names: letters, numbers, - and _", on.line);
      ev.command = name;
    } else if (accept("kw", "join")) {
      ev.event = "join";
    } else if (acceptWord("button")) {
      ev.event = "button";
      ev.button = expect("str", undefined, 'the button\'s text in quotes, like on button "Get role"').value.trim().toLowerCase();
    } else if (acceptWord("reaction", "unreaction")) {
      ev.event = t[p - 1].value.toLowerCase();
      ev.emoji = expect("str", undefined, 'an emoji in quotes, like on reaction "🎮"').value.trim();
    } else if (accept("kw", "timeout")) {
      // on timeout over: a timeout this bot gave out has ended (mention = who it was)
      if (!acceptWord("over", "ends", "ended", "end")) throw new ScriptError('write "on timeout over"', on.line);
      ev.event = "timeoutover";
    } else if (acceptWord("every")) {
      ev.event = "every";
      const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      if (acceptWord("day")) ev.every = { daily: true, weekday: null };
      else if (DAYS.some((d) => word(d))) ev.every = { daily: true, weekday: DAYS.indexOf(String(next().value).toLowerCase()) };
      else {
        const n = expect("num", undefined, 'how often, like "every 2 hours", "every day at 9:00" or "every monday at 18:00"').value;
        const unit = acceptWord("minute", "minutes", "hour", "hours", "day", "days");
        if (!unit) throw new ScriptError('write minutes, hours or days after the number', on.line);
        const u = String(unit.value).toLowerCase();
        const ms = n * (u.startsWith("minute") ? 60_000 : u.startsWith("hour") ? 3_600_000 : 86_400_000);
        if (ms < 10 * 60_000) throw new ScriptError("scheduled blocks can run at most every 10 minutes", on.line);
        ev.every = { ms };
      }
      if (ev.every.daily) {
        if (!acceptWord("at")) throw new ScriptError('say when, like "every day at 9:00"', on.line);
        ev.every.at = expect("time", undefined, "a time like 9:00 or 18:30").value;
      }
    } else {
      throw new ScriptError("after on, write message, command, join, button, reaction, every or timeout over", peek().line);
    }
    if (accept("kw", "in")) ev.channel = expect("chan", undefined, "a channel like #general").value;
    ev.body = block();
    return ev;
  }

  function block() {
    skipNl();
    expect("op", "{", '"{"');
    const body = [];
    for (;;) {
      skipNl();
      if (accept("op", "}")) return body;
      if (is("eof")) throw new ScriptError('a "{" is missing its "}"', peek().line);
      body.push(statement());
    }
  }

  function statement() {
    const tok = peek();
    const line = tok.line;
    const s = (o) => ({ ...o, line });
    if (accept("kw", "reply") || acceptWord("say")) return s({ k: "reply", ...postBody() });
    if (accept("kw", "send")) {
      const chan = expect("chan", undefined, "a channel like #general after send").value;
      return s({ k: "send", channel: chan, ...postBody() });
    }
    if (acceptWord("tell")) return s({ k: "tell", value: expr() });
    if (accept("kw", "react")) return s({ k: "react", value: expr() });
    if (accept("kw", "delete")) return s({ k: "delete" });
    if (accept("kw", "give") || accept("kw", "take")) {
      const give = tok.value === "give";
      expect("kw", "role", '"role"');
      return s({ k: "role", give, value: expr() });
    }
    if (accept("kw", "timeout")) {
      // timeout 10 minutes          -> whoever set the bot off
      // timeout mention 10 minutes  -> the first person they @mentioned (owner and mods only)
      const mention = !!acceptWord("mention");
      const value = expr();
      accept("kw", "minutes") || accept("kw", "minute");
      return s({ k: "timeout", value, mention });
    }
    if (accept("kw", "set") || accept("kw", "save")) {
      const save = tok.value === "save";
      const name = expect("id", undefined, "a name").value;
      if (name.includes(".")) throw new ScriptError(`names can't have dots in them ("${name}")`, line);
      expect("op", "=", '"="');
      return s({ k: save ? "save" : "set", name, value: expr() });
    }
    if (accept("kw", "if")) return ifRest(line);
    if (accept("kw", "repeat")) {
      const count = expr();
      accept("kw", "times");
      return s({ k: "repeat", count, body: block() });
    }
    if (accept("kw", "stop")) return s({ k: "stop" });
    throw new ScriptError(`"${tok.value ?? tok.type}" isn't something a bot can do (try reply, send, react, delete, give role, set, save, if…)`, line);
  }
  /** reply "text"  |  reply card "Title" "Body" color "#hex"  …and optionally  buttons "A", "B" */
  function postBody() {
    const out = {};
    if (acceptWord("card")) { out.card = true; out.title = expr(); out.value = expr(); }
    else out.value = expr();
    for (;;) {
      if (acceptWord("color", "colour")) out.color = expr();
      else if (acceptWord("buttons", "button")) {
        out.buttons = [];
        do out.buttons.push(expr()); while (accept("op", ","));
        if (out.buttons.length > 5) throw new ScriptError("a message can have up to 5 buttons", peek().line);
      } else return out;
    }
  }
  function ifRest(line) {
    const cond = expr();
    const then = block();
    let otherwise = null;
    const save = p;
    skipNl();
    if (accept("kw", "else")) otherwise = accept("kw", "if") ? [ifRest(peek().line)] : block();
    else p = save;
    return { k: "if", cond, then, otherwise, line };
  }

  // expressions, loosest first
  function expr() { return or(); }
  function or() { let l = and(); while (accept("kw", "or")) l = { k: "or", l, r: and() }; return l; }
  function and() { let l = not(); while (accept("kw", "and")) l = { k: "and", l, r: not() }; return l; }
  function not() { return accept("kw", "not") ? { k: "not", v: not() } : compare(); }
  function compare() {
    const l = add();
    for (const op of ["==", "!=", "<=", ">=", "<", ">"]) if (accept("op", op)) return { k: "cmp", op, l, r: add() };
    if (accept("op", "=")) return { k: "cmp", op: "==", l, r: add() }; // "if arg1 = 5" means equals too
    if (accept("kw", "contains")) return { k: "cmp", op: "contains", l, r: add() };
    if (accept("kw", "starts")) { expect("kw", "with", '"with" (starts with)'); return { k: "cmp", op: "starts", l, r: add() }; }
    if (acceptWord("ends")) { expect("kw", "with", '"with" (ends with)'); return { k: "cmp", op: "ends", l, r: add() }; }
    if (accept("kw", "is")) {
      if (accept("kw", "not")) return { k: "cmp", op: "!=", l, r: add() };
      return { k: "cmp", op: "==", l, r: add() };
    }
    if (is("kw", "not") && t[p + 1]?.type === "kw" && t[p + 1].value === "contains") { next(); next(); return { k: "not", v: { k: "cmp", op: "contains", l, r: add() } }; }
    return l;
  }
  function add() {
    let l = mul();
    for (;;) {
      if (accept("op", "+")) l = { k: "bin", op: "+", l, r: mul() };
      else if (accept("op", "-")) l = { k: "bin", op: "-", l, r: mul() };
      else return l;
    }
  }
  function mul() {
    let l = unary();
    for (;;) {
      const op = accept("op", "*") || accept("op", "/") || accept("op", "%");
      if (!op) return l;
      l = { k: "bin", op: op.value, l, r: unary() };
    }
  }
  function unary() { return accept("op", "-") ? { k: "neg", v: unary() } : primary(); }
  function primary() {
    const tok = peek();
    if (accept("num")) return { k: "num", v: tok.value };
    if (accept("str")) return { k: "str", v: tok.value, parts: interpolate(tok.value, tok.line) };
    if (accept("kw", "true")) return { k: "bool", v: true };
    if (accept("kw", "false")) return { k: "bool", v: false };
    // these are also words in "on message" / "on command", but read fine as values
    if (accept("kw", "message") || accept("kw", "command")) return { k: "var", name: tok.value, line: tok.line };
    // a function that shares its name with a word of the language, like repeat("ha", 3)
    if (tok.type === "kw" && tok.value in FUNCTIONS && t[p + 1]?.type === "op" && t[p + 1].value === "(") { next(); t[p - 1] = { ...tok, type: "id" }; p--; }
    if (accept("chan")) return { k: "str", v: `#${tok.value}`, parts: null };
    if (accept("op", "(")) { const e = expr(); expect("op", ")", '")"'); return e; }
    if (accept("id")) {
      if (accept("op", "(")) {
        const args = [];
        if (!accept("op", ")")) {
          do args.push(expr()); while (accept("op", ","));
          expect("op", ")", '")"');
        }
        if (!(tok.value.toLowerCase() in FUNCTIONS)) {
          const near = closest(tok.value.toLowerCase(), Object.keys(FUNCTIONS));
          throw new ScriptError(`there's no function called ${tok.value}()${near ? `: did you mean ${near}()?` : ""} (see Docs → Maths, words and checks)`, tok.line);
        }
        return { k: "call", name: tok.value.toLowerCase(), args, line: tok.line };
      }
      return { k: "var", name: tok.value, line: tok.line };
    }
    throw new ScriptError(tok.type === "eof" ? "something's missing at the end" : `didn't expect "${tok.value ?? tok.type}" here`, tok.line);
  }
  /** "Hi {user.name}, you rolled {n}, that's {n * 2} doubled" -> parts */
  function interpolate(text, line) {
    if (!text.includes("{")) return null;
    const parts = [];
    let rest = text;
    while (rest) {
      const m = rest.match(/\{([^{}"\n]{1,200})\}/);
      if (!m) { parts.push(rest); break; }
      if (m.index) parts.push(rest.slice(0, m.index));
      const inner = m[1].trim();
      if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(inner)) parts.push({ k: "var", name: inner, line });
      else {
        const e = subExpr(inner, line);
        parts.push(e || m[0]); // not maths after all (like "{shrug}" or "{ }"): keep the text as it is
      }
      rest = rest.slice(m.index + m[0].length);
    }
    return parts;
  }
  /** parse a little expression on its own (used for {…} inside text); null if it isn't one */
  function subExpr(src, line) {
    const keepT = t, keepP = p;
    try {
      t = tokenize(src).map((x) => ({ ...x, line }));
      p = 0;
      const e = expr();
      return is("eof") ? e : null;
    } catch {
      return null;
    } finally {
      t = keepT;
      p = keepP;
    }
  }

  const handlers = [];
  for (;;) {
    skipNl();
    if (is("eof")) break;
    handlers.push(handler());
  }
  return handlers;
}

// ---------- running ----------
const MAX_REPEAT_TEXT = 500;
const zoned = (ev, opts) => {
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: ev?.timezone || "UTC", ...opts }).format(new Date()); }
  catch { return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(new Date()); }
};
const words = (s) => str(s).split(/\s+/).filter(Boolean);
const nums = (xs) => xs.flatMap((x) => (typeof x === "string" && x.includes(",") ? x.split(",") : [x])).map(num);
// every function: (event, ...args). Grouped the same way as the docs.
const FUNCTIONS = {
  // maths
  random: (ev, a = 1, b = 100) => { const lo = Math.ceil(num(a)), hi = Math.floor(num(b)); return hi < lo ? lo : lo + Math.floor(Math.random() * (hi - lo + 1)); },
  pick: (ev, ...xs) => (xs.length ? xs[Math.floor(Math.random() * xs.length)] : ""),
  number: (ev, s) => num(s),
  round: (ev, n, places = 0) => { const f = 10 ** Math.max(0, Math.min(6, Math.floor(num(places)))); return Math.round(num(n) * f) / f; },
  floor: (ev, n) => Math.floor(num(n)),
  ceil: (ev, n) => Math.ceil(num(n)),
  abs: (ev, n) => Math.abs(num(n)),
  sqrt: (ev, n) => (num(n) < 0 ? 0 : Math.sqrt(num(n))),
  power: (ev, a, b) => { const r = num(a) ** num(b); return Number.isFinite(r) ? r : 0; },
  min: (ev, ...xs) => (xs.length ? Math.min(...nums(xs)) : 0),
  max: (ev, ...xs) => (xs.length ? Math.max(...nums(xs)) : 0),
  sum: (ev, ...xs) => nums(xs).reduce((a, b) => a + b, 0),
  average: (ev, ...xs) => { const n = nums(xs); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0; },
  // words
  lower: (ev, s) => str(s).toLowerCase(),
  upper: (ev, s) => str(s).toUpperCase(),
  capitalize: (ev, s) => str(s).replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
  length: (ev, s) => str(s).length,
  words: (ev, s) => words(s).length,
  word: (ev, s, n) => words(s)[Math.max(0, num(n) - 1)] || "",
  left: (ev, s, n) => [...str(s)].slice(0, Math.max(0, num(n))).join(""),
  right: (ev, s, n) => { const c = [...str(s)]; return c.slice(Math.max(0, c.length - Math.max(0, num(n)))).join(""); },
  trim: (ev, s) => str(s).trim(),
  replace: (ev, s, a, b) => (str(a) ? str(s).split(str(a)).join(str(b)) : str(s)),
  reverse: (ev, s) => [...str(s)].reverse().join(""),
  repeat: (ev, s, n) => str(s).repeat(Math.max(0, Math.min(50, Math.floor(num(n))))).slice(0, MAX_REPEAT_TEXT),
  count: (ev, s, part) => (str(part) ? str(s).toLowerCase().split(str(part).toLowerCase()).length - 1 : 0),
  // checks (each is true or false)
  isnumber: (ev, s) => isNumeric(s),
  isempty: (ev, s) => str(s).trim() === "",
  startswith: (ev, s, a) => str(s).toLowerCase().startsWith(str(a).toLowerCase()),
  endswith: (ev, s, a) => str(s).toLowerCase().endsWith(str(a).toLowerCase()),
  has: (ev, s, a) => str(s).toLowerCase().includes(str(a).toLowerCase()),
  between: (ev, x, lo, hi) => num(x) >= Math.min(num(lo), num(hi)) && num(x) <= Math.max(num(lo), num(hi)),
  // time (in the bot's time zone)
  time: (ev) => zoned(ev, { hour: "2-digit", minute: "2-digit", hour12: false }),
  date: (ev) => { const [d, m, y] = zoned(ev, { day: "2-digit", month: "2-digit", year: "numeric" }).split("/"); return `${y}-${m}-${d}`; },
  day: (ev) => zoned(ev, { weekday: "long" }),
  hour: (ev) => Number(zoned(ev, { hour: "2-digit", hour12: false })) % 24,
};
/** a timestamp as "10 December 2026" in the bot's time zone */
function dateIn(ev, ts) {
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: ev?.timezone || "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(ts)); }
  catch { return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(ts)); }
}
function isNumeric(v) { return typeof v === "number" || typeof v === "boolean" || /^\s*-?\d+(\.\d+)?\s*$/.test(String(v ?? "")); }
function num(v) { if (typeof v === "boolean") return v ? 1 : 0; const n = typeof v === "number" ? v : Number(String(v).trim()); return Number.isFinite(n) ? n : 0; }
function str(v) {
  if (typeof v === "boolean") return v ? "true" : "false";
  return typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000)) : String(v ?? "");
}
const truthy = (v) => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : v !== "" && v !== "0" && v.toLowerCase?.() !== "false");
/** the closest name in a list (for "did you mean"), or null */
function closest(word, list) {
  let best = null, bestD = word.length <= 3 ? 2 : 3; // short names need a closer match
  if (word.length <= 1) return null;
  for (const w of list) {
    const d = editDistance(word, w);
    if (d < bestD) { bestD = d; best = w; }
  }
  return best;
}
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

class Stop {}
const NOT_STAFF = "only admins or the owner can use this command";

/**
 * Run the handlers that match an event.
 * event: { type: "message" | "command" | "join", text, command, args[], channelName, user {...}, server {...} }
 * store: { key: value } saved values for this bot (changed in place)
 * Returns { actions: [...], error }
 */
export function run(handlers, event, store) {
  const actions = [];
  let steps = 0;
  const tick = (line) => { if (++steps > LIMITS.steps) throw new ScriptError("the script ran too long (check for big repeat loops)", line); };
  const act = (a, line) => {
    if (actions.filter((x) => x.type !== "save").length >= LIMITS.actions) throw new ScriptError(`a bot can do at most ${LIMITS.actions} things per message`, line);
    actions.push(a);
  };
  const text = event.text || "";
  const lowerText = text.toLowerCase();
  let error = null;
  for (const h of handlers) {
    if (h.event !== event.type) continue;
    if (h.channel && h.channel !== event.channelName) continue;
    if (h.event === "command" && h.command !== event.command) continue;
    if (h.event === "button" && h.button !== String(event.button || "").trim().toLowerCase()) continue;
    if ((h.event === "reaction" || h.event === "unreaction") && h.emoji !== event.emoji) continue;
    if (h.event === "every" && handlers.indexOf(h) !== event.index) continue;
    const vars = new Map();
    const lookup = (name, line) => {
      tick(line);
      const lower = name.toLowerCase();
      if (vars.has(lower)) return vars.get(lower);
      if (lower.startsWith("saved.")) return store[lower.slice(6)] ?? 0;
      const builtin = builtins(event, lower);
      if (builtin !== undefined) return builtin;
      return "";
    };
    const evalE = (e) => {
      tick(e.line);
      switch (e.k) {
        case "num": return e.v;
        case "bool": return e.v;
        case "str": return e.parts ? e.parts.map((x) => (typeof x === "string" ? x : x.k === "var" ? str(lookup(x.name, x.line)) : str(evalE(x)))).join("").slice(0, LIMITS.text) : e.v;
        case "var": return lookup(e.name, e.line);
        case "not": return !truthy(evalE(e.v));
        case "neg": return -num(evalE(e.v));
        case "and": return truthy(evalE(e.l)) && truthy(evalE(e.r));
        case "or": return truthy(evalE(e.l)) || truthy(evalE(e.r));
        case "call": return FUNCTIONS[e.name](event, ...e.args.map(evalE));
        case "bin": {
          const l = evalE(e.l), r = evalE(e.r);
          // numbers add up (even when they came from a message, like arg1); anything else joins as text
          if (e.op === "+") return isNumeric(l) && isNumeric(r) && str(l).trim() !== "" && str(r).trim() !== "" ? num(l) + num(r) : (str(l) + str(r)).slice(0, LIMITS.text);
          const a = num(l), b = num(r);
          if (e.op === "-") return a - b;
          if (e.op === "*") return a * b;
          if (e.op === "/") return b === 0 ? 0 : a / b;
          return b === 0 ? 0 : a % b;
        }
        case "cmp": {
          const l = evalE(e.l), r = evalE(e.r);
          if (e.op === "contains") return str(l).toLowerCase().includes(str(r).toLowerCase());
          if (e.op === "starts") return str(l).toLowerCase().startsWith(str(r).toLowerCase());
          if (e.op === "ends") return str(l).toLowerCase().endsWith(str(r).toLowerCase());
          if (typeof l === "boolean" || typeof r === "boolean") { const a = truthy(l), b = truthy(r); return e.op === "!=" ? a !== b : e.op === "==" ? a === b : false; }
          const bothNum = isNumeric(l) && isNumeric(r) && str(l).trim() !== "" && str(r).trim() !== "";
          const [a, b] = bothNum ? [num(l), num(r)] : [str(l).toLowerCase().trim(), str(r).toLowerCase().trim()];
          return ({ "==": a === b, "!=": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b })[e.op];
        }
      }
      return "";
    };
    const post = (s) => {
      const out = { text: str(evalE(s.value)).slice(0, LIMITS.text) };
      if (s.card) out.card = { title: str(evalE(s.title)).slice(0, 256), color: s.color ? str(evalE(s.color)) : null };
      else if (s.color) out.card = { title: "", color: str(evalE(s.color)) };
      if (s.buttons) out.buttons = s.buttons.map((b) => str(evalE(b)).trim().slice(0, 40)).filter(Boolean);
      return out;
    };
    const exec = (list) => {
      for (const s of list) {
        tick(s.line);
        switch (s.k) {
          case "reply": act({ type: "reply", ...post(s) }, s.line); break;
          case "send": act({ type: "send", channel: s.channel, ...post(s) }, s.line); break;
          case "tell": act({ type: "tell", text: str(evalE(s.value)).slice(0, 500) }, s.line); break;
          case "react": act({ type: "react", emoji: str(evalE(s.value)).trim() }, s.line); break;
          case "delete": act({ type: "delete" }, s.line); break;
          case "role": act({ type: s.give ? "give_role" : "take_role", role: str(evalE(s.value)) }, s.line); break;
          case "timeout": {
            const minutes = Math.max(1, Math.min(10080, Math.round(num(evalE(s.value)) || 10)));
            if (!s.mention) { act({ type: "timeout", minutes }, s.line); break; }
            // timing someone else out is for the hub's owner and mods
            if (!event.user?.staff) { act({ type: "reply", text: NOT_STAFF }, s.line); throw new Stop(); }
            const who = event.mentioned;
            if (!who) { act({ type: "reply", text: "Mention who to time out, like !timeout @name 10" }, s.line); throw new Stop(); }
            if (who.staff) { act({ type: "reply", text: `${who.name} is the owner or a mod, so they can't be timed out` }, s.line); throw new Stop(); }
            act({ type: "timeout", minutes, userId: who.id }, s.line);
            break;
          }
          case "set": { const v = evalE(s.value); vars.set(s.name.toLowerCase(), typeof v === "string" && isNumeric(v) && v.trim() !== "" ? num(v) : v); break; }
          case "save": {
            const key = s.name.toLowerCase();
            const v = evalE(s.value);
            if (!(key in store) && Object.keys(store).length >= LIMITS.storeKeys) throw new ScriptError(`a bot can save up to ${LIMITS.storeKeys} values`, s.line);
            store[key] = typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : str(v).slice(0, LIMITS.storeValue);
            actions.push({ type: "save" });
            break;
          }
          case "if": if (truthy(evalE(s.cond))) exec(s.then); else if (s.otherwise) exec(s.otherwise); break;
          case "repeat": {
            const n = Math.max(0, Math.min(LIMITS.repeat, Math.floor(num(evalE(s.count)))));
            for (let i = 0; i < n; i++) { vars.set("count", i + 1); exec(s.body); }
            break;
          }
          case "stop": throw new Stop();
        }
      }
    };
    // the event's own filter (on message contains "x")
    try {
      if (h.match) {
        const want = str(evalE(h.match.value)).toLowerCase();
        const ok = h.match.how === "contains" ? lowerText.includes(want) : h.match.how === "starts" ? lowerText.startsWith(want) : lowerText.trim() === want.trim();
        if (!ok) continue;
      }
      exec(h.body);
    } catch (e) {
      if (e instanceof Stop) continue;
      error = e instanceof ScriptError ? e.message : `something went wrong: ${e.message}`;
      break;
    }
  }
  return { actions, error };
}

/** what a script can read about the event */
function builtins(ev, name) {
  const u = ev.user || {};
  switch (name) {
    case "user": case "user.name": return u.name || "";
    case "user.username": return u.username || "";
    case "user.id": return u.id || "";
    case "user.mention": return u.username ? `@${u.username}` : "";
    case "user.roles": return (u.roles || []).join(", ");
    case "user.isstaff": return u.staff ? 1 : 0;
    case "message": case "message.text": return ev.text || "";
    case "message.length": return (ev.text || "").length;
    case "channel": case "channel.name": return ev.channelName || "";
    case "server": case "server.name": case "hub": case "hub.name": return ev.server?.name || "";
    case "server.members": case "hub.members": return ev.server?.members || 0;
    // when the hub was made: "10 December 2026" (in the bot's time zone), and how many days ago
    case "hub.created": case "hub.createdat": case "server.created": case "server.createdat": return ev.server?.created ? dateIn(ev, ev.server.created) : "";
    case "hub.age": case "server.age": return ev.server?.created ? Math.max(0, Math.floor((Date.now() - ev.server.created) / 86400e3)) : 0;
    case "command": return ev.command || "";
    case "button": return ev.button || "";
    // the first person @mentioned in the message
    case "mention": case "mention.name": return ev.mentioned?.name || "";
    case "mention.username": return ev.mentioned?.username || "";
    case "mention.mention": return ev.mentioned ? `@${ev.mentioned.username}` : "";
    case "mention.id": return ev.mentioned?.id || "";
    case "emoji": return ev.emoji || "";
    case "args": return (ev.args || []).join(" ");
    case "args.count": return (ev.args || []).length;
  }
  const m = name.match(/^arg([1-9])$/);
  if (m) return (ev.args || [])[Number(m[1]) - 1] || "";
  if (name.startsWith("user.has.")) return (u.roles || []).some((r) => r.toLowerCase() === name.slice(9)) ? 1 : 0;
  return undefined;
}

/** a quick check used when saving: the parse tree (plus friendly warnings), or { error, line } */
export function check(src) {
  try {
    const handlers = parse(src);
    return { handlers, warnings: warningsFor(handlers) };
  } catch (e) {
    return { error: e.message, line: e.line || null };
  }
}

const KNOWN = new Set(["user", "user.name", "user.username", "user.id", "user.mention", "user.roles", "user.isstaff", "message", "message.text", "message.length",
  "channel", "channel.name", "server", "server.name", "server.members", "hub", "hub.name", "hub.members",
  "hub.created", "hub.createdat", "hub.age", "mention", "mention.name", "mention.username", "mention.mention", "mention.id", "server.created", "server.createdat", "server.age", "command", "button", "emoji", "args", "args.count", "count"]);
/** names a script reads but never sets (probably a typo): [{ line, text }] */
export function warningsFor(handlers) {
  const out = [];
  const seen = new Set();
  for (const h of handlers) {
    const set = new Set();
    const walkE = (e) => {
      if (!e || typeof e !== "object") return;
      if (e.k === "var") {
        const n = e.name.toLowerCase();
        if (!set.has(n) && !KNOWN.has(n) && !/^arg[1-9]$/.test(n) && !n.startsWith("user.has.") && !n.startsWith("saved.") && !seen.has(n)) {
          seen.add(n);
          const pool = [...KNOWN, ...set];
          const near = closest(n, pool) || (n.length > 3 ? pool.find((k) => k.includes(".") && editDistance(n, k.split(".").pop()) <= 2) : null) || null;
          out.push({ line: e.line || h.line, text: `"${e.name}" isn't set anywhere, so it'll be empty${near ? `: did you mean ${near}?` : ` (set it first, or use saved.${n} for a remembered value)`}` });
        }
      }
      for (const v of [e.l, e.r, e.v, ...(e.args || []), ...(e.parts || [])]) walkE(v);
    };
    const walkS = (list) => {
      for (const st of list || []) {
        if (st.k === "set" || st.k === "save") { walkE(st.value); set.add(st.name.toLowerCase()); continue; }
        if (st.k === "repeat") { walkE(st.count); set.add("count"); walkS(st.body); continue; }
        for (const v of [st.value, st.title, st.color, st.cond, ...(st.buttons || [])]) walkE(v);
        walkS(st.then);
        walkS(st.otherwise);
      }
    };
    if (h.match) walkE(h.match.value);
    walkS(h.body);
  }
  return out.slice(0, 5);
}
