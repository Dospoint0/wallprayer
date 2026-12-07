// Edit these values, save the file, then reload the wallpaper.
// The studio (index.html) writes a complete version of this file for you; anything left out
// falls back to the defaults of the "Ottoman" look.
window.SALAH_CONFIG = {
  location: "Riyadh, Saudi Arabia",
  latitude: 24.7136,
  longitude: 46.6753,
  timezone: "Asia/Riyadh",
  locationMode: "manual",
  method: "mwl",
  school: 0,
  sunrise: false,
  midnight: "off",
  format: "24",
  // Times to avoid voluntary prayer (sunrise, zawal before Dhuhr, before sunset).
  prohibited: true,
  zawalMinutes: 10,
  sunsetMinutes: 15,
  font: "serif",
  leftLanguage: "en",
  rightLanguage: "en",
  scale: 100,
  textColor: "#fff5e4",
  accentColor: "#bfe3ff",
  layout: { template: "split" },
  appearance: { aesthetic: "ottoman", mode: "vector", preset: "courtyard", ornaments: true },
  // background: sky | pattern | courtyard | adaptive-local | adaptive | solid | custom
  scene: { background: "sky", color: "#0e1a24", image: null, motion: "subtle", pattern: "khatam", patternOpacity: 0.12 },
  adjustments: { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0, Midnight: 0 },
};
