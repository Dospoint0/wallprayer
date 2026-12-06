import { civilDay, DAY } from "../civil-date";

export type HijriCalendar = "islamic-umalqura" | "islamic-civil";
export interface HijriOptions {
  hijriCalendar?: HijriCalendar;
  hijriCorrection?: number;
  hijriSunset?: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(calendar: HijriCalendar, language: "en" | "ar", arabicDigits: boolean, month: "numeric" | "long") {
  const key = [calendar, language, arabicDigits, month].join("/");
  let cached = formatters.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(language, {
      calendar, numberingSystem: arabicDigits ? "arab" : "latn",
      timeZone: "UTC", year: "numeric", month, day: "numeric",
    });
    if (cached.resolvedOptions().calendar !== calendar) return null;
    formatters.set(key, cached);
  }
  return cached;
}

/** Convert a local Gregorian day key. Advance by calendar days, even on DST changes. */
export function hijriForCivilDay(dayKey: number, options: HijriOptions = {}) {
  const calendar = options.hijriCalendar ?? "islamic-umalqura";
  const correction = options.hijriCorrection ?? 0;
  const correctedDay = dayKey + (Number.isInteger(correction) ? Math.max(-2, Math.min(2, correction)) : 0) * DAY;
  const format = formatter(calendar, "en", false, "numeric");
  if (!format) return null;
  const parts = format.formatToParts(correctedDay);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { calendar, year: value("year"), month: value("month"), day: value("day"), correctedDay };
}

export type HijriDate = NonNullable<ReturnType<typeof hijriForCivilDay>>;

/** Supply the astronomical sunset on the instant's local civil day. */
export function getHijriDate(time: number, timeZone: string, sunset: number | null, options: HijriOptions = {}) {
  const day = civilDay(time, timeZone);
  const rolled = (options.hijriSunset ?? true) && sunset !== null && time >= sunset;
  return hijriForCivilDay(day + (rolled ? DAY : 0), options);
}

export function formatHijriDate(date: HijriDate, language: "en" | "ar", arabicDigits = false) {
  return formatter(date.calendar, language, arabicDigits, "long")?.format(date.correctedDay) ?? "";
}

export type Observance = "ramadan" | "last-ten-nights" | "odd-night" | "arafah" |
  "eid-al-fitr" | "eid-al-adha" | "ashura" | "white-days" | "sunnah-fasting" | "friday";

/** Weekday markers follow the local civil weekday. Odd nights are candidates. */
export function getObservances(date: HijriDate | null, time: number, timeZone: string): Observance[] {
  const weekday = new Date(civilDay(time, timeZone)).getUTCDay();
  const markers: Observance[] = [];
  if (weekday === 5) markers.push("friday");
  if (!date) return markers;
  const { month, day } = date;
  if (month === 9) {
    markers.push("ramadan");
    if (day >= 21) {
      markers.push("last-ten-nights");
      if (day % 2) markers.push("odd-night");
    }
  }
  if (month === 12 && day === 9) markers.push("arafah");
  if (month === 10 && day === 1) markers.push("eid-al-fitr");
  if (month === 12 && day === 10) markers.push("eid-al-adha");
  if (month === 1 && day === 10) markers.push("ashura");

  // 13 Dhu al-Hijjah is a day of Tashriq.
  const fastingExcluded = month === 10 && day === 1 || month === 12 && day >= 10 && day <= 13;
  if (!fastingExcluded && day >= 13 && day <= 15) markers.push("white-days");
  if (!fastingExcluded && month !== 9 && (weekday === 1 || weekday === 4)) markers.push("sunnah-fasting");
  return markers;
}
