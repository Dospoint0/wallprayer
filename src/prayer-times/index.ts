import { PrayTime } from "../../vendor/praytime.js";
import { civilDay, DAY, MINUTE } from "../civil-date";
import { getHijriDate, getObservances, hijriForCivilDay, type HijriOptions } from "../hijri";
import { METHODS, normalizeMethod } from "./methods";

export const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;
export type Prayer = typeof PRAYERS[number];
export type EventName = Prayer | "Sunrise" | "Midnight";
type SolarEvent = Exclude<EventName, "Midnight"> | "Sunset";
type SolarTimes = Record<SolarEvent, number | null>;
type TimeRange = { start: number; end: number };
export type HighLatitudeRule = "none" | "middle" | "seventh" | "angle";

export interface ScheduleOptions extends HijriOptions {
  latitude: number;
  longitude: number;
  timezone: string;
  method?: number | string;
  school?: number;
  highLatitude?: HighLatitudeRule;
  polarFallback?: "reference" | "unavailable";
  midnight?: "off" | "sunrise" | "fajr";
  adjustments?: Partial<Record<EventName, number>>;
  iqamahOffsets?: Partial<Record<Prayer, number | null>>;
  duhaOffset?: number;
  imsakOffset?: number;
  tahajjud?: boolean;
  /** Include the three time-based prohibited (makruh) windows. Default true. */
  prohibited?: boolean;
  /** Minutes before solar noon (zawal) when voluntary prayer is avoided, 0–30. Default 10. */
  zawalMinutes?: number;
  /** Minutes before the displayed Maghrib start when voluntary prayer is avoided, 0–60. Default 15. */
  sunsetMinutes?: number;
}

export interface PrayerEvent { name: EventName; time: number }
export interface PrayerWindow extends TimeRange { name: Prayer }
export type ForbiddenKind = "sunrise" | "zawal" | "sunset";
/** A time-based prohibited (makruh) window for voluntary prayer: start inclusive, end exclusive. */
export interface ForbiddenWindow extends TimeRange { kind: ForbiddenKind }
export interface ScheduleDay {
  civilDay: number;
  times: SolarTimes;
  sunset: number | null;
  sunsetCivilDay: number | null;
  solarNoon: number;
  duha: TimeRange | null;
  midnight: number | null;
  lastThird: TimeRange | null;
  tahajjud: TimeRange | null;
  fasting: { imsak: number; fajr: number; iftar: number } | null;
  /** Chronological prohibited windows of this day; empty when disabled or unavailable. */
  forbidden: ForbiddenWindow[];
  diagnostic: { referenceLatitude: number | null; adjustedTwilight: SolarEvent[]; unavailable: SolarEvent[]; unordered: boolean };
}

export interface Schedule {
  timezone: string;
  hijriOptions: HijriOptions;
  days: ScheduleDay[];
  prayers: PrayerEvent[];
  timeline: PrayerEvent[];
  windows: PrayerWindow[];
  iqamah: { name: Prayer; time: number }[];
  /** Prohibited windows of all days, sorted by start. */
  forbidden: ForbiddenWindow[];
  /** Display features that consumers such as getDayCycle need without the original options. */
  features: { tahajjud: boolean; prohibited: boolean };
}

const SOLAR_NAMES = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Sunset", "Maghrib", "Isha"] as const;
const MAX_REFERENCE_LATITUDE = 48.5;

function minuteOffset(value: number | null | undefined, fallback: number, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

function rounded(time: number) {
  return Math.round(time / MINUTE) * MINUTE;
}

function range(start: number | null, end: number | null): TimeRange | null {
  return start !== null && end !== null && start < end ? { start, end } : null;
}

function twilightPortion(rule: HighLatitudeRule, angle: number) {
  const portions = { none: 0, middle: 1 / 2, seventh: 1 / 7, angle: angle / 60 };
  return portions[rule];
}

/** Build a multi-day schedule around an instant, keyed by the location's Gregorian date.
 * Input coordinates and IANA zone are validated at the config boundary.
 */
export function calculateSchedule(options: ScheduleOptions, now = Date.now()): Schedule {
  const { latitude, longitude, timezone } = options;
  const method = normalizeMethod(options.method);
  const rule = options.highLatitude ?? "angle";
  const prohibited = options.prohibited !== false;
  const convention = METHODS[method];
  const calculator = new PrayTime(convention.vendor)
    .adjust({
      asr: options.school === 1 ? "Hanafi" : "Standard",
      highLats: "None",
      ...("maghrib" in convention ? {} : { maghrib: "0 min" }),
    })
    .round("none").format("x");

  function solarTimes(dayKey: number, lat: number): SolarTimes {
    const date = new Date(dayKey);
    const times = calculator.location([lat, longitude]).getTimes([
      date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(),
    ]);
    return Object.fromEntries(SOLAR_NAMES.map(name => {
      const value = times[name.toLowerCase()];
      return [name, typeof value === "number" && Number.isFinite(value) ? value : null];
    })) as SolarTimes;
  }

  // Solar day follows longitude. The civil date of solar noon assigns each daily schedule.
  const solarDay = Math.floor((now + longitude / 360 * DAY) / DAY) * DAY;
  const samples = Array.from({ length: 9 }, (_, index) => {
    const key = solarDay + (index - 4) * DAY;
    let times = solarTimes(key, latitude);
    let referenceLatitude = null;
    if (options.polarFallback !== "unavailable" && (times.Sunrise === null || times.Sunset === null)) {
      referenceLatitude = Math.sign(latitude) * MAX_REFERENCE_LATITUDE;
      times = solarTimes(key, referenceLatitude);
    }
    return { times, referenceLatitude };
  });
  const days = samples.slice(1, -1).map((sample, index): ScheduleDay => {
    const { referenceLatitude } = sample;
    const raw = { ...sample.times };
    const solarNoon = raw.Dhuhr!;
    const dayKey = civilDay(solarNoon, timezone);
    const sunset = raw.Sunset;
    const adjustedTwilight: SolarEvent[] = [];

    function limitTwilight(
      name: "Fajr" | "Maghrib" | "Isha", base: number | null, night: TimeRange | null, angle: number, direction: number,
    ) {
      if (rule === "none" || base === null || !night) return;
      const limit = (night.end - night.start) * twilightPortion(rule, angle);
      const value = raw[name];
      if (value === null || (value - base) * direction > limit) {
        raw[name] = base + limit * direction;
        adjustedTwilight.push(name);
      }
    }

    const morningNight = range(samples[index].times.Sunset, raw.Sunrise);
    const eveningNight = range(sunset, samples[index + 2].times.Sunrise);
    limitTwilight("Fajr", raw.Sunrise, morningNight, convention.fajr, -1);
    if ("maghrib" in convention) limitTwilight("Maghrib", sunset, eveningNight, convention.maghrib, 1);
    if (convention.isha !== null) {
      limitTwilight("Isha", sunset, eveningNight, convention.isha, 1);
    } else if (raw.Maghrib !== null && sunset !== null) {
      // Ramadan's first Isha is on the preceding Gregorian evening.
      const eveningDate = hijriForCivilDay(civilDay(sunset, timezone) + DAY, options);
      raw.Isha = raw.Maghrib + (eveningDate?.month === 9 ? 120 : 90) * MINUTE;
    }

    const times = Object.fromEntries(SOLAR_NAMES.map(name => {
      const time = raw[name];
      const offset = name === "Sunset" ? 0 : minuteOffset(options.adjustments?.[name], 0, -60, 60);
      return [name, time === null ? null : rounded(time) + offset * MINUTE];
    })) as SolarTimes;

    const dayDate = hijriForCivilDay(dayKey, options);
    const imsak = times.Fajr === null ? null : times.Fajr - minuteOffset(options.imsakOffset, 10, 0, 60) * MINUTE;
    const duhaStart = raw.Sunrise === null ? null : rounded(raw.Sunrise) + minuteOffset(options.duhaOffset, 15, 0, 60) * MINUTE;
    const ordered = [times.Fajr, times.Sunrise, times.Dhuhr, times.Asr, times.Maghrib, times.Isha];
    const forbidden: ForbiddenWindow[] = [];
    if (prohibited) {
      const windows: [ForbiddenKind, number | null, number | null][] = [
        // Sunrise until Duha begins, from the displayed Sunrise that ends the Fajr window.
        ["sunrise", times.Sunrise, duhaStart],
        ["zawal", rounded(solarNoon) - minuteOffset(options.zawalMinutes, 10, 0, 30) * MINUTE, times.Dhuhr],
        ["sunset", times.Maghrib === null ? null : times.Maghrib - minuteOffset(options.sunsetMinutes, 15, 0, 60) * MINUTE, times.Maghrib],
      ];
      for (const [kind, start, end] of windows) {
        const window = range(start, end);
        if (window) forbidden.push({ kind, ...window });
      }
      forbidden.sort((left, right) => left.start - right.start);
    }
    return {
      civilDay: dayKey, times, sunset, solarNoon,
      sunsetCivilDay: sunset === null ? null : civilDay(sunset, timezone),
      duha: range(duhaStart, solarNoon),
      midnight: null, lastThird: null, tahajjud: null, forbidden,
      fasting: dayDate?.month === 9 && imsak !== null && times.Fajr !== null && times.Maghrib !== null && times.Fajr < times.Maghrib
        ? { imsak, fajr: times.Fajr, iftar: times.Maghrib }
        : null,
      diagnostic: {
        referenceLatitude, adjustedTwilight,
        unavailable: SOLAR_NAMES.filter(name => times[name] === null),
        unordered: ordered.some((time, i) => i > 0 && time !== null && ordered[i - 1] !== null && time <= ordered[i - 1]!),
      },
    };
  });

  const windows: PrayerWindow[] = [];
  const timeline: PrayerEvent[] = [];
  const prayers: PrayerEvent[] = [];
  const iqamah: Schedule["iqamah"] = [];
  days.forEach((day, index) => {
    const nextDay = days[index + 1];
    const times = day.times;
    const night = range(day.sunset, nextDay?.times.Fajr ?? null);
    const midnightEnd = options.midnight === "sunrise" ? nextDay?.times.Sunrise : nextDay?.times.Fajr;
    if (day.sunset !== null && midnightEnd != null && day.sunset < midnightEnd) {
      day.midnight = rounded((day.sunset + midnightEnd) / 2) + minuteOffset(options.adjustments?.Midnight, 0, -60, 60) * MINUTE;
      if (options.midnight && options.midnight !== "off") timeline.push({ name: "Midnight", time: day.midnight });
    }
    if (night) {
      day.lastThird = range(rounded(night.end - (night.end - night.start) / 3), night.end);
      if (options.tahajjud) day.tahajjud = range(times.Isha, night.end);
    }

    if (times.Sunrise !== null) timeline.push({ name: "Sunrise", time: times.Sunrise });
    const ends = [times.Sunrise, times.Asr, times.Maghrib, times.Isha, nextDay?.times.Fajr ?? null];
    PRAYERS.forEach((name, i) => {
      const time = times[name];
      if (time === null) return;
      const event = { name, time };
      prayers.push(event);
      timeline.push(event);
      const window = range(time, ends[i]);
      if (!window) return;
      windows.push({ name, ...window });
      const offset = options.iqamahOffsets?.[name];
      if (offset != null && Number.isFinite(offset) && offset >= 0 && offset <= 180 &&
          time + offset * MINUTE < window.end) iqamah.push({ name, time: time + offset * MINUTE });
    });
  });
  for (const ordered of [prayers, timeline, iqamah]) ordered.sort((left, right) => left.time - right.time);
  const forbidden = days.flatMap(day => day.forbidden).sort((left, right) => left.start - right.start);
  const { hijriCalendar, hijriCorrection, hijriSunset } = options;
  return {
    timezone, hijriOptions: { hijriCalendar, hijriCorrection, hijriSunset }, days, prayers, timeline, windows, iqamah,
    forbidden, features: { tahajjud: options.tahajjud === true, prohibited },
  };
}

/** Find active and upcoming events without rebuilding the schedule. */
export function getPrayerContext(schedule: Schedule, now: number, overrides?: HijriOptions) {
  const dayKey = civilDay(now, schedule.timezone);
  const day = schedule.days.find(candidate => candidate.civilDay === dayKey);
  const sunset = schedule.days.find(candidate => candidate.sunsetCivilDay === dayKey)?.sunset ?? null;
  const hijri = getHijriDate(now, schedule.timezone, sunset, overrides ? { ...schedule.hijriOptions, ...overrides } : schedule.hijriOptions);
  const flags = getObservances(hijri, now, schedule.timezone);
  const window = schedule.windows.filter(({ start, end }) => start <= now && now < end)
    .reduce<PrayerWindow | null>((latest, item) => latest && latest.start > item.start ? latest : item, null);
  const fasting = schedule.days.find((candidate, index) => {
    if (!candidate.fasting || candidate.fasting.iftar <= now) return false;
    const previousSunset = schedule.days[index - 1]?.sunset;
    return now >= candidate.fasting.fajr || previousSunset != null && now >= previousSunset;
  })?.fasting;
  const forbidden = schedule.forbidden ?? [];
  return {
    day, hijri, flags,
    /** The prohibited window containing now, or null. */
    forbidden: forbidden.find(({ start, end }) => start <= now && now < end) ?? null,
    /** The next prohibited window starting after now, or null. */
    nextForbidden: forbidden.find(({ start }) => start > now) ?? null,
    nextPrayer: schedule.prayers.find(event => event.time > now),
    currentWindow: window,
    progress: window ? (now - window.start) / (window.end - window.start) : null,
    nextIqamah: schedule.iqamah.find(event => event.time > now),
    fastingReminder: fasting && now >= fasting.fajr
      ? { name: "Iftar", time: fasting.iftar }
      : fasting && fasting.imsak > now && fasting.imsak < fasting.fajr
        ? { name: "Imsak", time: fasting.imsak }
        : fasting && fasting.fajr > now
          ? { name: "Suhoor", time: fasting.fajr }
          : null,
  };
}

/** Great-circle initial bearing clockwise from true north, or null if undefined. */
export function getQiblaBearing(latitude: number, longitude: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const lat = radians(latitude);
  const target = radians(21.4225);
  const delta = radians(39.8262 - longitude);
  const east = Math.sin(delta) * Math.cos(target);
  const north = Math.cos(lat) * Math.sin(target) - Math.sin(lat) * Math.cos(target) * Math.cos(delta);
  return Math.hypot(east, north) < 1e-12 ? null : (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;
}
