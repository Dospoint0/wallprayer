import { DAY, MINUTE } from "../civil-date";
import { normalizeEngineConfig, type EngineConfig } from "../config";
import { formatHijriDate, hijriForCivilDay } from "../hijri";
import { calculateSchedule, type ScheduleDay } from "../prayer-times";

export const TIMETABLE_EVENTS = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha", "Midnight"] as const;
export type TimetableEvent = typeof TIMETABLE_EVENTS[number];

export interface TimetableRow {
  /** Local Gregorian date in the configured time zone. */
  date: string;
  /** 0 = Sunday … 6 = Saturday, for the local date. */
  weekday: number;
  /** Hijri date of the daytime (no sunset rollover), with hijriCalendar and hijriCorrection applied. */
  hijri: { year: number; month: number; day: number } | null;
  /** Epoch milliseconds, or null when unavailable (polar days with polarFallback "unavailable"). */
  times: Record<TimetableEvent, number | null>;
}

const ARABIC_NAMES: Record<TimetableEvent | "Jumuah", string> = {
  Fajr: "الفجر", Sunrise: "الشروق", Dhuhr: "الظهر", Asr: "العصر", Maghrib: "المغرب", Isha: "العشاء",
  Midnight: "منتصف الليل", Jumuah: "الجمعة",
};

function dayKey(date: string) {
  return Date.parse(date + "T00:00:00Z");
}

/** One row per local day of the month (1–12), computed in config.timezone, never the machine's zone. */
export function buildTimetable(config: unknown, year: number, month: number): TimetableRow[] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1 || year > 9999) {
    throw new RangeError("buildTimetable expects an integer year and a month from 1 to 12");
  }
  const options = normalizeEngineConfig(config);
  const first = Date.UTC(year, month - 1, 1);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = new Map<number, ScheduleDay>();
  // Instant whose solar day equals a civil key: calculateSchedule centres on longitude-based solar days.
  const centre = (key: number) => key + DAY / 2 - options.longitude / 360 * DAY;
  const collect = (key: number) => {
    const schedule = calculateSchedule(options, centre(key));
    // The last day of each schedule lacks the following Fajr, so it has no midnight or last third.
    schedule.days.slice(0, -1).forEach(day => {
      if (!days.has(day.civilDay)) days.set(day.civilDay, day);
    });
  };
  const rows: TimetableRow[] = [];
  for (let index = 0; index < length; index++) {
    const key = first + index * DAY;
    if (!days.has(key)) collect(key + 2 * DAY);
    if (!days.has(key)) collect(key);
    const day = days.get(key);
    const hijri = hijriForCivilDay(key, options);
    const times = Object.fromEntries(TIMETABLE_EVENTS.map(name => [
      name, name === "Midnight" ? day?.midnight ?? null : day?.times[name] ?? null,
    ])) as TimetableRow["times"];
    rows.push({
      date: new Date(key).toISOString().slice(0, 10),
      weekday: new Date(key).getUTCDay(),
      hijri: hijri ? { year: hijri.year, month: hijri.month, day: hijri.day } : null,
      times,
    });
  }
  return rows;
}

function csvField(value: string) {
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

function clockFormat(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn",
  });
}

/** RFC 4180 CSV (CRLF, quoted where needed) with local 24-hour HH:MM times in config.timezone.
 * Headers, weekday and Hijri month names follow `language`; digits stay Latin for spreadsheets.
 * Pass `bom: true` to prefix a UTF-8 byte order mark so spreadsheet apps detect Arabic text. */
export function timetableToCSV(
  rows: TimetableRow[], config: unknown, options: { language?: "en" | "ar"; bom?: boolean } = {},
): string {
  const settings = normalizeEngineConfig(config);
  const arabic = options.language === "ar";
  const clock = clockFormat(settings.timezone);
  const weekday = new Intl.DateTimeFormat(arabic ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" });
  const header = arabic
    ? ["التاريخ", "اليوم", "التاريخ الهجري", ...TIMETABLE_EVENTS.map(name => ARABIC_NAMES[name])]
    : ["Date", "Weekday", "Hijri date", ...TIMETABLE_EVENTS];
  const lines = [header, ...rows.map(row => {
    const key = dayKey(row.date);
    const hijri = hijriForCivilDay(key, settings);
    return [
      row.date,
      weekday.format(key),
      hijri ? formatHijriDate(hijri, arabic ? "ar" : "en", false) : "",
      ...TIMETABLE_EVENTS.map(name => {
        const time = row.times[name];
        return time === null || !Number.isFinite(time) ? "" : clock.format(time);
      }),
    ];
  })];
  return (options.bom ? "\uFEFF" : "") + lines.map(line => line.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** Escape a TEXT property value (RFC 5545 §3.3.11). */
function icsText(value: string) {
  return value.replace(/[\\;,]/g, match => "\\" + match).replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Fold content lines longer than 75 octets without splitting UTF-8 sequences (RFC 5545 §3.1). */
export function foldLine(line: string) {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
      limit = 74; // Continuation lines begin with one space.
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function utcStamp(time: number) {
  return new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** FNV-1a, enough to give each location a stable, compact UID component. */
function hash(text: string) {
  let value = 0x811c9dc5;
  for (const byte of encoder.encode(text)) value = Math.imul(value ^ byte, 0x01000193) >>> 0;
  return value.toString(36);
}

export interface IcsOptions {
  /** Events to include. Default: the five obligatory prayers. Sunrise and Midnight are allowed. */
  prayers?: string[];
  /** Minutes before the event for a display alarm; null or undefined omits VALARM. 0–1440. */
  alarmMinutes?: number | null;
  /** Event length in minutes, 1–240. Default 15. */
  durationMinutes?: number;
  /** Summary language. Default "en". */
  language?: "en" | "ar";
  /** DTSTAMP instant; defaults to now. */
  stamp?: number;
}

/** RFC 5545 calendar with one UTC event per selected prayer and day. UIDs are stable per date,
 * prayer and location, so re-importing an updated month replaces rather than duplicates events. */
export function timetableToICS(rows: TimetableRow[], config: unknown, options: IcsOptions = {}): string {
  const settings: EngineConfig = normalizeEngineConfig(config);
  const requested = Array.isArray(options.prayers) ? options.prayers : ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
  const events = TIMETABLE_EVENTS.filter(name => requested.includes(name));
  const alarm = typeof options.alarmMinutes === "number" && Number.isFinite(options.alarmMinutes)
    ? Math.max(0, Math.min(1440, Math.round(options.alarmMinutes))) : null;
  const duration = typeof options.durationMinutes === "number" && Number.isFinite(options.durationMinutes)
    ? Math.max(1, Math.min(240, Math.round(options.durationMinutes))) : 15;
  const arabic = options.language === "ar";
  const stamp = utcStamp(typeof options.stamp === "number" && Number.isFinite(options.stamp) ? options.stamp : Date.now());
  const place = hash(`${settings.latitude.toFixed(4)},${settings.longitude.toFixed(4)}`);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Prayer Wallpaper//Prayer Times//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + icsText(`Prayer times · ${settings.location}`),
    "X-WR-TIMEZONE:" + settings.timezone,
  ];
  for (const row of rows) {
    for (const name of events) {
      const time = row.times[name];
      if (time === null || !Number.isFinite(time)) continue;
      const jumuah = name === "Dhuhr" && row.weekday === 5 && settings.fridayMode;
      const label = arabic ? ARABIC_NAMES[jumuah ? "Jumuah" : name] : jumuah ? "Jumu’ah" : name;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${row.date.replaceAll("-", "")}-${name.toLowerCase()}-${place}@miqat`,
        "DTSTAMP:" + stamp,
        "DTSTART:" + utcStamp(time),
        "DTEND:" + utcStamp(time + duration * MINUTE),
        "SUMMARY:" + icsText(label),
        "DESCRIPTION:" + icsText(`${label} — ${settings.location}. Calculated on-device (${settings.method}).`),
        "LOCATION:" + icsText(settings.location),
        `GEO:${settings.latitude.toFixed(6)};${settings.longitude.toFixed(6)}`,
        "TRANSP:TRANSPARENT",
        "CATEGORIES:" + icsText("Prayer"),
      );
      if (alarm !== null) {
        lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsText(label),
          `TRIGGER:-PT${alarm}M`, "END:VALARM");
      }
      lines.push("END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
