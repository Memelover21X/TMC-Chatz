// TMC Chatz for Windows: a window around the TMC Chatz website, plus the
// things a website can't do on its own: a tray icon so it keeps running
// (and notifying) when you close the window, Windows notifications, a red
// dot on the taskbar for unread messages, start with Windows, screen share,
// and updating itself from GitHub Releases.
const {
  app, BrowserWindow, Tray, Menu, Notification, shell, ipcMain, session,
  desktopCapturer, dialog, nativeImage, nativeTheme, net, globalShortcut, powerMonitor,
} = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn, execFile } = require("child_process");
const config = require("./config.json");

const CHAT_URL = (process.env.TMC_CHAT_URL || config.chatUrl).replace(/\/?$/, "/");
const CHAT_ORIGIN = new URL(CHAT_URL).origin;
const UPDATE_REPO = config.updateRepo;
const asset = (name) => path.join(__dirname, "assets", name);
// Windows notifications can't read a file inside the app's archive (app.asar): hand them the image itself
let noteIconImg = null;
const noteIcon = () => (noteIconImg ??= nativeImage.createFromPath(asset("icon.png")));

// Windows shows notifications under this ID; it matches the installer's appId
app.setAppUserModelId("uk.co.tmclauncher.chatz");

// one copy at a time: opening it again just shows the window
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Settings saved between runs
// ---------------------------------------------------------------------------
const settingsFile = path.join(app.getPath("userData"), "settings.json");
let settings = { gameDetection: false, notify: true, bounds: null, maximized: false, trayTipShown: false, skippedVersion: null };
try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile, "utf8")) }; } catch {}
let saveTimer;
const saveSettings = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2)); } catch {} }, 300);
};

let win = null;
let tray = null;
let quitting = false;
let unread = 0;

const fromChat = (url) => { try { return new URL(url).origin === CHAT_ORIGIN; } catch { return false; } };
const isSpotify = (url) => { try { const u = new URL(url); return u.protocol === "https:" && (u.hostname === "spotify.com" || u.hostname.endsWith(".spotify.com")); } catch { return false; } };
// Tunes: what's playing (for the tray menu)
let music = { playing: false, title: "" };
const isWebLink = (url) => /^https?:\/\//i.test(url) || /^mailto:/i.test(url);

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  const b = settings.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 800, x: b.x, y: b.y,
    minWidth: 400, minHeight: 500,
    title: "TMC Chatz",
    icon: asset("icon.png"),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0e0b1f" : "#efeaf9",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      // background throttling stays on: it's what tells the page it's hidden in the
      // tray (so messages stay unread and notify). The connection keeps running.
    },
  });
  win.setMenu(null);
  if (settings.maximized) win.maximize();
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} TMCChatzDesktop/${app.getVersion()}`);
  // the loading screen first (it's in the app, so it shows at once), then the chat behind it.
  // The website shows the same screen from its first frame, so the switch is seamless.
  win.loadFile(path.join(__dirname, "splash.html"));
  win.webContents.once("did-finish-load", () => win && win.loadURL(CHAT_URL));

  win.once("ready-to-show", () => {
    if (!process.argv.includes("--hidden")) win.show();
  });

  // remember the window's size and place
  const remember = () => {
    if (!win || win.isMinimized()) return;
    settings.maximized = win.isMaximized();
    if (!settings.maximized) settings.bounds = win.getBounds();
    saveSettings();
  };
  win.on("resize", remember);
  win.on("move", remember);

  // closing the window keeps TMC Chatz running in the tray (like Discord)
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!settings.trayTipShown && Notification.isSupported()) {
      settings.trayTipShown = true;
      saveSettings();
      new Notification({
        title: "TMC Chatz is still running",
        body: "It's in the system tray, so you'll still get messages. Right-click the tray icon to quit.",
        icon: noteIcon(),
        silent: true,
      }).show();
    }
  });
  win.on("focus", () => win.flashFrame(false));
  // tell the page whether you're looking at it (hidden in the tray, minimised or in the background = not)
  const looking = () => win.webContents.send("tmc:looking", win.isVisible() && !win.isMinimized() && win.isFocused());
  for (const ev of ["show", "hide", "focus", "blur", "minimize", "restore"]) win.on(ev, looking);
  win.webContents.on("did-finish-load", looking);

  // links to other websites open in your normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (fromChat(url)) return;
    // connecting Spotify in Tunes: its sign-in pages open in the window, then come back to the chat
    if (isSpotify(url)) return;
    e.preventDefault();
    if (isWebLink(url)) shell.openExternal(url);
  });

  // offline: show a friendly page and try again as soon as the PC is back online
  // (2.1.0: once TMC Chatz has opened here before, the site keeps a copy of itself and your chats,
  //  so this page only shows the very first time, or if that copy was cleared)
  let retryTimer;
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */) return;
    if (url && url.startsWith("file:")) return;
    win.loadFile(path.join(__dirname, "offline.html"));
    clearTimeout(retryTimer);
    const tryAgain = () => {
      if (!win) return;
      if (net.isOnline()) win.loadURL(CHAT_URL);
      else retryTimer = setTimeout(tryAgain, 3000);
    };
    retryTimer = setTimeout(tryAgain, 3000);
  });
  win.webContents.on("did-navigate", (_e, url) => { if (fromChat(url)) clearTimeout(retryTimer); });
  // "Try Again" on the offline page
  win.webContents.on("did-navigate-in-page", (_e, url) => {
    if (url.startsWith("file:") && url.endsWith("#retry")) { clearTimeout(retryTimer); win.loadURL(CHAT_URL); }
  });

  win.webContents.on("before-input-event", (_e, input) => {
    // Ctrl+R / F5 reload, Ctrl+Shift+I opens developer tools (handy for bug reports)
    if (input.type !== "keyDown") return;
    if ((input.control && input.key.toLowerCase() === "r") || input.key === "F5") win.webContents.reload();
    if (input.control && input.shift && input.key.toLowerCase() === "i") win.webContents.toggleDevTools();
  });
}

// ---------------------------------------------------------------------------
// Camera, microphone, notifications and screen sharing
// ---------------------------------------------------------------------------
const ALLOWED_PERMISSIONS = new Set(["media", "notifications", "clipboard-sanitized-write", "fullscreen", "display-capture", "speaker-selection"]);

function setUpPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && fromChat(details.requestingUrl || wc.getURL()));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin) => ALLOWED_PERMISSIONS.has(permission) && fromChat(origin));

  // "Share your screen": let the person pick a screen or window
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      if (!fromChat(request.securityOrigin || request.frame?.url || "")) return callback({});
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 0, height: 0 } });
      const choices = sources.filter((s) => s.name && s.name !== "TMC Chatz").slice(0, 10);
      if (!choices.length) return callback({});
      const label = (s, i) => (s.id.startsWith("screen") ? (sources.filter((x) => x.id.startsWith("screen")).length > 1 ? `Screen ${i + 1}` : "Entire screen") : s.name.slice(0, 40));
      const { response } = await dialog.showMessageBox(win, {
        type: "question",
        title: "Share your screen",
        message: "What do you want to share?",
        buttons: [...choices.map(label), "Cancel"],
        cancelId: choices.length,
        noLink: true,
      });
      if (response >= choices.length) return callback({});
      callback({ video: choices[response] });
    } catch {
      callback({});
    }
  });
}

// ---------------------------------------------------------------------------
// The website talks to the app through preload.js
// ---------------------------------------------------------------------------
function trusted(e) {
  return fromChat(e.senderFrame?.url || "");
}

function setUpBridge() {
  ipcMain.on("tmc:version", (e) => { e.returnValue = app.getVersion(); });
  // App Lock: is the window minimised / in the tray, or just behind another window?
  ipcMain.on("tmc:window-state", (e) => { e.returnValue = win ? { visible: win.isVisible(), minimized: win.isMinimized(), focused: win.isFocused() } : null; });
  ipcMain.on("tmc:looking", (e) => { e.returnValue = !!win && win.isVisible() && !win.isMinimized() && win.isFocused(); });
  ipcMain.on("tmc:check-updates", (e) => { if (trusted(e)) checkForUpdates(true); });
  // the answer to an update offer shown in the page
  ipcMain.on("tmc:update-choice", (e, id, choice) => {
    if (!trusted(e)) return;
    const o = pendingOffers.get(String(id));
    if (!o) return;
    pendingOffers.delete(String(id));
    if (choice === "skip") { settings.skippedVersion = o.version; saveSettings(); }
    else if (choice === "update") installUpdate(o.url, o.version);
  });
  ipcMain.on("tmc:locked", (e, on) => {
    if (!trusted(e)) return;
    appLocked = !!on;
    if (!appLocked) { const todo = afterUnlock; afterUnlock = []; todo.forEach((fn) => fn()); }
  });
  // just before asking for Windows Hello: bring the window to the front (Windows only shows the prompt for the app in front)
  ipcMain.handle("tmc:focus", (e) => {
    if (!trusted(e) || !win) return false;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus(); // (not "always on top": that can hide Windows Hello's own prompt behind the app)
    return true;
  });
  ipcMain.on("tmc:music", (e, state) => {
    if (!trusted(e) || !state || typeof state !== "object") return;
    music = { playing: !!state.playing, title: String(state.title || "").slice(0, 120) };
    buildTrayMenu();
  });
  ipcMain.on("tmc:theme", (e, theme) => {
    if (!trusted(e)) return;
    // matches the Windows title bar to the app's theme
    nativeTheme.themeSource = theme === "light" ? "light" : "dark";
    win?.setBackgroundColor(theme === "light" ? "#efeaf9" : "#0e0b1f");
  });
  ipcMain.on("tmc:notify-enabled", (e, on) => {
    if (typeof on === "boolean") { if (trusted(e)) { settings.notify = on; saveSettings(); } return; }
    e.returnValue = settings.notify;
  });
  ipcMain.on("tmc:game-detection", (e, on) => {
    if (typeof on === "boolean") {
      if (!trusted(e)) return;
      settings.gameDetection = on;
      saveSettings();
      lastActivity = undefined;
      detectGame();
      return;
    }
    e.returnValue = process.platform === "win32" ? settings.gameDetection : null; // null = not available here
  });
  ipcMain.on("tmc:autostart", (e, on) => {
    if (typeof on === "boolean") { if (trusted(e)) setAutostart(on); return; }
    e.returnValue = app.getLoginItemSettings().openAtLogin;
  });
  ipcMain.on("tmc:notify", (e, n) => {
    if (!trusted(e) || !settings.notify || !Notification.isSupported() || !n || typeof n !== "object") return;
    const note = new Notification({
      title: String(n.title || "TMC Chatz").slice(0, 120),
      body: String(n.body || "").slice(0, 300),
      icon: noteIcon(),
    });
    const hash = typeof n.hash === "string" && n.hash.startsWith("#") ? n.hash.slice(0, 200) : "";
    note.on("click", () => {
      showWindow();
      if (hash) win.webContents.send("tmc:open", hash);
    });
    note.show();
    if (win && !win.isFocused()) win.flashFrame(true);
  });
  ipcMain.on("tmc:badge", (e, count) => {
    if (!trusted(e)) return;
    unread = Math.max(0, Math.min(9999, Math.floor(count) || 0));
    win?.setOverlayIcon(unread ? nativeImage.createFromPath(asset("badge.png")) : null, unread ? `${unread} unread` : "");
    tray?.setToolTip(unread ? `TMC Chatz (${unread} unread)` : "TMC Chatz");
  });
}

// ---------------------------------------------------------------------------
// "Playing …": which game is running (Windows only, only if you turn it on).
// Looks at the names of running programs; nothing else is read or sent.
// ---------------------------------------------------------------------------
const GAMES = require("./games.json");
let lastActivity;
function run(cmd, args) {
  return new Promise((resolve) => execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? "" : String(out))));
}
async function detectGame() {
  if (process.platform !== "win32" || !win) return;
  let activity = null;
  if (settings.gameDetection) {
    const list = await run("tasklist", ["/fo", "csv", "/nh"]);
    const names = new Set(list.split(/\r?\n/).map((l) => (l.match(/^"([^"]+)"/) || [])[1]?.toLowerCase()).filter(Boolean));
    const game = [...names].map((n) => GAMES[n]).find(Boolean);
    if (game) activity = { type: "playing", name: game };
    else if (names.has("spotify.exe")) {
      // Spotify's window title is "Artist - Song" while something plays
      const sp = await run("tasklist", ["/v", "/fo", "csv", "/nh", "/fi", "imagename eq Spotify.exe"]);
      const title = sp.split(/\r?\n/).map((l) => l.split('","').pop()?.replace(/"$/, "")).find((t) => t && / - /.test(t));
      if (title) activity = { type: "listening", name: "Spotify", details: title.slice(0, 100) };
    }
  }
  const key = JSON.stringify(activity);
  if (key === lastActivity) return;
  lastActivity = key;
  win.webContents.send("tmc:activity", activity);
}

// ---------------------------------------------------------------------------
// Tray icon and start with Windows
// ---------------------------------------------------------------------------
function setAutostart(on) {
  app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] });
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  const musicCmd = (cmd) => win?.webContents.send("tmc:music-command", cmd);
  tray.setToolTip(music.title ? `TMC Chatz · ${music.playing ? "Playing" : "Paused"}: ${music.title}` : "TMC Chatz");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open TMC Chatz", click: showWindow },
    { type: "separator" },
    ...(music.title ? [
      { label: `🎵 ${music.title.length > 40 ? music.title.slice(0, 39) + "…" : music.title}`, enabled: false },
      { label: music.playing ? "Pause" : "Play", click: () => musicCmd("toggle") },
      { label: "Next Track", click: () => musicCmd("next") },
      { label: "Stop", click: () => musicCmd("stop") },
      { type: "separator" },
    ] : []),
    { label: "Notifications", type: "checkbox", checked: settings.notify, click: (i) => { settings.notify = i.checked; saveSettings(); } },
    { label: "Start with Windows", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => setAutostart(i.checked) },
    { label: "Check for Updates", click: () => checkForUpdates(true) },
    { type: "separator" },
    { label: `Version ${app.getVersion()}`, enabled: false },
    { label: "Quit TMC Chatz", click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(asset("tray.png")));
  tray.setToolTip("TMC Chatz");
  tray.on("click", showWindow);
  buildTrayMenu();
}

// ---------------------------------------------------------------------------
// Updates: the newest GitHub Release tagged "windows-v<version>"
// ---------------------------------------------------------------------------
const newer = (a, b) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
let checking = false;
const pendingOffers = new Map(); // offers shown in the page, waiting for an answer
/** a short message: a notice in the page, or a Windows box if the page can't show it */
async function tellPage(text, type = "info") {
  const ok = await win?.webContents.executeJavaScript(`window.tmcToast ? window.tmcToast(${JSON.stringify(text)}) : false`).catch(() => false);
  if (!ok) dialog.showMessageBox(win, { type, title: "TMC Chatz", message: text });
}
// App Lock: while the page is locked, update pop-ups wait (so the lock is always the first thing you see)
let appLocked = null; // null = the page hasn't said yet
let afterUnlock = [];
const whenUnlocked = (fn) => (appLocked ? afterUnlock.push(fn) : fn());

async function checkForUpdates(manual = false) {
  if (appLocked && !manual) return whenUnlocked(() => checkForUpdates(manual));
  if (checking) return;
  checking = true;
  try {
    const res = await net.fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=30`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "TMCChatz-Windows" },
    });
    if (!res.ok) throw new Error(`GitHub said ${res.status}`);
    const releases = await res.json();
    const release = releases.find((r) => !r.draft && !r.prerelease && /^windows-v\d+\.\d+\.\d+$/.test(r.tag_name));
    const installer = release?.assets?.find((a) => a.name.toLowerCase().endsWith(".exe"));
    const version = release ? release.tag_name.replace("windows-v", "") : null;
    if (!release || !installer || !newer(version, app.getVersion())) {
      if (manual) await tellPage(`You're on the latest version (${app.getVersion()}) ✅`, "info");
      return;
    }
    if (!manual && settings.skippedVersion === version) return;
    // shown inside TMC Chatz (its own pop-up); the plain Windows box only if the page can't
    const offer = { id: `w${version}`, version, title: release.name || `TMC Chatz ${version}`, current: app.getVersion(), notes: (release.body || "").slice(0, 1500), platform: "windows" };
    pendingOffers.set(offer.id, { url: installer.browser_download_url, version });
    const shown = await win?.webContents.executeJavaScript(`window.tmcUpdateOffer ? window.tmcUpdateOffer(${JSON.stringify(offer)}) : false`).catch(() => false);
    if (shown) return;
    pendingOffers.delete(offer.id);
    const { response } = await dialog.showMessageBox(win, {
      type: "info",
      title: "Update available",
      message: `${release.name || `TMC Chatz ${version}`} is ready`,
      detail: `You have ${app.getVersion()}. The update downloads, installs and reopens TMC Chatz by itself.${release.body ? `\n\n${release.body.slice(0, 400)}` : ""}`,
      buttons: ["Update", "Later", "Skip this version"],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 2) { settings.skippedVersion = version; saveSettings(); return; }
    if (response !== 0) return;
    await installUpdate(installer.browser_download_url, version);
  } catch (err) {
    if (manual) await tellPage(`Couldn't check for updates: ${String(err.message || err)}`, "warning");
  } finally {
    checking = false;
  }
}

async function installUpdate(url, version) {
  const file = path.join(os.tmpdir(), `TMC-Chatz-Setup-${version}.exe`);
  win?.setProgressBar(2); // indeterminate
  // the loading screen, with the download's progress
  if (win) {
    await win.loadFile(path.join(__dirname, "splash.html"), { query: { mode: "update", v: version } }).catch(() => {});
    win.show();
  }
  try {
    const res = await net.fetch(url, { headers: { "User-Agent": "TMCChatz-Windows" } });
    if (!res.ok) throw new Error(`download failed (${res.status})`);
    const total = Number(res.headers.get("content-length")) || 0;
    const parts = [];
    let got = 0, shown = -1;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(Buffer.from(value));
      got += value.length;
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (total && pct !== shown) {
        shown = pct;
        win?.setProgressBar(got / total);
        win?.webContents.executeJavaScript(`window.setProgress && setProgress(${pct})`).catch(() => {});
      }
    }
    fs.writeFileSync(file, Buffer.concat(parts));
  } catch (err) {
    win?.setProgressBar(-1);
    win?.loadURL(CHAT_URL); // back to the chat
    dialog.showMessageBox(win, { type: "warning", title: "TMC Chatz", message: "The update didn't download", detail: String(err.message || err) });
    return;
  }
  win?.setProgressBar(-1);
  win?.webContents.executeJavaScript(`window.setProgress && setProgress(100); document.getElementById("t").textContent = "Installing the update…"; document.getElementById("s").textContent = "TMC Chatz closes for a few seconds, then reopens by itself.";`).catch(() => {});
  try {
    new Notification({ title: "Updating TMC Chatz", body: `Installing version ${version}. It reopens by itself in a few seconds.`, icon: noteIcon(), silent: true }).show();
  } catch { /* notifications off: fine */ }
  // a quiet install (/S: no "Setup" window), then the installer opens the new version (--force-run)
  setTimeout(() => {
    spawn(file, ["/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
    quitting = true;
    app.quit();
  }, 1200);
}

// ---------------------------------------------------------------------------
app.on("second-instance", showWindow);
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {}); // stay in the tray

app.whenReady().then(() => {
  setUpPermissions();
  setUpBridge();
  // start the connection to the chat while the loading screen is still showing (faster start)
  try { session.defaultSession.preconnect({ url: CHAT_URL, numSockets: 2 }); } catch { /* older Electron: fine without */ }
  createWindow();
  // waking from sleep: the chat's connection is probably stale, so reconnect straight away
  powerMonitor.on("resume", () => win?.webContents.executeJavaScript("window.tmcNetwork && window.tmcNetwork(true)").catch(() => {}));
  powerMonitor.on("unlock-screen", () => win?.webContents.executeJavaScript("window.tmcNetwork && window.tmcNetwork(true)").catch(() => {}));
  createTray();
  // mute / unmute yourself in a call from anywhere (even while gaming)
  globalShortcut.register("CommandOrControl+Shift+M", () => win?.webContents.send("tmc:toggle-mute"));
  const firstCheck = Date.now();
  const startCheck = () => (appLocked === null && Date.now() - firstCheck < 30000 ? setTimeout(startCheck, 1000) : checkForUpdates(false));
  setTimeout(startCheck, 8000);
  setInterval(() => checkForUpdates(false), 6 * 60 * 60 * 1000);
  setInterval(detectGame, 20_000);
  win.webContents.on("did-finish-load", () => { lastActivity = undefined; setTimeout(detectGame, 3000); });
});
