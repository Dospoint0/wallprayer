import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import test from "node:test";
import { engine } from "./engine.mjs";

const base64url = bytes => Buffer.from(bytes).toString("base64url");
const config = {
  version: 2, location: "إسطنبول, Türkiye", latitude: 41.0082, longitude: 28.9784, timezone: "Europe/Istanbul",
  method: "mwl", adjustments: { Fajr: 0, Sunrise: 0, Dhuhr: 2, Asr: 0, Maghrib: 3, Isha: 0, Midnight: 0 },
  appearance: { aesthetic: "ottoman", mode: "vector", preset: "courtyard", ledWidgets: ["clock", "timeline"] },
  scene: { background: "sky", pattern: "khatam", patternOpacity: 0.12, motion: "subtle" },
  layout: { template: "split" }, textColor: "#fff5e4", accentColor: "#bfe3ff", reminders: { enabled: true },
};

test("Share codes round-trip settings through compressed base64url", async () => {
  const code = await engine.encodeShare(config);
  assert.match(code, /^1\.[A-Za-z0-9_-]+$/);
  assert.ok(code.length < JSON.stringify(config).length);
  assert.deepEqual(await engine.decodeShare(code), config);
  assert.deepEqual(await engine.decodeShare("#s=" + code), config);
  assert.deepEqual(await engine.decodeShare("  s=" + code + "\n"), config);
  // Deterministic for the same input.
  assert.equal(await engine.encodeShare(config), code);
});

test("Tiny objects use the shorter plain form and both forms decode", async () => {
  const code = await engine.encodeShare({ a: 1 });
  assert.equal(code, "0." + base64url(JSON.stringify({ a: 1 })));
  assert.deepEqual(await engine.decodeShare(code), { a: 1 });
  assert.deepEqual(await engine.decodeShare("1." + base64url(deflateRawSync(JSON.stringify({ b: "ü" })))), { b: "ü" });
});

test("Without CompressionStream the codec falls back to plain base64url", async () => {
  const { CompressionStream, DecompressionStream } = globalThis;
  try {
    delete globalThis.CompressionStream;
    delete globalThis.DecompressionStream;
    const code = await engine.encodeShare(config);
    assert.match(code, /^0\./);
    assert.deepEqual(await engine.decodeShare(code), config);
    assert.equal(await engine.decodeShare("1." + base64url(deflateRawSync("{}"))), null);
  } finally {
    Object.assign(globalThis, { CompressionStream, DecompressionStream });
  }
});

test("decodeShare rejects malformed, hostile and oversized input with null", async () => {
  const invalid = [
    undefined, null, 42, {}, "", "1.", "0.", "2.e30", "1.!!!!", "0.e30=", "abc", "1.AAAA", "0.a",
    "0." + base64url("[1,2]"), "0." + base64url("null"), "0." + base64url("\"text\""), "0." + base64url("{bad json"),
    "0." + base64url(Buffer.from([0x7b, 0xff, 0xfe, 0x7d])),
    "1." + base64url(deflateRawSync(JSON.stringify(config))).slice(0, 40),
    "1." + base64url(Buffer.from("not deflate data at all")),
    "0." + "e".repeat(20_000),
    "1." + base64url(deflateRawSync(JSON.stringify({ pad: "x".repeat(200_000) }))),
    "1." + base64url(deflateRawSync(Buffer.alloc(5_000_000, 0x20))),
  ];
  for (const input of invalid) assert.equal(await engine.decodeShare(input), null, String(input).slice(0, 40));
  const bomb = "1." + base64url(deflateRawSync(Buffer.alloc(5_000_000, 0x20)));
  assert.ok(bomb.length < engine.SHARE_LIMIT, "small code that inflates past the limit");
});

test("Prototype keys are dropped from decoded objects", async () => {
  const code = "0." + base64url('{"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"ok":2}}');
  const decoded = await engine.decodeShare(code);
  assert.deepEqual(decoded, { nested: { ok: 2 } });
  assert.equal(Object.getPrototypeOf(decoded), Object.prototype);
  assert.equal({}.polluted, undefined);
});

test("encodeShare refuses data that could not be decoded", async () => {
  await assert.rejects(engine.encodeShare({ image: "data:image/png;base64," + "A".repeat(20_000) }), RangeError);
  await assert.rejects(engine.encodeShare(undefined), TypeError);
  // Under the JSON limit but incompressible: the code itself would exceed the limit.
  const noise = Array.from(randomBytes(15_500), byte => String.fromCharCode(0x23 + byte % 91 + (0x23 + byte % 91 >= 0x5c ? 1 : 0))).join("");
  await assert.rejects(engine.encodeShare({ noise }), RangeError);
});
