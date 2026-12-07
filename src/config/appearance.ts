import { normalizeReminderSettings } from "./reminders";

export const LED_WIDGETS = {
  clock: "Clock",
  clockPeriod: "Clock AM/PM",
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
  glowIntensity: { label: "Glow intensity", type: "number", min: 0, max: 1, step: 0.01, value: 0 },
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
  crimson: { label: "Crimson & gold", led: { lit: "#e0c088", off: "#7a1f2b", offOpacity: 0.08, gradientColor: "#c9a45c", glowRadius: 2.5 } },
  iznik: { label: "Iznik", led: { lit: "#e9dcc2", off: "#2f6f73", offOpacity: 0.06, gradient: "vertical", gradientColor: "#a9c7d8" } },
} satisfies Record<string, { label: string; led: Partial<LedStyle> }>;
type Preset = keyof typeof LED_PRESETS;

export const LAYOUTS = {
  split: "Split",
  centered: "Centered",
  sidebar: "Sidebar",
  minimal: "Minimal",
} as const;

export const SCENE_BACKGROUNDS = ["sky", "pattern", "courtyard", "adaptive-local", "adaptive", "solid", "custom"] as const;
export const SCENE_MOTIONS = ["full", "subtle", "off"] as const;
export const SCENE_PATTERNS = ["none", "khatam", "girih", "rumi-grid"] as const;

export interface SceneConfig {
  background: typeof SCENE_BACKGROUNDS[number];
  /** Solid colour as #rrggbb, also the base tint for procedural scenes. */
  color: string;
  /** Custom image: relative path, https: or blob: URL, or a base64 raster data:image URL. */
  image: string | null;
  motion: typeof SCENE_MOTIONS[number];
  pattern: typeof SCENE_PATTERNS[number];
  patternOpacity: number;
}

/** Studio control ids. controlsFor() lists the ones that visibly change the wallpaper for a config. */
export const CONTROL_IDS = [
  "layout", "displayMode", "ledPreset", "ledElements", "ledStyling", "font", "arabicFont", "clockLanguage",
  "timelineLanguage", "scale", "ornaments", "textColor", "accentColor", "reminders", "background",
  "scene.color", "scene.image", "scene.motion", "scene.pattern", "scene.patternOpacity", "performance",
] as const;
export type ControlId = typeof CONTROL_IDS[number];

export const AESTHETIC_NAMES = ["ottoman", "minimal", "manuscript", "led"] as const;
/** Retired looks and the look their saved configs now open in (see docs/archive). */
export const RETIRED_AESTHETICS: Record<string, Aesthetic> = { celestial: "ottoman" };
export type Aesthetic = typeof AESTHETIC_NAMES[number];
export type FontName = "mono" | "sans" | "serif";

export interface AestheticDefaults {
  appearance: { mode: "dot" | "vector"; preset: Preset; ornaments: boolean; ledWidgets?: LedWidget[] };
  scene: SceneConfig;
  layout: { template: keyof typeof LAYOUTS };
  textColor: string;
  accentColor: string;
  font: FontName;
}

/** Complete looks the studio applies with applyAesthetic; also the per-look defaults for missing scene fields. */
export interface AestheticEntry {
  label: string;
  description: string;
  defaults: AestheticDefaults;
  /** Every control that can affect this look; controlsFor() narrows it for a particular config. */
  controls: readonly ControlId[];
}

const SHARED_CONTROLS = [
  "layout", "arabicFont", "clockLanguage", "timelineLanguage", "scale", "textColor", "accentColor", "reminders",
  "performance",
] as const satisfies readonly ControlId[];
const SCENE_CONTROLS = [
  "background", "scene.color", "scene.image", "scene.motion", "scene.pattern", "scene.patternOpacity",
] as const satisfies readonly ControlId[];
const LED_CONTROLS = ["displayMode", "ledPreset", "ledElements", "ledStyling"] as const satisfies readonly ControlId[];

const ordered = (ids: readonly ControlId[]) => CONTROL_IDS.filter(id => ids.includes(id));

export const AESTHETICS: Record<Aesthetic, AestheticEntry> = {
  ottoman: {
    label: "Ottoman",
    description: "Arch-framed composition with gold hairlines and code-drawn tile bands over a sky that follows the sun.",
    defaults: {
      appearance: { mode: "vector", preset: "courtyard", ornaments: true },
      scene: { background: "sky", color: "#0e1a24", image: null, motion: "subtle", pattern: "khatam", patternOpacity: 0.12 },
      layout: { template: "split" }, textColor: "#fff5e4", accentColor: "#bfe3ff", font: "serif",
    },
    controls: ordered([...SHARED_CONTROLS, ...LED_CONTROLS, "font", "ornaments", ...SCENE_CONTROLS]),
  },
  minimal: {
    label: "Minimal",
    description: "Clock, next prayer and countdown in large, quiet type on a plain ground.",
    defaults: {
      appearance: { mode: "vector", preset: "mono", ornaments: false },
      scene: { background: "solid", color: "#121417", image: null, motion: "off", pattern: "none", patternOpacity: 0.12 },
      layout: { template: "minimal" }, textColor: "#f2efe8", accentColor: "#c9d8e2", font: "sans",
    },
    controls: ordered([...SHARED_CONTROLS, ...LED_CONTROLS, "font", ...SCENE_CONTROLS]),
  },
  manuscript: {
    label: "Manuscript",
    description: "Parchment with an illuminated gold frame, girih linework and crimson rubrics.",
    defaults: {
      appearance: { mode: "vector", preset: "crimson", ornaments: true },
      scene: { background: "pattern", color: "#efe3c8", image: null, motion: "off", pattern: "girih", patternOpacity: 0.08 },
      layout: { template: "split" }, textColor: "#3a2618", accentColor: "#8a2b2b", font: "serif",
    },
    controls: ordered([...SHARED_CONTROLS, "font", "ornaments", "scene.color", "scene.pattern", "scene.patternOpacity"]),
  },
  led: {
    label: "LED board",
    description: "The dot-matrix board: clock, timeline, countdown and dates drawn in lit dots on black.",
    defaults: {
      appearance: {
        mode: "dot", preset: "crimson", ornaments: false,
        ledWidgets: ["clock", "clockPeriod", "timeline", "countdown", "progress", "calendar"],
      },
      scene: { background: "solid", color: "#000000", image: null, motion: "off", pattern: "none", patternOpacity: 0.12 },
      layout: { template: "split" }, textColor: "#e9dcc2", accentColor: "#e0c088", font: "mono",
    },
    controls: ordered([...SHARED_CONTROLS, ...LED_CONTROLS, ...SCENE_CONTROLS]),
  },
};

const LEGACY_BACKGROUNDS: Record<string, Pick<SceneConfig, "background"> & Partial<SceneConfig>> = {
  courtyard: { background: "courtyard" },
  "adaptive-local": { background: "adaptive-local" },
  adaptive: { background: "adaptive" },
  black: { background: "solid", color: "#000000" },
};

export interface AppearanceConfig {
  appearance: {
    aesthetic: Aesthetic;
    ornaments: boolean;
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
  scene: SceneConfig;
}

/** A known look name; retired looks map to their successor and anything else to "ottoman". */
export function normalizeAestheticName(value: unknown): Aesthetic {
  return AESTHETIC_NAMES.find(name => name === value) ??
    (typeof value === "string" && Object.hasOwn(RETIRED_AESTHETICS, value) ? RETIRED_AESTHETICS[value] : "ottoman");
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

const HEX = /^#[0-9a-f]{6}$/i;
const DATA_IMAGE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/]+={0,2}$/i;
const MAX_DATA_IMAGE = 12 * 1024 * 1024;

/** Accept a relative path, an https: or blob: URL, or a base64 raster data URL. Strings that could
 * escape a CSS url() or an attribute, other schemes (javascript:, http:, file:, data:text/...) and
 * protocol-relative URLs are rejected. */
export function safeImageSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const source = value.trim();
  if (!source) return null;
  if (/^data:/i.test(source)) return source.length <= MAX_DATA_IMAGE && DATA_IMAGE.test(source) ? source : null;
  if (source.length > 2048 || /[\u0000-\u001f\u007f"'()<>\\`]/.test(source)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(source)?.[1].toLowerCase();
  if (scheme === undefined) return source.startsWith("//") ? null : source;
  if (scheme === "https") {
    try {
      return new URL(source).protocol === "https:" ? source : null;
    } catch {
      return null;
    }
  }
  return scheme === "blob" && /^blob:(?:https?:\/\/|null\/|file:\/\/)/i.test(source) ? source : null;
}

function normalizeScene(value: unknown, legacy: unknown, aesthetic: Aesthetic): SceneConfig {
  const scene = record(value);
  const fallback = {
    ...AESTHETICS[aesthetic].defaults.scene,
    ...(Object.keys(scene).length === 0 || !SCENE_BACKGROUNDS.includes(scene.background as SceneConfig["background"])
      ? typeof legacy === "string" && Object.hasOwn(LEGACY_BACKGROUNDS, legacy) ? LEGACY_BACKGROUNDS[legacy] : {}
      : {}),
  };
  const pick = <T extends string>(input: unknown, options: readonly T[], otherwise: T) =>
    options.find(option => option === input) ?? otherwise;
  const opacity = scene.patternOpacity;
  return {
    background: pick(scene.background, SCENE_BACKGROUNDS, fallback.background),
    color: typeof scene.color === "string" && HEX.test(scene.color) ? scene.color.toLowerCase() : fallback.color,
    image: Object.hasOwn(scene, "image") ? safeImageSource(scene.image) : fallback.image,
    motion: pick(scene.motion, SCENE_MOTIONS, fallback.motion),
    pattern: pick(scene.pattern, SCENE_PATTERNS, fallback.pattern),
    patternOpacity: typeof opacity === "number" && Number.isFinite(opacity) && opacity >= 0 && opacity <= 1
      ? opacity : fallback.patternOpacity,
  };
}

/** Read saved renderer settings and apply preset defaults with per-widget overrides.
 * Missing new fields (ornaments, scene) default from the selected aesthetic; existing fields keep
 * their historical defaults (dot mode, pastel preset, clock-only LED widgets, split layout). */
export function normalizeAppearance(value: unknown): AppearanceConfig {
  const config = record(value);
  const appearance = record(config.appearance);
  const aesthetic = normalizeAestheticName(appearance.aesthetic);
  const performance = record(config.performance);
  const layout = record(config.layout);
  const preset = appearance.preset === "custom" ? "custom" :
    typeof appearance.preset === "string" && Object.hasOwn(LED_PRESETS, appearance.preset)
      ? appearance.preset as Preset : "pastel";
  const widgets = record(appearance.widgets);
  const widgetNames = Object.keys(LED_WIDGETS) as LedWidget[];
  const selected = Array.isArray(appearance.ledWidgets) ? appearance.ledWidgets : ["clock"];
  const fps = performance.fps;
  return {
    appearance: {
      aesthetic,
      ornaments: typeof appearance.ornaments === "boolean" ? appearance.ornaments : AESTHETICS[aesthetic].defaults.appearance.ornaments,
      // Looks without a display-mode control (manuscript: light dots on parchment are unreadable) stay vector.
      mode: appearance.mode === "vector" || !AESTHETICS[aesthetic].controls.includes("displayMode") ? "vector" : "dot",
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
    scene: normalizeScene(config.scene, config.background, aesthetic),
  };
}

function merge(target: Record<string, unknown>, source: Record<string, unknown>) {
  for (const [key, input] of Object.entries(source)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const current = target[key];
    target[key] = input !== null && typeof input === "object" && !Array.isArray(input)
      ? merge({ ...record(current) }, input as Record<string, unknown>)
      : Array.isArray(input) ? [...input] : input;
  }
  return target;
}

/** Return a copy of a config with a look's defaults deep-merged in (arrays replaced). Choosing a
 * look's LED preset clears global LED colour overrides, like choosing a preset in the studio. */
export function applyAesthetic<T extends object>(config: T, name: Aesthetic): T & { appearance: { aesthetic: Aesthetic } } {
  const look = AESTHETICS[normalizeAestheticName(name)];
  const copy = merge({}, record(structuredClone(config)));
  merge(copy, look.defaults as unknown as Record<string, unknown>);
  const appearance = record(copy.appearance);
  appearance.aesthetic = normalizeAestheticName(name);
  appearance.led = {};
  copy.appearance = appearance;
  delete copy.background;
  return copy as T & { appearance: { aesthetic: Aesthetic } };
}

/** What the scene draws for a look and background (mirrors SalahScene's plan()). */
function sceneBase(aesthetic: Aesthetic, background: SceneConfig["background"]) {
  if (aesthetic === "manuscript") return "parchment";
  if (aesthetic === "led" && (background === "solid" || background === "pattern")) return "board";
  return background;
}

/**
 * Control ids that have a visible effect on the wallpaper for this config, in CONTROL_IDS order.
 * The studio hides the rest. Rules follow wallpaper.js/.css and scene.js:
 * - LED preset, elements and styling only in dot mode, which only ottoman, minimal and led offer.
 * - Wallpaper font: not on the LED board (always mono). Ornaments: ottoman and manuscript.
 * - Arabic font only while Arabic text is on screen (an Arabic clock or text language, the Arabic
 *   names beside an English timeline, or Arabic reminders).
 * - Reminders: not in the centered layout, nor in minimal's own minimal layout, which hide the card.
 * - Text and accent colours still affect the vector daily-times popup in dot mode.
 * - Scene: manuscript always draws parchment (tint and pattern only); the LED board replaces the
 *   solid and pattern backgrounds (colour; lattice only for "pattern"). Colour: solid, pattern,
 *   board, parchment, or custom without an image. Image: custom. Motion: animated scenes (sky,
 *   pattern, photos) unless low power. Pattern opacity: when a pattern is drawn.
 */
export function controlsFor(config: unknown): ControlId[] {
  const data = record(config);
  const display = normalizeAppearance(config);
  const { aesthetic, mode } = display.appearance;
  const { background, image, pattern } = display.scene;
  const reminders = normalizeReminderSettings(config);
  const layout = display.layout.template;
  const base = sceneBase(aesthetic, background);
  const reminderCard = layout !== "centered" && !(aesthetic === "minimal" && layout === "minimal");
  const rowAlt = (aesthetic === "ottoman" || aesthetic === "manuscript") && layout !== "minimal" && data.rightLanguage !== "ar";
  const arabic = data.leftLanguage === "ar" || data.rightLanguage === "ar" || rowAlt ||
    reminderCard && reminders.enabled && (reminders.language === "ar");
  const patterned = base !== "board" || background === "pattern";
  const visible: Partial<Record<ControlId, boolean>> = {
    ledPreset: mode === "dot",
    ledElements: mode === "dot",
    ledStyling: mode === "dot",
    arabicFont: arabic,
    reminders: reminderCard,
    "scene.color": base === "solid" || base === "pattern" || base === "board" || base === "parchment" ||
      base === "custom" && image === null,
    "scene.image": base === "custom",
    "scene.motion": !display.performance.lowPower && ["sky", "pattern", "courtyard", "custom", "adaptive"].includes(base),
    "scene.pattern": patterned,
    "scene.patternOpacity": patterned && (pattern !== "none" || base === "pattern" || base === "board"),
  };
  return AESTHETICS[aesthetic].controls.filter(id => visible[id] ?? true);
}
