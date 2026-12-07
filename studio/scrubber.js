// Time-travel scrubber: a 24-hour track (local midnight → midnight in the configured time
// zone, DST-aware) with prayer markers, shaded makruh windows and a sky strip. Scrubbing,
// playing or stepping days drives wallpaper.setClock()/render(); "Now" returns to real time.
(() => {
  const studio = window.MiqatStudio;
  const E = window.MiqatEngine;
  const G = window.MiqatGeometry;
  const $ = (id) => document.getElementById(id);
  const range = $("scrub-range"), marks = $("scrub-marks"), skyStrip = $("scrub-sky");
  const play = $("scrub-play"), nowBtn = $("scrub-now"), speed = $("scrub-speed");
  const timeOut = $("scrub-time"), dateOut = $("scrub-date"), live = $("live-label");
  if (!studio || !range) return;
  const wallpaper = studio.wallpaper;
  const MIN = 60000, DAY = 86400000;

  let travelling = false, playing = false;
  let virtual = Date.now();
  let track = { key: null, start: 0, end: 0, day: null, schedule: null };

  // ── Time-zone helpers ───────────────────────────────────────────────────────
  const partFormatters = new Map();
  function offsetAt(time, zone) {
    let fmt = partFormatters.get(zone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
      partFormatters.set(zone, fmt);
    }
    const p = Object.fromEntries(fmt.formatToParts(time).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(time / 1000) * 1000;
  }
  /** Epoch ms for a local wall-clock minute on a civil day key (UTC midnight). */
  function zoned(dayKey, minutes, zone) {
    const guess = dayKey + minutes * MIN;
    const first = guess - offsetAt(guess, zone);
    return guess - offsetAt(first, zone);
  }
  let fmtCache = {};
  function formats() {
    const c = studio.config;
    const key = c.timezone + c.format;
    if (fmtCache.key !== key) {
      fmtCache = {
        key,
        time: new Intl.DateTimeFormat(c.format === "12" ? "en-US" : "en-GB", { timeZone: c.timezone, hour: c.format === "12" ? "numeric" : "2-digit", minute: "2-digit", hour12: c.format === "12" }),
        hour: new Intl.DateTimeFormat("en-GB", { timeZone: c.timezone, hour: "2-digit", hour12: false }),
        date: new Intl.DateTimeFormat("en-GB", { timeZone: c.timezone, weekday: "short", day: "numeric", month: "short" }),
      };
    }
    return fmtCache;
  }

  // ── Track construction ──────────────────────────────────────────────────────
  function forbiddenFor(day, config) {
    if (Array.isArray(day?.forbidden)) return day.forbidden;
    if (config.prohibited === false || !day?.times) return [];
    const t = day.times, out = [];
    if (t.Sunrise != null) out.push({ kind: "sunrise", start: t.Sunrise, end: day.duha?.start ?? t.Sunrise + (config.duhaOffset ?? 15) * MIN });
    if (t.Dhuhr != null) out.push({ kind: "zawal", start: day.solarNoon - (config.zawalMinutes ?? 10) * MIN, end: t.Dhuhr });
    if (t.Maghrib != null) out.push({ kind: "sunset", start: t.Maghrib - (config.sunsetMinutes ?? 15) * MIN, end: t.Maghrib });
    return out;
  }
  function build(force = false) {
    const config = studio.config;
    const key = E.civilDay(virtual, config.timezone);
    if (!force && key === track.key) return;
    const start = zoned(key, 0, config.timezone);
    const end = zoned(key + DAY, 0, config.timezone);
    let schedule = null, day = null;
    try {
      schedule = E.calculateSchedule(config, start + (end - start) / 2);
      day = schedule.days.find((d) => d.civilDay === key) ?? null;
    } catch {}
    track = { key, start, end, day, schedule };
    range.max = String(Math.round((end - start) / MIN) - 1);
    const pct = (t) => ((t - start) / (end - start)) * 100;
    const inside = (t) => t != null && t >= start && t < end;

    // Sample the horizon and upper sky together so blue hour flows into gold
    // at the horizon without jumps. Use real elapsed time on short/long DST days.
    const sampleTimes = Array.from({ length: 145 }, (_, i) => start + (end - start) * i / 144);
    for (const time of [day?.times.Fajr, day?.times.Sunrise, day?.solarNoon, day?.sunset, day?.times.Isha])
      if (inside(time)) sampleTimes.push(time);
    const stops = [...new Set(sampleTimes)].sort((a, b) => a - b).map((time) => {
      const { sun, evening } = G.sunState(day, time);
      const sky = G.skyColors(sun, evening, false);
      const horizon = Math.max(0, 1 - Math.abs(sun) / 0.65);
      const daylight = Math.max(0, Math.min(1, (sun + 0.8) / 0.8));
      const base = G.mix(sky.top, sky.mid, daylight * 0.8);
      return `${G.mix(base, sky.low, horizon * 0.86)} ${pct(time).toFixed(3)}%`;
    });
    skyStrip.style.backgroundImage = `linear-gradient(90deg, ${stops.join(",")})`;
    skyStrip.replaceChildren(...forbiddenFor(day, config).filter((w) => w.end > start && w.start < end).map((w) => {
      const el = document.createElement("span");
      el.className = "avoid";
      el.style.left = Math.max(0, pct(w.start)) + "%";
      el.style.width = Math.max(0.4, pct(Math.min(w.end, end)) - Math.max(0, pct(w.start))) + "%";
      el.title = `Avoid prayer ${formats().time.format(w.start)}–${formats().time.format(w.end)}`;
      return el;
    }));

    // Markers: prayers above the strip, sunrise below; hour labels where there is room.
    const nodes = [];
    const lowPositions = [];
    const add = (name, time, cls) => {
      if (!inside(time)) return;
      const el = document.createElement("span");
      el.className = "mk " + cls;
      el.style.left = pct(time) + "%";
      el.dataset.time = String(time);
      const label = document.createElement("span");
      label.textContent = name;
      el.append(label);
      nodes.push(el);
      if (cls.includes("low")) lowPositions.push(pct(time));
    };
    const t = day?.times ?? {};
    const friday = day && new Date(day.civilDay).getUTCDay() === 5 && config.fridayMode;
    add("Fajr", t.Fajr, "prayer");
    add("Sunrise", t.Sunrise, "sun low");
    add(friday ? "Jumu’ah" : "Dhuhr", t.Dhuhr, "prayer");
    add("Asr", t.Asr, "prayer");
    add("Maghrib", t.Maghrib, "prayer sun");
    add("Isha", t.Isha, "prayer");
    for (const h of [0, 6, 12, 18]) {
      const time = zoned(key, h * 60, config.timezone);
      const p = pct(time);
      if (lowPositions.some((q) => Math.abs(q - p) < 7)) continue;
      const el = document.createElement("span");
      el.className = "hour";
      el.style.left = Math.min(98, Math.max(1.5, p)) + "%";
      el.textContent = String(h).padStart(2, "0");
      nodes.push(el);
    }
    marks.replaceChildren(...nodes);
    declutter();
  }

  /** Nudge neighbouring prayer labels apart (e.g. Maghrib/Isha at high latitudes). */
  function declutter() {
    const labels = [...marks.querySelectorAll(".mk.prayer > span")];
    for (const el of labels) el.style.transform = "";
    if (!marks.clientWidth) return;
    const box = marks.getBoundingClientRect(), gap = 6;
    const items = labels.map((el) => {
      const r = el.getBoundingClientRect();
      return { el, left: r.left - box.left, width: r.width, x: r.left - box.left };
    });
    // Sweep right, then pull back from the right edge, then clamp to the left edge.
    for (let i = 1; i < items.length; i++) items[i].x = Math.max(items[i].x, items[i - 1].x + items[i - 1].width + gap);
    for (let i = items.length - 1; i >= 0; i--) {
      const limit = i === items.length - 1 ? box.width : items[i + 1].x - gap;
      items[i].x = Math.min(items[i].x, limit - items[i].width);
    }
    for (const item of items) {
      item.x = Math.max(0, item.x);
      const dx = item.x - item.left;
      if (Math.abs(dx) > 0.5) item.el.style.transform = `translateX(${dx.toFixed(1)}px)`;
    }
  }
  if (window.ResizeObserver) new ResizeObserver(() => declutter()).observe(marks);
  document.fonts?.ready.then(() => declutter());

  // ── Readout ─────────────────────────────────────────────────────────────────
  function readout() {
    const f = formats();
    const config = studio.config;
    let label = "";
    try {
      const schedule = track.schedule ?? E.calculateSchedule(config, virtual);
      const ctx = E.getPrayerContext(schedule, virtual);
      if (ctx.forbidden) label = "⊘ avoid prayer";
      else if (ctx.currentWindow) label = `${ctx.currentWindow.name} time`;
      else if (track.day?.times?.Sunrise && virtual >= track.day.times.Sunrise && virtual < (track.day.times.Dhuhr ?? 0)) label = "after sunrise";
    } catch {}
    timeOut.value = f.time.format(virtual);
    dateOut.textContent = `${f.date.format(virtual)}${label ? " · " + label : ""}${travelling ? "" : " · live"}`;
    range.setAttribute("aria-valuetext", `${f.date.format(virtual)}, ${f.time.format(virtual)}${label ? ", " + label : ""}`);
    for (const el of marks.querySelectorAll(".mk")) el.classList.toggle("next", false);
    const next = [...marks.querySelectorAll(".mk.prayer")].find((el) => Number(el.dataset.time) > virtual);
    next?.classList.add("next");
  }
  function position() {
    build();
    range.value = String(Math.round((virtual - track.start) / MIN));
    readout();
  }

  // ── Clock control ───────────────────────────────────────────────────────────
  let lastRender = 0;
  function pushClock(force) {
    const now = performance.now();
    if (!force && now - lastRender < 33) return;
    lastRender = now;
    wallpaper.render?.();
  }
  function travel() {
    if (!travelling) {
      travelling = true;
      wallpaper.setClock?.(() => virtual);
      live.classList.add("travel");
      live.querySelector("span").textContent = "Time travel";
      nowBtn.setAttribute("aria-pressed", "false");
    }
  }
  function goLive() {
    travelling = false;
    setPlaying(false);
    virtual = Date.now();
    wallpaper.setClock?.(null);
    wallpaper.render?.();
    live.classList.remove("travel");
    live.querySelector("span").textContent = "Live";
    nowBtn.setAttribute("aria-pressed", "true");
    position();
  }
  range.addEventListener("input", () => {
    travel();
    virtual = track.start + range.valueAsNumber * MIN;
    readout();
    pushClock(true);
  });
  range.addEventListener("keydown", (event) => {
    const step = { PageUp: 60, PageDown: -60 }[event.key];
    if (!step) return;
    event.preventDefault();
    travel();
    virtual += step * MIN;
    position();
    pushClock(true);
  });
  for (const [id, delta] of [["scrub-prev", -DAY], ["scrub-next", DAY]])
    $(id).addEventListener("click", () => {
      travel();
      virtual += delta;
      position();
      pushClock(true);
    });
  nowBtn.addEventListener("click", goLive);

  let raf = 0, lastFrame = 0;
  function setPlaying(on) {
    playing = on;
    play.setAttribute("aria-label", on ? "Pause" : "Play the day");
    play.title = on ? "Pause" : "Play";
    play.innerHTML = salahIcon(on ? "pause" : "play");
    cancelAnimationFrame(raf);
    if (on) {
      lastFrame = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  function frame(now) {
    if (!playing) return;
    const dt = Math.min(100, now - lastFrame);
    lastFrame = now;
    virtual += dt * Number(speed.value);
    position();
    pushClock(false);
    raf = requestAnimationFrame(frame);
  }
  play.addEventListener("click", () => {
    if (!playing) travel();
    setPlaying(!playing);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) setPlaying(false);
  });

  // Live mode: keep the thumb on the real time.
  setInterval(() => {
    if (travelling) return;
    virtual = Date.now();
    position();
  }, 15000);
  studio.onChange(() => {
    fmtCache = {};
    build(true);
    position();
    if (travelling) pushClock(true);
  });

  window.MiqatScrubber = { now: () => (travelling ? virtual : Date.now()), goLive, isTravelling: () => travelling };
  setPlaying(false);
  build(true);
  position();
})();
