import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { engine } from "./engine.mjs";

const fixtures = JSON.parse(readFileSync(new URL("./timetables.json", import.meta.url), "utf8"));
const columns = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

for (const { place, source, options, rows } of fixtures) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: options.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  for (const { date, local, maximumMinutes, hanafiAsr } of rows) {
    test(place + " published timetable on " + date, t => {
      const dayKey = Date.parse(date);
      const now = dayKey + 43_200_000;
      const day = engine.calculateSchedule(options, now).days.find(day => day.civilDay === dayKey);
      const diffs = columns.map((name, i) => {
        assert.equal(typeof day.times[name], "number", name);
        return minutes(format.format(day.times[name])) - minutes(local[i]);
      });
      t.diagnostic("Calculated minus published minutes: " + columns.map((name, i) => name + " " + diffs[i]).join(", "));
      for (const [i, name] of columns.entries()) {
        assert.ok(Math.abs(diffs[i]) <= maximumMinutes[i], name + " outside comparison envelope. " + source);
      }
      if (hanafiAsr) {
        const hanafi = engine.calculateSchedule({ ...options, school: 1 }, now).days.find(day => day.civilDay === dayKey);
        const difference = minutes(format.format(hanafi.times.Asr)) - minutes(hanafiAsr);
        t.diagnostic("Hanafi Asr difference: " + difference + " minutes");
        assert.ok(Math.abs(difference) <= 3);
      }
    });
  }
}
