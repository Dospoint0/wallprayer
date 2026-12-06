export interface City {
  id: string;
  label: string;
  arabic: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export const CITIES: readonly City[] = [
  { id: "riyadh", label: "Riyadh, Saudi Arabia", arabic: "الرياض", latitude: 24.7136, longitude: 46.6753, timezone: "Asia/Riyadh" },
  { id: "makkah", label: "Makkah, Saudi Arabia", arabic: "مكة المكرمة", latitude: 21.3891, longitude: 39.8579, timezone: "Asia/Riyadh" },
  { id: "madinah", label: "Madinah, Saudi Arabia", arabic: "المدينة المنورة", latitude: 24.4539, longitude: 39.6142, timezone: "Asia/Riyadh" },
  { id: "cairo", label: "Cairo, Egypt", arabic: "القاهرة", latitude: 30.0444, longitude: 31.2357, timezone: "Africa/Cairo" },
  { id: "istanbul", label: "Istanbul, Türkiye", arabic: "إسطنبول", latitude: 41.0082, longitude: 28.9784, timezone: "Europe/Istanbul" },
  { id: "dubai", label: "Dubai, UAE", arabic: "دبي", latitude: 25.2048, longitude: 55.2708, timezone: "Asia/Dubai" },
  { id: "tehran", label: "Tehran, Iran", arabic: "طهران", latitude: 35.6892, longitude: 51.3890, timezone: "Asia/Tehran" },
  { id: "karachi", label: "Karachi, Pakistan", arabic: "كراتشي", latitude: 24.8607, longitude: 67.0011, timezone: "Asia/Karachi" },
  { id: "dhaka", label: "Dhaka, Bangladesh", arabic: "دكا", latitude: 23.8103, longitude: 90.4125, timezone: "Asia/Dhaka" },
  { id: "jakarta", label: "Jakarta, Indonesia", arabic: "جاكرتا", latitude: -6.2088, longitude: 106.8456, timezone: "Asia/Jakarta" },
  { id: "kuala-lumpur", label: "Kuala Lumpur, Malaysia", arabic: "كوالالمبور", latitude: 3.1390, longitude: 101.6869, timezone: "Asia/Kuala_Lumpur" },
  { id: "singapore", label: "Singapore", arabic: "سنغافورة", latitude: 1.3521, longitude: 103.8198, timezone: "Asia/Singapore" },
  { id: "london", label: "London, United Kingdom", arabic: "لندن", latitude: 51.5074, longitude: -0.1278, timezone: "Europe/London" },
  { id: "paris", label: "Paris, France", arabic: "باريس", latitude: 48.8566, longitude: 2.3522, timezone: "Europe/Paris" },
  { id: "stockholm", label: "Stockholm, Sweden", arabic: "ستوكهولم", latitude: 59.3293, longitude: 18.0686, timezone: "Europe/Stockholm" },
  { id: "new-york", label: "New York, United States", arabic: "نيويورك", latitude: 40.7128, longitude: -74.0060, timezone: "America/New_York" },
  { id: "toronto", label: "Toronto, Canada", arabic: "تورونتو", latitude: 43.6532, longitude: -79.3832, timezone: "America/Toronto" },
  { id: "los-angeles", label: "Los Angeles, United States", arabic: "لوس أنجلوس", latitude: 34.0522, longitude: -118.2437, timezone: "America/Los_Angeles" },
  { id: "cape-town", label: "Cape Town, South Africa", arabic: "كيب تاون", latitude: -33.9249, longitude: 18.4241, timezone: "Africa/Johannesburg" },
  { id: "sydney", label: "Sydney, Australia", arabic: "سيدني", latitude: -33.8688, longitude: 151.2093, timezone: "Australia/Sydney" },
];
