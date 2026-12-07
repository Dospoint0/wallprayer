import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const time = value => Date.parse(value);
const riyadh = { latitude: 24.7136, longitude: 46.6753, timezone: "Asia/Riyadh" };
const tromso = { latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo" };
const eventDay = (schedule, date) => schedule.days.find(day => day.civilDay === time(date));
const kinds = cycle => cycle.entries.map(entry => entry.kind + ":" + entry.name);
const stateOf = (cycle, kind, name) => cycle.entries.find(entry => entry.kind === kind && entry.name === name)?.state;

test("Prohibited settings default on and validate their minute ranges", () => {
  const defaults = engine.normalizeEngineConfig({});
  assert.equal(defaults.prohibited, true);
  assert.equal(defaults.zawalMinutes, 10);
  assert.equal(defaults.sunsetMinutes, 15);
  const custom = engine.normalizeEngineConfig({ prohibited: false, zawalMinutes: 30, sunsetMinutes: 0 });
  assert.deepEqual([custom.prohibited, custom.zawalMinutes, custom.sunsetMinutes], [false, 30, 0]);
  const invalid = engine.normalizeEngineConfig({ prohibited: "no", zawalMinutes: 31, sunsetMinutes: 7.5 });
  assert.deepEqual([invalid.prohibited, invalid.zawalMinutes, invalid.sunsetMinutes], [true, 10, 15]);
  assert.deepEqual([engine.normalizeEngineConfig({ zawalMinutes: -1, sunsetMinutes: 61 }).zawalMinutes,
    engine.normalizeEngineConfig({ sunsetMinutes: 61 }).sunsetMinutes], [10, 15]);
});

test("Sunrise, zawal and sunset windows follow the displayed boundaries", () => {
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  const day = eventDay(schedule, "2026-12-02");
  const { Sunrise, Dhuhr, Maghrib } = day.times;
  assert.deepEqual(day.forbidden, [
    { kind: "sunrise", start: Sunrise, end: day.duha.start },
    { kind: "zawal", start: Dhuhr - 10 * MINUTE, end: Dhuhr },
    { kind: "sunset", start: Maghrib - 15 * MINUTE, end: Maghrib },
  ]);
  assert.equal(day.duha.start - Sunrise, 15 * MINUTE);
  assert.deepEqual(schedule.forbidden, schedule.days.flatMap(item => item.forbidden));
  assert.ok(schedule.forbidden.every((item, i, all) => i === 0 || all[i - 1].start <= item.start));
  assert.deepEqual(schedule.features, { tahajjud: false, prohibited: true });
});

test("Offsets move prohibited windows with the displayed Sunrise, Dhuhr and Maghrib", () => {
  const options = { ...riyadh, zawalMinutes: 5, sunsetMinutes: 20, duhaOffset: 20,
    adjustments: { Sunrise: 3, Dhuhr: 4, Maghrib: 3 } };
  const day = eventDay(engine.calculateSchedule(options, time("2026-12-02T09:00:00Z")), "2026-12-02");
  const [sunrise, zawal, sunset] = day.forbidden;
  assert.equal(sunrise.start, day.times.Sunrise);
  assert.equal(sunrise.end - sunrise.start, 17 * MINUTE);
  assert.equal(zawal.end, day.times.Dhuhr);
  assert.equal(zawal.end - zawal.start, 9 * MINUTE);
  assert.equal(sunset.end, day.times.Maghrib);
  assert.equal(sunset.end - sunset.start, 20 * MINUTE);
  assert.ok(sunset.end > day.sunset);

  const tehran = { latitude: 35.6892, longitude: 51.389, timezone: "Asia/Tehran", method: "tehran" };
  const tehranDay = eventDay(engine.calculateSchedule(tehran, time("2026-12-02T12:00:00Z")), "2026-12-02");
  assert.equal(tehranDay.forbidden.at(-1).end, tehranDay.times.Maghrib);
});

test("Empty, disabled and unavailable windows are omitted", () => {
  const zero = eventDay(engine.calculateSchedule({ ...riyadh, zawalMinutes: 0, sunsetMinutes: 0, duhaOffset: 0 },
    time("2026-12-02T09:00:00Z")), "2026-12-02");
  assert.deepEqual(zero.forbidden, []);
  const disabled = engine.calculateSchedule({ ...riyadh, prohibited: false }, time("2026-12-02T09:00:00Z"));
  assert.deepEqual(disabled.forbidden, []);
  assert.ok(disabled.days.every(day => day.forbidden.length === 0));
  const context = engine.getPrayerContext(disabled, time("2026-12-02T09:00:00Z"));
  assert.equal(context.forbidden, null);
  assert.equal(context.nextForbidden, null);

  const polar = eventDay(engine.calculateSchedule({ ...tromso, polarFallback: "unavailable" }, time("2026-06-21T12:00Z")), "2026-06-21");
  assert.deepEqual(polar.forbidden.map(item => item.kind), ["zawal"]);
});

test("Prayer context reports the active and next prohibited windows with exclusive ends", () => {
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  const day = eventDay(schedule, "2026-12-02");
  const [sunrise, zawal] = day.forbidden;
  assert.deepEqual(engine.getPrayerContext(schedule, sunrise.start).forbidden, sunrise);
  assert.deepEqual(engine.getPrayerContext(schedule, sunrise.start).nextForbidden, zawal);
  assert.equal(engine.getPrayerContext(schedule, sunrise.end).forbidden, null);
  assert.deepEqual(engine.getPrayerContext(schedule, sunrise.start - 1).nextForbidden, sunrise);
  assert.equal(engine.getPrayerContext(schedule, zawal.end - 1).forbidden.kind, "zawal");
  assert.equal(engine.getPrayerContext(schedule, zawal.end).currentWindow.name, "Dhuhr");
});

test("The day cycle runs from today's Fajr to tomorrow's Fajr without tomorrow's other prayers", () => {
  const now = time("2026-12-02T07:00:00Z"); // 10:00 in Riyadh
  const schedule = engine.calculateSchedule(riyadh, now);
  const day = eventDay(schedule, "2026-12-02");
  const tomorrow = eventDay(schedule, "2026-12-03");
  const cycle = engine.getDayCycle(schedule, now);
  assert.equal(cycle.start, day.times.Fajr);
  assert.equal(cycle.end, tomorrow.times.Fajr);
  assert.equal(cycle.civilDay, time("2026-12-02"));
  assert.deepEqual(kinds(cycle), [
    "prayer:Fajr", "sunrise:Sunrise", "forbidden:sunrise", "forbidden:zawal", "prayer:Dhuhr", "prayer:Asr",
    "forbidden:sunset", "prayer:Maghrib", "prayer:Isha", "midnight:Midnight", "nextFajr:Fajr",
  ]);
  assert.deepEqual(cycle.entries.map(entry => entry.state), [
    "past", "past", "past", "future", "next", "future", "future", "future", "future", "future", "future",
  ]);
  const fajr = cycle.entries[0];
  assert.deepEqual(fajr, { kind: "prayer", name: "Fajr", time: day.times.Fajr, end: day.times.Sunrise, state: "past" });
  assert.equal(cycle.entries.find(entry => entry.name === "Isha").end, tomorrow.times.Fajr);
  assert.equal(cycle.entries.find(entry => entry.kind === "midnight").time, day.midnight);
  assert.equal(cycle.entries.find(entry => entry.kind === "forbidden" && entry.name === "zawal").end, day.times.Dhuhr);
  assert.equal(cycle.entries.find(entry => entry.kind === "midnight").end, undefined);
});

test("Before Fajr the cycle is yesterday's, ending with the closing Fajr", () => {
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  const yesterday = eventDay(schedule, "2026-12-01");
  const today = eventDay(schedule, "2026-12-02");
  const beforeMidnight = engine.getDayCycle(schedule, yesterday.midnight - HOUR);
  assert.equal(beforeMidnight.civilDay, time("2026-12-01"));
  assert.equal(stateOf(beforeMidnight, "prayer", "Isha"), "current");
  assert.equal(stateOf(beforeMidnight, "midnight", "Midnight"), "next");
  assert.equal(stateOf(beforeMidnight, "nextFajr", "Fajr"), "future");

  const late = engine.getDayCycle(schedule, today.times.Fajr - 1);
  assert.equal(late.civilDay, time("2026-12-01"));
  assert.equal(late.start, yesterday.times.Fajr);
  assert.equal(late.end, today.times.Fajr);
  assert.equal(stateOf(late, "midnight", "Midnight"), "past");
  assert.equal(stateOf(late, "prayer", "Isha"), "current");
  assert.equal(stateOf(late, "nextFajr", "Fajr"), "next");
  assert.equal(late.entries.at(-1).time, today.times.Fajr);

  const atFajr = engine.getDayCycle(schedule, today.times.Fajr);
  assert.equal(atFajr.civilDay, time("2026-12-02"));
  assert.equal(stateOf(atFajr, "prayer", "Fajr"), "current");
  assert.equal(stateOf(atFajr, "sunrise", "Sunrise"), "next");
});

test("Optional markers do not displace the next prayer when disabled", () => {
  const now = time("2026-12-02T09:00:00Z");
  const schedule = engine.calculateSchedule({ ...riyadh, midnight: "fajr" }, now);
  const day = eventDay(schedule, "2026-12-02");
  const next = (at, options) => engine.getDayCycle(schedule, at, options).entries.find(entry => entry.state === "next");
  assert.equal(next(day.times.Fajr, { nextSunrise: true }).kind, "sunrise");
  assert.equal(next(day.times.Fajr, { nextSunrise: false }).name, "Dhuhr");
  assert.equal(stateOf(engine.getDayCycle(schedule, day.times.Fajr, { nextSunrise: false }), "sunrise", "Sunrise"), "future");
  assert.equal(next(day.times.Sunrise, { nextSunrise: true }).name, "Dhuhr");
  assert.equal(next(day.times.Isha, { nextMidnight: true }).kind, "midnight");
  assert.equal(next(day.times.Isha, { nextMidnight: false }).kind, "nextFajr");
  assert.equal(stateOf(engine.getDayCycle(schedule, day.times.Isha, { nextMidnight: false }), "midnight", "Midnight"), "future");
  assert.equal(next(day.midnight, { nextMidnight: true }).kind, "nextFajr");
});

test("Prohibited windows become current while prayer windows overlap them", () => {
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  const day = eventDay(schedule, "2026-12-02");
  const [sunrise, zawal, sunset] = day.forbidden;
  const during = now => engine.getDayCycle(schedule, now).entries.filter(entry => entry.state === "current")
    .map(entry => entry.kind + ":" + entry.name);
  assert.deepEqual(during(sunrise.start), ["forbidden:sunrise"]);
  assert.equal(stateOf(engine.getDayCycle(schedule, sunrise.start), "prayer", "Dhuhr"), "next");
  assert.deepEqual(during(zawal.start + MINUTE), ["forbidden:zawal"]);
  assert.deepEqual(during(sunset.start), ["prayer:Asr", "forbidden:sunset"]);
  assert.equal(stateOf(engine.getDayCycle(schedule, sunset.start), "prayer", "Maghrib"), "next");
  assert.deepEqual(during(sunset.end), ["prayer:Maghrib"]);
  assert.deepEqual(during((sunrise.end + zawal.start) / 2), []);
});

test("Midnight is always present, while the last third and prohibited rows follow settings", () => {
  const now = time("2026-12-02T09:00:00Z");
  const plain = engine.getDayCycle(engine.calculateSchedule({ ...riyadh, midnight: "off" }, now), now);
  assert.ok(plain.entries.some(entry => entry.kind === "midnight"));
  assert.ok(!plain.entries.some(entry => entry.kind === "lastThird"));
  const night = engine.calculateSchedule({ ...riyadh, tahajjud: true, prohibited: false }, now);
  const cycle = engine.getDayCycle(night, now);
  const lastThird = cycle.entries.find(entry => entry.kind === "lastThird");
  assert.deepEqual([lastThird.time, lastThird.end], [eventDay(night, "2026-12-02").lastThird.start, cycle.end]);
  assert.ok(!cycle.entries.some(entry => entry.kind === "forbidden"));
  assert.equal(engine.getDayCycle(night, lastThird.time).entries.find(entry => entry.kind === "lastThird").state, "current");
  const overridden = engine.getDayCycle(night, now, { tahajjud: false, prohibited: true });
  assert.ok(!overridden.entries.some(entry => entry.kind === "lastThird"));
  assert.equal(overridden.entries.some(entry => entry.kind === "forbidden"), false, "disabled schedules have no windows");
});

for (const [label, place, start] of [
  ["Riyadh", riyadh, "2026-12-01T00:00:00Z"],
  ["London across the DST change", { latitude: 51.5074, longitude: -0.1278, timezone: "Europe/London" }, "2026-03-28T00:00:00Z"],
  ["Apia across the date line", { latitude: -13.833, longitude: -171.75, timezone: "Pacific/Apia" }, "2026-12-01T00:00:00Z"],
  ["Tromsø with estimated polar times", tromso, "2026-06-20T00:00:00Z"],
  ["Tromsø with unavailable polar times", { ...tromso, polarFallback: "unavailable", highLatitude: "none" }, "2026-06-20T00:00:00Z"],
  ["Tromsø polar night", { ...tromso, polarFallback: "unavailable" }, "2026-12-20T00:00:00Z"],
  ["Longyearbyen", { latitude: 78.2232, longitude: 15.6267, timezone: "Arctic/Longyearbyen", polarFallback: "unavailable", highLatitude: "none" }, "2026-06-20T00:00:00Z"],
]) {
  test("Day cycle invariants hold every 13 minutes for two days: " + label, () => {
    const schedule = engine.calculateSchedule(place, time(start) + DAY);
    for (let now = time(start); now < time(start) + 2 * DAY; now += 13 * MINUTE) {
      const cycle = engine.getDayCycle(schedule, now);
      assert.ok(cycle.start < cycle.end, "cycle has a positive length");
      assert.ok(cycle.entries.filter(entry => entry.state === "next").length <= 1);
      assert.ok(cycle.entries.every((entry, i, all) => i === 0 || all[i - 1].time <= entry.time), "chronological");
      for (const name of ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]) {
        assert.ok(cycle.entries.filter(entry => entry.kind === "prayer" && entry.name === name).length <= 1);
      }
      assert.ok(cycle.entries.filter(entry => entry.kind === "nextFajr").length <= 1);
      for (const entry of cycle.entries) {
        assert.ok(entry.state !== "current" || entry.time <= now && now < entry.end);
        assert.ok(entry.state !== "future" || entry.time > now);
        assert.ok(entry.state !== "past" || entry.time <= now);
      }
      const next = cycle.entries.find(entry => entry.state === "next");
      const expected = cycle.entries.find(entry => entry.time > now && ["prayer", "nextFajr", "sunrise", "midnight"].includes(entry.kind));
      assert.equal(next, expected);
      if (cycle.entries.some(entry => entry.kind === "prayer" && entry.name === "Fajr")) {
        assert.ok(cycle.start <= now, "the cycle opens at or before now");
      }
      if (cycle.entries.at(-1)?.kind === "nextFajr") assert.ok(now < cycle.end || cycle.entries.at(-1).state !== "next");
    }
  });
}

test("The current prayer in the cycle matches getPrayerContext", () => {
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  for (let now = time("2026-12-01T21:00:00Z"); now < time("2026-12-03T00:00:00Z"); now += 7 * MINUTE) {
    const context = engine.getPrayerContext(schedule, now);
    const current = engine.getDayCycle(schedule, now).entries.find(entry => entry.kind === "prayer" && entry.state === "current");
    assert.equal(current?.name, context.currentWindow?.name);
    const forbidden = engine.getDayCycle(schedule, now).entries.find(entry => entry.kind === "forbidden" && entry.state === "current");
    assert.equal(forbidden?.name, context.forbidden?.kind);
  }
});

test("getDayCycle never throws for empty or partial schedules", () => {
  assert.deepEqual(engine.getDayCycle({ days: [], windows: [] }, 5), { start: 5, end: 5, civilDay: null, entries: [] });
  assert.deepEqual(engine.getDayCycle(null, 5).entries, []);
  const schedule = engine.calculateSchedule(riyadh, time("2026-12-02T09:00:00Z"));
  const late = engine.getDayCycle(schedule, time("2027-01-01T00:00:00Z"));
  assert.equal(late.civilDay, schedule.days.at(-1).civilDay);
  assert.ok(!late.entries.some(entry => entry.kind === "nextFajr"));
  const early = engine.getDayCycle(schedule, time("2026-01-01T00:00:00Z"));
  assert.equal(early.civilDay, schedule.days[0].civilDay);
  assert.ok(early.entries.every(entry => entry.state === "future" || entry.state === "next"));
});
