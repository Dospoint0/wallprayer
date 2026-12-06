export interface ReminderSettings {
  enabled: boolean;
  intervalMinutes: number;
  language: "auto" | "en" | "ar";
  pinnedId: string | null;
}

/** Read the reminder section from earlier exports and current settings. */
export function normalizeReminderSettings(config: unknown): ReminderSettings {
  const value = config && typeof config === "object" && "reminders" in config ? config.reminders : null;
  const settings = (value && typeof value === "object" ? value : {}) as Partial<ReminderSettings>;
  const interval = settings.intervalMinutes;
  return {
    enabled: settings.enabled !== false,
    intervalMinutes: typeof interval === "number" && Number.isInteger(interval) && interval >= 1 && interval <= 120
      ? interval : 8,
    language: settings.language === "en" || settings.language === "ar" ? settings.language : "auto",
    pinnedId: typeof settings.pinnedId === "string" && /^[a-z0-9-]{1,64}$/.test(settings.pinnedId)
      ? settings.pinnedId : null,
  };
}
