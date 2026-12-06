import { normalizeAppearance, type AppearanceConfig, type LedStyle, type LedWidget } from "../config/appearance";
import { createRasterizer, type DotMask, type Kind, type Rect } from "./raster";

interface Transition {
  old: DotMask;
  start: number;
  columns: boolean[];
}

interface PaintItem {
  rect: Rect;
  bounds: Rect;
  mask: DotMask;
  text: string;
  key: string;
  maskKey: string;
  style: LedStyle;
  opacity: number;
  animated: boolean;
  transition?: Transition;
  stamp?: { surface: HTMLCanvasElement | OffscreenCanvas; dpr: number; effects: boolean };
}

const DURATION = 280;

function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
}

function mergeDamage(damage: Rect[]) {
  const merged: Rect[] = [];
  for (let rect of damage) {
    for (let i = merged.length - 1; i >= 0; i--) {
      const other = merged[i];
      if (!intersects(rect, other)) continue;
      const x = Math.min(rect.x, other.x);
      const y = Math.min(rect.y, other.y);
      rect = {
        x, y,
        width: Math.max(rect.x + rect.width, other.x + other.width) - x,
        height: Math.max(rect.y + rect.height, other.y + other.height) - y,
      };
      merged.splice(i, 1);
      i = merged.length;
    }
    merged.push(rect);
  }
  return merged;
}

function markChanges(previous: DotMask, next: DotMask) {
  return Array.from({ length: next.cols }, (_, x) => {
    for (let y = 0; y < next.rows; y++) {
      const index = y * next.cols + x;
      if (next.alpha[index] !== previous.alpha[index]) return true;
    }
    return false;
  });
}

function coverage(item: PaintItem, amount: number, x: number, y: number) {
  const { mask, transition } = item;
  const index = y * mask.cols + x;
  if (!transition || amount >= 1 || !transition.columns[x]) return mask.alpha[index];
  if (item.style.transition === "fade") return transition.old.alpha[index] * (1 - amount) + mask.alpha[index] * amount;
  if (item.style.transition === "roll") {
    const shifted = y + Math.floor(amount * mask.rows);
    return shifted < mask.rows
      ? transition.old.alpha[shifted * mask.cols + x]
      : mask.alpha[(shifted - mask.rows) * mask.cols + x];
  }
  const scale = Math.max(0.05, Math.abs(1 - amount * 2));
  const middle = (mask.rows - 1) / 2;
  const row = Math.round(middle + (y - middle) / scale);
  if (row < 0 || row >= mask.rows) return 0;
  const source = amount < 0.5 ? transition.old : mask;
  return source.alpha[row * mask.cols + x];
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function addDot(ctx: Context2D, shape: LedStyle["shape"], x: number, y: number, radius: number) {
  switch (shape) {
    case "circle":
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      return;
    case "rounded":
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x - radius, y - radius, radius * 2, radius * 2, radius * 0.44);
        return;
      }
      ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
      return;
    case "diamond":
      ctx.moveTo(x, y - radius);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius);
      ctx.lineTo(x - radius, y);
      ctx.closePath();
      return;
    case "square":
      ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
  }
}

function paintDots(ctx: Context2D, item: PaintItem, now: number, dpr: number, effects: boolean) {
  const { mask, rect, style } = item;
  const { cols, rows, cellWidth, cellHeight } = mask;
  const xStart = rect.x + mask.offsetX + cellWidth / 2;
  const yStart = rect.y + mask.offsetY + cellHeight / 2;
  const fraction = style.dotSize / (style.dotSize + style.gap);
  const radius = Math.min(cellWidth, cellHeight) * 0.5 * Math.min(0.99, fraction);
  const amount = item.transition ? Math.min(1, (now - item.transition.start) / DURATION) : 1;
  const levels: number[][] = [[], [], [], [], []];
  const ghost = style.offOpacity > 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const value = coverage(item, amount, x, y);
      const level = value > 0 ? Math.min(4, Math.ceil(value / 64)) : 0;
      if (level || ghost) levels[level].push(y * cols + x);
    }
  }

  ctx.save();
  const flicker = effects && item.animated && style.flicker ? 0.97 + 0.03 * Math.sin(now / 180) : 1;
  let lit: string | CanvasGradient = style.lit;
  if (style.gradient !== "none") {
    const endX = rect.x + (style.gradient === "horizontal" ? rect.width : 0);
    const endY = rect.y + (style.gradient === "vertical" ? rect.height : 0);
    lit = ctx.createLinearGradient(rect.x, rect.y, endX, endY);
    lit.addColorStop(0, style.lit);
    lit.addColorStop(1, style.gradientColor);
  }

  levels.forEach((dots, level) => {
    if (!dots.length) return;
    ctx.beginPath();
    const strength = level / 4;
    const dotRadius = level ? radius * (0.92 + 0.08 * strength) : radius * 0.77;
    for (const index of dots) {
      const x = xStart + index % cols * cellWidth;
      const y = yStart + Math.floor(index / cols) * cellHeight;
      addDot(ctx, style.shape, x, y, dotRadius);
    }
    const opacity = level ? (0.48 + 0.52 * strength) * style.brightness * flicker : style.offOpacity;
    ctx.fillStyle = level ? lit : style.off;
    ctx.globalAlpha = opacity * item.opacity;
    if (level >= 3 && radius >= 0.6 && effects && style.glowRadius > 0 && style.glowIntensity > 0) {
      ctx.shadowColor = style.lit + Math.round(style.glowIntensity * 255).toString(16).padStart(2, "0");
      ctx.shadowBlur = style.glowRadius * dpr;
    }
    ctx.fill();
  });
  ctx.restore();
}

function paintItem(ctx: CanvasRenderingContext2D, item: PaintItem, now: number, dpr: number, effects: boolean) {
  if (item.transition || (effects && item.animated && item.style.flicker)) {
    paintDots(ctx, item, now, dpr, effects);
    return;
  }

  const { x, y, width, height } = item.bounds;
  if (item.stamp?.dpr !== dpr || item.stamp.effects !== effects) {
    const surface = typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(Math.ceil(width * dpr), Math.ceil(height * dpr))
      : document.createElement("canvas");
    surface.width = Math.ceil(width * dpr);
    surface.height = Math.ceil(height * dpr);
    const stamp = surface.getContext("2d") as Context2D | null;
    if (!stamp) {
      paintDots(ctx, item, now, dpr, effects);
      return;
    }
    stamp.setTransform(dpr, 0, 0, dpr, -x * dpr, -y * dpr);
    paintDots(stamp, item, now, dpr, effects);
    item.stamp = { surface, dpr, effects };
  }
  const { surface } = item.stamp;
  ctx.drawImage(surface, x, y, surface.width / dpr, surface.height / dpr);
}

function visibleRect(element: HTMLElement, kind: Kind, root: DOMRect, range: Range) {
  const elementRect = element.getBoundingClientRect();
  if (!elementRect.width || !elementRect.height) return null;
  if (element.closest("details:not([open])") && !element.closest("summary")) return null;
  let left = elementRect.left;
  let right = elementRect.right;
  let top = elementRect.top;
  let bottom = elementRect.bottom;
  if (kind === "text" || kind === "clock") {
    range.selectNodeContents(element);
    const textRect = range.getBoundingClientRect();
    left = Math.max(left, textRect.left);
    right = Math.min(right, textRect.right);
    top = Math.max(top, textRect.top);
    bottom = Math.min(bottom, textRect.bottom);
  }
  if (right <= left || bottom <= top || right <= root.left || left >= root.right || bottom <= root.top || top >= root.bottom) return null;
  const round = (value: number) => Math.round(value * 4) / 4;
  return { x: round(left - root.left), y: round(top - root.top), width: round(right - left), height: round(bottom - top) };
}

interface Renderer {
  update(options: AppearanceConfig): void;
  invalidate(): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

/** Decorate existing semantic wallpaper widgets with an aria-hidden LED canvas. */
export function mountLedRenderer(root: HTMLElement): Renderer | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const rasterize = createRasterizer();
  if (!context || !rasterize) return null;
  const ctx = context;
  const raster = rasterize;
  canvas.className = "wall-led";
  canvas.setAttribute("aria-hidden", "true");
  root.prepend(canvas);

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const range = document.createRange();
  const masks = new Map<string, DotMask>();
  let options = normalizeAppearance(null);
  let enabledWidgets = new Set<LedWidget>();
  let items = new Map<HTMLElement, PaintItem>();
  let collect = true;
  let repaint = true;
  let visible = true;
  let frame = 0;
  let fontGeneration = 0;
  let lastFrame = -Infinity;
  let dpr = 1;
  let disposed = false;

  function effects() {
    return !options.performance.lowPower && !motion.matches;
  }

  function queue() {
    if (!disposed && visible && !frame && enabledWidgets.size > 0) frame = requestAnimationFrame(draw);
  }

  function invalidate() {
    collect = true;
    queue();
  }

  function fontChange() {
    fontGeneration++;
    masks.clear();
    invalidate();
  }

  function motionChanged() {
    repaint = true;
    invalidate();
  }

  const resize = new ResizeObserver(invalidate);
  resize.observe(root);
  document.fonts?.ready.then(fontChange);
  document.fonts?.addEventListener("loadingdone", fontChange);
  motion.addEventListener("change", motionChanged);
  root.addEventListener("toggle", invalidate, true);

  function resample(bounds: DOMRect, now: number, damage: Rect[]) {
    const next = new Map<HTMLElement, PaintItem>();
    for (const element of root.querySelectorAll<HTMLElement>("[data-led]")) {
      const group = element.closest<HTMLElement>("[data-led-widget]")?.dataset.ledWidget as LedWidget;
      if (!enabledWidgets.has(group)) continue;
      const kind = element.dataset.led as Kind;
      const rect = visibleRect(element, kind, bounds, range);
      const text = kind === "hourglass" ? element.textContent : element.textContent?.trim() ?? "";
      if (!rect || !rect.width || !rect.height || ((kind === "text" || kind === "clock") && !text)) continue;
      const style = getComputedStyle(element);
      const styleConfig = options.appearance.widgets[group]
        ? { ...options.appearance.led, ...options.appearance.widgets[group] }
        : options.appearance.led;
      const animated = kind === "clock";
      const opacity = Number(element.closest<HTMLElement>("[data-led-level]")?.dataset.ledLevel ?? 1);
      const value = kind === "progress"
        ? Math.round(Number(element.dataset.ledValue ?? 0) * Math.max(1, Math.round(rect.width / (styleConfig.dotSize + styleConfig.gap)))) : "";
      const maskKey = JSON.stringify([
        kind, text, value, element.dataset.icon, rect.width, rect.height, style.direction,
        fontGeneration, style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily,
        style.letterSpacing, styleConfig.dotSize, styleConfig.gap, styleConfig.face,
      ]);
      const key = JSON.stringify([maskKey, rect.x, rect.y, opacity, styleConfig]);
      const previous = items.get(element);
      if (previous?.key === key) {
        next.set(element, previous);
        continue;
      }
      const cached = previous?.maskKey === maskKey ? previous.mask : masks.get(maskKey);
      const mask = cached ?? raster(element, kind, text ?? "", rect, style, styleConfig);
      if (!cached) {
        if (masks.size >= 256) masks.delete(masks.keys().next().value!);
        masks.set(maskKey, mask);
      }
      const padding = Math.ceil(2 + styleConfig.glowRadius * 2);
      const itemBounds = {
        x: rect.x - padding, y: rect.y - padding,
        width: rect.width + 2 * padding, height: rect.height + 2 * padding,
      };
      const item: PaintItem = {
        rect, bounds: itemBounds, mask, text: text ?? "", key, maskKey, style: styleConfig, opacity, animated,
      };
      if (effects() && animated && styleConfig.transition !== "none" && previous && previous.text !== text &&
          previous.mask.cols === mask.cols && previous.mask.rows === mask.rows) {
        item.transition = { old: previous.mask, start: now, columns: markChanges(previous.mask, mask) };
      }
      if (previous) damage.push(previous.bounds);
      damage.push(itemBounds);
      element.toggleAttribute("data-led-active", true);
      next.set(element, item);
    }
    for (const [element, previous] of items) {
      if (next.has(element)) continue;
      element.removeAttribute("data-led-active");
      damage.push(previous.bounds);
    }
    items = next;
  }

  function draw() {
    frame = 0;
    const now = performance.now();
    const fps = options.performance.lowPower ? Math.min(options.performance.fps, 10) : options.performance.fps;
    if (now - lastFrame < 1000 / fps) {
      queue();
      return;
    }
    const damage: Rect[] = [];
    const animations = effects();
    if (collect) {
      collect = false;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      dpr = options.performance.lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.ceil(bounds.width * dpr);
      const height = Math.ceil(bounds.height * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        repaint = true;
      }
      resample(bounds, now, damage);
      if (repaint) {
        damage.push({ x: 0, y: 0, width: bounds.width, height: bounds.height });
        repaint = false;
      }
    }
    let keepAnimating = false;
    for (const item of items.values()) {
      if (item.transition) {
        damage.push(item.bounds);
        if (animations && now - item.transition.start < DURATION) keepAnimating = true;
        else delete item.transition;
      }
      if (item.animated && item.style.flicker && animations) {
        keepAnimating = true;
        damage.push(item.bounds);
      }
    }
    if (damage.length) {
      lastFrame = performance.now();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const rect of mergeDamage(damage)) {
        ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(rect.x, rect.y, rect.width, rect.height);
        ctx.clip();
        for (const item of items.values()) {
          if (intersects(rect, item.bounds)) paintItem(ctx, item, now, dpr, animations);
        }
        ctx.restore();
      }
    }
    if (keepAnimating) queue();
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const element of items.keys()) element.removeAttribute("data-led-active");
    items.clear();
    canvas.width = canvas.height = 0;
  }

  return {
    update(next) {
      const changed = JSON.stringify(options) !== JSON.stringify(next);
      const wasActive = enabledWidgets.size > 0;
      if (options.performance.lowPower !== next.performance.lowPower) repaint = true;
      options = next;
      enabledWidgets = new Set(next.appearance.mode === "dot" ? next.appearance.ledWidgets : []);
      root.dataset.renderMode = enabledWidgets.size > 0 ? "dot" : "vector";
      root.toggleAttribute("data-led-clock", enabledWidgets.has("clock"));
      root.toggleAttribute("data-led-reminder", enabledWidgets.has("reminder"));
      root.toggleAttribute("data-scanlines", next.appearance.scanlines);
      root.toggleAttribute("data-bezel", next.appearance.bezel);
      if (wasActive && !enabledWidgets.size) clear();
      if (changed || collect) invalidate();
    },
    invalidate,
    setVisible(next) {
      if (visible === next) return;
      visible = next;
      if (visible) invalidate();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
        for (const item of items.values()) {
          if (!item.transition) continue;
          delete item.transition;
          repaint = true;
        }
      }
    },
    dispose() {
      disposed = true;
      clear();
      resize.disconnect();
      document.fonts?.removeEventListener("loadingdone", fontChange);
      motion.removeEventListener("change", motionChanged);
      root.removeEventListener("toggle", invalidate, true);
      canvas.remove();
      delete root.dataset.renderMode;
      root.removeAttribute("data-led-clock");
      root.removeAttribute("data-led-reminder");
    },
  };
}
