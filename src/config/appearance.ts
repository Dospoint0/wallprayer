export const LED_WIDGETS = {
  clock: "Clock",
  clockPeriod: "Clock AM/PM",
  hourglass: "Hourglass",
  timeline: "Prayer timeline",
  countdown: "Countdowns",
  progress: "Prayer progress",
  calendar: "Dates",
  metadata: "Location and daily times",
  reminder: "Reminders",
} as const;

export type LedWidget = keyof typeof LED_WIDGETS;

export const LED_FIELDS = {
  dotSize: { label: "Dot size", type: "number", min: 0.8, max: 12, step: 0.1, value: 2.5 },
  gap: { label: "Dot gap", type: "number", min: 0, max: 8, step: 0.1, value: 0.6 },
  shape: { label: "Dot shape", type: "select", options: ["circle", "square", "rounded", "diamond"], value: "circle" },
  lit: { label: "Lit color", type: "color", value: "#c9f6dc" },
  off: { label: "Unlit color", type: "color", value: "#75b69a" },
  offOpacity: { label: "Unlit opacity", type: "number", min: 0, max: 1, step: 0.01, value: 0.03 },
  brightness: { label: "Brightness", type: "number", min: 0.15, max: 1, step: 0.01, value: 0.98 },
  glowRadius: { label: "Glow radius", type: "number", min: 0, max: 10, step: 0.5, value: 2 },
  glowIntensity: { label: "Glow intensity", type: "number", min: 0, max: 1, step: 0.01, value: 0.25 },
  gradient: { label: "Color gradient", type: "select", options: ["none", "horizontal", "vertical"], value: "none" },
  gradientColor: { label: "Gradient end color", type: "color", value: "#8bc9ff" },
  transition: { label: "Clock transition", type: "select", options: ["none", "fade", "roll", "flip"], value: "fade" },
  face: { label: "Clock numeral style", type: "select", options: ["font", "5x7", "7-segment"], value: "font" },
  flicker: { label: "Subtle clock flicker", type: "checkbox", value: false },
} as const;

type Field = typeof LED_FIELDS[keyof typeof LED_FIELDS];
type FieldValue<T extends Field> =
  T extends { type: "number" } ? number :
  T extends { type: "color" } ? string :
  T extends { type: "select"; options: readonly (infer O)[] } ? O :
  boolean;
export type LedStyle = { -readonly [K in keyof typeof LED_FIELDS]: FieldValue<typeof LED_FIELDS[K]> };

const defaultLed = Object.fromEntries(
  Object.entries(LED_FIELDS).map(([key, field]) => [key, field.value]),
) as LedStyle;

export const LED_PRESETS = {
  courtyard: { label: "Sand & sky", led: { lit: "#ffe4b5", off: "#7199b7", gradient: "vertical", gradientColor: "#aedcff" } },
  pastel: { label: "Soft pastel", led: {} },
  amber: { label: "Amber terminal", led: { lit: "#ffd68a", off: "#a9782e", offOpacity: 0.06, glowRadius: 3, face: "5x7" } },
  stadium: { label: "Stadium board", led: { lit: "#ffffff", off: "#bbbbbb", face: "7-segment", shape: "rounded", gap: 0.7 } },
  mono: { label: "Mono minimal", led: { lit: "#e0e4e0", offOpacity: 0, glowRadius: 0, glowIntensity: 0, transition: "none" } },
} satisfies Record<string, { label: string; led: Partial<LedStyle> }>;
type Preset = keyof typeof LED_PRESETS;

export const LAYOUTS = {
  split: "Split",
  centered: "Centered",
  sidebar: "Sidebar",
  minimal: "Minimal",
} as const;

export interface AppearanceConfig {
  appearance: {
    mode: "dot" | "vector";
    preset: Preset | "custom";
    led: LedStyle;
    ledWidgets: LedWidget[];
    widgets: Partial<Record<LedWidget, Partial<LedStyle>>>;
    arabicFont: "naskh" | "kufi";
    scanlines: boolean;
    bezel: boolean;
  };
  performance: { fps: number; lowPower: boolean };
  layout: { template: keyof typeof LAYOUTS };
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function valid(field: Field, input: unknown) {
  switch (field.type) {
    case "checkbox": return typeof input === "boolean";
    case "color": return typeof input === "string" && /^#[0-9a-f]{6}$/i.test(input);
    case "number": return typeof input === "number" && Number.isFinite(input) && input >= field.min && input <= field.max;
    case "select": return (field.options as readonly unknown[]).includes(input);
  }
}

function ledOverrides(value: unknown): Partial<LedStyle> {
  return Object.fromEntries(Object.entries(record(value)).filter(([key, input]) =>
    Object.hasOwn(LED_FIELDS, key) && valid(LED_FIELDS[key as keyof LedStyle], input)));
}

/** Read saved renderer settings and apply preset defaults with per-widget overrides. */
export function normalizeAppearance(value: unknown): AppearanceConfig {
  const config = record(value);
  const appearance = record(config.appearance);
  const performance = record(config.performance);
  const layout = record(config.layout);
  const preset = appearance.preset === "custom" ? "custom" :
    typeof appearance.preset === "string" && Object.hasOwn(LED_PRESETS, appearance.preset)
      ? appearance.preset as Preset : "pastel";
  const widgets = record(appearance.widgets);
  const widgetNames = Object.keys(LED_WIDGETS) as LedWidget[];
  const selected = Array.isArray(appearance.ledWidgets) ? appearance.ledWidgets : ["clock", "hourglass"];
  const fps = performance.fps;
  return {
    appearance: {
      mode: appearance.mode === "vector" ? "vector" : "dot",
      preset,
      led: { ...defaultLed, ...(preset === "custom" ? {} : LED_PRESETS[preset].led), ...ledOverrides(appearance.led) },
      ledWidgets: widgetNames.filter(name => selected.includes(name)),
      widgets: Object.fromEntries(widgetNames
        .filter(name => Object.hasOwn(widgets, name))
        .map(name => [name, ledOverrides(widgets[name])])),
      arabicFont: appearance.arabicFont === "kufi" ? "kufi" : "naskh",
      scanlines: appearance.scanlines === true,
      bezel: appearance.bezel === true,
    },
    performance: {
      fps: typeof fps === "number" && Number.isInteger(fps) && fps >= 1 && fps <= 60 ? fps : 30,
      lowPower: performance.lowPower === true,
    },
    layout: {
      template: typeof layout.template === "string" && Object.hasOwn(LAYOUTS, layout.template)
        ? layout.template as keyof typeof LAYOUTS : "split",
    },
  };
}
