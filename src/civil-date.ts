export const DAY = 86_400_000;
export const MINUTE = 60_000;

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** UTC midnight used as a calendar-day key, independent of DST day length. */
export function civilDay(time: number, timeZone: string): number {
  let formatter = dateFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone, calendar: "gregory", numberingSystem: "latn",
      year: "numeric", month: "numeric", day: "numeric",
    });
    dateFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(time);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return Date.UTC(value("year"), value("month") - 1, value("day"));
}
