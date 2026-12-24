"use strict";
/* Summon Bot Mini App — light/dark theme toggle.
   Follows Telegram's colour scheme by default; a manual pick is remembered in
   localStorage. Same behaviour as the Fiona / Waifu web UI. */
(function () {
  const tg = window.Telegram?.WebApp;
  const KEY = "summon-theme";
  const btn = document.getElementById("themeBtn");

  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    if (btn) {
      btn.textContent = theme === "light" ? "\u2600" : "\u263e";
      btn.setAttribute("aria-label", theme === "light" ? "Switch to dark theme" : "Switch to light theme");
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f5f2f0" : "#0c0d13");
  }

  function saved() {
    try {
      const v = localStorage.getItem(KEY);
      return v === "light" || v === "dark" ? v : null;
    } catch { return null; }
  }

  apply(saved() || (tg?.colorScheme === "light" ? "light" : "dark"));

  btn?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    apply(next);
    try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
    tg?.HapticFeedback?.selectionChanged?.();
  });

  tg?.onEvent?.("themeChanged", () => {
    if (saved()) return;
    apply(tg?.colorScheme === "light" ? "light" : "dark");
  });
})();
