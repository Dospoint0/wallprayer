import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

test("Renderer settings use safe defaults for older saved configurations", () => {
  const { appearance, layout, performance } = engine.normalizeAppearance({ version: 2 });
  assert.equal(appearance.mode, "dot");
  assert.equal(appearance.preset, "pastel");
  assert.deepEqual(appearance.ledWidgets, ["clock"]);
  assert.equal(layout.template, "split");
  assert.deepEqual(performance, { fps: 30, lowPower: false });
});

test("LED selections retain deliberate empty lists and filter duplicate or unknown elements", () => {
  const selected = engine.normalizeAppearance({
    appearance: { mode: "vector", ledWidgets: ["reminder", "clock", "clock", "hourglass", "invalid"] },
  });
  assert.deepEqual(selected.appearance.ledWidgets, ["clock", "reminder"]);
  assert.deepEqual(engine.normalizeAppearance({ appearance: { ledWidgets: [] } }).appearance.ledWidgets, []);
});

test("Presets, widget overrides, and timing configuration validate independently", () => {
  const config = engine.normalizeAppearance({
    appearance: {
      preset: "amber", mode: "vector", led: { dotSize: 500, gap: 2 },
      arabicFont: "kufi", widgets: { clock: { shape: "diamond", lit: "red" }, unknown: { gap: 4 } },
    },
    performance: { fps: 120, lowPower: true },
    layout: { template: "sidebar" },
  });
  assert.equal(config.appearance.led.face, "5x7");
  assert.equal(config.appearance.led.gap, 2);
  assert.ok(config.appearance.led.dotSize < 500);
  assert.deepEqual(config.appearance.widgets, { clock: { shape: "diamond" } });
  assert.equal(config.appearance.mode, "vector");
  assert.equal(config.appearance.arabicFont, "kufi");
  assert.equal(config.layout.template, "sidebar");
  assert.deepEqual(config.performance, { fps: 30, lowPower: true });
});

test("Preset lit colors meet 4.5:1 against a white image under the default LED overlay", () => {
  function luminance(color) {
    return [0.2126, 0.7152, 0.0722].reduce((total, weight, index) => {
      const channel = parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255;
      const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      return total + weight * linear;
    }, 0);
  }
  // RGB(3,10,12) at 74% opacity over white, rounded up.
  const background = luminance("#454a4c");
  for (const preset of Object.keys(engine.LED_PRESETS)) {
    const { appearance } = engine.normalizeAppearance({ appearance: { preset } });
    const contrast = (luminance(appearance.led.lit) + 0.05) / (background + 0.05);
    assert.ok(contrast >= 4.5, preset + " contrast " + contrast);
  }
});

const defaultScene = { background: "sky", color: "#0e1a24", image: null, motion: "subtle", pattern: "khatam", patternOpacity: 0.12 };

test("Older configurations gain the Ottoman look, ornaments and a sky scene", () => {
  const config = engine.normalizeAppearance({ version: 2 });
  assert.equal(config.appearance.aesthetic, "ottoman");
  assert.equal(config.appearance.ornaments, true);
  assert.deepEqual(config.scene, defaultScene);
  assert.equal(engine.normalizeAppearance(undefined).appearance.aesthetic, "ottoman");
  assert.equal(engine.normalizeAppearance({ appearance: { aesthetic: "baroque" } }).appearance.aesthetic, "ottoman");
});

test("Legacy backgrounds map into the scene unless a scene background is chosen", () => {
  const scene = background => engine.normalizeAppearance({ background }).scene;
  assert.equal(scene("courtyard").background, "courtyard");
  assert.equal(scene("adaptive-local").background, "adaptive-local");
  assert.equal(scene("adaptive").background, "adaptive");
  assert.deepEqual(scene("black"), { ...defaultScene, background: "solid", color: "#000000" });
  assert.deepEqual(scene("neon"), defaultScene);
  assert.deepEqual(scene("toString"), defaultScene);
  const chosen = engine.normalizeAppearance({ background: "black", scene: { background: "pattern" } }).scene;
  assert.deepEqual([chosen.background, chosen.color], ["pattern", "#0e1a24"]);
  const partial = engine.normalizeAppearance({ background: "courtyard", scene: { motion: "off" } }).scene;
  assert.deepEqual([partial.background, partial.motion], ["courtyard", "off"]);
  const solid = engine.normalizeAppearance({ background: "black", scene: { background: "solid", color: "#22AA33" } }).scene;
  assert.equal(solid.color, "#22aa33");
});

test("Scene fields validate independently", () => {
  const { scene } = engine.normalizeAppearance({
    scene: { background: "custom", color: "red", image: "assets/background.jpg", motion: "wild", pattern: "girih", patternOpacity: 1.5 },
  });
  assert.deepEqual(scene, { ...defaultScene, background: "custom", image: "assets/background.jpg", pattern: "girih" });
  const values = engine.normalizeAppearance({ scene: { motion: "full", pattern: "rumi-grid", patternOpacity: 0 } }).scene;
  assert.deepEqual([values.motion, values.pattern, values.patternOpacity], ["full", "rumi-grid", 0]);
  assert.equal(engine.normalizeAppearance({ scene: { patternOpacity: Number.NaN } }).scene.patternOpacity, 0.12);
  assert.equal(engine.normalizeAppearance({ scene: [] }).scene.background, "sky");
});

test("Custom images accept relative paths, https, blob and raster data URLs only", () => {
  const accepted = [
    "assets/background.jpg", "./photo.webp", "../shared/sky.png", "/srv/wall.avif", "photos/my%20sky.jpg",
    "https://upload.wikimedia.org/wikipedia/commons/a/ab/Blue_Mosque.jpg", "blob:https://example.org/1b2c",
    "blob:null/8c1d", "data:image/png;base64,iVBORw0KGgo=", "data:image/jpeg;base64,/9j/4AAQ",
  ];
  for (const image of accepted) assert.equal(engine.safeImageSource(image), image, image);
  const rejected = [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "http://example.org/a.jpg",
    "//evil.example/a.png", "file:///etc/passwd", "data:text/html;base64,PHNjcmlwdD4=",
    "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png,rawdata", "data:image/png;base64,<script>",
    "a.jpg\") url(evil", "a'b.png", "a(b).png", "line\nbreak.png", "back\\slash.png", "", "   ", 42, null, {},
    "blob:javascript:alert(1)", "vbscript:msgbox", "x".repeat(3000),
  ];
  for (const image of rejected) assert.equal(engine.safeImageSource(image), null, String(image).slice(0, 40));
  assert.equal(engine.normalizeAppearance({ scene: { image: "javascript:alert(1)" } }).scene.image, null);
});

test("Missing ornaments and scene fields default from the chosen aesthetic", () => {
  const minimal = engine.normalizeAppearance({ appearance: { aesthetic: "minimal" } });
  assert.equal(minimal.appearance.ornaments, false);
  assert.deepEqual(minimal.scene, engine.AESTHETICS.minimal.defaults.scene);
  // Existing fields keep their historical defaults.
  assert.equal(minimal.appearance.mode, "dot");
  assert.equal(minimal.appearance.preset, "pastel");
  assert.equal(minimal.layout.template, "split");
  const explicit = engine.normalizeAppearance({ appearance: { aesthetic: "led", ornaments: true }, scene: { background: "sky" } });
  assert.equal(explicit.appearance.ornaments, true);
  assert.equal(explicit.scene.background, "sky");
  assert.equal(explicit.scene.motion, "off");
});

test("Every aesthetic has complete, valid defaults that survive normalization", () => {
  assert.deepEqual(Object.keys(engine.AESTHETICS), ["ottoman", "minimal", "manuscript", "led"]);
  assert.deepEqual([...engine.AESTHETIC_NAMES], Object.keys(engine.AESTHETICS));
  for (const [name, look] of Object.entries(engine.AESTHETICS)) {
    assert.ok(look.label && look.description.length > 20, name);
    const { defaults } = look;
    assert.match(defaults.textColor, /^#[0-9a-f]{6}$/);
    assert.match(defaults.accentColor, /^#[0-9a-f]{6}$/);
    assert.ok(["mono", "sans", "serif"].includes(defaults.font));
    assert.ok(Object.hasOwn(engine.LED_PRESETS, defaults.appearance.preset));
    assert.ok(Object.hasOwn(engine.LAYOUTS, defaults.layout.template));
    const applied = engine.applyAesthetic({ latitude: 1 }, name);
    const normalized = engine.normalizeAppearance(applied);
    assert.equal(normalized.appearance.aesthetic, name);
    assert.deepEqual(normalized.scene, defaults.scene);
    assert.equal(normalized.appearance.mode, defaults.appearance.mode);
    assert.equal(normalized.appearance.preset, defaults.appearance.preset);
    assert.equal(normalized.appearance.ornaments, defaults.appearance.ornaments);
    assert.equal(normalized.layout.template, defaults.layout.template);
    if (defaults.appearance.ledWidgets) assert.deepEqual(normalized.appearance.ledWidgets, defaults.appearance.ledWidgets);
  }
  const { ottoman, minimal, manuscript, led } = engine.AESTHETICS;
  assert.deepEqual([ottoman.defaults.textColor, ottoman.defaults.accentColor], ["#fff5e4", "#bfe3ff"]);
  assert.equal(ottoman.defaults.scene.background, "sky");
  assert.equal(minimal.defaults.scene.background, "solid");
  assert.deepEqual([manuscript.defaults.textColor, manuscript.defaults.accentColor, manuscript.defaults.scene.background],
    ["#3a2618", "#8a2b2b", "pattern"]);
  assert.deepEqual([led.defaults.appearance.mode, led.defaults.appearance.ornaments, led.defaults.scene.color], ["dot", false, "#000000"]);
});

test("The archived celestial look opens as ottoman", () => {
  assert.equal(engine.normalizeAestheticName("celestial"), "ottoman");
  assert.equal(engine.normalizeAestheticName("unknown"), "ottoman");
  assert.equal(engine.normalizeAestheticName("led"), "led");
  const saved = engine.normalizeAppearance({ appearance: { aesthetic: "celestial" } });
  assert.equal(saved.appearance.aesthetic, "ottoman");
  assert.deepEqual(saved.scene, engine.AESTHETICS.ottoman.defaults.scene);
  const applied = engine.applyAesthetic({ latitude: 1 }, "celestial");
  assert.equal(applied.appearance.aesthetic, "ottoman");
  assert.equal(applied.scene.background, engine.AESTHETICS.ottoman.defaults.scene.background);
});

test("Applying an aesthetic deep-merges defaults without mutating the input", () => {
  const input = {
    latitude: 41, background: "black", scale: 110,
    appearance: { preset: "amber", led: { lit: "#ffffff" }, arabicFont: "kufi", widgets: { clock: { shape: "square" } } },
    scene: { image: "assets/bg.jpg" }, reminders: { enabled: false },
  };
  const snapshot = structuredClone(input);
  const applied = engine.applyAesthetic(input, "manuscript");
  assert.deepEqual(input, snapshot);
  assert.equal(applied.latitude, 41);
  assert.equal(applied.scale, 110);
  assert.equal("background" in applied, false);
  assert.deepEqual(applied.reminders, { enabled: false });
  assert.equal(applied.appearance.aesthetic, "manuscript");
  assert.equal(applied.appearance.preset, "crimson");
  assert.deepEqual(applied.appearance.led, {});
  assert.equal(applied.appearance.arabicFont, "kufi");
  assert.deepEqual(applied.appearance.widgets, { clock: { shape: "square" } });
  assert.equal(applied.scene.background, "pattern");
  assert.equal(applied.scene.image, null);
  assert.equal(applied.textColor, "#3a2618");
  assert.notEqual(applied.scene, engine.AESTHETICS.manuscript.defaults.scene);
  applied.scene.color = "#000000";
  assert.equal(engine.AESTHETICS.manuscript.defaults.scene.color, "#efe3c8");
  assert.equal(engine.applyAesthetic({}, "nope").appearance.aesthetic, "ottoman");
});

test("New LED presets are muted and keep the preset contract", () => {
  const { crimson, iznik } = engine.LED_PRESETS;
  assert.deepEqual([crimson.led.lit, crimson.led.off], ["#e0c088", "#7a1f2b"]);
  assert.deepEqual([iznik.led.lit, iznik.led.gradientColor], ["#e9dcc2", "#a9c7d8"]);
  for (const name of ["crimson", "iznik"]) {
    const { appearance } = engine.normalizeAppearance({ appearance: { preset: name } });
    assert.equal(appearance.preset, name);
    for (const color of [appearance.led.lit, appearance.led.gradientColor]) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
      const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / (1 - Math.abs(Math.max(r, g, b) + Math.min(r, g, b) - 1));
      assert.ok(saturation < 0.6, name + " " + color + " saturation " + saturation);
    }
  }
});

test("LED presets are crisp by default and preserve explicit glow settings", () => {
  for (const preset of Object.keys(engine.LED_PRESETS)) {
    assert.equal(engine.normalizeAppearance({ appearance: { preset } }).appearance.led.glowIntensity, 0, preset);
  }
  const custom = engine.normalizeAppearance({ appearance: { preset: "custom", led: { glowIntensity: 0.25 } } });
  assert.equal(custom.appearance.led.glowIntensity, 0.25);
});

test("controlsFor lists only controls with a visible effect", () => {
  const look = (name, extra = {}) => {
    const config = engine.applyAesthetic({ rightLanguage: "en", leftLanguage: "en" }, name);
    for (const [key, value] of Object.entries(extra)) config[key] = { ...config[key], ...value };
    return engine.controlsFor(config);
  };
  for (const name of engine.AESTHETIC_NAMES) {
    const controls = engine.controlsFor(engine.applyAesthetic({}, name));
    assert.ok(controls.every(id => engine.CONTROL_IDS.includes(id)), name);
    assert.ok(controls.every(id => engine.AESTHETICS[name].controls.includes(id)), name);
    assert.deepEqual(controls, engine.CONTROL_IDS.filter(id => controls.includes(id)), "ordered " + name);
    for (const id of ["layout", "clockLanguage", "timelineLanguage", "scale", "performance"]) assert.ok(controls.includes(id), name + " " + id);
  }
  const ottoman = look("ottoman");
  assert.deepEqual(ottoman, ["layout", "displayMode", "font", "arabicFont", "clockLanguage", "timelineLanguage", "scale",
    "ornaments", "textColor", "accentColor", "reminders", "background", "scene.motion", "scene.pattern",
    "scene.patternOpacity", "performance"]);
  // LED settings follow dot mode; manuscript never offers it and always renders vector.
  assert.ok(look("ottoman", { appearance: { mode: "dot" } }).includes("ledStyling"));
  assert.equal(look("minimal").includes("ledPreset"), false);
  const led = look("led");
  for (const id of ["displayMode", "ledPreset", "ledElements", "ledStyling", "scene.color"]) assert.ok(led.includes(id), id);
  for (const id of ["font", "ornaments", "scene.image", "scene.motion", "scene.pattern", "scene.patternOpacity"]) assert.equal(led.includes(id), false, id);
  assert.equal(look("led", { appearance: { mode: "vector" } }).includes("ledPreset"), false);
  const ledPattern = look("led", { scene: { background: "pattern", pattern: "none" } });
  assert.ok(ledPattern.includes("scene.pattern") && ledPattern.includes("scene.patternOpacity"));
  const manuscript = look("manuscript", { appearance: { mode: "dot" } });
  assert.equal(engine.normalizeAppearance(engine.applyAesthetic({ appearance: { mode: "dot" } }, "manuscript")).appearance.mode, "vector");
  for (const id of ["displayMode", "ledPreset", "background", "scene.image", "scene.motion"]) assert.equal(manuscript.includes(id), false, id);
  for (const id of ["font", "ornaments", "scene.color", "scene.pattern", "scene.patternOpacity"]) assert.ok(manuscript.includes(id), id);
  // Minimal: no ornaments; the font now drives its type; solid ground has a colour but no motion.
  const minimal = look("minimal");
  for (const id of ["font", "scene.color"]) assert.ok(minimal.includes(id), id);
  for (const id of ["ornaments", "scene.motion", "scene.patternOpacity", "arabicFont", "reminders"]) assert.equal(minimal.includes(id), false, id);
  assert.ok(look("minimal", { layout: { template: "split" } }).includes("reminders"));
  assert.ok(engine.controlsFor({ ...engine.applyAesthetic({}, "minimal"), rightLanguage: "ar" }).includes("arabicFont"));
  // Scene rules.
  assert.equal(look("ottoman", { layout: { template: "centered" } }).includes("reminders"), false);
  assert.equal(look("ottoman", { performance: { lowPower: true } }).includes("scene.motion"), false);
  const custom = look("ottoman", { scene: { background: "custom", image: null } });
  assert.ok(custom.includes("scene.image") && custom.includes("scene.color"));
  assert.equal(look("ottoman", { scene: { background: "custom", image: "assets/bg.jpg" } }).includes("scene.color"), false);
  assert.equal(look("ottoman", { scene: { pattern: "none" } }).includes("scene.patternOpacity"), false);
  assert.ok(look("ottoman", { scene: { background: "pattern", pattern: "none" } }).includes("scene.patternOpacity"));
  assert.equal(look("ottoman", { scene: { background: "adaptive-local" } }).includes("scene.motion"), false);
  // Even with all LED widgets selected, the daily-times popup remains vector.
  const dots = look("led", { appearance: { ledWidgets: Object.keys(engine.LED_WIDGETS) } });
  assert.ok(dots.includes("textColor") && dots.includes("accentColor"));
  assert.ok(engine.controlsFor({ ...engine.applyAesthetic({}, "led"), leftLanguage: "ar" }).includes("arabicFont"));
  assert.deepEqual(engine.controlsFor(null), engine.controlsFor({}));
});
