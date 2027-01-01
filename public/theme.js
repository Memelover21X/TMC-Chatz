/* TMC Chatz: apply the saved theme and chat text size before the page paints */
(() => {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: light)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const SIZES = { small: "13px", normal: "15px", large: "17px", huge: "19px" };
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  // TMC Chatz Lite (the Android app): lighter by default (no glass, less motion, data saver)
  const lite = (() => { try { return !!window.TMCApp?.lite?.(); } catch { return false; } })() || /TMCChatzLite\//.test(navigator.userAgent);
  window.TMCTheme = {
    SIZES,
    lite,
    get theme() { return get("tmc-theme", "dark"); },
    get size() { return get("tmc-font", "normal"); },
    get glass() { return get("tmc-glass", lite ? "off" : "on"); },
    // data saver: pictures, GIFs and stickers load when you tap them
    get dataSaver() { return get("tmc-datasaver", lite ? "on" : "off"); },
    // accessibility: high contrast, less motion ("system" follows the device), easy-read font, bigger buttons, underlined links
    get contrast() { return get("tmc-a11y-contrast", "off"); },
    get motion() { return get("tmc-a11y-motion", lite ? "reduce" : "system"); },
    get easyFont() { return get("tmc-a11y-font", "off"); },
    get bigTargets() { return get("tmc-a11y-big", "off"); },
    get links() { return get("tmc-a11y-links", "off"); },
    apply() {
      const pref = this.theme;
      const theme = pref === "system" ? (media.matches ? "light" : "dark") : pref;
      root.dataset.theme = theme;
      root.style.setProperty("--chat-font", SIZES[this.size] || SIZES.normal);
      const contrast = this.contrast === "on";
      root.dataset.glass = this.glass === "off" || contrast ? "off" : "on";
      root.dataset.contrast = contrast ? "high" : "normal";
      root.dataset.motion = this.motion === "reduce" || (this.motion === "system" && motion.matches) ? "reduce" : "full";
      root.dataset.easyfont = this.easyFont === "on" ? "on" : "off";
      root.dataset.bigtargets = this.bigTargets === "on" ? "on" : "off";
      root.dataset.links = this.links === "on" ? "underline" : "normal";
      root.dataset.lite = lite ? "on" : "off";
      root.dataset.datasaver = this.dataSaver === "on" ? "on" : "off";
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = theme === "light" ? "#efeaf9" : "#0e0b1f";
      try { window.TMCApp?.setTheme?.(theme); } catch {}
    },
    set(key, value) {
      const KEYS = { theme: "tmc-theme", glass: "tmc-glass", font: "tmc-font", dataSaver: "tmc-datasaver", contrast: "tmc-a11y-contrast", motion: "tmc-a11y-motion", easyFont: "tmc-a11y-font", bigTargets: "tmc-a11y-big", links: "tmc-a11y-links" };
      try { localStorage.setItem(KEYS[key] || "tmc-font", value); } catch {}
      this.apply();
    },
  };
  media.addEventListener?.("change", () => window.TMCTheme.theme === "system" && window.TMCTheme.apply());
  motion.addEventListener?.("change", () => window.TMCTheme.apply());
  window.TMCTheme.apply();
})();
