import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

const MINUTE = 60_000;
const location = { latitude: 24.7136, longitude: 46.6753, timezone: "Asia/Riyadh" };
const defaults = engine.normalizeReminderSettings({});
const time = input => Date.parse(input);
function scheduleFor(date, options = {}) {
  return engine.calculateSchedule({ ...location, ...options }, time(date + "T09:00Z"));
}
function contextFor(schedule, now) {
  return engine.getReminderContext(schedule, now, engine.getPrayerContext(schedule, now));
}
function findDay(schedule, date) {
  return schedule.days.find(day => day.civilDay === time(date));
}

test("Every displayed reminder has unique identity, Arabic, English, sources and attributed grading metadata", () => {
  const ids = new Set();
  const windows = ["anytime", "daytime", "bedtime", "duha", "evening", "morning", "asr", "post-prayer",
    "pre-fajr", "night", "last-third", "suhoor", "iftar"];
  for (const item of engine.REMINDERS) {
    assert.match(item.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(item.id), item.id);
    ids.add(item.id);
    assert.match(item.arabic, /[\u064b-\u0652]/u, item.id);
    assert.ok(item.translation.en.trim() && item.title.en.trim() && item.title.ar.trim());
    assert.ok(item.notes.en.trim() && item.notes.ar.trim());
    assert.match(item.source.en, /\d/);
    const source = new URL(item.source.url);
    assert.equal(source.protocol, "https:");
    assert.ok(["sunnah.com", "quran.com", "dorar.net"].includes(source.hostname));
    assert.ok(["sahih", "quran"].includes(item.grading.level));
    assert.ok(item.repeatCount === null || Number.isInteger(item.repeatCount) && item.repeatCount > 0);
    assert.ok(item.triggers.length && item.triggers.every(trigger => windows.includes(trigger.window)));
  }
  assert.ok(!ids.has("sunrise-hajj-reward"));
});

test("Reminders settings are compatible with older saved configurations", () => {
  assert.deepEqual(defaults, { enabled: true, intervalMinutes: 8, language: "auto", pinnedId: null });
  assert.deepEqual(engine.normalizeReminderSettings({
    reminders: { enabled: false, intervalMinutes: 0, language: "ar", pinnedId: "INVALID*" },
  }), { enabled: false, intervalMinutes: 8, language: "ar", pinnedId: null });
});

test("Local time boundaries switch reminders from the Fajr lead-in through morning and Duha", () => {
  const schedule = scheduleFor("2026-12-02");
  const day = findDay(schedule, "2026-12-02");
  const { Fajr, Sunrise, Asr, Maghrib } = day.times;
  const at = now => contextFor(schedule, now);
  assert.ok(!at(Fajr - 46 * MINUTE).windows.includes("pre-fajr"));
  assert.ok(at(Fajr - 45 * MINUTE).windows.includes("pre-fajr"));
  assert.equal(engine.selectReminder(at(Fajr - MINUTE), defaults, null).item.id, "fajr-sunnah");
  assert.ok(at(Fajr).windows.includes("morning"));
  assert.ok(!at(Fajr).windows.includes("pre-fajr"));
  assert.ok(!at(Sunrise).windows.includes("morning"));
  assert.ok(!at(day.duha.start - 1).windows.includes("duha"));
  assert.ok(at(day.duha.start).windows.includes("duha"));
  assert.ok(!at(day.duha.end).windows.includes("duha"));
  assert.ok(at(Asr).windows.includes("asr") && at(Asr).windows.includes("evening"));
  assert.ok(!at(Maghrib).windows.includes("evening"));
});

test("Post-prayer prompts honor an optional local iqamah and all obligatory prayer starts", () => {
  const schedule = scheduleFor("2026-12-02", { iqamahOffsets: { Dhuhr: 15 } });
  const day = findDay(schedule, "2026-12-02");
  const at = now => contextFor(schedule, now).windows.includes("post-prayer");
  for (const name of ["Fajr", "Asr", "Maghrib", "Isha"]) {
    assert.equal(at(day.times[name] + 5 * MINUTE - 1), false, name);
    assert.equal(at(day.times[name] + 5 * MINUTE), true, name);
  }
  assert.equal(at(day.times.Dhuhr + 19 * MINUTE), false);
  assert.equal(at(day.times.Dhuhr + 20 * MINUTE), true);
  assert.equal(at(day.times.Dhuhr + 48 * MINUTE), false);
});

test("Friday uses the weekday in the configured timezone and cycles through the three Friday cards", () => {
  const schedule = scheduleFor("2026-12-04");
  const start = time("2026-12-04T10:35Z");
  const settings = { ...defaults, intervalMinutes: 1 };
  const first = engine.selectReminder(contextFor(schedule, start), settings, null);
  const same = engine.selectReminder(contextFor(schedule, start + MINUTE - 1), settings, first.state);
  const second = engine.selectReminder(contextFor(schedule, start + MINUTE), settings, same.state);
  const third = engine.selectReminder(contextFor(schedule, start + 2 * MINUTE), settings, second.state);
  const fourth = engine.selectReminder(contextFor(schedule, start + 3 * MINUTE), settings, third.state);
  assert.equal(same.item.id, first.item.id);
  assert.deepEqual([first.item.id, second.item.id, third.item.id, fourth.item.id],
    ["friday-kahf", "friday-salawat", "friday-dua", "friday-kahf"]);
  assert.equal(contextFor(schedule, time("2026-12-03T22:59Z")).weekday, 5);
  assert.ok(!contextFor(schedule, time("2026-12-03T22:59Z")).windows.includes("daytime"));
});

test("A newly opened Ramadan cue takes priority even before the rotation expires", () => {
  const schedule = scheduleFor("2026-02-18", { method: "umm-al-qura", hijriSunset: false });
  const day = findDay(schedule, "2026-02-18");
  const start = engine.selectReminder(contextFor(schedule, day.fasting.iftar - 1), defaults, null);
  const iftar = engine.selectReminder(contextFor(schedule, day.fasting.iftar), defaults, start.state);
  assert.equal(iftar.item.id, "iftar-hasten");
  assert.ok(!contextFor(schedule, day.times.Isha).windows.includes("iftar"));
  assert.ok(contextFor(schedule, day.times.Isha).windows.includes("bedtime"));
  assert.ok(!contextFor(schedule, day.times.Fajr - 46 * MINUTE).windows.includes("suhoor"));
  assert.equal(engine.selectReminder(contextFor(schedule, day.times.Fajr - MINUTE), defaults, null).item.id, "suhoor-blessing");
});

test("Odd-night and last-third rules follow the prior sunset across local midnight", () => {
  const schedule = scheduleFor("2026-03-10", { hijriSunset: false });
  const evening = findDay(schedule, "2026-03-09");
  assert.ok(evening.lastThird.start > time("2026-03-09T21:00Z"));
  const afterSunset = contextFor(schedule, evening.sunset);
  assert.ok(afterSunset.observances.includes("odd-night"));
  assert.equal(engine.selectReminder(contextFor(schedule, evening.times.Isha), defaults, null).item.id, "ramadan-odd-nights");
  assert.ok(contextFor(schedule, evening.lastThird.start).windows.includes("last-third"));
  assert.ok(!contextFor(schedule, evening.lastThird.end).windows.includes("last-third"));
  assert.ok(!contextFor(schedule, evening.lastThird.end).windows.includes("night"));
});

test("Pins persist outside the trigger window and hidden cards ignore pinned items", () => {
  const schedule = scheduleFor("2026-12-02");
  const outside = contextFor(schedule, time("2026-12-02T10:15Z"));
  const settings = { ...defaults, pinnedId: "friday-kahf" };
  const selected = engine.selectReminder(outside, settings, null);
  assert.equal(selected.item.id, "friday-kahf");
  assert.equal(selected.pinned, true);
  assert.equal(engine.selectReminder(outside, { ...settings, enabled: false }, selected.state).item, null);
  const unpinned = engine.selectReminder(outside, defaults, selected.state);
  assert.notEqual(unpinned.item.id, "friday-kahf");
  assert.equal(engine.selectReminder(outside, { ...settings, pinnedId: "missing-entry" }, null).pinned, false);
});
