/* Prayer wallpaper ornaments: every motif here is generated from geometry at runtime.
 * - Star patterns use Hankin's "polygons in contact" construction on semi-regular tilings
 *   (4.8.8 → khatam 8-point stars, 4.6.12 → girih 12-point rosettes) plus an Ottoman ogival lattice.
 * - Pointed (two-centred) arches, khatam tile bands and tezhip-style corner pieces for frames.
 * Output is SVG path data, so the same geometry serves inline SVG, CSS data: URIs and canvas Path2D.
 */
(() => {
  const TAU = Math.PI * 2;
  const n2 = (value) => Math.round(value * 100) / 100;
  const pt = ([x, y]) => n2(x) + " " + n2(y);

  function polygon(cx, cy, sides, radius, rotation) {
    return Array.from({ length: sides }, (_, i) => {
      const angle = rotation + (i * TAU) / sides;
      return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
    });
  }

  /** Hankin construction: two rays leave each edge midpoint at `theta` and stop where they meet. */
  function hankin(vertices, theta) {
    const count = vertices.length;
    const cx = vertices.reduce((sum, v) => sum + v[0], 0) / count;
    const cy = vertices.reduce((sum, v) => sum + v[1], 0) / count;
    const edges = vertices.map((a, i) => {
      const b = vertices[(i + 1) % count];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const d = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let normal = [-d[1], d[0]];
      if (normal[0] * (cx - m[0]) + normal[1] * (cy - m[1]) < 0) normal = [-normal[0], -normal[1]];
      return { m, d, normal };
    });
    const cos = Math.cos(theta), sin = Math.sin(theta);
    let path = "";
    edges.forEach((edge, i) => {
      const next = edges[(i + 1) % count];
      const a = [cos * edge.d[0] + sin * edge.normal[0], cos * edge.d[1] + sin * edge.normal[1]];
      const b = [-cos * next.d[0] + sin * next.normal[0], -cos * next.d[1] + sin * next.normal[1]];
      const det = a[0] * -b[1] - a[1] * -b[0];
      if (Math.abs(det) < 1e-9) return;
      const dx = next.m[0] - edge.m[0], dy = next.m[1] - edge.m[1];
      const t = (dx * -b[1] - dy * -b[0]) / det;
      if (t <= 0) return;
      const p = [edge.m[0] + a[0] * t, edge.m[1] + a[1] * t];
      path += "M" + pt(edge.m) + "L" + pt(p) + "L" + pt(next.m);
    });
    return path;
  }

  /** Repeating tiles. Each returns { width, height, d } in tile units (scaled by `size`). */
  const tiles = {
    khatam(size = 60, theta = (67.5 * Math.PI) / 180) {
      // 4.8.8 tiling: an octagon per cell, squares at the corners. Edge L, period s = L(1+√2).
      const s = size, L = s / (1 + Math.SQRT2);
      let d = hankin(polygon(s / 2, s / 2, 8, L / (2 * Math.sin(Math.PI / 8)), Math.PI / 8), theta);
      for (const [x, y] of [[0, 0], [s, 0], [0, s], [s, s]]) d += hankin(polygon(x, y, 4, L / Math.SQRT2, 0), theta);
      return { width: s, height: s, d };
    },
    girih(size = 120, theta = (75 * Math.PI) / 180) {
      // 4.6.12 tiling: dodecagons on a triangular lattice, squares and hexagons between them.
      const L = size / (3 + Math.sqrt(3));
      const D = size, H = D * Math.sqrt(3);
      const R12 = L / (2 * Math.sin(Math.PI / 12));
      let d = "";
      const inside = (x, y, r) => x + r > 0 && x - r < D && y + r > 0 && y - r < H;
      const lattice = [];
      for (let b = -2; b <= 4; b++) for (let a = -2; a <= 3; a++) lattice.push([a * D + (b * D) / 2, (b * H) / 2]);
      const points = lattice.filter(([x, y]) => x > -1.6 * D && x < 2.6 * D);
      for (const [x, y] of points) {
        if (inside(x, y, R12)) d += hankin(polygon(x, y, 12, R12, Math.PI / 12), theta);
        for (const [ox, oy] of [[D, 0], [D / 2, H / 2], [-D / 2, H / 2]]) {
          const mx = x + ox / 2, my = y + oy / 2, angle = Math.atan2(oy, ox);
          if (inside(mx, my, L)) d += hankin(polygon(mx, my, 4, L / Math.SQRT2, angle + Math.PI / 4), theta);
        }
        for (const [cx, cy] of [[x + D / 2, y + H / 6], [x, y + H / 3]]) {
          if (inside(cx, cy, L)) d += hankin(polygon(cx, cy, 6, L, 0), theta);
        }
      }
      return { width: D, height: H, d };
    },
    "rumi-grid"(size = 70) {
      // Ottoman ogival (çatma) lattice: mirrored pointed waves with a four-petal flower per cell.
      const w = size, h = size * 1.5, A = w / 2, steps = 24;
      const wave = (t) => {
        const s = Math.sin(t * TAU);
        return Math.sign(s) * Math.abs(s) ** 0.72;
      };
      let d = "";
      for (const column of [0, 1]) {
        for (const sign of [1, -1]) {
          d += "M";
          for (let i = 0; i <= steps; i++) {
            const y = (i / steps) * h;
            d += (i ? "L" : "") + pt([column * w + sign * A * wave(i / steps), y]);
          }
        }
      }
      const flower = (x, y, r) => {
        let f = "";
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          const tip = [x + Math.cos(a) * r, y + Math.sin(a) * r];
          const c1 = [x + Math.cos(a - 0.6) * r * 0.75, y + Math.sin(a - 0.6) * r * 0.75];
          const c2 = [x + Math.cos(a + 0.6) * r * 0.75, y + Math.sin(a + 0.6) * r * 0.75];
          f += "M" + pt([x, y]) + "Q" + pt(c1) + " " + pt(tip) + "Q" + pt(c2) + " " + pt([x, y]);
        }
        return f;
      };
      d += flower(w / 2, (3 * h) / 4, w * 0.14) + flower(0, h / 4, w * 0.14) + flower(w, h / 4, w * 0.14);
      return { width: w, height: h, d };
    },
  };

  function tile(kind, size, theta) {
    const make = tiles[kind];
    return make ? make(size, theta === undefined ? undefined : (theta * Math.PI) / 180) : null;
  }

  function encode(svg) {
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, "%27").replace(/"/g, "%22") + '")';
  }

  /** CSS background value for a repeating star pattern. */
  function patternCSS(kind, { size = 60, color = "#c9a45c", width = 1, opacity = 1 } = {}) {
    const t = tile(kind, size);
    if (!t) return "none";
    return encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${n2(t.width)}" height="${n2(t.height)}" viewBox="0 0 ${n2(t.width)} ${n2(t.height)}"><path d="${t.d}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
  }

  /** Eight-point star {8/3} path, used for medallions, apex keystones and list markers. */
  function starPath(cx, cy, outer, inner = outer * 0.54, points = 8, rotation = -Math.PI / 2) {
    let d = "";
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = rotation + (i * Math.PI) / points;
      d += (i ? "L" : "M") + pt([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return d + "Z";
  }

  /** Khatam tile band (repeat-x): interlaced 8-point stars between double rules. */
  function bandCSS({ height = 18, color = "#c9a45c", opacity = 1 } = {}) {
    const h = height, w = h * 1.25, mid = h / 2;
    const star = starPath(w / 2, mid, h * 0.34, h * 0.2) + starPath(w / 2, mid, h * 0.34, h * 0.2, 8, -Math.PI / 2 + Math.PI / 8);
    const diamond = (x) => `M${n2(x)} ${n2(mid - h * 0.12)}L${n2(x + h * 0.12)} ${n2(mid)}L${n2(x)} ${n2(mid + h * 0.12)}L${n2(x - h * 0.12)} ${n2(mid)}Z`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}" height="${n2(h)}" viewBox="0 0 ${n2(w)} ${n2(h)}"><g fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="0.8"><path d="M0 0.6H${n2(w)}M0 2.4H${n2(w)}M0 ${n2(h - 0.6)}H${n2(w)}M0 ${n2(h - 2.4)}H${n2(w)}"/><path d="${star}"/><path d="${diamond(0)}${diamond(w)}"/></g><circle cx="${n2(w / 2)}" cy="${n2(mid)}" r="${n2(h * 0.06)}" fill="${color}" fill-opacity="${opacity}"/></svg>`;
    return encode(svg);
  }

  /** Two-centred pointed arch, vertically compressed (elliptical arcs) when `maxRise` caps the head.
   * Returns path data for a panel x,y,w,h with the arch head on top; `inset` gives a concentric copy. */
  function archPath(x, y, w, h, { ratio = 0.62, inset = 0, maxRise = Infinity, closed = true } = {}) {
    const r = ratio * w;
    const dx = w / 2 - r;
    const fullRise = Math.sqrt(Math.max(0, r * r - dx * dx));
    const k = Math.min(1, maxRise / fullRise);
    const rx = r - inset, ry = r * k - inset;
    const spring = y + fullRise * k;
    const apexY = spring - ry * Math.sqrt(Math.max(0, 1 - (dx / rx) ** 2));
    const left = x + inset, right = x + w - inset, bottom = y + h - inset, mid = x + w / 2;
    const arc = (to) => "A" + n2(rx) + " " + n2(ry) + " 0 0 1 " + pt(to);
    const head = "M" + pt([left, bottom]) + "L" + pt([left, spring]) + arc([mid, apexY]) + arc([right, spring]) + "L" + pt([right, bottom]);
    return { d: closed ? head + "Z" : head, apex: [mid, apexY], spring, rise: fullRise * k };
  }

  /** Quarter tezhip corner in a 100×100 box (corner at 0,0): lobed medallion, petals, rumi scrolls. */
  function tezhipCorner() {
    let lobes = "M0 40";
    const lobeCount = 5;
    for (let i = 0; i < lobeCount; i++) {
      const a0 = Math.PI / 2 - (i * Math.PI) / 2 / lobeCount;
      const a1 = Math.PI / 2 - ((i + 1) * Math.PI) / 2 / lobeCount;
      const am = (a0 + a1) / 2;
      const p1 = [40 * Math.cos(a1), 40 * Math.sin(a1)];
      const c = [49 * Math.cos(am), 49 * Math.sin(am)];
      lobes += "Q" + pt(c) + " " + pt(p1);
    }
    lobes += "L0 0Z";
    let petals = "";
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * Math.PI) / 2 / 4;
      const tip = [31 * Math.cos(a), 31 * Math.sin(a)];
      const base = [9 * Math.cos(a), 9 * Math.sin(a)];
      const side = (s) => [20 * Math.cos(a + s * 0.17), 20 * Math.sin(a + s * 0.17)];
      petals += "M" + pt(base) + "Q" + pt(side(1)) + " " + pt(tip) + "Q" + pt(side(-1)) + " " + pt(base) + "Z";
    }
    // Rumi scroll along an edge: S-curve that ends in a curl, with a split-leaf spur.
    const scroll = (flip) => {
      const P = ([x, y]) => (flip ? [y, x] : [x, y]);
      return "M" + pt(P([44, 7])) + "C" + pt(P([58, 1])) + " " + pt(P([70, 14])) + " " + pt(P([82, 8])) +
        "C" + pt(P([92, 3])) + " " + pt(P([96, 12])) + " " + pt(P([89, 15])) +
        "C" + pt(P([84, 17])) + " " + pt(P([82, 11])) + " " + pt(P([87, 10])) +
        "M" + pt(P([62, 7])) + "C" + pt(P([64, 18])) + " " + pt(P([74, 22])) + " " + pt(P([77, 18])) +
        "C" + pt(P([72, 18])) + " " + pt(P([68, 14])) + " " + pt(P([66, 8]));
    };
    return {
      fill: lobes + petals,
      line: "M0 21A21 21 0 0 0 21 0M0 13A13 13 0 0 0 13 0" + scroll(false) + scroll(true),
      dots: [[46, 46], [100, 4], [4, 100]],
    };
  }

  function cornerSVG({ color = "#c9a45c", fillOpacity = 0.28, lineOpacity = 0.75 } = {}) {
    const c = tezhipCorner();
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${c.fill}" fill="${color}" fill-opacity="${fillOpacity}" stroke="${color}" stroke-opacity="${lineOpacity}" stroke-width="0.9"/><path d="${c.line}" fill="none" stroke="${color}" stroke-opacity="${lineOpacity}" stroke-width="1.1" stroke-linecap="round"/>${c.dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${color}" fill-opacity="${lineOpacity}"/>`).join("")}</svg>`;
  }

  function cornerCSS(options) {
    return encode(cornerSVG(options));
  }

  /** Small rosette mark (8-point star in a circle) as inline SVG markup. */
  function rosetteSVG(size = 12) {
    return `<svg viewBox="-10 -10 20 20" width="${size}" height="${size}" aria-hidden="true" class="orn-rosette"><path d="${starPath(0, 0, 9, 5.2)}${starPath(0, 0, 9, 5.2, 8, -Math.PI / 2 + Math.PI / 8)}" fill="none" stroke="currentColor" stroke-width="1.1"/><circle r="2" fill="currentColor"/></svg>`;
  }

  /** Arch-headed frame for an element: double gold hairline + keystone star; redrawn on resize. */
  const frames = new WeakMap();
  function archFrameMarkup(w, h, { ratio = 0.62, gap = 6, max = 0.34 } = {}) {
    if (w < 20 || h < 20) return "";
    // Keep the arch head proportionate on wide panels by capping its rise.
    const shape = { ratio, maxRise: Math.min(h * max, w * 0.62) };
    const outer = archPath(0.5, 0.5, w - 1, h - 1, shape);
    const inner = archPath(0.5, 0.5, w - 1, h - 1, { ...shape, inset: gap });
    const [ax, ay] = outer.apex;
    const star = starPath(ax, ay + gap * 0.5, gap * 1.35, gap * 0.75) + starPath(ax, ay + gap * 0.5, gap * 1.35, gap * 0.75, 8, -Math.PI / 2 + Math.PI / 8);
    return `<svg class="orn-arch" width="${n2(w)}" height="${n2(h)}" viewBox="0 0 ${n2(w)} ${n2(h)}" aria-hidden="true" focusable="false">
      <path class="orn-arch-fill" d="${outer.d}"/>
      <path class="orn-arch-line" d="${outer.d}"/>
      <path class="orn-arch-line orn-arch-inner" d="${inner.d}"/>
      <path class="orn-arch-key" d="${star}"/>
    </svg>`;
  }

  function attachArch(element, options = {}) {
    const previous = frames.get(element);
    if (previous) {
      previous.options = options;
      previous.draw();
      return previous;
    }
    const layer = document.createElement("div");
    layer.className = "orn-layer";
    layer.setAttribute("aria-hidden", "true");
    element.prepend(layer);
    const state = {
      options,
      key: "",
      draw() {
        const w = Math.round(element.clientWidth), h = Math.round(element.clientHeight);
        const key = w + "x" + h + JSON.stringify(state.options);
        if (key === state.key) return;
        state.key = key;
        layer.innerHTML = archFrameMarkup(w, h, state.options);
      },
      dispose() {
        observer?.disconnect();
        layer.remove();
        frames.delete(element);
      },
    };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => state.draw()) : null;
    observer?.observe(element);
    frames.set(element, state);
    state.draw();
    return state;
  }

  /** Canvas helpers for scene.js. */
  function canvasPattern(ctx, kind, { size = 60, color = "#c9a45c", width = 1, scale = 1 } = {}) {
    const t = tile(kind, size);
    if (!t || typeof Path2D !== "function") return null;
    const w = Math.max(1, Math.round(t.width * scale)), h = Math.max(1, Math.round(t.height * scale));
    const surface = document.createElement("canvas");
    surface.width = w;
    surface.height = h;
    const c = surface.getContext("2d");
    c.scale(w / t.width, h / t.height);
    c.strokeStyle = color;
    c.lineWidth = width / scale;
    c.lineJoin = c.lineCap = "round";
    c.stroke(new Path2D(t.d));
    return { pattern: ctx.createPattern(surface, "repeat"), width: w, height: h, surface };
  }

  window.MiqatOrnaments = Object.freeze({
    tile, hankin, polygon, starPath, archPath, tezhipCorner,
    patternCSS, bandCSS, cornerCSS, cornerSVG, rosetteSVG, archFrameMarkup, attachArch, canvasPattern,
  });
})();
