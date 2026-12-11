// The bridge between the TMC Chatz website and the Windows app.
// It's the same shape as the Android app's bridge (window.TMCApp), so the
// website's "App Version" / "Check for Updates" in Settings work here too.
const { contextBridge, ipcRenderer } = require("electron");

let looking = null;
ipcRenderer.on("tmc:looking", (_e, on) => {
  looking = !!on;
  if (looking) window.dispatchEvent(new Event("tmc-looking")); // the page clears its "while you were away" count
});

contextBridge.exposeInMainWorld("TMCApp", {
  /** is the window open and in front? (false when it's in the tray, minimised or behind other windows) */
  isLooking: () => (looking === null ? ipcRenderer.sendSync("tmc:looking") : looking),
  platform: "windows",
  version: () => ipcRenderer.sendSync("tmc:version"),
  checkForUpdates: () => ipcRenderer.send("tmc:check-updates"),
  setTheme: (theme) => ipcRenderer.send("tmc:theme", String(theme)),
  /** a Windows notification; clicking it opens the app at `hash` (e.g. "#dm:abc") */
  notify: (title, body, hash) => ipcRenderer.send("tmc:notify", { title: String(title), body: String(body || ""), hash: String(hash || "") }),
  /** unread count: a red dot on the taskbar icon */
  setBadge: (count) => ipcRenderer.send("tmc:badge", Number(count) || 0),
  notificationsEnabled: () => ipcRenderer.sendSync("tmc:notify-enabled"),
  setNotificationsEnabled: (on) => ipcRenderer.send("tmc:notify-enabled", !!on),
  startsWithWindows: () => ipcRenderer.sendSync("tmc:autostart"),
  /** true / false, or null when this computer can't (not Windows) */
  gameDetection: () => ipcRenderer.sendSync("tmc:game-detection"),
  setGameDetection: (on) => ipcRenderer.send("tmc:game-detection", !!on),
  setStartsWithWindows: (on) => ipcRenderer.send("tmc:autostart", !!on),
  /** App Lock: tell the app when the lock screen is up (update pop-ups wait for it) */
  setLocked: (on) => ipcRenderer.send("tmc:locked", !!on),
  /** bring the window to the front before Windows Hello */
  focusWindow: () => ipcRenderer.invoke("tmc:focus"),
  /** {visible, minimized, focused} for App Lock */
  windowState: () => ipcRenderer.sendSync("tmc:window-state"),
  /** Tunes: what's playing, for the tray menu (Play / Pause, Next, Stop) */
  musicState: (playing, title) => ipcRenderer.send("tmc:music", { playing: !!playing, title: String(title || "") }),
  /** the answer to an update offer the app asked the page to show: "update" | "later" | "skip" */
  updateChoice: (id, choice) => ipcRenderer.send("tmc:update-choice", String(id), String(choice)),
});

// the game you're playing changed (game detection)
ipcRenderer.on("tmc:activity", (_e, activity) => window.dispatchEvent(new CustomEvent("tmc-activity", { detail: JSON.stringify(activity) })));

// Tunes controls from the tray menu
ipcRenderer.on("tmc:music-command", (_e, cmd) => window.dispatchEvent(new CustomEvent("tmc-music", { detail: String(cmd) })));

// the global mute shortcut (Ctrl+Shift+M)
ipcRenderer.on("tmc:toggle-mute", () => window.dispatchEvent(new Event("tmc-toggle-mute")));

// a notification was clicked: go to that chat
ipcRenderer.on("tmc:open", (_e, hash) => {
  if (typeof hash === "string" && hash.startsWith("#")) location.hash = hash;
});
