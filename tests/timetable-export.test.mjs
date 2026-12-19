import assert from "node:assert/strict";
import test from "node:test";
import { engine } from "./engine.mjs";

const MINUTE = 60_000;
const time = value => Date.parse(value);
const riyadh = { location: "Riyadh, Saudi Arabia", latitude: 24.7136, longitude: 46.6753, timezone: "Asia/Riyadh" };
const london = { location: "London; UK", latitude: 51.5074, longitude: -0.1278, timezone: "Europe/London" };
const EVENTS = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];
const localDate = (instant, timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(instant);
const clock = (instant, timeZone) => new Intl.DateTimeFormat("en-GB", {
  timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(instant);

/** Minimal RFC 4180 parser for verification. */
function parseCSV(text) {
  const rows = [[]];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (char === '"') quoted = false; else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { rows.at(-1).push(field); field = ""; }
    else if (char === "\r" && text[i + 1] === "\n") { rows.at(-1).push(field); field = ""; rows.push([]); i++; }
    else field += char;
  }
  assert.equal(field, "");
  assert.deepEqual(rows.pop(), [], "ends with CRLF");
  return rows;
}

function unfold(ics) {
  return ics.replace(/\r\n /g, "").split("\r\n").slice(0, -1);
}

test("A month has one row per local date with the same times as the live schedule", () => {
  const rows = engine.buildTimetable(riyadh, 2026, 12);
  assert.equal(rows.length, 31);
  assert.deepEqual([rows[0].date, rows.at(-1).date], ["2026-12-01", "2026-12-31"]);
  assert.equal(rows[3].weekday, 5);
  assert.ok(rows.every((row, i) => row.weekday === (rows[0].weekday + i) % 7));
  assert.deepEqual(Object.keys(rows[0].times), [...EVENTS, "Midnight"]);
  assert.ok(rows.every(row => Object.values(row.times).every(value => typeof value === "number")), "midnight on the last day too");
  const live = engine.calculateSchedule(engine.normalizeEngineConfig(riyadh), time("2026-12-07T09:00:00Z"))
    .days.find(day => day.civilDay === time("2026-12-07"));
  assert.deepEqual(rows[6].times, {
    Fajr: live.times.Fajr, Sunrise: live.times.Sunrise, Dhuhr: live.times.Dhuhr, Asr: live.times.Asr,
    Maghrib: live.times.Maghrib, Isha: live.times.Isha, Midnight: live.midnight,
  });
  assert.deepEqual(rows[0].hijri, { year: 1448, month: 6, day: 21 });
  assert.equal(engine.buildTimetable(riyadh, 2028, 2).length, 29);
  assert.equal(engine.buildTimetable(riyadh, 2026, 2).length, 28);
  assert.throws(() => engine.buildTimetable(riyadh, 2026, 13), RangeError);
  assert.throws(() => engine.buildTimetable(riyadh, 2026.5, 1), RangeError);
});

for (const place of [
  { latitude: -13.833, longitude: -171.75, timezone: "Pacific/Apia" },
  { latitude: 1.87, longitude: -157.4, timezone: "Pacific/Kiritimati" },
  { latitude: 34.0522, longitude: -118.2437, timezone: "America/Los_Angeles" },
  { latitude: -36.8485, longitude: 174.7633, timezone: "Pacific/Auckland" },
  { latitude: 21.3069, longitude: -157.8583, timezone: "Pacific/Honolulu" },
]) {
  test("Rows use local dates in the configured zone, not the machine's: " + place.timezone, () => {
    for (const month of [3, 4, 10, 11]) {
      const rows = engine.buildTimetable(place, 2026, month);
      assert.equal(rows[0].date, `2026-${String(month).padStart(2, "0")}-01`);
      for (const row of rows) {
        for (const name of EVENTS) assert.equal(localDate(row.times[name], place.timezone), row.date, row.date + " " + name);
        assert.ok(row.times.Midnight > row.times.Isha || row.times.Midnight > row.times.Maghrib);
      }
    }
  });
}

test("Timetables cross DST changes with steady local times and apply adjustments", () => {
  const rows = engine.buildTimetable(london, 2026, 3);
  const dhuhr = rows.map(row => clock(row.times.Dhuhr, london.timezone));
  assert.match(dhuhr[27], /^12:/);
  assert.match(dhuhr[28], /^13:/);
  const adjusted = engine.buildTimetable({ ...london, adjustments: { Fajr: 5, Isha: -2, Midnight: -3 } }, 2026, 3);
  assert.equal(adjusted[10].times.Fajr - rows[10].times.Fajr, 5 * MINUTE);
  assert.equal(adjusted[10].times.Isha - rows[10].times.Isha, -2 * MINUTE);
  const midnightOnly = engine.buildTimetable({ ...london, adjustments: { Midnight: -3 } }, 2026, 3);
  assert.equal(midnightOnly[10].times.Midnight - rows[10].times.Midnight, -3 * MINUTE);
  const corrected = engine.buildTimetable({ ...riyadh, hijriCorrection: 1 }, 2026, 12);
  assert.deepEqual(corrected[0].hijri, { year: 1448, month: 6, day: 22 });
});

test("Unavailable polar times become nulls instead of failing", () => {
  const rows = engine.buildTimetable({ latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo", polarFallback: "unavailable" }, 2026, 6);
  assert.equal(rows.length, 30);
  assert.ok(rows.every(row => row.times.Sunrise === null && row.times.Midnight === null && typeof row.times.Dhuhr === "number"));
  const csv = engine.timetableToCSV(rows, { timezone: "Europe/Oslo" });
  assert.match(csv.split("\r\n")[1], /^2026-06-01,Monday,[^,]*,[^,]*,[^,]*,,/);
});

test("CSV has a header, quoted Hijri dates, local HH:MM times, and CRLF records", () => {
  const rows = engine.buildTimetable(riyadh, 2026, 12);
  const text = engine.timetableToCSV(rows, riyadh);
  assert.ok(!/[^\r]\n/.test(text), "only CRLF line breaks");
  const table = parseCSV(text);
  assert.deepEqual(table[0], ["Date", "Weekday", "Hijri date", ...EVENTS, "Midnight"]);
  assert.equal(table.length, 32);
  assert.ok(table.every(line => line.length === 10));
  const first = table[1];
  assert.equal(first[0], "2026-12-01");
  assert.equal(first[1], "Tuesday");
  assert.match(first[2], /Jumada/);
  assert.match(first[2], /1448/);
  assert.match(first[2], /\b21\b/);
  assert.equal(first[3], clock(rows[0].times.Fajr, riyadh.timezone));
  assert.ok(table.slice(1).every(line => line.slice(3).every(value => /^\d\d:\d\d$/.test(value))));
  assert.notEqual(parseCSV(engine.timetableToCSV(rows, { ...riyadh, hijriCorrection: -1 }))[1][2], first[2]);
  // Times follow the configured zone even when the rows are reused with another zone label.
  assert.equal(parseCSV(engine.timetableToCSV(rows, { ...riyadh, timezone: "UTC" }))[1][3],
    new Date(rows[0].times.Fajr).toISOString().slice(11, 16));
});

test("Arabic CSV localises headers, weekday and month names, keeps Latin digits, and can add a BOM", () => {
  const rows = engine.buildTimetable(riyadh, 2026, 12);
  const text = engine.timetableToCSV(rows, riyadh, { language: "ar", bom: true });
  assert.equal(text[0], "\uFEFF");
  const table = parseCSV(text.slice(1));
  assert.equal(table[0][3], "الفجر");
  assert.equal(table[0][9], "منتصف الليل");
  assert.equal(table[1][1], "الثلاثاء");
  assert.match(table[1][2], /جمادى/);
  assert.match(table[1][2], /1448/);
  assert.match(table[1][3], /^\d\d:\d\d$/);
});

test("ICS output is RFC 5545 shaped: CRLF, folded at 75 octets, UTC times, alarms", () => {
  const rows = engine.buildTimetable(riyadh, 2026, 12);
  const ics = engine.timetableToICS(rows, riyadh, { alarmMinutes: 10, durationMinutes: 20, stamp: time("2026-12-01T00:00:00Z") });
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n|\r[^\n]/.test(ics), "only CRLF line breaks");
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  const lines = unfold(ics);
  assert.deepEqual(lines.slice(0, 3), ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Prayer Wallpaper//Prayer Times//EN"]);
  assert.ok(lines.includes("X-WR-CALNAME:Prayer times · Riyadh\\, Saudi Arabia"));
  assert.ok(lines.includes("LOCATION:Riyadh\\, Saudi Arabia"));
  assert.equal(lines.filter(line => line === "BEGIN:VEVENT").length, 31 * 5);
  assert.equal(lines.filter(line => line === "END:VEVENT").length, 31 * 5);
  assert.equal(lines.filter(line => line === "BEGIN:VALARM").length, 31 * 5);
  assert.ok(lines.includes("TRIGGER:-PT10M"));
  assert.ok(lines.filter(line => line.startsWith("DTSTAMP:")).every(line => line === "DTSTAMP:20261201T000000Z"));
  const starts = lines.filter(line => line.startsWith("DTSTART:")).map(line => line.slice(8));
  const ends = lines.filter(line => line.startsWith("DTEND:")).map(line => line.slice(6));
  const parse = stamp => Date.parse(stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"));
  assert.ok(starts.every(stamp => /^\d{8}T\d{6}Z$/.test(stamp)));
  assert.equal(parse(starts[0]), rows[0].times.Fajr);
  assert.ok(starts.every((stamp, i) => parse(ends[i]) - parse(stamp) === 20 * MINUTE));
  const uids = lines.filter(line => line.startsWith("UID:"));
  assert.equal(new Set(uids).size, uids.length);
  assert.match(uids[0], /^UID:20261201-fajr-[a-z0-9]+@miqat$/);
  // Friday Dhuhr is labelled Jumu'ah.
  assert.ok(lines.includes("SUMMARY:Jumu’ah"));
  // Each property line has a name and a colon; every component is balanced.
  assert.ok(lines.every(line => /^[A-Z-]+[:;]/.test(line)));
});

test("ICS UIDs are stable per date, prayer and location and options filter events", () => {
  const rows = engine.buildTimetable(riyadh, 2026, 12).slice(0, 2);
  const uids = ics => unfold(ics).filter(line => line.startsWith("UID:"));
  const first = engine.timetableToICS(rows, riyadh, { stamp: 1 });
  const second = engine.timetableToICS(rows, { ...riyadh, method: "umm-al-qura" }, { stamp: 2 });
  assert.deepEqual(uids(first), uids(second));
  assert.notDeepEqual(uids(first), uids(engine.timetableToICS(rows, { ...riyadh, latitude: 21.3891 }, { stamp: 1 })));
  assert.ok(!first.includes("BEGIN:VALARM"));
  const subset = unfold(engine.timetableToICS(rows, riyadh, { prayers: ["Sunrise", "Fajr", "Bogus"], alarmMinutes: null }));
  assert.deepEqual(subset.filter(line => line.startsWith("SUMMARY:")), ["SUMMARY:Fajr", "SUMMARY:Sunrise", "SUMMARY:Fajr", "SUMMARY:Sunrise"]);
  const arabic = unfold(engine.timetableToICS(rows, riyadh, { prayers: ["Maghrib"], language: "ar" }));
  assert.ok(arabic.includes("SUMMARY:المغرب"));
  const polar = engine.buildTimetable({ latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo", polarFallback: "unavailable" }, 2026, 6);
  assert.equal(unfold(engine.timetableToICS(polar, {}, { prayers: ["Sunrise"] })).filter(line => line === "BEGIN:VEVENT").length, 0);
});

test("ICS escapes text and folds long multi-byte lines without splitting characters", () => {
  const place = { ...london, location: "مسجد السلطان أحمد، إسطنبول; Blue Mosque, \\ \"Avlu\"" };
  const rows = engine.buildTimetable(place, 2026, 6).slice(0, 1);
  const ics = engine.timetableToICS(rows, place, { prayers: ["Fajr"] });
  for (const line of ics.split("\r\n")) {
    assert.ok(Buffer.byteLength(line) <= 75);
    assert.ok(!line.includes("\uFFFD"));
  }
  const location = unfold(ics).find(line => line.startsWith("LOCATION:"));
  assert.equal(location, "LOCATION:مسجد السلطان أحمد، إسطنبول\\; Blue Mosque\\, \\\\ \"Avlu\"");
  assert.equal(engine.foldLine("a".repeat(150)), "a".repeat(75) + "\r\n " + "a".repeat(74) + "\r\n " + "a");
  assert.equal(engine.foldLine("é".repeat(40)).split("\r\n")[0], "é".repeat(37));
});
