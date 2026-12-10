/* TMC Chatz: apply the saved theme and chat text size before the page paints */
(() => {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: light)");
  const SIZES = { small: "13px", normal: "15px", large: "17px", huge: "19px" };
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  window.TMCTheme = {
    SIZES,
    get theme() { return get("tmc-theme", "dark"); },
    get size() { return get("tmc-font", "normal"); },
    get glass() { return get("tmc-glass", "on"); },
    apply() {
      const pref = this.theme;
      const theme = pref === "system" ? (media.matches ? "light" : "dark") : pref;
      root.dataset.theme = theme;
      root.style.setProperty("--chat-font", SIZES[this.size] || SIZES.normal);
      root.dataset.glass = this.glass === "off" ? "off" : "on";
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = theme === "light" ? "#efeaf9" : "#0e0b1f";
      try { window.TMCApp?.setTheme?.(theme); } catch {}
    },
    set(key, value) {
      try { localStorage.setItem(key === "theme" ? "tmc-theme" : key === "glass" ? "tmc-glass" : "tmc-font", value); } catch {}
      this.apply();
    },
  };
  media.addEventListener?.("change", () => window.TMCTheme.theme === "system" && window.TMCTheme.apply());
  window.TMCTheme.apply();
})();
