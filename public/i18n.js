/* TMC Chatz languages.
 * The app is written in English. This swaps the app's own words (buttons, menus, settings,
 * screens) for the chosen language as they appear on the page. People's own content (messages,
 * names, hub and channel topics, songs, posts) is never touched.
 * Each language is one file in /i18n/<code>.json: { words: {English: translated}, patterns: {"Online — {x}": "..."} }.
 * The chosen language's file is kept in localStorage, so the page starts in it straight away (and offline). */
(function () {
  "use strict";
  const LANGS = [
    ["en", "English"], ["zh", "中文（简体）"], ["hi", "हिन्दी"], ["es", "Español"], ["fr", "Français"],
    ["ar", "العربية"], ["bn", "বাংলা"], ["pt", "Português"], ["ru", "Русский"], ["ur", "اردو"],
    ["id", "Bahasa Indonesia"], ["de", "Deutsch"], ["ja", "日本語"], ["pcm", "Naijá (Pidgin)"],
  ];
  const RTL = new Set(["ar", "ur"]);
  const LOCALE = { zh: "zh-CN", pcm: "en-NG" };
  const known = (c) => LANGS.some((l) => l[0] === c);

  function chosen() {
    let saved = null;
    try { saved = localStorage.getItem("tmc-lang"); } catch {}
    if (saved && known(saved)) return saved;
    for (const n of navigator.languages || [navigator.language]) {
      const base = String(n || "").toLowerCase().split("-")[0];
      if (known(base)) return base;
    }
    return "en";
  }

  const lang = chosen();
  const html = document.documentElement;
  html.lang = lang;
  if (RTL.has(lang)) html.dir = "rtl";
  // dates and times follow the language too (English keeps the device's own format)
  window.TMC_LOCALE = lang === "en" ? undefined : LOCALE[lang] || lang;

  let words = Object.create(null);
  let patterns = [];
  const made = new Set(); // our own output, so it's never translated twice

  function load(dict) {
    words = Object.create(null);
    for (const k in dict.words || {}) words[k] = dict.words[k];
    patterns = Object.entries(dict.patterns || {}).map(([from, to]) => {
      const re = new RegExp("^" + from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("\\{x\\}", "(.+)") + "$");
      return [re, to];
    });
    made.clear();
    for (const k in words) made.add(words[k]);
  }

  const cacheKey = "tmc-lang-dict:" + lang;
  if (lang !== "en") {
    try { const c = localStorage.getItem(cacheKey); if (c) load(JSON.parse(c)); } catch {}
  }

  // leading emoji/symbols and trailing emoji/ellipsis are kept around the translated words
  const CORE = /^([^\p{L}\p{N}#@(¿¡]*)([\s\S]*?)([^\p{L}\p{N}.?!)]*)$/u;
  function look(t) {
    if (t in words) return words[t];
    for (const [re, to] of patterns) { const m = re.exec(t); if (m) return to.replace("{x}", m[1]); }
    return null;
  }
  function tr(s) {
    const t = s.trim();
    if (!t || made.has(t) || t.length > 200) return null;
    let r = look(t);
    if (r == null) {
      const m = CORE.exec(t);
      if (!m || !m[2] || m[2] === t) return null;
      const c = look(m[2]);
      if (c == null) return null;
      r = m[1] + c + m[3];
    }
    made.add(r);
    return s.replace(t, r);
  }

  // where people's own words live: never translated
  const PEOPLE = [
    ".msg-content", ".msg-text", ".msg-author", ".reply-snippet", ".embed-text", ".username", ".member-name",
    ".friend-name", ".dm-name", ".role-name", ".cat-name", ".sh-name", ".bio", ".styled-name",
    ".tn-title", ".tn-row-text", ".tn-sub", ".result-text", ".result-body", ".fv-title", ".fv-snippet",
    ".hub-name", ".server-name", "[data-no-i18n]",
  ].join(",");
  // text inside these is never touched either (but a typing box's hint text is)
  const SKIP = PEOPLE + ",textarea,[contenteditable],code,pre,script,style";
  const ATTRS = ["placeholder", "title", "aria-label"];

  function doText(n) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const r = tr(n.nodeValue);
    if (r != null && r !== n.nodeValue) n.nodeValue = r;
  }
  function doAttrs(el) {
    if (el.closest(PEOPLE)) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const r = tr(v);
      if (r != null && r !== v) el.setAttribute(a, r);
    }
  }
  const filter = {
    acceptNode(n) {
      if (n.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
      if (n.matches(PEOPLE)) return NodeFilter.FILTER_REJECT;
      if (n.matches(SKIP)) { doAttrs(n); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_ACCEPT;
    },
  };
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || root.closest(PEOPLE)) return;
    doAttrs(root);
    if (root.matches(SKIP) || root.closest(SKIP)) return;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, filter);
    let n;
    while ((n = tw.nextNode())) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }

  let observer = null;
  function start() {
    if (lang === "en" || observer || !document.body) return;
    walk(document.body);
    observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "childList") m.addedNodes.forEach(walk);
        else if (m.type === "characterData") doText(m.target);
        else if (m.type === "attributes") doAttrs(m.target);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // keep the saved copy fresh (and fetch it the first time)
  function refresh() {
    if (lang === "en") return Promise.resolve();
    return fetch("/i18n/" + lang + ".json", { cache: "no-cache" }).then((r) => r.ok ? r.text() : null).then((txt) => {
      if (!txt) return;
      let old = null;
      try { old = localStorage.getItem(cacheKey); } catch {}
      if (txt === old) return;
      try { localStorage.setItem(cacheKey, txt); } catch {}
      load(JSON.parse(txt));
      if (document.body) walk(document.body);
      start();
    }).catch(() => {});
  }

  /** change language: fetch the file first, then reload so every screen starts in it */
  function setLang(code) {
    if (!known(code)) return Promise.resolve();
    try { localStorage.setItem("tmc-lang", code); } catch {}
    const go = () => location.reload();
    if (code === "en") { go(); return Promise.resolve(); }
    return fetch("/i18n/" + code + ".json").then((r) => r.ok ? r.text() : Promise.reject())
      .then((txt) => { try { localStorage.setItem("tmc-lang-dict:" + code, txt); } catch {} go(); })
      .catch(() => { go(); });
  }

  /** a <select> for picking the language (each one written in itself) */
  function picker(cls) {
    const s = document.createElement("select");
    s.className = cls || "input lang-pick";
    s.setAttribute("data-no-i18n", "");
    s.setAttribute("aria-label", "Language");
    for (const [code, name] of LANGS) {
      const o = document.createElement("option");
      o.value = code; o.textContent = name; if (code === lang) o.selected = true;
      s.appendChild(o);
    }
    s.addEventListener("change", () => { s.disabled = true; setLang(s.value); });
    return s;
  }

  window.TMCLang = { lang, langs: LANGS, rtl: RTL.has(lang), set: setLang, picker, t: (s) => tr(String(s)) ?? String(s) };

  /** the picker under the sign-in card, so you can switch before logging in */
  function authPicker() {
    const card = document.querySelector("#auth .auth-card");
    if (!card || card.querySelector(".auth-lang")) return;
    const row = document.createElement("label");
    row.className = "auth-lang";
    row.setAttribute("data-no-i18n", "");
    const globe = document.createElement("span");
    globe.textContent = "🌐";
    globe.setAttribute("aria-hidden", "true");
    row.append(globe, picker("auth-lang-pick"));
    card.appendChild(row);
  }
  const ready = () => { authPicker(); start(); };
  if (document.body && document.readyState !== "loading") ready(); else document.addEventListener("DOMContentLoaded", ready);
  if (document.readyState === "complete") refresh(); else window.addEventListener("load", refresh);
})();
