// Light "Morning Sky" / dark "Crimson & Gold" theme. The inline <head> script applies the
// stored or system theme before first paint; this module wires the toggle and follows
// system changes until the visitor makes an explicit choice.
(() => {
  const KEY = "miqat.theme";
  const root = document.documentElement;
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  const button = document.getElementById("theme-toggle");
  const colors = { light: "#89b5ce", dark: "#080305" };

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      return value === "light" || value === "dark" ? value : null;
    } catch {
      return null;
    }
  }
  function apply(theme, persist) {
    root.dataset.theme = theme;
    if (persist) try { localStorage.setItem(KEY, theme); } catch {}
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = colors[theme];
    const next = theme === "dark" ? "light" : "dark";
    button?.setAttribute("aria-label", `Switch to ${next} theme`);
    button?.setAttribute("title", `Switch to ${next} theme`);
    window.dispatchEvent(new CustomEvent("miqat:theme", { detail: theme }));
  }
  apply(root.dataset.theme === "dark" ? "dark" : "light", false);
  button?.addEventListener("click", () => {
    root.classList.add("theme-switching");
    apply(root.dataset.theme === "dark" ? "light" : "dark", true);
    setTimeout(() => root.classList.remove("theme-switching"), 400);
  });
  media?.addEventListener?.("change", (event) => {
    if (!stored()) apply(event.matches ? "dark" : "light", false);
  });
  window.MiqatTheme = { get: () => root.dataset.theme, isDark: () => root.dataset.theme === "dark" };
})();
