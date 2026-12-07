import { DAY, MINUTE } from "../civil-date";
import { PRAYERS, type ForbiddenKind, type Prayer, type Schedule, type ScheduleDay } from "./index";

export type CycleEntryKind = "prayer" | "sunrise" | "midnight" | "lastThird" | "forbidden" | "nextFajr";
export type CycleState = "past" | "current" | "next" | "future";

export interface DayCycleEntry {
  kind: CycleEntryKind;
  /** Prayer name for prayers, "Sunrise", "Midnight", "LastThird", the forbidden kind, or "Fajr" for nextFajr. */
  name: Prayer | "Sunrise" | "Midnight" | "LastThird" | ForbiddenKind;
  time: number;
  /** Exclusive end for windows: prayers with a known window, lastThird and forbidden entries. */
  end?: number;
  state: CycleState;
}

export interface DayCycle {
  /** Fajr that opens the cycle, or an estimate when Fajr is unavailable. */
  start: number;
  /** Following Fajr that closes the cycle, or an estimate when it is unavailable. */
  end: number;
  /** Local civil-day key (UTC midnight) of the day that opens the cycle, or null for an empty schedule. */
  civilDay: number | null;
  entries: DayCycleEntry[];
}

const NEXT_KINDS: readonly CycleEntryKind[] = ["prayer", "nextFajr", "sunrise", "midnight"];
const ORDER: readonly CycleEntryKind[] = ["prayer", "sunrise", "forbidden", "midnight", "lastThird", "nextFajr"];

/** Fajr, or about solar midnight when twilight or the whole day is unavailable. */
function opening(day: ScheduleDay) {
  return day.times.Fajr ?? Math.round((day.solarNoon - DAY / 2) / MINUTE) * MINUTE;
}

/**
 * Entries from the latest Fajr at or before now to the following Fajr. Before today's Fajr,
 * this is yesterday's cycle. Tomorrow's prayers other than the closing Fajr are never listed.
 * Days without Fajr or sunset produce a partial cycle; the function never throws.
 */
export function getDayCycle(
  schedule: Schedule, now: number, options: {
    tahajjud?: boolean;
    prohibited?: boolean;
    /** Let an informational marker become the next event, without changing its visibility. */
    nextSunrise?: boolean;
    nextMidnight?: boolean;
  } = {},
): DayCycle {
  const days = [...(schedule?.days ?? [])].sort((left, right) => left.solarNoon - right.solarNoon);
  if (!days.length || !Number.isFinite(now)) return { start: now, end: now, civilDay: null, entries: [] };
  let index = days.findLastIndex(day => opening(day) <= now);
  if (index === -1) index = 0;
  const day = days[index];
  const following = days[index + 1];
  const showLastThird = options.tahajjud ?? schedule.features?.tahajjud ?? false;
  const showForbidden = options.prohibited ?? schedule.features?.prohibited ?? true;
  const windowEnd = (name: Prayer, time: number) =>
    schedule.windows.find(window => window.name === name && window.start === time)?.end;

  const entries: Omit<DayCycleEntry, "state">[] = [];
  for (const name of PRAYERS) {
    const time = day.times[name];
    if (time === null) continue;
    const end = windowEnd(name, time);
    entries.push(end === undefined ? { kind: "prayer", name, time } : { kind: "prayer", name, time, end });
  }
  if (day.times.Sunrise !== null) entries.push({ kind: "sunrise", name: "Sunrise", time: day.times.Sunrise });
  if (day.midnight !== null) entries.push({ kind: "midnight", name: "Midnight", time: day.midnight });
  if (showLastThird && day.lastThird) {
    entries.push({ kind: "lastThird", name: "LastThird", time: day.lastThird.start, end: day.lastThird.end });
  }
  if (showForbidden) {
    for (const { kind, start, end } of day.forbidden ?? []) entries.push({ kind: "forbidden", name: kind, time: start, end });
  }
  const nextFajr = following?.times.Fajr ?? null;
  if (nextFajr !== null) entries.push({ kind: "nextFajr", name: "Fajr", time: nextFajr });
  entries.sort((left, right) => left.time - right.time || ORDER.indexOf(left.kind) - ORDER.indexOf(right.kind));

  const next = entries.find(entry => entry.time > now && NEXT_KINDS.includes(entry.kind) &&
    !(entry.kind === "sunrise" && options.nextSunrise === false) &&
    !(entry.kind === "midnight" && options.nextMidnight === false));
  return {
    start: opening(day),
    end: following ? opening(following) : Math.round((day.solarNoon + DAY / 2) / MINUTE) * MINUTE,
    civilDay: day.civilDay,
    entries: entries.map(entry => ({ ...entry, state: entry === next ? "next" : stateOf(entry, now) })),
  };
}

function stateOf(entry: Omit<DayCycleEntry, "state">, now: number): CycleState {
  if (entry.time > now) return "future";
  return entry.end !== undefined && now < entry.end ? "current" : "past";
}
