export const METHODS = {
  mwl: { vendor: "MWL", fajr: 18, isha: 17 },
  isna: { vendor: "ISNA", fajr: 15, isha: 15 },
  egypt: { vendor: "Egypt", fajr: 19.5, isha: 17.5 },
  karachi: { vendor: "Karachi", fajr: 18, isha: 18 },
  "umm-al-qura": { vendor: "Makkah", fajr: 18.5, isha: null },
  tehran: { vendor: "Tehran", fajr: 17.7, isha: 14, maghrib: 4.5 },
  jafari: { vendor: "Jafari", fajr: 16, isha: 14, maghrib: 4 },
  france: { vendor: "France", fajr: 12, isha: 12 },
  russia: { vendor: "Russia", fajr: 16, isha: 15 },
  malaysia: { vendor: "Malaysia", fajr: 20, isha: 18 },
  singapore: { vendor: "Singapore", fajr: 20, isha: 18 },
} satisfies Record<string, { vendor: string; fajr: number; isha: number | null; maghrib?: number }>;

export type Method = keyof typeof METHODS;

const legacyMethods: Record<string, Method> = {
  "1": "karachi", "2": "isna", "3": "mwl", "4": "umm-al-qura", "5": "egypt",
};

export function normalizeMethod(method: number | string | undefined): Method {
  const value = String(method);
  if (Object.hasOwn(METHODS, value)) return value as Method;
  return Object.hasOwn(legacyMethods, value) ? legacyMethods[value] : "mwl";
}
