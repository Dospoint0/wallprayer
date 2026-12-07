// Style gallery: one arch-framed card per aesthetic. The scene comes from
// SalahScene.renderStill (the wallpaper's own renderer); the card overlays a miniature clock
// and timeline in the aesthetic's font and colours. Clicking applies MiqatEngine.AESTHETICS
// defaults (with Undo) and brings the live preview into view.
(() => {
  const studio = window.MiqatStudio;
  const E = window.MiqatEngine;
  const G = window.MiqatGeometry;
  const host = document.getElementById("gallery");
  if (!studio || !host || !G) return;
  const AESTHETICS = E.AESTHETICS ?? {};
  const names = (E.AESTHETIC_NAMES ?? Object.keys(AESTHETICS)).filter((name) => AESTHETICS[name]);
  if (!names.length) {
    document.querySelector('.site-nav a[href="#styles"]').hidden = true;
    host.closest("section").hidden = true;
    return;
  }
  const FONTS = { mono: '"Miqat Mono", monospace', sans: '"Miqat Sans", sans-serif', serif: '"Miqat Serif", serif' };
  const cards = new Map();
  let upcoming = [];
  function computeUpcoming() {
    const config = studio.config;
    try {
      const now = Date.now();
      const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, hour: "2-digit", minute: "2-digit", hour12: false });
      upcoming = E.calculateSchedule(config, now).prayers.filter((p) => p.time > now).slice(0, 3).map((p) => [p.name, fmt.format(p.time)]);
    } catch {
      upcoming = [];
    }
  }

  for (const name of names) {
    const info = AESTHETICS[name];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "style-card";
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = `<canvas aria-hidden="true"></canvas><span class="sc-name"></span>`;
    button.querySelector(".sc-name").textContent = info.label ?? name;
    button.addEventListener("click", () => {
      studio.applyAesthetic(name, { announce: true });
      studio.scrollToPreview();
    });
    host.append(button);
    cards.set(name, { button, canvas: button.querySelector("canvas"), off: document.createElement("canvas") });
  }

  function configFor(name) {
    const base = studio.previewConfig();
    if (typeof E.applyAesthetic === "function") return E.applyAesthetic(base, name);
    const d = AESTHETICS[name].defaults ?? {};
    return { ...base, ...d, appearance: { ...base.appearance, ...(d.appearance ?? {}), aesthetic: name } };
  }

  function fallbackScene(ctx, w, h, cfg) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#15344a");
    g.addColorStop(1, cfg.appearance?.aesthetic === "manuscript" ? "#e9dcc2" : "#4f86a6");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const path = new Path2D();
    G.hankin(path, G.tiling("khatam", w / 3, Math.hypot(w, h)), 67.5 * Math.PI / 180);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = "rgba(216,184,120,0.35)";
    ctx.stroke(path);
    ctx.restore();
  }

  /** Miniature clock + timeline so each card reads as a wallpaper, not just a backdrop. */
  function overlay(ctx, w, h, cfg, name) {
    const now = Date.now();
    const tz = cfg.timezone;
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
    const ink = cfg.textColor ?? "#fff5e4";
    const accent = cfg.accentColor ?? "#d8b878";
    const font = FONTS[cfg.font] ?? FONTS.mono;
    const s = w / 240;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 8 * s;
    if (name === "led") {
      // Sample the clock into dots like the LED renderer.
      const off = document.createElement("canvas");
      const ow = 64, oh = 20;
      off.width = ow; off.height = oh;
      const o = off.getContext("2d", { willReadFrequently: true });
      o.fillStyle = "#fff";
      o.font = `700 17px ${FONTS.mono}`;
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillText(hm, ow / 2, oh / 2 + 1);
      const data = o.getImageData(0, 0, ow, oh).data;
      const pitch = (w * 0.74) / ow, x0 = w * 0.13, y0 = h * 0.36;
      const lit = cfg.appearance?.led?.lit ?? "#ffe4b5";
      for (let y = 0; y < oh; y++)
        for (let x = 0; x < ow; x++) {
          const on = data[(y * ow + x) * 4 + 3] > 110;
          ctx.fillStyle = on ? lit : "rgba(255,255,255,0.06)";
          ctx.beginPath();
          ctx.arc(x0 + x * pitch, y0 + y * pitch, pitch * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
    } else {
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      const size = name === "minimal" ? 50 : 44;
      ctx.font = `${name === "minimal" ? 300 : 400} ${size * s}px ${font}`;
      ctx.fillText(hm, w / 2, h * 0.47);
    }
    ctx.shadowBlur = 0;
    if (name !== "minimal") {
      const rows = upcoming.length ? upcoming : [["Asr", "15:12"], ["Maghrib", "17:38"], ["Isha", "19:08"]];
      ctx.font = `500 ${9.5 * s}px "Miqat Sans", sans-serif`;
      rows.forEach(([label, time], i) => {
        const y = h * 0.6 + i * 15 * s;
        ctx.globalAlpha = i === 0 ? 1 : 0.7;
        ctx.fillStyle = i === 0 ? accent : ink;
        ctx.textAlign = "left";
        ctx.fillText(label, w * 0.27, y);
        ctx.textAlign = "right";
        ctx.fillText(time, w * 0.73, y);
      });
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = ink;
      ctx.fillRect(w * 0.27, h * 0.6 + 5 * s, w * 0.46, Math.max(1, 0.6 * s));
    } else {
      ctx.font = `500 ${10 * s}px "Miqat Sans", sans-serif`;
      ctx.fillStyle = accent;
      ctx.textAlign = "center";
      ctx.fillText(upcoming.length ? `${upcoming[0][0]} at ${upcoming[0][1]}` : "Asr in 1:04:12", w / 2, h * 0.58);
    }
    ctx.restore();
  }

  function compose(name) {
    const { canvas, off } = cards.get(name);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width), h = Math.round(rect.height);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!cards.get(name).cfg) return;
    const dark = document.documentElement.dataset.theme === "dark";
    const gold = dark ? "#c9a45c" : "#b8893f";
    const arch = G.archPath(1, 1, w - 2, h - 2, 0.62);
    ctx.save();
    ctx.clip(arch);
    if (off.width) ctx.drawImage(off, 0, 0, w, h);
    overlay(ctx, w, h, cards.get(name).cfg, name);
    ctx.restore();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.2;
    ctx.stroke(arch);
    const inner = G.archPath(7, 7, w - 14, h - 14, 0.62);
    ctx.strokeStyle = G.rgba(dark ? "#e0c088" : "#fff4d6", 0.55);
    ctx.lineWidth = 0.8;
    ctx.stroke(inner);
  }

  function render() {
    computeUpcoming();
    for (const [name, card] of cards) {
      const rect = card.canvas.getBoundingClientRect();
      if (!rect.width) continue;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      card.off.width = Math.round(rect.width * dpr);
      card.off.height = Math.round(rect.height * dpr);
      card.cfg = configFor(name);
      const octx = card.off.getContext("2d");
      try {
        if (!window.SalahScene?.renderStill) throw new Error("no scene");
        const done = window.SalahScene.renderStill(card.off, { config: card.cfg, now: Date.now() });
        done?.then?.(() => compose(name), () => {});
      } catch {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fallbackScene(octx, rect.width, rect.height, card.cfg);
      }
      compose(name);
    }
  }
  function syncPressed() {
    const current = studio.config.appearance?.aesthetic;
    for (const [name, { button }] of cards) button.setAttribute("aria-pressed", String(name === current));
  }

  let key = "";
  studio.onChange((config) => {
    syncPressed();
    const next = JSON.stringify([config.latitude, config.longitude, config.timezone]);
    if (next !== key) {
      key = next;
      render();
    }
  });
  window.addEventListener("miqat:theme", () => { for (const name of cards.keys()) compose(name); });
  let resizeTimer;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  }).observe(host);
  document.fonts?.ready.then(() => render());
  setInterval(() => !document.hidden && render(), 5 * 60000);
  syncPressed();
})();
