// Code-drawn Islamic geometry for the studio: star patterns and arches.
// Star patterns use Hankin's "polygons in contact" method: rays leave every edge midpoint
// of a tiling at a contact angle θ and stop where they meet the ray from the neighbouring
// edge. Animating θ makes the pattern "breathe" between related star families.
(() => {
  const TAU = Math.PI * 2;

  /** Regular polygon vertices. */
  function regular(cx, cy, n, radius, rotation) {
    return Array.from({ length: n }, (_, i) => {
      const a = rotation + (i * TAU) / n;
      return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
    });
  }

  /**
   * Polygons of a periodic tiling covering a disc of `radius` around the origin.
   * kind: "khatam" (4.8.8 → 8-point stars), "girih" (4.6.12 → 12-fold rosettes),
   *       "hex" (6.6.6 → hexagrams), "square" (4.4.4.4 → rumi grid).
   */
  function tiling(kind, size, radius) {
    const out = [];
    const R2 = (radius + size * 2) ** 2;
    const inside = (x, y) => x * x + y * y <= R2;
    if (kind === "khatam") {
      const e = size / (1 + Math.SQRT2);
      const Ro = e / (2 * Math.sin(Math.PI / 8));
      const n = Math.ceil(radius / size) + 2;
      for (let i = -n; i <= n; i++)
        for (let j = -n; j <= n; j++) {
          const x = i * size, y = j * size;
          if (inside(x, y)) out.push(regular(x, y, 8, Ro, Math.PI / 8));
          const sx = x + size / 2, sy = y + size / 2;
          if (inside(sx, sy)) out.push(regular(sx, sy, 4, e / Math.SQRT2, 0));
        }
    } else if (kind === "girih") {
      const e = size / (3 + Math.sqrt(3)); // size = lattice spacing d
      const R12 = e / (2 * Math.sin(Math.PI / 12));
      const a12 = (e * (2 + Math.sqrt(3))) / 2;
      const d = 2 * a12 + e;
      const n = Math.ceil(radius / d) + 2;
      const h = (d * Math.sqrt(3)) / 2;
      for (let j = -n; j <= n; j++)
        for (let i = -n - Math.abs(j); i <= n + Math.abs(j); i++) {
          const x = i * d + (j * d) / 2, y = j * h;
          if (!inside(x, y)) continue;
          out.push(regular(x, y, 12, R12, Math.PI / 12));
          for (const dir of [0, 1, 2]) {
            const a = (dir * Math.PI) / 3;
            out.push(regular(x + (Math.cos(a) * d) / 2, y + (Math.sin(a) * d) / 2, 4, e / Math.SQRT2, a + Math.PI / 4));
          }
          // Two hexagons per lattice point (up and down triangles).
          for (const a of [Math.PI / 6, -Math.PI / 6]) {
            const r = d / Math.sqrt(3);
            out.push(regular(x + Math.cos(a) * r, y + Math.sin(a) * r, 6, e, 0));
          }
        }
    } else if (kind === "hex") {
      const r = size / Math.sqrt(3);
      const n = Math.ceil(radius / size) + 2;
      for (let j = -n; j <= n; j++)
        for (let i = -n - Math.abs(j); i <= n + Math.abs(j); i++) {
          const x = i * size + (j * size) / 2, y = (j * size * Math.sqrt(3)) / 2;
          if (inside(x, y)) out.push(regular(x, y, 6, r, Math.PI / 6));
        }
    } else {
      const n = Math.ceil(radius / size) + 2;
      for (let i = -n; i <= n; i++)
        for (let j = -n; j <= n; j++) {
          const x = i * size, y = j * size;
          if (inside(x, y)) out.push(regular(x, y, 4, size / Math.SQRT2, Math.PI / 4));
        }
    }
    return out;
  }

  function intersect(p, r, q, s) {
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den;
    const u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den;
    return t > 0 && u > 0 ? [p[0] + r[0] * t, p[1] + r[1] * t] : null;
  }

  /** Append Hankin star segments for `polygons` at contact angle `theta` (radians) to a path. */
  function hankin(path, polygons, theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    for (const poly of polygons) {
      const n = poly.length;
      // Orientation-independent inward normal.
      let area = 0;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        area += a[0] * b[1] - b[0] * a[1];
      }
      const sign = area > 0 ? 1 : -1;
      const mids = [], fwd = [], back = [];
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const nn = [-u[1] * sign, u[0] * sign];
        mids.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        fwd.push([c * u[0] + s * nn[0], c * u[1] + s * nn[1]]);
        back.push([-c * u[0] + s * nn[0], -c * u[1] + s * nn[1]]);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x = intersect(mids[i], fwd[i], mids[j], back[j]);
        if (!x) continue;
        path.moveTo(mids[i][0], mids[i][1]);
        path.lineTo(x[0], x[1]);
        path.lineTo(mids[j][0], mids[j][1]);
      }
    }
    return path;
  }

  /**
   * Pointed (two-centred) Ottoman arch: springs at y = top + archH, apex at `top`.
   * Returns a Path2D (or traces into ctx when `ctx` is a CanvasRenderingContext2D).
   */
  function archPath(x, y, w, h, pointiness = 0.62, path = new Path2D()) {
    const r = Math.max(w / 2 + 0.01, w * pointiness);
    const archH = Math.sqrt(r * r - (r - w / 2) ** 2);
    const spring = y + archH;
    const leftC = x + r, rightC = x + w - r;
    const angle = Math.acos((r - w / 2) / r);
    path.moveTo(x, y + h);
    path.lineTo(x, spring);
    path.arc(leftC, spring, r, Math.PI, Math.PI + angle, false);
    path.arc(rightC, spring, r, -angle, 0, false);
    path.lineTo(x + w, y + h);
    path.closePath();
    return path;
  }
  archPath.height = (w, pointiness = 0.62) => {
    const r = Math.max(w / 2 + 0.01, w * pointiness);
    return Math.sqrt(r * r - (r - w / 2) ** 2);
  };

  /** Polygon string (percentages) for CSS clip-path arches of a given aspect (w/h). */
  function archPolygon(aspect, pointiness = 0.62, steps = 18) {
    const w = 100, h = 100 / aspect;
    const r = w * pointiness, archH = archPath.height(w, pointiness);
    const angle = Math.acos((r - w / 2) / r);
    const pts = [[0, h], [0, archH]];
    for (let i = 1; i <= steps; i++) {
      const a = Math.PI + (angle * i) / steps;
      pts.push([r + r * Math.cos(a), archH + r * Math.sin(a)]);
    }
    for (let i = 1; i <= steps; i++) {
      const a = -angle + (angle * i) / steps;
      pts.push([w - r + r * Math.cos(a), archH + r * Math.sin(a)]);
    }
    pts.push([w, h]);
    return "polygon(" + pts.map(([px, py]) => `${px.toFixed(2)}% ${((py / h) * 100).toFixed(2)}%`).join(",") + ")";
  }

  /** Simple {n/k} star polygon. */
  function starPolygon(path, cx, cy, r, n, k, rot = 0) {
    for (let i = 0; i <= n; i++) {
      const a = rot + (((i * k) % n) * TAU) / n;
      const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a);
      if (i === 0) path.moveTo(px, py);
      else path.lineTo(px, py);
    }
    return path;
  }

  // ── Colour helpers ─────────────────────────────────────────────────────────
  function hex(c) {
    const v = parseInt(c.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  function rgba(c, alpha) {
    const [r, g, b] = hex(c);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /** Sky keyframes keyed by a "sun" value: -1 deep night, 0 horizon, 1 noon. */
  const SKY = [
    { at: -1, top: "#0b1a2a", mid: "#15293d", low: "#223a52" },
    { at: -0.45, top: "#1a2c48", mid: "#3a4a6c", low: "#8a6f80" },
    { at: 0, top: "#3f6f94", mid: "#9db6c6", low: "#efc79a" },
    { at: 0.35, top: "#4f86a6", mid: "#a9c7d8", low: "#e9e6da" },
    { at: 1, top: "#3d7aa0", mid: "#8db6cd", low: "#e6eff4" },
  ];
  const EVENING = { low: "#d98e6a", mid: "#b78f96" };

  /** Sky colours for a sun value (-1..1) and whether it is evening. */
  function skyColors(sun, evening, dark) {
    let a = SKY[0], b = SKY[SKY.length - 1];
    for (let i = 0; i < SKY.length - 1; i++)
      if (sun >= SKY[i].at && sun <= SKY[i + 1].at) { a = SKY[i]; b = SKY[i + 1]; break; }
    const t = b.at === a.at ? 0 : (sun - a.at) / (b.at - a.at);
    let top = mix(a.top, b.top, t), mid = mix(a.mid, b.mid, t), low = mix(a.low, b.low, t);
    if (evening) {
      const glow = Math.max(0, 1 - Math.abs(sun + 0.05) / 0.5);
      low = mix(low, EVENING.low, glow * 0.75);
      mid = mix(mid, EVENING.mid, glow * 0.45);
    }
    if (dark) {
      top = mix(top, "#0b1322", 0.42);
      mid = mix(mid, "#13233a", 0.34);
      low = mix(low, "#1d3a55", 0.22);
    }
    return { top, mid, low };
  }

  /**
   * Sun value and phase from a schedule day: -1 night … 0 horizon … 1 solar noon.
   * day: ScheduleDay ({times:{Fajr,Sunrise,Dhuhr,Maghrib,Isha}, sunset, solarNoon}).
   */
  function sunState(day, now) {
    const t = day?.times;
    if (!t || t.Sunrise == null || day.sunset == null) return { sun: 0.5, evening: false, phase: "day" };
    const fajr = t.Fajr ?? t.Sunrise - 90 * 60e3;
    const isha = t.Isha ?? day.sunset + 90 * 60e3;
    const noon = day.solarNoon;
    const ease = (x) => Math.sin((Math.max(0, Math.min(1, x)) * Math.PI) / 2);
    if (now < fajr) return { sun: -1, evening: false, phase: "night" };
    if (now < t.Sunrise) return { sun: -1 + (now - fajr) / (t.Sunrise - fajr), evening: false, phase: "fajr" };
    if (now < noon) return { sun: ease((now - t.Sunrise) / (noon - t.Sunrise)), evening: false, phase: "morning" };
    if (now < day.sunset) return { sun: ease((day.sunset - now) / (day.sunset - noon)), evening: true, phase: t.Asr != null && now >= t.Asr ? "asr" : "afternoon" };
    if (now < isha) return { sun: -(now - day.sunset) / (isha - day.sunset), evening: true, phase: "maghrib" };
    return { sun: -1, evening: true, phase: "night" };
  }

  // ── Tile motifs (SVG data URIs for CSS) ────────────────────────────────────
  // Tile bands and card corners use small repeatable khatam tiles generated here,
  // so the motifs need no image files. Each theme gets its own glaze colours.
  const f = (n) => +n.toFixed(2);
  const pts = (list) => list.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");
  /** Eight-point khatam star (two overlapping squares) as SVG polygons. */
  function khatamSvg(cx, cy, r, { stroke, sw = 0.8, fill = "none", so = 1, fo = 1 }) {
    return [0, Math.PI / 4].map((rot) =>
      `<polygon points="${pts(regular(cx, cy, 4, r, rot))}" fill="${fill}" fill-opacity="${fo}" stroke="${stroke}" stroke-opacity="${so}" stroke-width="${sw}"/>`).join("");
  }
  function diamondSvg(cx, cy, r, color, opacity) {
    return `<polygon points="${pts(regular(cx, cy, 4, r, 0))}" fill="${color}" fill-opacity="${opacity}"/>`;
  }
  const svgUrl = (w, h, body) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}")`;

  /** Narrow tile band: stars on a glazed ground between two hairlines. */
  function bandMotif({ w = 18, h = 9, ground, line, star }) {
    const c = h / 2;
    let body = `<rect width="${w}" height="${h}" fill="${ground}"/>`;
    body += `<path d="M0 .5H${w}M0 ${h - 0.5}H${w}" stroke="${line}" stroke-width="1" stroke-opacity=".75"/>`;
    body += khatamSvg(w / 2, c, h * 0.34, { stroke: line, fill: star, fo: 0.9, sw: 0.6 });
    body += diamondSvg(0, c, h * 0.16, line, 0.8) + diamondSvg(w, c, h * 0.16, line, 0.8);
    return svgUrl(w, h, body);
  }
  /** Small gold rosette for card corners and headings. */
  function starMotif({ size = 13, color, core }) {
    const c = size / 2;
    let body = khatamSvg(c, c, size * 0.42, { stroke: color, fill: color, sw: 0.6 });
    body += `<circle cx="${c}" cy="${c}" r="${f(size * 0.13)}" fill="${core}"/>`;
    return svgUrl(size, size, body);
  }
  const MOTIF_THEMES = {
    light: {
      band: { ground: "#1f4f86", line: "#d8bd85", star: "#3c8f8d" },
      bandSoft: { ground: "#e4ecef", line: "#b8893f", star: "#bcd6dc" },
      star: { color: "#b8893f", core: "#fffdf8" },
    },
    dark: {
      band: { ground: "#411c23", line: "#c9a45c", star: "#ad8957" },
      bandSoft: { ground: "#352419", line: "#8f7442", star: "#725736" },
      star: { color: "#c9a45c", core: "#1a1d24" },
    },
  };
  /** CSS custom properties (--m-*) for both themes; injected once as a <style> element. */
  function motifCss() {
    const block = (t) => [
      `--m-band:${bandMotif(t.band)}`, `--m-band-soft:${bandMotif(t.bandSoft)}`, `--m-star:${starMotif(t.star)}`,
    ].join(";");
    return `:root{${block(MOTIF_THEMES.light)}}:root[data-theme="dark"]{${block(MOTIF_THEMES.dark)}}`;
  }
  if (typeof document !== "undefined" && !document.getElementById("miqat-motifs")) {
    const style = document.createElement("style");
    style.id = "miqat-motifs";
    style.textContent = motifCss();
    document.head.append(style);
  }

  window.MiqatGeometry = {
    TAU, regular, tiling, hankin, archPath, archPolygon, starPolygon,
    mix, rgba, hex, skyColors, sunState, bandMotif, starMotif, motifCss,
  };
})();
