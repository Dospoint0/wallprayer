/* Prayer wallpaper background scenes. Global `SalahScene`:
 *   mount(host, opts) → { update(opts), setTime(ms), render(), setVisible(bool), stop(), credit }
 *   renderStill(canvas, opts) → Promise<canvas>  (paints synchronously, resolves after photo loads)
 *   sky(now, sun) → { altitude, phase, night, side }
 * Scenes: sky · pattern · courtyard · adaptive-local · adaptive · solid · custom, plus aesthetic bases
 * (manuscript parchment, LED board). Everything except the optional photos is drawn from code.
 * Live rendering uses two canvases: a "base" layer repainted only when the sky changes visibly
 * (about once a minute in real time) and an "fx" layer for twinkles / pattern drift, capped at
 * 12 fps (subtle) or ≤30 fps (full), paused when hidden, and static under reduced motion,
 * motion "off" or low power.
 */
(() => {
  const DAY = 86400000;
  const MINUTE = 60000;
  const slots = () => (typeof window.MIQAT_SLOTS === "object" && window.MIQAT_SLOTS) || {};
  const reducedMotion = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  /* ---------- Photos (public sources, each with a procedural fallback) ---------- */
  const COURTYARD = {
    url: "https://images.pexels.com/photos/41144947/pexels-photo-41144947.jpeg?auto=compress&cs=tinysrgb&w=1920",
    text: "Photo: elif sa · Pexels",
    href: "https://www.pexels.com/photo/majestic-view-of-ottoman-style-mosque-in-istanbul-41144947/",
  };
  // Wikimedia Commons, all public domain (U.S. National Park Service works).
  const LANDSCAPES = {
    fajr: { file: "Denali, seen from Wonder Lake, around 2-30 am. (2701cb23-1071-4701-a4b6-09ffe990e291).jpg", author: "NPS / Mary Lewandowski" },
    sunrise: { file: "Morning Light on Dunes (50365974052).jpg", author: "NPS / Patrick Myers" },
    dhuhr: { file: "Mesquite Flat Sand Dunes.jpg", author: "National Park Service" },
    asr: { file: "Evening Light on Dunes, Early Summer (52135598349).jpg", author: "NPS / Patrick Myers" },
    maghrib: { file: "Sunset over the Dunes (53849501124).jpg", author: "NPS / Patrick Myers" },
    isha: { file: "Milky Way over Dunes (41586295991).jpg", author: "NPS / Patrick Myers" },
  };
  const commonsUrls = new Map();
  async function commonsUrl(file) {
    if (commonsUrls.has(file)) return commonsUrls.get(file);
    const query = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", origin: "*",
      prop: "imageinfo", iiprop: "url", iiurlwidth: "1920", titles: "File:" + file,
    });
    const response = await fetch("https://commons.wikimedia.org/w/api.php?" + query, { credentials: "omit" });
    if (!response.ok) throw new Error("Photo lookup failed");
    const info = (await response.json()).query?.pages?.[0]?.imageinfo?.[0];
    const url = new URL(info?.thumburl || info?.url);
    if (!["https://upload.wikimedia.org", "https://thumb.wikimedia.org"].includes(url.origin)) throw new Error("Unexpected photo host");
    commonsUrls.set(file, url.href);
    return url.href;
  }

  const images = new Map();
  /** Load (and cache) an image. `cors` images can be exported from a canvas. */
  function loadImage(src, cors) {
    const key = (cors ? "cors:" : "") + src;
    if (images.has(key)) return images.get(key);
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      if (cors && !/^(data|blob):/.test(src)) img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image failed: " + src.slice(0, 80)));
      img.src = src;
    });
    promise.catch(() => images.delete(key));
    images.set(key, promise);
    return promise;
  }
  const loadedImages = new Map();
  function remember(key, promise) {
    promise.then((img) => loadedImages.set(key, img), () => {});
    return promise;
  }

  /* ---------- Colour helpers ---------- */
  function rgb(hex) {
    const v = parseInt(String(hex).replace("#", "").slice(0, 6), 16) || 0;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
  const rgba = (hex, alpha) => "rgba(" + rgb(hex).join(",") + "," + Math.max(0, Math.min(1, alpha)).toFixed(3) + ")";
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const luminance = (hex) => {
    const [r, g, b] = rgb(hex);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  function mulberry(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Sun model: altitude interpolated through the day's prayer instants ---------- */
  function syntheticDays(now) {
    const base = new Date(now);
    base.setHours(0, 0, 0, 0);
    return [-1, 0, 1].map((offset) => {
      const midnight = base.getTime() + offset * DAY;
      const at = (h, m) => midnight + (h * 60 + m) * MINUTE;
      return { fajr: at(5, 5), sunrise: at(6, 25), noon: at(12, 0), sunset: at(17, 35), isha: at(18, 55) };
    });
  }
  function declination(time) {
    const dayOfYear = (time - Date.UTC(new Date(time).getUTCFullYear(), 0, 1)) / DAY;
    return 23.44 * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  }
  const modelCache = new WeakMap();
  function keyframes(sun, now) {
    const cached = sun && modelCache.get(sun);
    if (cached) return cached;
    const days = sun?.days?.length ? sun.days : syntheticDays(now);
    const latitude = Number.isFinite(sun?.latitude) ? sun.latitude : 25;
    const keys = [];
    const push = (t, alt, kind) => Number.isFinite(t) && keys.push({ t, alt, kind });
    for (const d of days) {
      const decl = declination(d.noon ?? now);
      push(d.fajr, -18, "fajr");
      push(d.sunrise, -0.8, "sunrise");
      push(d.noon, clamp(90 - Math.abs(latitude - decl), 4, 89), "noon");
      push(d.sunset, -0.8, "sunset");
      push(d.isha, -17, "isha");
    }
    keys.sort((a, b) => a.t - b.t);
    const withNight = [];
    keys.forEach((key, i) => {
      withNight.push(key);
      const next = keys[i + 1];
      if (next && key.alt < -10 && next.alt < -10 && next.t - key.t > 2 * 3600000) {
        const decl = declination(key.t);
        withNight.push({ t: (key.t + next.t) / 2, alt: clamp(Math.abs(latitude + decl) - 90, -60, -19), kind: "midnight" });
      }
    });
    const model = { keys: withNight, days };
    if (sun) modelCache.set(sun, model);
    return model;
  }

  /** Sky state at `now`: altitude (degrees, approximate), sun horizontal position, phase name. */
  function sky(now, sun) {
    const { keys, days } = keyframes(sun, now);
    let altitude = -30;
    const i = keys.findIndex((key) => key.t > now);
    if (i > 0) {
      const a = keys[i - 1], b = keys[i];
      altitude = a.alt + (b.alt - a.alt) * smooth((now - a.t) / (b.t - a.t));
    } else if (i === 0) altitude = keys[0].alt;
    else if (keys.length) altitude = keys[keys.length - 1].alt;
    // Horizontal sun position from the nearest day's sunrise→sunset span.
    let day = days[0];
    for (const d of days) if (Number.isFinite(d.noon) && Math.abs(d.noon - now) < Math.abs((day?.noon ?? Infinity) - now)) day = d;
    const span = day && Number.isFinite(day.sunrise) && Number.isFinite(day.sunset) ? day.sunset - day.sunrise : 12 * 3600000;
    const rise = day && Number.isFinite(day.sunrise) ? day.sunrise : (day?.noon ?? now) - span / 2;
    const fraction = (now - rise) / span;
    const side = now < (day?.noon ?? now) ? -1 : 1;
    const peak = keys.find((key) => key.kind === "noon" && Math.abs(key.t - now) < DAY)?.alt ?? 60;
    const phase = altitude < -17 ? "night" : altitude < -4 ? (side < 0 ? "fajr" : "isha") :
      altitude < 6 ? (side < 0 ? "sunrise" : "maghrib") : fraction > 0.62 ? "asr" : "day";
    return { altitude, fraction, side, peak, phase, night: clamp((-altitude - 4) / 12) };
  }

  // Sky palettes keyed by sun altitude: [top, upper, lower, horizon].
  const SKY = [
    [-40, ["#040811", "#071020", "#0b1829", "#111f33"]],
    [-18, ["#060d1b", "#0b182c", "#16243a", "#243049"]],
    [-11, ["#0a1629", "#172843", "#30395a", "#57485f"]],
    [-5, ["#112440", "#2a3d62", "#6a5a72", "#a8726a"]],
    [-1, ["#18345a", "#425a80", "#a07a82", "#d9946c"]],
    [4, ["#1f4670", "#54789c", "#b89c97", "#e2b98c"]],
    [12, ["#1f527a", "#4b83a8", "#8fb3c6", "#d8cbb0"]],
    [30, ["#1a4f77", "#3f7aa3", "#7eaac2", "#cbd4cc"]],
    [70, ["#164a72", "#38749e", "#76a5c0", "#c5d3d0"]],
  ];
  function skyPalette(state) {
    const alt = state.altitude;
    let lo = SKY[0], hi = SKY[SKY.length - 1];
    for (let i = 0; i < SKY.length - 1; i++) {
      if (alt >= SKY[i][0] && alt <= SKY[i + 1][0]) { lo = SKY[i]; hi = SKY[i + 1]; break; }
    }
    const t = hi === lo ? 0 : clamp((alt - lo[0]) / (hi[0] - lo[0]));
    const colors = lo[1].map((c, i) => mix(c, hi[1][i], smooth(t)));
    // Evenings lean crimson-rose, mornings lean pale gold.
    const glow = clamp(1 - Math.abs(alt + 2) / 12);
    if (glow > 0) {
      if (state.side > 0) {
        colors[3] = mix(colors[3], "#c9765e", glow * 0.45);
        colors[2] = mix(colors[2], "#7e4a5c", glow * 0.35);
      } else {
        colors[3] = mix(colors[3], "#e8c38e", glow * 0.3);
        colors[2] = mix(colors[2], "#8a7488", glow * 0.2);
      }
    }
    return colors;
  }

  /* ---------- Procedural layers ---------- */
  function starField(width, height, seed = 7) {
    const random = mulberry(seed);
    const count = Math.min(520, Math.round((width * height) / 4200));
    return Array.from({ length: count }, () => {
      const m = random() ** 3.2;
      return {
        x: random() * width,
        y: random() ** 1.25 * height * 0.86,
        r: 0.35 + m * 1.25,
        a: 0.25 + m * 0.75,
        warm: random() < 0.22,
        speed: 0.6 + random() * 1.6,
        phase: random() * Math.PI * 2,
      };
    });
  }

  function drawStar(ctx, star, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = star.warm ? "#f2dcb0" : "#e6eef6";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
    if (star.r > 1.15) {
      ctx.globalAlpha = alpha * 0.18;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Ottoman mosque skyline: central dome on a drum, semi-domes, small domes, pencil minarets. */
  function mosquePath(path, cx, base, s) {
    const dome = (x, y, rx, ry) => {
      path.moveTo(x - rx, y);
      path.ellipse(x, y, rx, ry, 0, Math.PI, 0);
      path.lineTo(x - rx, y);
    };
    path.rect(cx - 1.62 * s, base - 0.24 * s, 3.24 * s, 0.24 * s);
    path.rect(cx - 1.1 * s, base - 0.34 * s, 2.2 * s, 0.12 * s);
    path.rect(cx - 0.5 * s, base - 0.56 * s, 1.0 * s, 0.24 * s);
    dome(cx, base - 0.55 * s, 0.47 * s, 0.4 * s);
    path.rect(cx - 0.008 * s, base - 1.08 * s, 0.016 * s, 0.14 * s);
    path.moveTo(cx + 0.03 * s, base - 1.08 * s);
    path.arc(cx, base - 1.08 * s, 0.03 * s, 0, Math.PI * 2);
    for (const sign of [-1, 1]) {
      dome(cx + sign * 0.62 * s, base - 0.34 * s, 0.36 * s, 0.27 * s);
      dome(cx + sign * 1.06 * s, base - 0.24 * s, 0.17 * s, 0.14 * s);
      dome(cx + sign * 1.38 * s, base - 0.24 * s, 0.12 * s, 0.1 * s);
      for (const x of [0.86, 1.22]) {
        path.rect(cx + sign * x * s - 0.012 * s, base - 0.42 * s, 0.024 * s, 0.08 * s);
        dome(cx + sign * x * s, base - 0.42 * s, 0.035 * s, 0.04 * s);
      }
      for (const [x, h, balconies] of [[1.75, 1.58, 3], [2.32, 1.24, 2]]) {
        const mx = cx + sign * x * s, w = 0.058 * s, top = base - h * s;
        path.rect(mx - w / 2, top, w, h * s);
        for (let b = 0; b < balconies; b++) {
          const y = base - h * s * (0.52 + b * 0.16);
          path.rect(mx - w * 0.95, y, w * 1.9, 0.022 * s);
        }
        path.moveTo(mx - w * 0.62, top);
        path.lineTo(mx, top - 0.3 * s);
        path.lineTo(mx + w * 0.62, top);
        path.closePath();
        path.rect(mx - 0.005 * s, top - 0.38 * s, 0.01 * s, 0.09 * s);
      }
    }
  }

  function distantSkyline(path, width, base, unit, seed) {
    const random = mulberry(seed);
    let x = -unit;
    while (x < width + unit) {
      const w = unit * (0.5 + random() * 1.1);
      const h = unit * (0.1 + random() * 0.2);
      path.rect(x, base - h, w, h + 1);
      const roll = random();
      if (roll < 0.55) {
        // Dome on a short drum, sometimes with two flanking half-domes.
        const r = Math.min(w * 0.34, unit * 0.28);
        const cx = x + w / 2;
        path.rect(cx - r * 0.8, base - h - r * 0.25, r * 1.6, r * 0.25);
        path.moveTo(cx - r, base - h - r * 0.25);
        path.ellipse(cx, base - h - r * 0.25, r, r * 0.9, 0, Math.PI, 0);
        path.rect(cx - r * 0.03, base - h - r * 1.45, r * 0.06, r * 0.3);
      }
      if (roll > 0.8) {
        const mx = x + (0.15 + random() * 0.7) * w, mh = unit * (0.6 + random() * 0.55), mw = unit * 0.035;
        path.rect(mx - mw / 2, base - mh, mw, mh);
        path.rect(mx - mw, base - mh * 0.7, mw * 2, unit * 0.015);
        path.moveTo(mx - mw * 0.6, base - mh);
        path.lineTo(mx, base - mh - unit * 0.16);
        path.lineTo(mx + mw * 0.6, base - mh);
        path.closePath();
      }
      x += w * (0.85 + random() * 0.6);
    }
  }

  function geometry(width, height) {
    const portrait = height > width * 1.1;
    const horizon = height * (portrait ? 0.9 : 0.86);
    const s = Math.min(width * (portrait ? 0.17 : 0.066), height * 0.15);
    return { portrait, horizon, s, unit: Math.min(width, height) * 0.16 };
  }

  function buildSkyline(width, height) {
    if (typeof Path2D !== "function") return null;
    const g = geometry(width, height);
    const near = new Path2D();
    mosquePath(near, width / 2, g.horizon + g.s * 0.02, g.s);
    const far = new Path2D();
    distantSkyline(far, width, g.horizon, g.unit * 0.55, 11);
    return { near, far, ...g };
  }

  const cache = new WeakMap();
  function cached(owner, key, make) {
    let entry = cache.get(owner);
    if (!entry) cache.set(owner, (entry = {}));
    if (entry[key]?.key !== make.key) entry[key] = { key: make.key, value: make() };
    return entry[key].value;
  }

  function parchment(width, height, color) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext("2d");
    const base = color || "#efe3c8";
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    // Multi-octave value noise, upscaled with smoothing for soft mottling.
    const random = mulberry(29);
    for (const [cell, strength] of [[220, 0.025], [70, 0.03], [14, 0.03]]) {
      const cols = Math.ceil(width / cell) + 2, rows = Math.ceil(height / cell) + 2;
      const noise = document.createElement("canvas");
      noise.width = cols;
      noise.height = rows;
      const n = noise.getContext("2d");
      const data = n.createImageData(cols, rows);
      for (let i = 0; i < cols * rows; i++) {
        const v = random();
        const dark = v < 0.5;
        data.data.set(dark ? [110, 78, 40] : [255, 250, 236], i * 4);
        data.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 255 * strength * 2.2;
      }
      n.putImageData(data, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(noise, -cell, -cell, cols * cell, rows * cell);
    }
    // Fibres and grain.
    ctx.lineCap = "round";
    for (let i = 0; i < (width * height) / 5000; i++) {
      const x = random() * width, y = random() * height, len = 6 + random() * 26, a = random() * Math.PI;
      ctx.strokeStyle = random() < 0.5 ? "rgba(120,86,46,0.07)" : "rgba(255,252,240,0.12)";
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + 3, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    for (let i = 0; i < (width * height) / 900; i++) {
      ctx.fillStyle = `rgba(90,60,30,${0.04 + random() * 0.08})`;
      ctx.fillRect(random() * width, random() * height, 1, 1);
    }
    // Foxing spots and aged edges.
    for (let i = 0; i < 9; i++) {
      const x = random() * width, y = random() * height, r = 8 + random() * 40;
      const spot = ctx.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, "rgba(150,100,50,0.07)");
      spot.addColorStop(1, "rgba(150,100,50,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const edge = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.58);
    edge.addColorStop(0, "rgba(120,80,35,0)");
    edge.addColorStop(1, "rgba(110,70,30,0.3)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
    return canvas;
  }

  /** Fine noise to break up 8-bit banding in large, dark gradients. */
  let ditherTile = null;
  function dither(ctx, width, height, strength = 1) {
    if (!ditherTile) {
      ditherTile = document.createElement("canvas");
      ditherTile.width = ditherTile.height = 96;
      const t = ditherTile.getContext("2d");
      const data = t.createImageData(96, 96);
      const random = mulberry(5);
      for (let i = 0; i < 96 * 96; i++) {
        const v = random() < 0.5 ? 0 : 255;
        data.data.set([v, v, v, 2 + random() * 2.5], i * 4);
      }
      t.putImageData(data, 0, 0);
    }
    const pattern = ctx.createPattern(ditherTile, "repeat");
    if (!pattern) return;
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  /* ---------- Option resolution ---------- */
  const BACKGROUNDS = ["sky", "pattern", "courtyard", "adaptive-local", "adaptive", "solid", "custom"];
  function sunFromSchedule(schedule, latitude) {
    return {
      latitude,
      days: (schedule?.days ?? []).map((d) => ({
        fajr: d.times.Fajr, sunrise: d.times.Sunrise, noon: d.solarNoon,
        sunset: d.sunset ?? d.times.Sunset ?? d.times.Maghrib, isha: d.times.Isha,
      })),
    };
  }

  /** Accept either flat options or `{ config, now }` (a full wallpaper config). */
  function resolve(input = {}) {
    let opts = { ...input };
    if (input.config) {
      const config = input.config;
      const engine = window.MiqatEngine;
      const now = Number.isFinite(input.now) ? input.now : Date.now();
      const look = engine?.normalizeAppearance ? engine.normalizeAppearance(config) : config;
      const scene = look.scene || {};
      let sun = input.sun, hijriDay = input.hijriDay;
      if (!sun && engine?.calculateSchedule) {
        try {
          const normalized = engine.normalizeEngineConfig(config);
          const schedule = engine.calculateSchedule(normalized, now);
          sun = sunFromSchedule(schedule, normalized.latitude);
          hijriDay = engine.getPrayerContext(schedule, now)?.hijri?.day ?? null;
        } catch {}
      }
      opts = {
        ...scene, aesthetic: look.appearance?.aesthetic, lowPower: look.performance?.lowPower,
        fps: look.performance?.fps, ...input, sun, hijriDay, now,
      };
      delete opts.config;
    }
    const background = BACKGROUNDS.includes(opts.background) ? opts.background : "sky";
    return {
      background,
      aesthetic: opts.aesthetic || "ottoman",
      color: /^#[0-9a-f]{6}$/i.test(opts.color || "") ? opts.color : "#0e1a24",
      image: typeof opts.image === "string" && opts.image ? opts.image : null,
      motion: ["full", "subtle", "off"].includes(opts.motion) ? opts.motion : "subtle",
      pattern: ["none", "khatam", "girih", "rumi-grid"].includes(opts.pattern) ? opts.pattern : "none",
      patternOpacity: Number.isFinite(opts.patternOpacity) ? clamp(opts.patternOpacity) : 0.12,
      now: Number.isFinite(opts.now) ? opts.now : Date.now(),
      sun: opts.sun || null,
      hijriDay: Number.isFinite(opts.hijriDay) ? opts.hijriDay : null,
      lowPower: opts.lowPower === true,
      fps: Number.isFinite(opts.fps) ? opts.fps : 30,
      avoid: Array.isArray(opts.avoid) ? opts.avoid : [],
    };
  }

  /** Move a sky body (x, y, radius in px) out of content rectangles (fractions of the canvas). */
  function dodge(x, y, r, o, width, height, horizon) {
    const boxes = o.avoid.map((b) => [b[0] * width - r * 1.5, b[1] * height - r * 1.5, (b[0] + b[2]) * width + r * 1.5, (b[1] + b[3]) * height + r * 1.5]);
    const hit = (py) => boxes.find(([l, t, rr, bb]) => x > l && x < rr && py > t && py < bb);
    let box = hit(y);
    if (!box) return y;
    for (let guard = 0; guard < 6 && box; guard++) {
      const up = box[1] - r;
      if (up > height * 0.04 + r) y = up;
      else return null;
      box = hit(y);
    }
    return box || y > horizon ? null : y;
  }

  /** Slot credits may be a string or { text, url }. */
  function slotCredit(value) {
    if (typeof value === "string" && value.trim()) return { text: value.trim(), href: null };
    if (value && typeof value === "object" && typeof value.text === "string") {
      const href = typeof value.url === "string" && /^https?:\/\//.test(value.url) ? value.url : null;
      return { text: value.text, href };
    }
    return null;
  }

  /** What the scene actually draws, after the aesthetic's own base is applied. */
  function plan(o) {
    const base = o.aesthetic === "manuscript" ? "parchment"
      : o.aesthetic === "led" && (o.background === "solid" || o.background === "pattern") ? "board"
      : o.background;
    let photo = null;
    const slot = slots();
    if (base === "courtyard") {
      photo = slot.courtyardImage
        ? { src: String(slot.courtyardImage), credit: slotCredit(slot.courtyardImageCredit) }
        : { src: COURTYARD.url, credit: COURTYARD };
    } else if (base === "custom") {
      const src = o.image || slot.wallpaperBackground || null;
      if (src) photo = { src: String(src), credit: o.image ? null : slotCredit(slot.wallpaperBackgroundCredit) };
    }
    const skyline = base === "sky" && (o.aesthetic === "ottoman" || o.aesthetic === "manuscript");
    return { base, photo, skyline, dunes: base === "sky" && !skyline };
  }

  function landscapeKey(state) {
    const p = state.phase;
    return p === "night" || p === "isha" ? "isha" : p === "fajr" ? "fajr" : p === "sunrise" ? "sunrise" : p === "maghrib" ? "maghrib" : p === "asr" ? "asr" : "dhuhr";
  }

  /* ---------- Painting ---------- */
  function coverRect(img, width, height, zoom = 1) {
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight) * zoom;
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    return [(width - w) / 2, (height - h) * 0.55, w, h];
  }

  function fillSky(ctx, width, height, colors, horizon) {
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.42, colors[1]);
    g.addColorStop(0.78, colors[2]);
    g.addColorStop(1, colors[3]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  function drawSunGlow(ctx, width, height, state, horizon, options = {}) {
    const x = width * (0.1 + 0.8 * clamp(state.fraction, -0.08, 1.08));
    const lift = clamp(state.altitude / Math.max(20, state.peak));
    // Keep the sun's path below the header (landscape) / low behind the panel (portrait).
    const top = height * (height > width * 1.1 ? 0.5 : 0.21);
    const y = horizon - (horizon - top) * Math.sin((Math.PI / 2) * lift);
    const low = clamp(1 - Math.abs(state.altitude) / 14);
    const visible = clamp((state.altitude + 10) / 10);
    if (visible <= 0) return { x, y, visible };
    const radius = Math.max(width, height) * (0.22 + 0.25 * low);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    const tint = state.side > 0 ? "#f0a777" : "#f3cf96";
    glow.addColorStop(0, rgba(mix("#fff4dc", tint, low), 0.42 * visible));
    glow.addColorStop(0.25, rgba(tint, 0.14 * visible));
    glow.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    const r = Math.min(width, height) * 0.016;
    const discY = options.o ? dodge(x, y, r * 1.6, options.o, width, height, horizon) : y;
    if (state.altitude > -1.2 && options.disc !== false && discY !== null) {
      const y2 = discY;
      const disc = ctx.createRadialGradient(x, y2, 0, x, y2, r * 1.6);
      const core = mix("#fff8e8", "#f6c58c", low);
      disc.addColorStop(0, rgba(core, 0.95));
      disc.addColorStop(0.55, rgba(core, 0.85));
      disc.addColorStop(1, rgba(core, 0));
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(x, y2, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return { x, y, visible };
  }

  function drawMoon(ctx, width, height, o, state, horizon, sunPos) {
    if (o.hijriDay === null) return;
    const age = clamp((o.hijriDay - 0.5) / 29.53, 0.01, 0.99);
    const moonState = sky(o.now - age * DAY, o.sun);
    if (moonState.altitude < -1) return;
    const x = width * (0.1 + 0.8 * clamp(moonState.fraction, 0, 1));
    const lift = clamp(moonState.altitude / Math.max(20, moonState.peak));
    let y = horizon - (horizon - height * (height > width * 1.1 ? 0.5 : 0.2)) * Math.sin((Math.PI / 2) * lift);
    const r = Math.min(width, height) * 0.019;
    const dodged = dodge(x, y, r * 2, o, width, height, horizon);
    if (dodged === null) return;
    y = dodged;
    const daylight = clamp((state.altitude + 4) / 14);
    const alpha = 1 - daylight * 0.62;
    const lit = (1 - Math.cos(age * Math.PI * 2)) / 2;
    const angle = Math.atan2(sunPos.y - y, sunPos.x - x);
    ctx.save();
    ctx.translate(x, y);
    const halo = ctx.createRadialGradient(0, 0, r, 0, 0, r * 6);
    halo.addColorStop(0, rgba("#e8eef5", 0.12 * alpha * lit));
    halo.addColorStop(1, rgba("#e8eef5", 0));
    ctx.fillStyle = halo;
    ctx.fillRect(-r * 6, -r * 6, r * 12, r * 12);
    ctx.rotate(angle);
    ctx.fillStyle = rgba("#9fb0c4", 0.08 * alpha);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    // Lit limb faces +x (towards the sun); terminator is an ellipse of width r·|1−2k|.
    ctx.fillStyle = rgba("#f3ead6", 0.95 * alpha);
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    const k = Math.abs(1 - 2 * lit) * r;
    ctx.ellipse(0, 0, Math.max(0.01, k), r, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5);
    ctx.fill();
    ctx.restore();
  }

  function drawPatternOverlay(ctx, width, height, o, color, fade) {
    if (o.pattern === "none" || o.patternOpacity <= 0 || !window.MiqatOrnaments) return;
    const size = Math.max(54, Math.min(width, height) * (o.pattern === "girih" ? 0.24 : 0.11));
    const tile = window.MiqatOrnaments.canvasPattern(ctx, o.pattern, { size, color, width: 1.1 });
    if (!tile?.pattern) return;
    ctx.save();
    ctx.globalAlpha = o.patternOpacity;
    ctx.fillStyle = tile.pattern;
    if (fade) {
      // Lines fade towards the centre so text stays calm.
      const layer = document.createElement("canvas");
      layer.width = ctx.canvas.width;
      layer.height = ctx.canvas.height;
      const l = layer.getContext("2d");
      l.setTransform(ctx.getTransform());
      l.fillStyle = tile.pattern;
      l.fillRect(0, 0, width, height);
      l.globalCompositeOperation = "destination-in";
      const g = l.createLinearGradient(0, 0, 0, height);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.45, "rgba(0,0,0,0.15)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      l.fillStyle = g;
      l.fillRect(0, 0, width, height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
    } else {
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  function patternColors(o) {
    const light = luminance(o.color) > 0.5;
    return {
      top: light ? mix(o.color, "#ffffff", 0.25) : mix(o.color, "#000000", 0.25),
      bottom: light ? mix(o.color, "#c9a66b", 0.22) : mix(o.color, "#2a1418", 0.35),
      line: light ? "#9a6f2e" : "#c9a45c",
    };
  }

  /** Paint the static part of the scene. `fx` decides whether animated parts are left to the fx layer. */
  function paintBase(ctx, width, height, o, state, options = {}) {
    const p = plan(o);
    const g = geometry(width, height);
    const owner = options.owner || ctx.canvas;
    ctx.save();
    switch (p.base) {
      case "parchment": {
        const key = Math.round(width) + "x" + Math.round(height) + o.color;
        const make = () => parchment(width, height, o.color === "#0e1a24" ? "#efe3c8" : o.color);
        make.key = key;
        ctx.drawImage(cached(owner, "parchment", make), 0, 0, width, height);
        drawPatternOverlay(ctx, width, height, o, "#9a6f2e", false);
        break;
      }
      case "board": {
        const board = mix(o.color, "#000000", 0.2);
        ctx.fillStyle = board;
        ctx.fillRect(0, 0, width, height);
        const vignette = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2);
        vignette.addColorStop(0, rgba("#2a1418", 0.35));
        vignette.addColorStop(1, rgba("#000000", 0.5));
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, width, height);
        // "pattern" on the board: a faint lattice behind the dots (khatam unless one is chosen).
        if (o.background === "pattern") {
          drawPatternOverlay(ctx, width, height, { ...o, pattern: o.pattern === "none" ? "khatam" : o.pattern }, "#c9a45c", true);
        }
        break;
      }
      case "solid": {
        ctx.fillStyle = o.color;
        ctx.fillRect(0, 0, width, height);
        const soft = ctx.createRadialGradient(width * 0.3, height * 0.2, 0, width * 0.3, height * 0.2, Math.hypot(width, height) * 0.8);
        const light = luminance(o.color) > 0.5;
        soft.addColorStop(0, rgba(light ? "#ffffff" : mix(o.color, "#ffffff", 0.14), light ? 0.25 : 0.5));
        soft.addColorStop(1, rgba(light ? "#7a5622" : "#000000", light ? 0.08 : 0.35));
        ctx.fillStyle = soft;
        ctx.fillRect(0, 0, width, height);
        drawPatternOverlay(ctx, width, height, o, patternColors(o).line, true);
        break;
      }
      case "pattern": {
        const c = patternColors(o);
        const grad = ctx.createLinearGradient(0, 0, width * 0.3, height);
        grad.addColorStop(0, c.top);
        grad.addColorStop(1, c.bottom);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        const glow = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, Math.max(width, height) * 0.6);
        glow.addColorStop(0, rgba(c.line, 0.1));
        glow.addColorStop(1, rgba(c.line, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
        if (!options.fx) paintPattern(ctx, width, height, o, 0, owner);
        break;
      }
      case "adaptive-local":
      case "adaptive": {
        const colors = skyPalette(state).map((c) => mix(c, "#2a3440", 0.18));
        if (p.base === "adaptive" && (options.photo || options.transparentPhoto)) {
          if (options.photo) {
            ctx.filter = "saturate(0.68) brightness(0.9)";
            ctx.drawImage(options.photo, ...coverRect(options.photo, width, height));
            ctx.filter = "none";
          }
          const veil = ctx.createLinearGradient(0, 0, 0, height);
          veil.addColorStop(0, rgba(colors[0], 0.45));
          veil.addColorStop(0.55, "rgba(10,16,24,0.22)");
          veil.addColorStop(1, "rgba(8,12,20,0.5)");
          ctx.fillStyle = veil;
          ctx.fillRect(0, 0, width, height);
          drawPatternOverlay(ctx, width, height, o, "#e0c088", true);
          break;
        }
        const grad = ctx.createLinearGradient(0, 0, width * 0.15, height);
        grad.addColorStop(0, colors[0]);
        grad.addColorStop(0.5, colors[1]);
        grad.addColorStop(0.85, colors[2]);
        grad.addColorStop(1, colors[3]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        drawPatternOverlay(ctx, width, height, o, "#e0c088", true);
        break;
      }
      case "courtyard":
      case "custom": {
        if (options.photo) {
          ctx.drawImage(options.photo, ...coverRect(options.photo, width, height, options.zoom || 1));
        } else if (!options.transparentPhoto) {
          const grad = ctx.createLinearGradient(0, 0, width * 0.4, height);
          grad.addColorStop(0, "#19384d");
          grad.addColorStop(0.57, "#3e6d88");
          grad.addColorStop(1, "#9b7752");
          ctx.fillStyle = p.base === "custom" ? o.color : grad;
          ctx.fillRect(0, 0, width, height);
        }
        // Time-of-day grade over the photo.
        const night = state.night, warm = clamp(1 - Math.abs(state.altitude + 1) / 10);
        const grade = ctx.createLinearGradient(0, 0, 0, height);
        grade.addColorStop(0, rgba(mix("#0a1426", "#0d2236", 1 - night), 0.25 + night * 0.4));
        grade.addColorStop(0.6, rgba(mix("#0a1426", state.side > 0 ? "#7a3a3c" : "#8a6a48", warm), 0.12 + night * 0.3 + warm * 0.12));
        grade.addColorStop(1, rgba("#081424", 0.35 + night * 0.3));
        ctx.fillStyle = grade;
        ctx.fillRect(0, 0, width, height);
        drawPatternOverlay(ctx, width, height, o, "#e0c088", true);
        break;
      }
      default: {
        // sky
        const colors = skyPalette(state);
        fillSky(ctx, width, height, colors, g.horizon);
        if (state.night > 0) {
          const make = () => {
            const layer = document.createElement("canvas");
            const scale = Math.min(2, ctx.getTransform().a || 1);
            layer.width = Math.ceil(width * scale);
            layer.height = Math.ceil(height * scale);
            const l = layer.getContext("2d");
            l.scale(scale, scale);
            for (const star of starField(width, height)) drawStar(l, star, star.a);
            return layer;
          };
          make.key = Math.round(width) + "x" + Math.round(height);
          ctx.save();
          ctx.globalAlpha = state.night;
          ctx.drawImage(cached(owner, "stars", make), 0, 0, width, height);
          ctx.restore();
          // Milky-way-like soft band at deep night.
          if (state.night > 0.6) {
            const band = ctx.createLinearGradient(width * 0.15, 0, width * 0.85, height * 0.8);
            band.addColorStop(0, "rgba(200,210,230,0)");
            band.addColorStop(0.5, rgba("#c8d2e6", 0.045 * (state.night - 0.6) * 2.5));
            band.addColorStop(1, "rgba(200,210,230,0)");
            ctx.fillStyle = band;
            ctx.fillRect(0, 0, width, height);
          }
        }
        drawPatternOverlay(ctx, width, height, o, state.night > 0.5 ? "#c9a45c" : "#f3dfb4", true);
        const sunPos = drawSunGlow(ctx, width, height, state, g.horizon, { o });
        drawMoon(ctx, width, height, o, state, g.horizon, sunPos);
        // Horizon haze.
        const haze = ctx.createLinearGradient(0, g.horizon - height * 0.18, 0, g.horizon);
        haze.addColorStop(0, rgba(colors[3], 0));
        haze.addColorStop(1, rgba(colors[3], 0.35));
        ctx.fillStyle = haze;
        ctx.fillRect(0, g.horizon - height * 0.18, width, height * 0.18);
        const make = () => buildSkyline(width, height);
        make.key = Math.round(width) + "x" + Math.round(height);
        const skyline = cached(owner, "skyline", make);
        const ground = mix(colors[0], "#03060b", 0.55);
        if (skyline && p.skyline) {
          ctx.fillStyle = mix(colors[3], ground, 0.55);
          ctx.globalAlpha = 0.32 + state.night * 0.3;
          ctx.fill(skyline.far);
          ctx.globalAlpha = 1;
          ctx.fillStyle = mix(colors[2], ground, 0.82);
          ctx.fill(skyline.near);
          // Lamps on the drum and minaret balconies after dark.
          if (state.night > 0.15) {
            ctx.fillStyle = rgba("#e9c27a", 0.55 * state.night);
            const { s, horizon } = skyline;
            for (let i = -4; i <= 4; i++) ctx.fillRect(width / 2 + i * s * 0.1 - s * 0.012, horizon - s * 0.47, s * 0.024, s * 0.05);
          }
        } else if (p.dunes) {
          ctx.fillStyle = mix(colors[3], ground, 0.6);
          ctx.beginPath();
          ctx.moveTo(0, height);
          for (let x = 0; x <= width; x += width / 48) {
            const y = g.horizon + Math.sin(x / width * 5.1 + 1) * height * 0.012 + Math.sin(x / width * 13) * height * 0.005;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.fill();
        }
        ctx.fillStyle = ground;
        ctx.fillRect(0, g.horizon + (p.skyline ? 0 : height * 0.02), width, height);
        if (p.skyline) {
          ctx.fillStyle = mix(colors[2], ground, 0.82);
          ctx.fillRect(0, g.horizon, width, height);
        }
      }
    }
    if (p.base !== "parchment" && !options.photo && !options.transparentPhoto) dither(ctx, width, height);
    ctx.restore();
    return p;
  }

  /** Drifting / breathing pattern with a slow light sweep (pattern background, fx layer). */
  function paintPattern(ctx, width, height, o, time, owner) {
    if (!window.MiqatOrnaments) return;
    const kind = o.pattern === "none" ? "khatam" : o.pattern;
    const c = patternColors(o);
    const size = Math.max(64, Math.min(width, height) * (kind === "girih" ? 0.3 : 0.14));
    const make = () => window.MiqatOrnaments.canvasPattern(ctx, kind, { size, color: c.line, width: 1.2, scale: Math.min(2, ctx.getTransform().a || 1) });
    make.key = kind + size + c.line + (ctx.getTransform().a || 1);
    const tile = cached(owner, "pattern", make);
    if (!tile?.pattern) return;
    const scale = ctx.getTransform().a || 1;
    const drift = (time / 1000) * 2.2;
    const breathe = 0.82 + 0.18 * Math.sin(time / 7000);
    ctx.save();
    tile.pattern.setTransform?.(new DOMMatrix([1 / scale, 0, 0, 1 / scale, drift % tile.width, (drift * 0.6) % tile.height]));
    ctx.globalAlpha = clamp(o.patternOpacity * 1.7) * breathe;
    ctx.fillStyle = tile.pattern;
    ctx.fillRect(0, 0, width, height);
    // Light sweep: a soft diagonal band crossing every ~40 s, brightening only the lines.
    const cycle = (time / 40000) % 1.4;
    if (cycle < 1) {
      const x = -width * 0.3 + cycle * width * 1.6;
      const sweep = ctx.createLinearGradient(x - width * 0.18, 0, x + width * 0.18, height * 0.35);
      sweep.addColorStop(0, rgba("#fff1cf", 0));
      sweep.addColorStop(0.5, rgba("#fff1cf", 0.85));
      sweep.addColorStop(1, rgba("#fff1cf", 0));
      ctx.globalCompositeOperation = "source-atop";
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  /** Draw a still of the scene into `canvas` (thumbnails, PNG export). */
  function renderStill(canvas, input = {}) {
    const o = resolve(input);
    const width = input.width || canvas.width, height = input.height || canvas.height;
    const ctx = canvas.getContext("2d");
    const scaleX = canvas.width / width, scaleY = canvas.height / height;
    const state = sky(o.now, o.sun);
    const p = plan(o);
    const draw = (photo) => {
      ctx.save();
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.clearRect(0, 0, width, height);
      paintBase(ctx, width, height, o, state, { photo, owner: canvas });
      ctx.restore();
      return canvas;
    };
    let src = p.photo?.src ?? null;
    const cors = input.cors === true;
    draw(src ? loadedImages.get((cors ? "cors:" : "") + src) : null);
    if (p.base === "adaptive") {
      const file = LANDSCAPES[landscapeKey(state)].file;
      return commonsUrl(file).then((url) => remember((cors ? "cors:" : "") + url, loadImage(url, cors)))
        .then((img) => draw(img), () => canvas);
    }
    if (!src) return Promise.resolve(canvas);
    return remember((cors ? "cors:" : "") + src, loadImage(src, cors)).then((img) => draw(img), () => draw(null));
  }

  /* ---------- Live scene ---------- */
  function mount(host, initial = {}) {
    host.replaceChildren();
    host.classList.add("scene");
    const photos = document.createElement("div");
    photos.className = "scene-photos";
    const base = document.createElement("canvas");
    base.className = "scene-base";
    const fx = document.createElement("canvas");
    fx.className = "scene-fx";
    host.append(photos, base, fx);
    const baseCtx = base.getContext("2d");
    const fxCtx = fx.getContext("2d");
    let o = resolve(initial);
    let visible = true, stopped = false;
    let width = 0, height = 0, dpr = 1;
    let baseKey = "", timer = 0, frame = 0, lastFx = 0;
    let photoState = { src: null, img: null, credit: null };
    let twinkles = [], damage = [];
    let credit = null;
    const onCredit = typeof initial.onCredit === "function" ? initial.onCredit : () => {};
    const started = performance.now();

    function animated() {
      return o.motion !== "off" && !o.lowPower && !reducedMotion.matches;
    }
    function fxFps() {
      return o.motion === "full" ? Math.min(20, Math.max(1, o.fps || 30)) : 8;
    }

    /* Pattern background: the line layer is rendered once (one tile larger than the view) and
     * blitted at integer offsets; only the moving light band is repainted between offset steps.
     * Breathing is a CSS opacity change on the canvas, which needs no repaint. */
    let patternLayer = null, patternKey = "", lastOffset = "", lastBand = null, lastOpacity = "";
    function animatePattern(time, full) {
      const t = animated() ? time - started : 0;
      const kind = o.pattern === "none" ? "khatam" : o.pattern;
      const c = patternColors(o);
      const Wd = fx.width, Hd = fx.height;
      const size = Math.max(64, Math.min(width, height) * (kind === "girih" ? 0.3 : 0.14));
      const key = [Wd, Hd, dpr, kind, size, c.line, o.patternOpacity].join("|");
      if (key !== patternKey) {
        patternKey = key;
        lastOffset = "";
        const tile = window.MiqatOrnaments?.canvasPattern(fxCtx, kind, { size, color: c.line, width: 1.2, scale: dpr });
        if (!tile?.pattern) { patternLayer = null; return; }
        patternLayer = document.createElement("canvas");
        patternLayer.width = Wd + tile.width;
        patternLayer.height = Hd + tile.height;
        patternLayer.tile = tile;
        const l = patternLayer.getContext("2d");
        l.globalAlpha = clamp(o.patternOpacity * 1.7);
        l.fillStyle = tile.pattern;
        l.fillRect(0, 0, patternLayer.width, patternLayer.height);
      }
      if (!patternLayer) return;
      const { tile } = patternLayer;
      const drift = (t / 1000) * 2.2 * dpr;
      const ox = Math.floor(drift % tile.width), oy = Math.floor((drift * 0.6) % tile.height);
      const offset = ox + "," + oy;
      const cycle = (t / 40000) % 1.4;
      let band = null;
      if (animated() && cycle < 1) {
        const center = (-0.25 + cycle * 1.5) * Wd, half = 0.2 * Wd;
        const x0 = Math.max(0, Math.floor(center - half)), x1 = Math.min(Wd, Math.ceil(center + half));
        if (x1 > x0) band = [x0, x1, center, half];
      }
      const ctx = fxCtx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      let region;
      if (full || offset !== lastOffset) {
        region = [0, Wd];
        lastOffset = offset;
      } else if (band || lastBand) {
        const spans = [band, lastBand].filter(Boolean);
        region = [Math.min(...spans.map((b) => b[0])), Math.max(...spans.map((b) => b[1]))];
      }
      if (region) {
        const [x0, x1] = region;
        ctx.clearRect(x0, 0, x1 - x0, Hd);
        ctx.drawImage(patternLayer, x0 + ox, oy, x1 - x0, Hd, x0, 0, x1 - x0, Hd);
        if (band) {
          const [b0, b1, center, half] = band;
          const sweep = ctx.createLinearGradient(center - half, 0, center + half, 0);
          sweep.addColorStop(0, rgba("#fff1cf", 0));
          sweep.addColorStop(0.5, rgba("#fff1cf", 0.5));
          sweep.addColorStop(1, rgba("#fff1cf", 0));
          ctx.save();
          ctx.globalCompositeOperation = "source-atop";
          ctx.fillStyle = sweep;
          ctx.fillRect(b0, 0, b1 - b0, Hd);
          ctx.restore();
        }
      }
      lastBand = band;
      const opacity = animated() ? (0.82 + 0.18 * Math.sin(t / 7000)).toFixed(2) : "1";
      if (opacity !== lastOpacity) {
        lastOpacity = opacity;
        fx.style.opacity = opacity;
      }
    }
    function measure() {
      const rect = host.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
      const ratio = o.lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      if (w === width && h === height && ratio === dpr) return false;
      width = w; height = h; dpr = ratio;
      for (const canvas of [base, fx]) {
        canvas.width = Math.ceil(w * ratio);
        canvas.height = Math.ceil(h * ratio);
      }
      const stars = starField(w, h);
      twinkles = stars.filter((s) => s.r > 0.75).slice(0, o.motion === "full" ? 70 : 40);
      return true;
    }

    function setCredit(next) {
      const key = JSON.stringify(next);
      if (key === JSON.stringify(credit)) return;
      credit = next;
      onCredit(credit);
    }

    function showPhoto(src, nextCredit) {
      if (photoState.src === src) return;
      photoState = { src, img: null, credit: nextCredit };
      if (!src) {
        photos.replaceChildren();
        setCredit(null);
        return;
      }
      const state = photoState;
      const img = new Image();
      img.alt = "";
      img.decoding = "async";
      img.className = "scene-photo";
      img.onload = () => {
        if (photoState !== state) return;
        state.img = img;
        const previous = [...photos.children];
        photos.append(img);
        requestAnimationFrame(() => img.classList.add("shown"));
        setTimeout(() => previous.forEach((node) => node.remove()), 1600);
        kenBurns(img, true);
        setCredit(nextCredit);
        baseKey = "";
        paint();
      };
      img.onerror = () => {
        if (photoState === state) setCredit(null);
      };
      img.src = src;
    }

    function kenBurns(img, first) {
      if (!img) return;
      if (!animated() || !visible) {
        img.style.transition = "none";
        img.style.transform = "scale(1.02)";
        return;
      }
      const random = Math.random;
      const scale = 1.04 + random() * 0.06;
      const x = (random() - 0.5) * 3, y = (random() - 0.5) * 2;
      const seconds = o.motion === "full" ? 45 : 90;
      img.style.transition = first ? "none" : `transform ${seconds}s linear`;
      img.style.transform = `scale(${scale.toFixed(3)}) translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`;
    }

    let adaptiveWant = null;
    function syncPhoto(state) {
      const p = plan(o);
      if (p.photo) {
        adaptiveWant = null;
        showPhoto(p.photo.src, p.photo.credit ? { text: p.photo.credit.text, href: p.photo.credit.href } : null);
      } else if (p.base === "adaptive") {
        const phase = LANDSCAPES[landscapeKey(state)];
        const want = "commons:" + phase.file;
        if (adaptiveWant === want) return;
        adaptiveWant = want;
        commonsUrl(phase.file).then((url) => {
          if (adaptiveWant !== want || stopped) return;
          showPhoto(url, {
            text: "Photo: " + phase.author + " · Public domain · Wikimedia Commons",
            href: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(phase.file.replace(/ /g, "_")),
          });
        }).catch(() => {});
      } else {
        adaptiveWant = null;
        showPhoto(null, null);
      }
    }

    function paint(force = false) {
      if (stopped || !baseCtx) return;
      const resized = measure();
      const state = sky(o.now, o.sun);
      host.dataset.phase = state.phase;
      host.dataset.base = plan(o).base;
      syncPhoto(state);
      const p = plan(o);
      const sunKey = Math.round(state.altitude * 4) + ":" + Math.round(state.fraction * 400);
      const key = [width, height, dpr, JSON.stringify({ ...o, now: 0, sun: 0, fps: 0 }), p.base === "pattern" ? "" : sunKey,
        o.hijriDay, !!photoState.img, o.sun?.days?.length].join("|");
      if (force || resized || key !== baseKey) {
        baseKey = key;
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        baseCtx.clearRect(0, 0, width, height);
        paintBase(baseCtx, width, height, o, state, { fx: true, transparentPhoto: !!photoState.img, owner: base });
        // Photos live in the DOM (compositor Ken Burns); the canvas then only adds the grade.
        drawFx(performance.now(), true);
      }
      schedule();
    }

    function drawFx(time, full) {
      if (!fxCtx) return;
      const p = plan(o);
      const state = sky(o.now, o.sun);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = time - started;
      if (p.base === "pattern") {
        animatePattern(time, full);
        return;
      }
      if (lastOpacity) {
        fx.style.opacity = "";
        lastOpacity = "";
        patternKey = "";
      }
      const twinkling = p.base === "sky" && state.night > 0.05;
      if (full || !twinkling) {
        fxCtx.clearRect(0, 0, width, height);
        damage = [];
      }
      if (!twinkling) return;
      for (const r of damage) fxCtx.clearRect(r[0], r[1], r[2], r[3]);
      damage = [];
      if (!animated()) return;
      for (const star of twinkles) {
        const v = Math.sin(t / 1000 * star.speed + star.phase);
        if (v < 0.3) continue;
        const pad = star.r * 3 + 2;
        drawStar(fxCtx, star, state.night * (v - 0.3) * 0.9);
        damage.push([star.x - pad, star.y - pad, pad * 2, pad * 2]);
      }
      fxCtx.globalAlpha = 1;
      // Rare shooting star in full motion at deep night.
      if (o.motion === "full" && state.night > 0.8) {
        const period = 47000, local = t % period;
        if (local < 900) {
          const seedRandom = mulberry(Math.floor(t / period));
          const sx = width * (0.2 + seedRandom() * 0.6), sy = height * (0.08 + seedRandom() * 0.25);
          const k = local / 900, len = width * 0.12;
          const hx = sx + len * k, hy = sy + len * 0.35 * k;
          const trail = fxCtx.createLinearGradient(hx - len * 0.4, hy - len * 0.14, hx, hy);
          trail.addColorStop(0, "rgba(240,235,220,0)");
          trail.addColorStop(1, rgba("#f0ebdc", 0.7 * (1 - k)));
          fxCtx.strokeStyle = trail;
          fxCtx.lineWidth = 1.2;
          fxCtx.beginPath();
          fxCtx.moveTo(hx - len * 0.4, hy - len * 0.14);
          fxCtx.lineTo(hx, hy);
          fxCtx.stroke();
          damage.push([hx - len * 0.45, hy - len * 0.2, len * 0.5, len * 0.25]);
        }
      }
    }

    function loop() {
      timer = 0;
      if (stopped || !visible || !animated()) return;
      frame = requestAnimationFrame((time) => {
        frame = 0;
        lastFx = time;
        drawFx(time, false);
        schedule();
      });
    }
    function schedule() {
      if (timer || frame || stopped || !visible || !animated()) return;
      const p = plan(o);
      const state = sky(o.now, o.sun);
      if (p.base !== "pattern" && !(p.base === "sky" && state.night > 0.05)) return;
      timer = setTimeout(loop, Math.max(0, 1000 / fxFps() - (performance.now() - lastFx)));
    }
    function cancel() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      timer = frame = 0;
    }

    let kenTimer = setInterval(() => kenBurns(photoState.img, false), 30000);
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => paint()) : null;
    resize?.observe(host);
    const motionChange = () => { baseKey = ""; cancel(); paint(true); kenBurns(photoState.img, false); };
    reducedMotion.addEventListener?.("change", motionChange);
    paint(true);

    return {
      get credit() { return credit; },
      update(next) {
        const merged = resolve({ ...o, ...next });
        const motionChanged = merged.motion !== o.motion || merged.lowPower !== o.lowPower;
        o = merged;
        if (motionChanged) {
          cancel();
          kenBurns(photoState.img, false);
        }
        paint();
      },
      setTime(now) {
        if (now === o.now) return;
        o.now = now;
        paint();
      },
      render() { paint(); },
      sky() { return sky(o.now, o.sun); },
      setVisible(next) {
        if (next === visible) return;
        visible = next;
        cancel();
        if (visible) {
          kenBurns(photoState.img, false);
          paint();
        } else if (photoState.img) {
          // Freeze the Ken Burns transition where it is.
          const current = getComputedStyle(photoState.img).transform;
          photoState.img.style.transition = "none";
          photoState.img.style.transform = current;
        }
      },
      /** Still of the current scene (CORS-safe photo when available) into a canvas. */
      still(canvas, extra = {}) {
        return renderStill(canvas, { ...o, ...extra });
      },
      stop() {
        stopped = true;
        cancel();
        clearInterval(kenTimer);
        resize?.disconnect();
        reducedMotion.removeEventListener?.("change", motionChange);
        host.replaceChildren();
      },
    };
  }

  window.SalahScene = Object.freeze({ mount, renderStill, sky, sunFromSchedule, LANDSCAPES, COURTYARD });
})();
