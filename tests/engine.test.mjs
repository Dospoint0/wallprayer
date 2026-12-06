import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const time = value => Date.parse(value);
const riyadh = { latitude: 24.7136, longitude: 46.6753, timezone: "Asia/Riyadh" };
const london = { latitude: 51.5074, longitude: -0.1278, timezone: "Europe/London" };
const eventDay = (schedule, date) => schedule.days.find(day => day.civilDay === time(date));
const timetable = new Intl.DateTimeFormat("en-GB", {
  timeZone: london.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

test("Legacy settings migrate methods and location, and reject invalid values", () => {
  const migrated = engine.normalizeEngineConfig({
    autoLocation: true, method: 4, source: "aladhan", longitude: -180,
    timezone: "Europe/London", adjustments: { Fajr: -12, Asr: 61 },
    iqamahOffsets: { Fajr: 0, Isha: null, Maghrib: 10.5 },
    hijriCorrection: 3, numerals: "arab",
  });
  assert.equal(migrated.version, 2);
  assert.equal(migrated.locationMode, "device");
  assert.equal(migrated.method, "umm-al-qura");
  assert.equal(migrated.longitude, -180);
  assert.equal(migrated.timezone, "Europe/London");
  assert.equal(migrated.adjustments.Fajr, -12);
  assert.equal(migrated.adjustments.Asr, 0);
  assert.equal(migrated.iqamahOffsets.Fajr, 0);
  assert.equal(migrated.iqamahOffsets.Isha, null);
  assert.equal(migrated.iqamahOffsets.Maghrib, null);
  assert.equal(migrated.hijriCorrection, 0);
  assert.equal(migrated.numerals, "arab");
  assert.equal("source" in migrated, false);
  assert.equal(engine.normalizeEngineConfig({ method: "__proto__", timezone: "+03:00" }).method, "mwl");
  assert.equal(engine.validZone("Mars/Olympus"), false);
});

test("Local prayer windows, iqamah, Duha, midnight and Tahajjud have independent boundaries", () => {
  const schedule = engine.calculateSchedule({
    ...riyadh, midnight: "fajr", tahajjud: true, duhaOffset: 18,
    adjustments: { Dhuhr: 10, Sunrise: 5, Midnight: 5 },
    iqamahOffsets: { Dhuhr: 15, Maghrib: 180 },
  }, time("2026-12-02T09:00:00Z"));
  const day = eventDay(schedule, "2026-12-02");
  const tomorrow = eventDay(schedule, "2026-12-03");
  const { Fajr, Sunrise, Dhuhr, Asr, Isha } = day.times;
  const before = engine.getPrayerContext(schedule, Fajr - 1);
  assert.equal(before.nextPrayer.name, "Fajr");
  assert.equal(engine.getPrayerContext(schedule, Fajr).currentWindow.name, "Fajr");
  assert.equal(engine.getPrayerContext(schedule, Sunrise).currentWindow, null);
  const half = engine.getPrayerContext(schedule, (Dhuhr + Asr) / 2);
  assert.equal(half.progress, 0.5);
  assert.equal(half.nextPrayer.name, "Asr");
  assert.equal(engine.getPrayerContext(schedule, Dhuhr).nextIqamah.time, Dhuhr + 15 * MINUTE);
  assert.ok(schedule.iqamah.every(event => event.name !== "Maghrib"));
  assert.equal(day.duha.start, Sunrise + 13 * MINUTE);
  assert.equal(day.duha.end, day.solarNoon);
  assert.equal(day.midnight, Math.round((day.sunset + tomorrow.times.Fajr) / (2 * MINUTE)) * MINUTE + 5 * MINUTE);
  assert.equal(day.lastThird.end, tomorrow.times.Fajr);
  assert.ok(Math.abs((day.lastThird.end - day.lastThird.start) - (tomorrow.times.Fajr - day.sunset) / 3) <= MINUTE / 2);
  assert.deepEqual(day.tahajjud, { start: Isha, end: tomorrow.times.Fajr });
  assert.equal(schedule.prayers.some(event => ["Sunrise", "Midnight"].includes(event.name)), false);
});

test("Tehran Maghrib, an adjusted Maghrib, and Hijri sunset rollover stay separate", () => {
  const options = { latitude: 35.6892, longitude: 51.389, timezone: "Asia/Tehran",
    method: "tehran", adjustments: { Maghrib: 15 } };
  const schedule = engine.calculateSchedule(options, time("2026-12-02T12:00:00Z"));
  const day = eventDay(schedule, "2026-12-02");
  assert.ok(day.times.Maghrib - day.sunset > 20 * MINUTE);
  const before = engine.getPrayerContext(schedule, day.sunset - 1, options).hijri;
  const after = engine.getPrayerContext(schedule, day.sunset, options).hijri;
  assert.equal(after.correctedDay - before.correctedDay, DAY);
  assert.deepEqual(engine.getPrayerContext(schedule, day.sunset, { hijriSunset: false }).hijri, before);
  assert.equal(engine.getPrayerContext(schedule, day.sunset, { hijriCorrection: -2 }).hijri.correctedDay, after.correctedDay - 2 * DAY);
});

test("Choosing a method changes twilight and Hanafi delays Asr", () => {
  const now = time("2026-05-03T10:00:00Z");
  const runs = ["mwl", "isna", "egypt", "karachi", "umm-al-qura", "tehran", "jafari", "france", "russia", "malaysia", "singapore"]
    .map(method => eventDay(engine.calculateSchedule({ ...riyadh, method }, now), "2026-05-03"));
  assert.ok(runs.every(day => day.diagnostic.unavailable.length === 0));
  assert.ok(runs[2].times.Fajr < runs[0].times.Fajr && runs[0].times.Fajr < runs[1].times.Fajr);
  const hanafi = eventDay(engine.calculateSchedule({ ...riyadh, school: 1 }, now), "2026-05-03");
  assert.ok(hanafi.times.Asr > runs[0].times.Asr);
});

test("Twilight rules estimate missing twilight, and the polar fallback is explicit", () => {
  const now = time("2026-06-21T12:00Z");
  const stockholm = { latitude: 59.3293, longitude: 18.0686, timezone: "Europe/Stockholm" };
  const dayForRule = highLatitude => eventDay(engine.calculateSchedule({ ...stockholm, highLatitude }, now), "2026-06-21");
  const none = dayForRule("none");
  const day = dayForRule("seventh");
  assert.equal(none.times.Fajr, null);
  assert.deepEqual(day.diagnostic.adjustedTwilight, ["Fajr", "Isha"]);
  assert.ok(dayForRule("middle").times.Isha > dayForRule("angle").times.Isha);
  assert.ok(dayForRule("angle").times.Isha > day.times.Isha);
  const tromso = { latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo" };
  const estimated = eventDay(engine.calculateSchedule(tromso, now), "2026-06-21");
  const unavailable = eventDay(engine.calculateSchedule({ ...tromso, polarFallback: "unavailable" }, now), "2026-06-21");
  assert.equal(estimated.diagnostic.referenceLatitude, 48.5);
  assert.equal(estimated.diagnostic.unavailable.length, 0);
  assert.equal(unavailable.sunset, null);
  assert.equal(unavailable.midnight, null);
  assert.equal(unavailable.lastThird, null);
  assert.equal(unavailable.diagnostic.referenceLatitude, null);
});

test("DST and date-line crossings retain civil dates and adjacent events", () => {
  const londonDate = time("2026-03-29T00:30:00Z");
  const schedule = engine.calculateSchedule(london, londonDate);
  const previous = eventDay(schedule, "2026-03-28");
  const current = eventDay(schedule, "2026-03-29");
  assert.ok(current.times.Dhuhr - previous.times.Dhuhr < DAY + MINUTE);
  assert.equal(timetable.format(previous.times.Dhuhr).slice(0, 2), "12");
  assert.equal(timetable.format(current.times.Dhuhr).slice(0, 2), "13");
  const apia = { latitude: -13.833, longitude: -171.75, timezone: "Pacific/Apia" };
  const midnight = time("2026-12-01T11:00:00Z");
  const apiaSchedule = engine.calculateSchedule(apia, midnight);
  assert.equal(engine.civilDay(midnight - 1, apia.timezone), time("2026-12-01"));
  assert.equal(engine.getPrayerContext(apiaSchedule, midnight).day.civilDay, time("2026-12-02"));
  assert.equal(engine.getPrayerContext(apiaSchedule, midnight).nextPrayer.time, eventDay(apiaSchedule, "2026-12-02").times.Fajr);
  assert.equal(engine.getPrayerContext(apiaSchedule, midnight).currentWindow.name, "Isha");
});

test("Umm al-Qura applies the Ramadan Isha rule on the opening evening", () => {
  const options = { ...riyadh, method: "umm-al-qura", hijriSunset: false };
  const schedule = engine.calculateSchedule(options, time("2026-02-18T10:00:00Z"));
  const eve = eventDay(schedule, "2026-02-17");
  const before = eventDay(schedule, "2026-02-16");
  const first = eventDay(schedule, "2026-02-18");
  assert.equal(before.times.Isha - before.times.Maghrib, 90 * MINUTE);
  assert.equal(eve.times.Isha - eve.times.Maghrib, 120 * MINUTE);
  assert.equal(first.fasting.iftar, first.times.Maghrib);
  assert.equal(engine.getPrayerContext(schedule, eve.sunset - 1, options).fastingReminder, null);
  assert.deepEqual(engine.getPrayerContext(schedule, eve.sunset, options).fastingReminder, { name: "Imsak", time: first.fasting.imsak });
  assert.equal(engine.getPrayerContext(schedule, first.fasting.imsak, options).fastingReminder.name, "Suhoor");
  assert.equal(engine.getPrayerContext(schedule, first.fasting.fajr, options).fastingReminder.name, "Iftar");

  const endSchedule = engine.calculateSchedule(options, time("2026-03-19T10:00:00Z"));
  const last = endSchedule.days.find((day, index, days) => day.fasting && !days[index + 1]?.fasting);
  assert.ok(last && last.civilDay === time("2026-03-19"));
  assert.equal(last.times.Isha - last.times.Maghrib, 90 * MINUTE);
  assert.equal(engine.getPrayerContext(endSchedule, last.fasting.iftar, options).fastingReminder, null);
});

test("Hijri alternatives, corrections, formatting, and observances", () => {
  const date = time("2026-02-18T10:00:00Z");
  const getDate = options => engine.getHijriDate(date, riyadh.timezone, null, options);
  const hijri = getDate();
  assert.equal(hijri.calendar, "islamic-umalqura");
  assert.deepEqual([hijri.year, hijri.month, hijri.day], [1447, 9, 1]);
  assert.equal(getDate({ hijriCalendar: "islamic-civil" }).calendar, "islamic-civil");
  assert.equal(getDate({ hijriCorrection: 2 }).day, 3);
  assert.equal(getDate({ hijriCorrection: 10 }).day, 3);
  assert.match(engine.formatHijriDate(hijri, "en"), /Ramadan/);
  assert.match(engine.formatHijriDate(hijri, "ar", true), /رمضان/);
  assert.match(engine.formatHijriDate(hijri, "ar", true), /١٤٤٧/);
  assert.match(engine.formatHijriDate(hijri, "ar", false), /1447/);
  const observed = (month, day, weekday = "2026-12-04") => engine.getObservances({ ...hijri, month, day }, time(weekday), riyadh.timezone);
  assert.deepEqual(observed(9, 21), ["friday", "ramadan", "last-ten-nights", "odd-night"]);
  assert.deepEqual(observed(12, 9), ["friday", "arafah"]);
  assert.ok(observed(12, 10).includes("eid-al-adha"));
  assert.ok(observed(10, 1).includes("eid-al-fitr"));
  assert.ok(observed(1, 10).includes("ashura"));
  assert.deepEqual(observed(6, 13, "2026-12-07"), ["white-days", "sunnah-fasting"]);
  assert.deepEqual(observed(6, 14, "2026-12-03"), ["white-days", "sunnah-fasting"]);
  assert.deepEqual(observed(12, 13, "2026-12-07"), []);
});

test("Qibla uses a true-north great-circle bearing", () => {
  assert.ok(Math.abs(engine.getQiblaBearing(riyadh.latitude, riyadh.longitude) - 244) < 1);
  assert.ok(Math.abs(engine.getQiblaBearing(london.latitude, london.longitude) - 119) < 1);
  assert.equal(engine.getQiblaBearing(21.4225, 39.8262), null);
  assert.equal(engine.getQiblaBearing(-21.4225, -140.1738), null);
});
