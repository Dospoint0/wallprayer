import { civilDay, DAY, MINUTE } from "../civil-date";
import type { ReminderSettings } from "../config/reminders";
import { getObservances, hijriForCivilDay, type Observance } from "../hijri";
import type { Schedule, getPrayerContext } from "../prayer-times";
import dataset from "./reminders.json";

export const WINDOW_PRIORITY = {
  anytime: 0,
  daytime: 15,
  bedtime: 20,
  duha: 30,
  evening: 30,
  morning: 30,
  asr: 35,
  "post-prayer": 45,
  "pre-fajr": 65,
  night: 55,
  "last-third": 60,
  suhoor: 70,
  iftar: 70,
} as const;
type WindowName = keyof typeof WINDOW_PRIORITY;
export type Language = "en" | "ar";
export type Bilingual = Record<Language, string>;

export interface Reminder {
  id: string;
  title: Bilingual;
  arabic: string;
  translation: Record<string, string> & { en: string };
  transliteration?: string;
  source: Bilingual & { url: string };
  grading: { level: "sahih" | "quran"; by?: Bilingual; reference?: Bilingual };
  triggers: readonly { window: WindowName; weekday?: number; observance?: Observance }[];
  repeatCount: number | null;
  notes: Bilingual;
  related?: Bilingual & { url: string };
}

export const REMINDERS = dataset as readonly Reminder[];

interface ReminderContext {
  now: number;
  windows: readonly WindowName[];
  weekday: number;
  observances: readonly Observance[];
}

interface Selection {
  id: string;
  started: number;
  highestPriority: number;
  lastShown: Readonly<Record<string, number>>;
}

type PrayerContext = ReturnType<typeof getPrayerContext>;

function between(now: number, start: number | null | undefined, end: number | null | undefined) {
  return start != null && end != null && start <= now && now < end;
}

/** Convert the calculated schedule into windows appropriate for reminder display. */
export function getReminderContext(schedule: Schedule, now: number, prayer: PrayerContext): ReminderContext {
  const dayKey = civilDay(now, schedule.timezone);
  const weekday = new Date(dayKey).getUTCDay();
  const windows: WindowName[] = ["anytime"];
  const nextFajr = schedule.prayers.find(({ name, time }) => name === "Fajr" && time > now);
  const preFajr = nextFajr && nextFajr.time - now <= 45 * MINUTE;
  if (preFajr) windows.push("pre-fajr");

  const day = prayer.day;
  if (day) {
    const { Fajr, Sunrise, Asr, Maghrib } = day.times;
    if (between(now, Fajr, day.sunset)) windows.push("daytime");
    if (between(now, Fajr, Sunrise)) windows.push("morning");
    if (day.duha && between(now, day.duha.start, day.duha.end)) windows.push("duha");
    if (between(now, Asr, Maghrib)) windows.push("asr", "evening");
  }

  if (prayer.currentWindow) {
    const { start, end, name } = prayer.currentWindow;
    const configured = schedule.iqamah.find(event => event.name === name && between(event.time, start, end));
    const reminderStart = (configured?.time ?? start) + 5 * MINUTE;
    if (between(now, reminderStart, Math.min(reminderStart + 28 * MINUTE, end))) windows.push("post-prayer");
  }

  let observances = prayer.flags;
  for (const [index, candidate] of schedule.days.entries()) {
    const followingFajr = schedule.days[index + 1]?.times.Fajr;
    if (between(now, candidate.sunset, followingFajr)) {
      windows.push("night");
      if (candidate.sunsetCivilDay != null) {
        const nightHijri = hijriForCivilDay(candidate.sunsetCivilDay + DAY, schedule.hijriOptions);
        observances = getObservances(nightHijri, now, schedule.timezone);
      }
      if (candidate.lastThird && between(now, candidate.lastThird.start, candidate.lastThird.end)) {
        windows.push("last-third");
      }
      if (between(now, candidate.times.Isha, followingFajr)) windows.push("bedtime");
    }
    const fasting = candidate.fasting;
    if (!fasting) continue;
    if (preFajr && fasting.fajr === nextFajr?.time) windows.push("suhoor");
    if (between(now, fasting.iftar, candidate.times.Isha ?? fasting.iftar + 30 * MINUTE)) windows.push("iftar");
  }

  // Before dawn, the fasting-day cues belong to the upcoming morning.
  if (preFajr && nextFajr) {
    const upcoming = schedule.days.find(candidate => candidate.times.Fajr === nextFajr.time);
    if (upcoming) {
      const nextDate = hijriForCivilDay(upcoming.civilDay, schedule.hijriOptions);
      const fastingMarkers = getObservances(nextDate, nextFajr.time, schedule.timezone);
      if (fastingMarkers.includes("arafah") && !observances.includes("arafah")) observances = [...observances, "arafah"];
    }
  }

  return { now, windows, weekday, observances };
}

function priority(reminder: Reminder, context: ReminderContext) {
  let best = -1;
  for (const trigger of reminder.triggers) {
    if (!context.windows.includes(trigger.window)) continue;
    if (trigger.weekday !== undefined && trigger.weekday !== context.weekday) continue;
    if (trigger.observance && !context.observances.includes(trigger.observance)) continue;
    const weight = WINDOW_PRIORITY[trigger.window] + (trigger.weekday !== undefined ? 5 : 0) +
      (trigger.observance ? 15 : 0);
    best = Math.max(best, weight);
  }
  return best;
}

function result(item: Reminder | null, state: Selection | null, pinned: boolean) {
  return { item, state, pinned };
}

/** Deterministic selection. Keep state in the caller so separate preview instances rotate independently. */
export function selectReminder(context: ReminderContext, settings: ReminderSettings, previous: Selection | null) {
  if (!settings.enabled) return result(null, null, false);
  const pinned = settings.pinnedId && REMINDERS.find(item => item.id === settings.pinnedId);
  if (pinned) return result(pinned, previous, true);

  const matches = REMINDERS.flatMap(item => {
    const weight = priority(item, context);
    return weight < 0 ? [] : [{ item, weight }];
  });
  const highestPriority = Math.max(0, ...matches.map(match => match.weight));
  const eligible = matches.filter(match => highestPriority === 0 || match.weight > 0);
  const current = eligible.find(match => match.item.id === previous?.id);
  const priorityOpened = previous !== null && highestPriority > previous.highestPriority &&
    highestPriority > (current?.weight ?? -1);
  const elapsed = previous ? context.now - previous.started : Infinity;
  if (previous && current && !priorityOpened && elapsed >= 0 && elapsed < settings.intervalMinutes * MINUTE) {
    return result(current.item, highestPriority === previous.highestPriority ? previous : { ...previous, highestPriority }, false);
  }

  const pool = priorityOpened ? eligible.filter(match => match.weight === highestPriority) : eligible;
  const alternatives = pool.filter(match => match.item.id !== previous?.id);
  const ordered = (alternatives.length ? alternatives : pool).slice();
  const lastShown = previous?.lastShown ?? {};
  ordered.sort((left, right) =>
    (lastShown[left.item.id] ?? -1) - (lastShown[right.item.id] ?? -1) || right.weight - left.weight);
  const chosen = ordered[0]?.item;
  if (!chosen) return result(null, null, false);
  return result(chosen, {
    id: chosen.id, started: context.now, highestPriority,
    lastShown: { ...lastShown, [chosen.id]: context.now },
  }, false);
}
