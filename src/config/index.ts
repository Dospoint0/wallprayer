import { normalizeMethod, type Method } from "../prayer-times/methods";
import { PRAYERS, type EventName, type Prayer, type ScheduleOptions } from "../prayer-times";

const ADJUSTABLE = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha", "Midnight"] as const;
export type LocationMode = "manual" | "device" | "city";

export interface EngineConfig extends Required<ScheduleOptions> {
  version: 2;
  method: Method;
  location: string;
  locationMode: LocationMode;
  cityId: string;
  format: "12" | "24";
  numerals: "auto" | "latn" | "arab";
  sunrise: boolean;
  fridayMode: boolean;
  ramadanMode: boolean;
  adjustments: Record<EventName, number>;
  iqamahOffsets: Record<Prayer, number | null>;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function choice<const T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.find(item => item === value) ?? fallback;
}

function number(value: unknown, min: number, max: number, fallback: number, integer = true) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value)) ? value : fallback;
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

export function validZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || /^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Normalize engine settings from v1 studio storage, v2 drafts, and portable JS config. */
export function normalizeEngineConfig(value: unknown): EngineConfig {
  const data = record(value);
  const adjustments = record(data.adjustments);
  const iqamahOffsets = record(data.iqamahOffsets);
  return {
    version: 2,
    location: typeof data.location === "string" && data.location.trim() ? data.location.trim().slice(0, 60) : "Riyadh, Saudi Arabia",
    latitude: number(data.latitude, -90, 90, 24.7136, false),
    longitude: number(data.longitude, -180, 180, 46.6753, false),
    timezone: validZone(data.timezone) ? data.timezone : "Asia/Riyadh",
    locationMode: choice(data.locationMode, ["manual", "device", "city"], data.autoLocation === true ? "device" : "manual"),
    cityId: typeof data.cityId === "string" ? data.cityId : "",
    method: normalizeMethod(typeof data.method === "number" || typeof data.method === "string" ? data.method : undefined),
    school: data.school === 1 ? 1 : 0,
    highLatitude: choice(data.highLatitude, ["none", "middle", "seventh", "angle"], "angle"),
    polarFallback: choice(data.polarFallback, ["reference", "unavailable"], "reference"),
    format: choice(data.format, ["12", "24"], "24"),
    numerals: choice(data.numerals, ["auto", "latn", "arab"], "auto"),
    sunrise: flag(data.sunrise, false),
    midnight: choice(data.midnight, ["off", "sunrise", "fajr"], "off"),
    duhaOffset: number(data.duhaOffset, 0, 60, 15),
    imsakOffset: number(data.imsakOffset, 0, 60, 10),
    tahajjud: flag(data.tahajjud, false),
    prohibited: flag(data.prohibited, true),
    zawalMinutes: number(data.zawalMinutes, 0, 30, 10),
    sunsetMinutes: number(data.sunsetMinutes, 0, 60, 15),
    hijriCalendar: choice(data.hijriCalendar, ["islamic-umalqura", "islamic-civil"], "islamic-umalqura"),
    hijriCorrection: number(data.hijriCorrection, -2, 2, 0),
    hijriSunset: flag(data.hijriSunset, true),
    fridayMode: flag(data.fridayMode, true),
    ramadanMode: flag(data.ramadanMode, true),
    adjustments: Object.fromEntries(ADJUSTABLE.map(name => [name, number(adjustments[name], -60, 60, 0)])) as EngineConfig["adjustments"],
    iqamahOffsets: Object.fromEntries(PRAYERS.map(name => {
      const offset = number(iqamahOffsets[name], 0, 180, -1);
      return [name, offset === -1 ? null : offset];
    })) as EngineConfig["iqamahOffsets"],
  };
}
