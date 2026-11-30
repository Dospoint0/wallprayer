/* Prayer schedules use absolute timestamps. The selected timezone determines
   calendar dates for AlAdhan and how the renderer labels each instant. */
(() => {
  'use strict';

  const DAY = 86400000;
  const MINUTE = 60000;
  const NAMES = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const METHODS = { 1: 'Karachi', 2: 'ISNA', 3: 'MWL', 4: 'Makkah', 5: 'Egypt' };
  const CACHE = 'salah-wallpaper.aladhan.v1';
  const inFlight = new Map();
  const memory = new Map();

  // Keep the Gregorian calendar day independent of the computer's timezone.
  function civilDay(instant, timezone) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric',
    }).formatToParts(instant);
    const get = type => Number(parts.find(part => part.type === type).value);
    return Date.UTC(get('year'), get('month') - 1, get('day'));
  }

  function visibleSchedule(days, config) {
    return days.flatMap(day => NAMES
      .filter(name => name !== 'Sunrise' || config.sunrise)
      .map(name => {
        const correction = Number(config.adjustments?.[name] ?? 0);
        const time = day[name] + (Number.isFinite(correction) ? correction * MINUTE : 0);
        return { name, time };
      })).sort((a, b) => a.time - b.time);
  }

  function localEvents(config, nowMs = Date.now()) {
    const latitude = Number(config.latitude);
    const longitude = Number(config.longitude);
    const calculator = new PrayTime(METHODS[config.method] || 'MWL')
      .location([latitude, longitude])
      .adjust({
        asr: Number(config.school) === 1 ? 'Hanafi' : 'Standard',
        highLats: 'AngleBased',
        maghrib: '0 min',
      })
      .format('x');

    // Anchor solar days to longitude. For example, Samoa's UTC+13 civil date
    // can be one day ahead of its solar date west of the date line.
    const solarDay = Math.floor((Number(nowMs) + longitude / 360 * DAY) / DAY) * DAY;
    const days = [];
    for (const offset of [-1, 0, 1]) {
      const date = new Date(solarDay + offset * DAY);
      const parts = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
      let times = calculator.location([latitude, longitude]).getTimes(parts);
      if (NAMES.some(name => !Number.isFinite(times[name.toLowerCase()]))) {
        // A solstice inside the polar circle may have no sunrise or sunset.
        // Use a reference latitude in the same hemisphere, keeping solar noon.
        times = calculator.location([Math.sign(latitude) * 48.5, longitude]).getTimes(parts);
      }
      days.push(Object.fromEntries(NAMES.map(name => [name, times[name.toLowerCase()]])));
    }
    return visibleSchedule(days, config);
  }

  function readCache() {
    try {
      const entries = JSON.parse(localStorage.getItem(CACHE));
      return Array.isArray(entries) ? entries : [];
    } catch {
      return [];
    }
  }

  function validDay(day) {
    return day && NAMES.every(name => Number.isFinite(day[name]));
  }

  function remember(key, day) {
    memory.set(key, day);
    if (memory.size > 32) memory.delete(memory.keys().next().value);
    try {
      const entries = readCache().filter(entry => Array.isArray(entry) && entry[0] !== key);
      entries.push([key, day]);
      localStorage.setItem(CACHE, JSON.stringify(entries.slice(-32)));
    } catch { /* Some wallpaper hosts disable persistent browser storage. */ }
  }

  async function fetchDay(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error('Prayer times service unavailable.');
      const { data } = await response.json();
      const day = Object.fromEntries(NAMES.map(name => {
        const value = data?.timings?.[name];
        // Reject timezone-free strings; Date.parse would use the host timezone.
        const hasOffset = typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value);
        return [name, hasOffset ? Date.parse(value) : NaN];
      }));
      if (!validDay(day)) throw new Error('The prayer times service returned an incomplete day.');
      // Some API schedules put a post-midnight Isha or pre-midnight Fajr on
      // the same printed date as Dhuhr. Restore the adjacent solar day.
      for (const name of ['Fajr', 'Sunrise']) {
        if (day[name] > day.Dhuhr) day[name] -= DAY;
      }
      for (const name of ['Maghrib', 'Isha']) {
        if (day[name] < day.Dhuhr) day[name] += DAY;
      }
      remember(url, day);
      return day;
    } finally {
      clearTimeout(timer);
    }
  }

  function getDay(date, config) {
    const label = date.toISOString().slice(0, 10).split('-').reverse().join('-');
    const query = new URLSearchParams({
      latitude: config.latitude,
      longitude: config.longitude,
      method: METHODS[config.method] ? config.method : 3,
      school: Number(config.school) === 1 ? 1 : 0,
      timezonestring: config.timezone,
      latitudeAdjustmentMethod: 3,
      iso8601: true,
    });
    const url = 'https://api.aladhan.com/v1/timings/' + label + '?' + query;
    const saved = memory.get(url) || readCache().find(entry => Array.isArray(entry) && entry[0] === url)?.[1];
    if (validDay(saved)) return Promise.resolve(saved);
    if (!inFlight.has(url)) {
      inFlight.set(url, fetchDay(url).finally(() => inFlight.delete(url)));
    }
    return inFlight.get(url);
  }

  async function onlineEvents(config, nowMs = Date.now()) {
    const today = civilDay(nowMs, config.timezone);
    const days = await Promise.all([-1, 0, 1].map(offset =>
      getDay(new Date(today + offset * DAY), config)));
    return visibleSchedule(days, config);
  }

  globalThis.SalahTimings = { localEvents, onlineEvents };
})();
