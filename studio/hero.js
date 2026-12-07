// A shimmering khatam lattice across the page and an Ottoman arch "window"
// whose sky follows the visitor's current prayer phase (sun altitude derived from the
// day's Fajr / Sunrise / solar noon / Sunset / Isha). The skyline is a local SVG.
// Animation is capped at 30 fps and pauses in hidden tabs. The arch also pauses
// offscreen, and both canvases render a still frame under prefers-reduced-motion.
(() => {
  const G = window.MiqatGeometry;
  const studio = window.MiqatStudio;
  const E = window.MiqatEngine;
  const hero = document.querySelector(".hero");
  const field = document.querySelector(".site-field");
  const arch = document.querySelector(".hero-arch");
  const skyline = document.getElementById("hero-skyline");
  const chip = document.querySelector("#next-chip .chip-text");
  const phaseLabel = document.getElementById("hero-phase");
  if (!hero || !field || !arch || !G || !studio) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const fctx = field.getContext("2d");
  const actx = arch.getContext("2d");
  const DEG = Math.PI / 180;

  let theme = document.documentElement.dataset.theme;
  let state = { sun: 0.5, evening: false, phase: "day", day: null, hijriDay: 15, now: Date.now() };
  let fieldSize = { w: 0, h: 0, dpr: 1 }, archSize = { w: 0, h: 0, dpr: 1 };
  let fieldTiles = null, archTiles = null, bandTiles = null;
  let heroImage = null;

  // ── Palette per theme ───────────────────────────────────────────────────────
  const palette = () => theme === "dark"
    ? { line: "#c9a45c", bright: "#f0d49a", frame: "#c9a45c", band: "#2a1418", skyline: "#12080a", ground: "#0d0607", fieldBase: 0.099, fieldPeak: 0.396 }
    : { line: "#244963", bright: "#5487a6", frame: "#b8893f", band: "#f4ecdc", skyline: "#15344a", ground: "#10283a", fieldBase: 0.31, fieldPeak: 0.65 };

  // ── Sizing ──────────────────────────────────────────────────────────────────
  function fit(canvas, ctx, cap) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h, dpr };
  }
  function resize() {
    fieldSize = fit(field, fctx, 1.5);
    archSize = fit(arch, actx, 2);
    const fieldCell = fieldSize.w < 700 ? 72 : 104;
    fieldTiles = { cell: fieldCell, polys: G.tiling("khatam", fieldCell, Math.hypot(fieldSize.w, fieldSize.h) / 2 + fieldCell * 2) };
    const archCell = Math.max(46, archSize.w / 6.2);
    archTiles = { cell: archCell, polys: G.tiling("khatam", archCell, Math.hypot(archSize.w, archSize.h) / 2 + archCell * 2) };
    bandTiles = G.tiling("khatam", 15, Math.hypot(archSize.w, archSize.h) / 2 + 30);
    draw(still() ? 40 : performance.now() / 1000, true);
  }

  // ── Prayer phase ────────────────────────────────────────────────────────────
  function timeFormat(config) {
    return new Intl.DateTimeFormat(config.format === "12" ? "en-US" : "en-GB", {
      timeZone: config.timezone, hour: config.format === "12" ? "numeric" : "2-digit", minute: "2-digit", hour12: config.format === "12",
    });
  }
  function until(ms) {
    const minutes = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(minutes / 60), m = minutes % 60;
    return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
  }
  const PHASE_NAMES = { night: "Night", fajr: "Fajr", morning: "Morning", afternoon: "Dhuhr", asr: "Asr", maghrib: "Maghrib", day: "Day" };
  function updatePhase() {
    const config = studio.config;
    const now = Date.now();
    try {
      const schedule = E.calculateSchedule(config, now);
      const ctx = E.getPrayerContext(schedule, now);
      const day = ctx.day;
      const s = G.sunState(day, now);
      let phase = s.phase;
      if (phase === "night" && day?.times?.Isha != null && now >= day.times.Isha) phase = "isha";
      state = { ...s, phase, day, hijriDay: ctx.hijri?.day ?? 15, now };
      const fmt = timeFormat(config);
      const place = config.location.split(",")[0];
      const parts = [];
      if (ctx.forbidden) {
        parts.push(`<span class="chip-avoid">⊘ Avoid prayer until <span class="mono">${fmt.format(ctx.forbidden.end)}</span></span>`);
      }
      if (ctx.nextPrayer) {
        const name = ctx.nextPrayer.name === "Dhuhr" && config.fridayMode && new Intl.DateTimeFormat("en", { timeZone: config.timezone, weekday: "short" }).format(ctx.nextPrayer.time) === "Fri" ? "Jumu’ah" : ctx.nextPrayer.name;
        parts.push(`Next <b>${name}</b> <span class="mono">${fmt.format(ctx.nextPrayer.time)}</span><span class="chip-sep">·</span>in ${until(ctx.nextPrayer.time - now)}`);
      }
      parts.push(`<span class="chip-place">${escapeHtml(place)}</span>`);
      chip.innerHTML = parts.join('<span class="chip-sep">·</span>');
      const current = ctx.currentWindow?.name;
      phaseLabel.textContent = current ? `${current} time · ${place}` : `${PHASE_NAMES[s.phase] ?? ""} · ${place}`;
      hero.dataset.phase = phase;
    } catch (error) {
      chip.textContent = "Prayer times unavailable for this location.";
    }
  }
  const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ── Drawing helpers ─────────────────────────────────────────────────────────
  /** Pattern stroke with a soft moving light band (one gradient, one stroke call). */
  function sweepGradient(ctx, x0, y0, x1, y1, color, bright, base, peak, pos, fade = () => 1) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bump = Math.exp(-(((t - pos) / 0.07) ** 2));
      const alpha = (base + (peak - base) * bump) * fade(t);
      gradient.addColorStop(t, G.rgba(bump > 0.5 ? G.mix(color, bright, (bump - 0.5) * 1.2) : color, Math.max(0, Math.min(1, alpha))));
    }
    return gradient;
  }

  function drawField(t) {
    const { w, h } = fieldSize;
    const p = palette();
    fctx.clearRect(0, 0, w, h);
    if (!fieldTiles) return;
    const theta = (64 + 7 * Math.sin(t * (Math.PI * 2) / 13)) * DEG;
    const drift = (t * 6.4) % fieldTiles.cell;
    const path = new Path2D();
    G.hankin(path, fieldTiles.polys, theta);
    fctx.save();
    // Anchor the light sweep to the viewport, not to the drifting geometry.
    const pos = ((t / 8) % 1.4) - 0.2;
    fctx.strokeStyle = sweepGradient(fctx, 0, 0, w, h, p.line, p.bright, p.fieldBase, p.fieldPeak, pos);
    fctx.translate(w / 2, h / 2);
    fctx.rotate(2 * DEG);
    fctx.translate(drift, drift);
    fctx.lineWidth = 1.8;
    fctx.stroke(path);
    fctx.restore();
  }

  function moon(ctx, x, y, r, hijriDay, color) {
    // Illuminated fraction from the lunar age (Hijri day ≈ age in days).
    const age = ((hijriDay - 1) / 29.53) * Math.PI * 2;
    const off = document.createElement("canvas");
    const size = Math.ceil(r * 2 + 4) * 2;
    off.width = off.height = size;
    const o = off.getContext("2d");
    o.scale(2, 2);
    const c = size / 4;
    o.fillStyle = color;
    o.beginPath();
    o.arc(c, c, r, 0, Math.PI * 2);
    o.fill();
    o.globalCompositeOperation = "destination-out";
    const shift = Math.cos(age) * r * 2; // waxing: shadow moves left
    o.beginPath();
    o.arc(c - (age < Math.PI ? shift : -shift), c, r * 1.02, 0, Math.PI * 2);
    o.fill();
    ctx.save();
    ctx.shadowColor = G.rgba(color, 0.6);
    ctx.shadowBlur = r * 1.4;
    ctx.drawImage(off, x - c, y - c, c * 2, c * 2);
    ctx.restore();
  }

  const STARS = Array.from({ length: 70 }, (_, i) => {
    const r = (n) => (Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1;
    return { x: Math.abs(r(1)), y: Math.abs(r(2)) * 0.62, s: 0.4 + Math.abs(r(3)) * 1.1, p: Math.abs(r(4)) * 6.28 };
  });

  const skylineLayer = document.createElement("canvas");
  let skylineKey;
  function drawSkyline(ctx, x, ground, width, dpr, color) {
    if (!skyline?.naturalWidth) return;
    const height = width * skyline.naturalHeight / skyline.naturalWidth;
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    const key = `${w}:${h}:${color}`;
    if (key !== skylineKey) {
      skylineLayer.width = w;
      skylineLayer.height = h;
      const layer = skylineLayer.getContext("2d");
      layer.drawImage(skyline, 0, 0, w, h);
      layer.globalCompositeOperation = "source-in";
      layer.fillStyle = color;
      layer.fillRect(0, 0, w, h);
      skylineKey = key;
    }
    ctx.drawImage(skylineLayer, x, ground - height, width, height);
  }

  function drawArch(t) {
    const { w, h } = archSize;
    const ctx = actx;
    const p = palette();
    if (w < 32 || h < 32) return;
    ctx.clearRect(0, 0, w, h);
    const pad = 2, band = Math.max(12, w * 0.032);
    const pointiness = 0.6;
    const outer = G.archPath(pad, pad, w - pad * 2, h - pad * 2, pointiness);
    const innerX = pad + band, innerY = pad + band * 1.2, innerW = w - (pad + band) * 2, innerH = h - pad * 2 - band * 2.2;
    const inner = G.archPath(innerX, innerY, innerW, innerH, pointiness);
    const sky = G.skyColors(state.sun, state.evening, theme === "dark");

    // Sky (or owner-supplied hero photo tinted by the sky).
    ctx.save();
    ctx.clip(inner);
    const grad = ctx.createLinearGradient(0, innerY, 0, innerY + innerH);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(0.58, sky.mid);
    grad.addColorStop(0.86, sky.low);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if (heroImage) {
      const scale = Math.max(innerW / heroImage.width, innerH / heroImage.height);
      const iw = heroImage.width * scale, ih = heroImage.height * scale;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(heroImage, innerX + (innerW - iw) / 2, innerY + (innerH - ih) / 2, iw, ih);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // Stars and moon at night, sun by day.
    const horizon = innerY + innerH * 0.8;
    const night = Math.max(0, Math.min(1, (-state.sun - 0.15) / 0.5));
    if (night > 0) {
      for (const star of STARS) {
        const tw = 0.55 + 0.45 * Math.sin(t * 0.8 + star.p);
        ctx.fillStyle = `rgba(255,248,230,${(0.75 * night * tw).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(innerX + star.x * innerW, innerY + innerH * 0.12 + star.y * innerH, star.s, 0, Math.PI * 2);
        ctx.fill();
      }
      moon(ctx, innerX + innerW * 0.68, innerY + innerH * 0.3, Math.max(9, innerW * 0.045), state.hijriDay, theme === "dark" ? "#f0dcb0" : "#fbf3df");
    }
    if (state.sun > -0.35) {
      const day = state.day;
      let frac = 0.5;
      if (day?.times?.Sunrise && day?.sunset) frac = Math.max(-0.05, Math.min(1.05, (Date.now() - day.times.Sunrise) / (day.sunset - day.times.Sunrise)));
      const sx = innerX + innerW * (0.14 + 0.72 * frac);
      const sy = horizon - Math.max(-0.2, state.sun) * innerH * 0.52;
      const r = Math.max(10, innerW * 0.05);
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 7);
      const warm = state.sun < 0.3 ? "#ffd9a0" : "#fff6dc";
      glow.addColorStop(0, G.rgba(warm, 0.55));
      glow.addColorStop(0.25, G.rgba(warm, 0.18));
      glow.addColorStop(1, G.rgba(warm, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = G.rgba(warm, 0.95);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mashrabiya lattice — breathing contact angle, slow drift, light sweep.
    if (archTiles) {
      const theta = (62 + 9 * Math.sin(t * (Math.PI * 2) / 22)) * DEG;
      const path = new Path2D();
      G.hankin(path, archTiles.polys, theta);
      ctx.save();
      ctx.translate(w / 2, innerY + innerH * 0.42 + ((t * 2.4) % archTiles.cell));
      ctx.rotate(Math.sin(t / 40) * 1.5 * DEG);
      const pos = ((t / 11) % 1.6) - 0.3;
      ctx.strokeStyle = sweepGradient(ctx, -w * 0.6, -h * 0.6, w * 0.6, h * 0.6, theme === "dark" ? "#e0c088" : "#fff1cf", "#ffffff",
        theme === "dark" ? 0.22 : 0.3, 0.85, pos, (x) => 0.75 + 0.25 * Math.sin(x * Math.PI));
      ctx.lineWidth = 1.1;
      ctx.stroke(path);
      ctx.restore();
    }

    // Skyline and ground.
    const ground = innerY + innerH * 0.9;
    // Silhouette darker than the horizon at any hour so it always reads.
    const nightness = Math.max(0, Math.min(1, -state.sun));
    const skylineColor = G.mix(G.mix(sky.low, p.skyline, theme === "dark" ? 0.86 : 0.72), "#050b12", theme === "dark" ? 0.2 : 0.25 + nightness * 0.45);
    drawSkyline(ctx, innerX, ground, innerW, archSize.dpr, skylineColor);
    ctx.fillStyle = skylineColor;
    ctx.fillRect(innerX, ground - 1, innerW, innerY + innerH - ground + 2);
    const mist = ctx.createLinearGradient(0, ground - innerH * 0.18, 0, ground);
    mist.addColorStop(0, G.rgba(sky.low, 0));
    mist.addColorStop(1, G.rgba(sky.low, 0.18));
    ctx.fillStyle = mist;
    ctx.fillRect(innerX, ground - innerH * 0.18, innerW, innerH * 0.18);
    ctx.restore();

    // Tile band between the two arch outlines.
    ctx.save();
    const bandPath = new Path2D();
    bandPath.addPath(outer);
    bandPath.addPath(inner);
    ctx.clip(bandPath, "evenodd");
    ctx.fillStyle = p.band;
    ctx.fillRect(0, 0, w, h);
    const tile = new Path2D();
    G.hankin(tile, bandTiles ?? [], 67.5 * DEG);
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = G.rgba(p.frame, theme === "dark" ? 0.7 : 0.6);
    ctx.lineWidth = 0.8;
    ctx.stroke(tile);
    ctx.restore();

    // Gold hairlines and keystone star.
    ctx.strokeStyle = G.rgba(p.frame, 0.95);
    ctx.lineWidth = 1.2;
    ctx.stroke(outer);
    ctx.stroke(inner);
    const keyY = pad + band * 0.6;
    const star = new Path2D();
    G.starPolygon(star, w / 2, keyY + band * 0.5, band * 0.85, 8, 3, -Math.PI / 2);
    ctx.fillStyle = p.band;
    ctx.fill(star);
    ctx.stroke(star);
  }

  function draw(t, force) {
    drawField(t);
    if (force || archVisible) drawArch(t);
  }

  // ── Loop control ────────────────────────────────────────────────────────────
  let archVisible = true, raf = 0, last = 0;
  const still = () => reduced?.matches;
  function loop(now) {
    raf = 0;
    if (document.hidden || still()) return;
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ≤ 30 fps
    last = now;
    draw(now / 1000);
  }
  function start() {
    if (still()) return draw(40, true);
    if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
  }
  new IntersectionObserver(([entry]) => {
    archVisible = entry.isIntersecting;
  }).observe(arch);
  skyline?.addEventListener("load", () => drawArch(still() ? 40 : performance.now() / 1000));
  document.addEventListener("visibilitychange", start);
  reduced?.addEventListener?.("change", start);
  const sizes = new ResizeObserver(resize);
  sizes.observe(field);
  sizes.observe(arch);
  window.addEventListener("miqat:theme", (event) => {
    theme = event.detail;
    draw(still() ? 40 : performance.now() / 1000, true);
  });
  studio.onChange((_, reason) => {
    if (reason === "scrub") return;
    updatePhase();
    draw(still() ? 40 : performance.now() / 1000, true);
  });
  setInterval(() => {
    updatePhase();
    if (still()) draw(40, true);
  }, 30000);

  // Optional owner photo layer (assets/slots.js → heroImage), with visible credit.
  const slots = window.MIQAT_SLOTS ?? {};
  if (slots.heroImage) {
    const img = new Image();
    img.decoding = "async";
    if (/^https?:/.test(slots.heroImage)) img.crossOrigin = "anonymous";
    img.onload = () => {
      heroImage = img;
      draw(still() ? 40 : performance.now() / 1000, true);
    };
    img.src = slots.heroImage;
    const raw = slots.heroImageCredit;
    const credit = typeof raw === "string" ? { text: raw } : raw;
    if (credit?.text) {
      const el = document.getElementById("hero-credit");
      const item = document.getElementById("hero-credit-item");
      for (const node of [el, item]) {
        node.hidden = false;
        node.textContent = "";
        const a = document.createElement(credit.url ? "a" : "span");
        a.textContent = credit.text;
        if (credit.url) { a.href = credit.url; a.rel = "noopener"; }
        node.append(node === item ? "Hero photo: " : "", a);
      }
    }
  }

  updatePhase();
  resize();
  start();
})();
