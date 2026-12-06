import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

test("Renderer settings use safe defaults for older saved configurations", () => {
  const { appearance, layout, performance } = engine.normalizeAppearance({ version: 2 });
  assert.equal(appearance.mode, "dot");
  assert.equal(appearance.preset, "pastel");
  assert.deepEqual(appearance.ledWidgets, ["clock", "hourglass"]);
  assert.equal(layout.template, "split");
  assert.deepEqual(performance, { fps: 30, lowPower: false });
});

test("LED selections retain deliberate empty lists and filter duplicate or unknown elements", () => {
  const selected = engine.normalizeAppearance({
    appearance: { mode: "vector", ledWidgets: ["reminder", "clock", "clock", "invalid"] },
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
