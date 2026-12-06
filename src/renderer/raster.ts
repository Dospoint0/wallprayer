import type { LedStyle } from "../config/appearance";
import { clockBitmap } from "./bitmap";

export interface Rect { x: number; y: number; width: number; height: number }
export interface DotMask {
  cols: number;
  rows: number;
  alpha: Uint8Array;
  cellWidth: number;
  cellHeight: number;
  offsetX: number;
  offsetY: number;
}
export type Kind = "text" | "clock" | "hourglass" | "icon" | "progress" | "divider";
const SUPERSAMPLE = 3;

export function createRasterizer() {
  const surface = typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
  const context = surface.getContext("2d", { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) return null;
  const ctx = context;

  return function rasterize(element: Element, kind: Kind, text: string, rect: Rect, style: CSSStyleDeclaration, led: LedStyle): DotMask {
    const { width, height } = rect;
    const fontSize = parseFloat(style.fontSize);
    const naturalPitch = led.dotSize + led.gap;
    const textPitch = fontSize / (style.direction === "rtl" || /\p{Script=Arabic}/u.test(text) ? 14 : 11);
    const pitch = kind === "text" || kind === "clock" || kind === "hourglass"
      ? Math.min(naturalPitch, textPitch) : naturalPitch;
    const bitmap = kind === "clock" && led.face !== "font" ? clockBitmap(text, led.face) : null;
    if (bitmap) {
      const rows = bitmap.length;
      const cols = bitmap[0].length;
      const cell = Math.min(width / cols, height / rows);
      return {
        cols, rows, cellWidth: cell, cellHeight: cell,
        offsetX: (width - cols * cell) / 2,
        offsetY: (height - rows * cell) / 2,
        alpha: Uint8Array.from(bitmap.join(""), pixel => pixel === "1" ? 255 : 0),
      };
    }

    const cols = Math.min(720, Math.max(1, Math.round(width / pitch)));
    const rows = Math.min(420, Math.max(1, Math.round(height / pitch)));
    const cellWidth = width / cols;
    const cellHeight = height / rows;
    const alpha = new Uint8Array(cols * rows);
    const mask = { cols, rows, alpha, cellWidth, cellHeight, offsetX: 0, offsetY: 0 };
    if (kind === "progress" || kind === "divider") {
      const value = kind === "divider" ? 1 : Number(element.getAttribute("data-led-value") ?? 0);
      const lit = Math.max(0, Math.min(cols, Math.round(value * cols)));
      for (let y = 0; y < rows; y++) alpha.fill(255, y * cols, y * cols + lit);
      return mask;
    }

    const pixelsWide = cols * SUPERSAMPLE;
    const pixelsHigh = rows * SUPERSAMPLE;
    if (surface.width !== pixelsWide || surface.height !== pixelsHigh) {
      surface.width = pixelsWide;
      surface.height = pixelsHigh;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelsWide, pixelsHigh);
    ctx.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
    if (kind === "icon") {
      ctx.scale(width / 24, height / 24);
      ctx.strokeStyle = "white";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const path of element.querySelectorAll("path")) ctx.stroke(new Path2D(path.getAttribute("d") ?? ""));
      for (const circle of element.querySelectorAll("circle")) {
        ctx.beginPath();
        ctx.arc(Number(circle.getAttribute("cx")), Number(circle.getAttribute("cy")), Number(circle.getAttribute("r")), 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = "white";
      ctx.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      ctx.direction = style.direction === "rtl" ? "rtl" : "ltr";
      ctx.textAlign = kind === "hourglass" ? "left" : "center";
      ctx.textBaseline = "alphabetic";
      if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const lines = kind === "hourglass" ? text.split("\n") : [text];
      const lineHeight = kind === "hourglass" ? height / lines.length : height;
      lines.forEach((line, row) => {
        const metrics = ctx.measureText(line);
        const baseline = (lineHeight + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
        ctx.fillText(line, kind === "hourglass" ? 0 : width / 2, row * lineHeight + (baseline || lineHeight * 0.8), width);
      });
    }

    const source = ctx.getImageData(0, 0, pixelsWide, pixelsHigh).data;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let sum = 0;
        let maximum = 0;
        for (let dy = 0; dy < SUPERSAMPLE; dy++) {
          for (let dx = 0; dx < SUPERSAMPLE; dx++) {
            const index = ((y * SUPERSAMPLE + dy) * pixelsWide + x * SUPERSAMPLE + dx) * 4 + 3;
            const value = source[index];
            sum += value;
            maximum = Math.max(maximum, value);
          }
        }
        const coverage = sum / (SUPERSAMPLE * SUPERSAMPLE);
        alpha[y * cols + x] = coverage >= 14 ? Math.min(255, coverage * 1.5 + maximum * 0.25) : 0;
      }
    }
    return mask;
  };
}
