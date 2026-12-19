/* Prayer wallpaper: semantic DOM overlay (clock, day-cycle timeline, context, reminders) over a
 * SalahScene background, with code-drawn ornaments (MiqatOrnaments) and the optional LED renderer.
 * API: SalahWallpaper.mount(root, config, onStatus, onPin) → { update, stop, setClock, render, snapshot }
 */
(() => {
  const fonts = {
    mono: '"Miqat Mono",ui-monospace,"DejaVu Sans Mono",Consolas,monospace',
    sans: '"Miqat Sans",Arial,sans-serif',
    serif: '"Miqat Serif",Georgia,serif',
  };
  const arabicNames = {
    Fajr: "الفجر", Sunrise: "الشروق", Dhuhr: "الظهر", Asr: "العصر", Maghrib: "المغرب", Isha: "العشاء",
    Midnight: "منتصف الليل", Jumuah: "الجمعة",
  };
  const dateFormat = (timezone, options, locale = "en-GB") =>
    new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options });
  const labels = {
    en: {
      in: "in", next: "Next", iqamah: "Iqamah", window: "Prayer window", details: "Daily times",
      noWindow: "Between prayer windows", hijriUnavailable: "Hijri date unavailable", Duha: "Duha", SolarNoon: "Solar noon",
      LastThird: "Last third of the night", Tahajjud: "Tahajjud", Jumuah: "Jumu’ah", Iftar: "Iftar",
      Imsak: "Imsak", Suhoor: "Suhoor", Sunset: "Sunset",
      sunriseMarker: "Sunrise · Fajr ends", midnightMarker: "Midnight · Isha ends", lastThirdMarker: "Last third begins",
      avoid: "Avoid prayer", makruh: "Makruh time · avoid voluntary prayer", ends: "ends in", tomorrow: "tomorrow",
      title: "Today’s prayers", timeline: "Prayer timeline", unavailable: "Prayer times are unavailable for this location.",
      forbidden: { sunrise: "Sunrise", zawal: "Zawal (sun at its zenith)", sunset: "Sun setting" },
      ramadan: "Ramadan", "last-ten-nights": "Last ten nights", "odd-night": "Odd Ramadan night",
      arafah: "Day of Arafah", "eid-al-fitr": "Eid al-Fitr", "eid-al-adha": "Eid al-Adha",
      ashura: "Ashura", "white-days": "Ayyam al-Bid", "sunnah-fasting": "Sunnah fasting",
      friday: "Friday",
    },
    ar: {
      in: "بعد", next: "التالية", iqamah: "الإقامة", window: "وقت الصلاة", details: "مواقيت اليوم",
      noWindow: "بين أوقات الصلاة", hijriUnavailable: "التاريخ الهجري غير متاح", Duha: "الضحى", SolarNoon: "الزوال",
      LastThird: "الثلث الأخير من الليل", Tahajjud: "التهجد", Jumuah: "الجمعة", Iftar: "الإفطار",
      Imsak: "الإمساك", Suhoor: "السحور", Sunset: "الغروب",
      sunriseMarker: "الشروق · نهاية وقت الفجر", midnightMarker: "منتصف الليل · نهاية وقت العشاء", lastThirdMarker: "بداية الثلث الأخير",
      avoid: "تُكره الصلاة", makruh: "وقت كراهة · تجنّب النوافل", ends: "ينتهي بعد", tomorrow: "غدًا",
      title: "مواقيت الصلاة", timeline: "مواقيت الصلاة", unavailable: "مواقيت الصلاة غير متاحة لهذا الموقع.",
      forbidden: { sunrise: "عند الشروق", zawal: "عند الزوال", sunset: "عند الغروب" },
      ramadan: "رمضان", "last-ten-nights": "العشر الأواخر", "odd-night": "ليلة وترية",
      arafah: "يوم عرفة", "eid-al-fitr": "عيد الفطر", "eid-al-adha": "عيد الأضحى",
      ashura: "عاشوراء", "white-days": "الأيام البيض", "sunnah-fasting": "صيام السنة",
      friday: "الجمعة",
    },
  };
  const localeFor = (language) => (language === "ar" ? "ar" : "en-GB");
  const numeralsFor = (language, setting) => setting === "auto" ? (language === "ar" ? "arab" : "latn") : setting;
  // Ornament colours per aesthetic (gold on dark; deeper gold on parchment).
  const ORNAMENT_INK = { manuscript: "#9a6f2e", default: "#c9a45c" };
  const PRIORITY = ["eid-al-fitr", "eid-al-adha", "arafah", "ashura", "odd-night",
    "last-ten-nights", "ramadan", "white-days", "sunnah-fasting", "friday"];

  /** Fallback day cycle for engines without getDayCycle (older bundles). */
  function fallbackCycle(schedule, now, options) {
    const events = schedule.timeline;
    const index = events.findIndex((event) => event.time > now);
    const next = events.find(event => event.time > now &&
      (event.name !== "Sunrise" || options.nextSunrise) && (event.name !== "Midnight" || options.nextMidnight));
    const start = index < 0 ? Math.max(0, events.length - 2) : Math.max(0, index - 2);
    const entries = events.slice(start, index < 0 ? undefined : index + 5).map((e) => ({
      kind: e.name === "Sunrise" ? "sunrise" : e.name === "Midnight" ? "midnight" : "prayer", name: e.name, time: e.time,
      state: e.time > now ? (e === next ? "next" : "future") : "past",
    }));
    return { start: entries[0]?.time ?? now, end: entries.at(-1)?.time ?? now, civilDay: MiqatEngine.civilDay(now, schedule.timezone), entries };
  }

  function mount(root, initial, onStatus = () => {}, onPin = () => {}, internal = {}) {
    const node = (sel) => root.querySelector(sel);
    const staticMode = internal.static === true;
    root.insertAdjacentHTML(
      "afterbegin",
      `<div class="wall-art" aria-hidden="true"></div>
       <div class="wall-shade" aria-hidden="true"></div>
       <div class="wall-frame" aria-hidden="true"><i class="frame-band frame-top"></i><i class="frame-band frame-bottom"></i><i class="frame-rule"></i><i class="frame-corner tl"></i><i class="frame-corner tr"></i><i class="frame-corner bl"></i><i class="frame-corner br"></i></div>
       <div class="wall-calendar" data-led-widget="calendar"><span class="wall-hijri" data-led="text"></span><span class="wall-observance" data-led="text" hidden></span></div>
       <div class="wall-stage">
         <div class="wall-left">
           <div class="wall-context">
             <div class="wall-window" data-led-widget="progress"><span data-led="text"></span><progress max="1" value="0" data-led="progress" hidden></progress></div>
             <div class="wall-forbidden" hidden><span></span> <bdi dir="ltr"></bdi></div>
           </div>
           <time class="wall-clock" data-led-widget="clock" dir="ltr"><span data-led="clock"></span><small data-led-widget="clockPeriod" data-led="text"></small></time>
           <div class="wall-primary" data-led-widget="countdown" hidden><span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi></div>
           <div class="wall-secondary wall-fasting" data-led-widget="countdown" hidden><span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi></div>
           <div class="wall-secondary wall-iqamah" data-led-widget="countdown" hidden><span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi></div>
         </div>
         <div class="wall-panel">
           <div class="panel-title" aria-hidden="true"><span class="panel-rosette"></span><span class="panel-title-text"></span><span class="panel-rosette"></span></div>
           <div class="prayer-list" data-led-widget="timeline" role="list" aria-label="Prayer timeline"></div>
         </div>
       </div>
       <div class="wall-meta">
         <span data-led-widget="metadata"><i data-icon="pin"></i><bdi class="wall-location" data-led="text"></bdi><i class="date-sep" data-led="divider" aria-hidden="true"></i><span class="wall-date" data-led="text" data-led-widget="calendar"></span></span>
         <details class="wall-details" data-led-widget="metadata"><summary><span data-led="text"></span></summary><dl></dl></details>
       </div>
       <a class="wall-photo-credit" target="_blank" rel="noopener noreferrer" hidden></a>
       <div class="wall-error" role="alert" hidden></div>`,
    );
    if (typeof fillSalahIcons === "function") fillSalahIcons(root);
    const pinIcon = node(".wall-meta svg");
    if (pinIcon) pinIcon.dataset.led = "icon";
    for (const rosette of root.querySelectorAll(".panel-rosette")) rosette.innerHTML = window.MiqatOrnaments?.rosetteSVG(10) ?? "";
    const card = MiqatEngine.mountReminderCard(root, node(".wall-clock"), onPin);
    node(".wall-left").append(node(".wall-reminder"));
    let reminderState = null;
    const led = MiqatEngine.mountLedRenderer(root);
    const credit = node(".wall-photo-credit");
    const scene = window.SalahScene?.mount(node(".wall-art"), {
      onCredit(next) {
        credit.hidden = !next;
        if (!next) return;
        credit.textContent = next.text;
        if (next.href) credit.href = next.href;
        else credit.removeAttribute("href");
      },
    }) ?? null;
    let timer, inView = true, clockFn = null;
    let config, schedule, cycle = null, listKey = "", detailsKey = "", scheduleDay = null;
    let timeFmt, clockFmt, countdownNumber, dayFmt, rowDayFmt;
    let status = "", arch = null, sunData = null;
    const rows = node(".prayer-list"),
      clock = node(".wall-clock"),
      calendar = node(".wall-calendar"),
      details = node(".wall-details"),
      panel = node(".wall-panel"),
      languageNodes = [...root.querySelectorAll(".wall-context, .wall-primary, .wall-secondary, .panel-title"), calendar, details];

    const now = () => {
      if (!clockFn) return Date.now();
      const value = Number(clockFn());
      return Number.isFinite(value) ? value : Date.now();
    };
    function setText(element, value) {
      if (element.textContent !== value) element.textContent = value;
    }
    function refresh(time) {
      const day = MiqatEngine.civilDay(time, config.timezone);
      if (day === scheduleDay && schedule) return;
      scheduleDay = day;
      schedule = MiqatEngine.calculateSchedule(config, time);
      sunData = window.SalahScene?.sunFromSchedule(schedule, config.latitude) ?? null;
      listKey = "";
    }
    function countdown(time, at) {
      const seconds = Math.max(0, Math.ceil((time - at) / 1000));
      return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => countdownNumber.format(part)).join(":");
    }
    function isFriday(time) {
      return new Date(MiqatEngine.civilDay(time, config.timezone)).getUTCDay() === 5;
    }
    function prayerName(name, friday, language = rows.lang) {
      if (name === "Dhuhr" && config.fridayMode && friday) return labels[language].Jumuah;
      return language === "ar" ? arabicNames[name] ?? name : name;
    }
    function altName(name, friday) {
      if (name === "Dhuhr" && config.fridayMode && friday) return arabicNames.Jumuah;
      return arabicNames[name] ?? "";
    }

    function drawContext(context, time) {
      const language = rows.lang;
      const copy = labels[language];
      const { day, hijri, flags, nextPrayer, currentWindow, progress, nextIqamah, fastingReminder, forbidden } = context;
      const { diagnostic } = day ?? {};
      const warning = ["Calculated on this device"];
      if (diagnostic?.referenceLatitude !== null && diagnostic?.referenceLatitude !== undefined)
        warning.push(`polar estimate at ${Math.abs(diagnostic.referenceLatitude)}° latitude`);
      if (diagnostic?.adjustedTwilight.length)
        warning.push(`twilight rule applied to ${diagnostic.adjustedTwilight.join(", ")}`);
      if (diagnostic?.unavailable.length) warning.push(`unavailable: ${diagnostic.unavailable.join(", ")}`);
      if (diagnostic?.unordered) warning.push("some starts coincide or are out of order");
      if (!hijri) warning.push("selected Hijri calendar unavailable in this browser");
      const message = warning.join(" · ");
      if (message !== status) {
        status = message;
        onStatus(status);
      }

      function writeTimer(selector, event, label) {
        const element = node(selector);
        element.hidden = !event;
        if (event) {
          setText(element.firstElementChild, label);
          setText(element.lastElementChild, countdown(event.time, time));
        }
      }
      const seasonal = config.ramadanMode ? fastingReminder : null;
      const primary = cycle.entries.find(entry => entry.state === "next") ?? nextPrayer;
      writeTimer(".wall-primary", primary, primary ? copy.next + " · " + prayerName(primary.name, isFriday(primary.time)) : "");
      writeTimer(".wall-fasting", seasonal, seasonal ? copy[seasonal.name] : "");
      writeTimer(".wall-iqamah", nextIqamah, nextIqamah ? copy.iqamah + " · " + prayerName(nextIqamah.name, isFriday(nextIqamah.time)) : "");
      const makruh = node(".wall-forbidden");
      const showForbidden = !!forbidden && config.prohibited !== false;
      makruh.hidden = !showForbidden;
      if (showForbidden) {
        setText(makruh.firstElementChild, "⊘ " + copy.makruh + " · " + copy.ends);
        setText(makruh.lastElementChild, countdown(forbidden.end, time));
        makruh.title = copy.forbidden[forbidden.kind] ?? "";
      }
      root.toggleAttribute("data-makruh", showForbidden);
      const bar = node(".wall-window progress");
      bar.hidden = progress === null;
      if (progress !== null) {
        bar.value = progress;
        bar.dataset.ledValue = progress;
        bar.setAttribute("aria-label", copy.window + " · " + prayerName(currentWindow.name, isFriday(currentWindow.start)));
      }
      setText(node(".wall-window span"), currentWindow
        ? prayerName(currentWindow.name, isFriday(currentWindow.start)) + " · " + copy.window
        : copy.noWindow);

      setText(node(".wall-date"), dayFmt.format(time));
      setText(node(".wall-hijri"), hijri ? MiqatEngine.formatHijriDate(hijri, language,
        numeralsFor(language, config.numerals) === "arab") : copy.hijriUnavailable);
      const observance = node(".wall-observance");
      const featured = PRIORITY.find(flag => flags.includes(flag));
      observance.hidden = !featured;
      setText(observance, featured ? copy[featured] : "");
      observance.title = flags.map(flag => copy[flag]).join(" · ");
      if (featured) observance.setAttribute("aria-label", observance.title);

      const key = [day?.civilDay, language, config.format, config.numerals, scheduleDay, status].join("|");
      if (key === detailsKey) return;
      detailsKey = key;
      setText(details.querySelector("summary span"), copy.details);
      const lines = details.querySelector("dl");
      lines.replaceChildren();
      const formatTime = value => value === null || value === undefined ? "–" : timeFmt.format(value);
      const formatRange = interval => interval ? formatTime(interval.start) + " – " + formatTime(interval.end) : "–";
      const entries = day ? [
        [language === "ar" ? arabicNames.Sunrise : "Sunrise", formatTime(day.times.Sunrise)],
        [copy.Duha, formatRange(day.duha)],
        [copy.SolarNoon, formatTime(day.solarNoon)],
        [copy.Sunset, formatTime(day.sunset)],
        [language === "ar" ? arabicNames.Midnight : "Islamic midnight", formatTime(day.midnight)],
        [copy.LastThird, formatRange(day.lastThird)],
      ] : [];
      if (day && config.tahajjud) entries.push([copy.Tahajjud, formatRange(day.tahajjud)]);
      if (day?.fasting) entries.push([copy.Imsak, formatTime(day.fasting.imsak)], [copy.Iftar, formatTime(day.fasting.iftar)]);
      if (config.appearance.aesthetic !== "led") {
        for (const window of day?.forbidden ?? []) entries.push(["⊘ " + copy.forbidden[window.kind], formatRange(window)]);
      }
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = value;
        description.dir = "ltr";
        lines.append(term, description);
      }
      details.hidden = entries.length === 0;
    }

    function drawReminder(time, context) {
      const settings = config.reminders;
      if (card.reading && settings.enabled) {
        card.syncPin(settings.pinnedId);
        return;
      }
      const selection = settings.enabled
        ? MiqatEngine.selectReminder(MiqatEngine.getReminderContext(schedule, time, context), settings, reminderState)
        : { item: null, state: null, pinned: false };
      reminderState = selection.state;
      const language = settings.language === "auto" ? rows.lang : settings.language;
      card.update(selection.item, language, selection.pinned ? settings.pinnedId : null, numeralsFor(language, config.numerals));
    }

    function drawTimeline(time) {
      const language = rows.lang;
      const copy = labels[language];
      const friday = new Date(cycle.civilDay ?? MiqatEngine.civilDay(time, config.timezone)).getUTCDay() === 5;
      const today = MiqatEngine.civilDay(time, config.timezone);
      const aesthetic = config.appearance.aesthetic;
      const entries = cycle.entries.filter(entry => {
        if (aesthetic !== "led" && aesthetic !== "minimal") return true;
        if (entry.kind === "sunrise") return config.sunrise;
        if (entry.kind === "midnight") return config.midnight !== "off";
        return aesthetic !== "led" || entry.kind === "prayer" || entry.kind === "nextFajr";
      });
      const key = [language, today, config.format, config.numerals, config.fridayMode, aesthetic,
        ...entries.map(e => [e.kind, e.name, e.time, e.end, e.state].join(":"))].join("|");
      if (key === listKey) return;
      listKey = key;
      const fragment = document.createDocumentFragment();
      const showAlt = language === "en";
      for (const entry of entries) {
        const row = document.createElement("div");
        row.setAttribute("role", "listitem");
        row.className = `prayer-row kind-${entry.kind} ${entry.state}`;
        const marker = entry.kind === "sunrise" || entry.kind === "midnight" || entry.kind === "lastThird";
        row.dataset.ledLevel = entry.state === "next" || entry.state === "current" ? "1"
          : entry.kind === "forbidden" ? "0.55" : entry.state === "past" ? "0.62" : marker ? "0.74" : "0.86";
        const mark = document.createElement("span");
        mark.className = "row-mark";
        mark.setAttribute("aria-hidden", "true");
        const name = document.createElement("span");
        name.className = "row-name";
        name.dataset.led = "text";
        let alt = null;
        const timeNode = document.createElement("time");
        timeNode.dataset.led = "text";
        timeNode.dateTime = new Date(entry.time).toISOString();
        timeNode.title = rowDayFmt.format(entry.time);
        if (entry.kind === "forbidden") {
          mark.textContent = "⊘";
          name.textContent = copy.avoid;
          row.title = copy.forbidden[entry.name] ?? entry.name;
          const from = document.createElement("bdi"), to = document.createElement("bdi");
          from.textContent = timeFmt.format(entry.time);
          to.textContent = timeFmt.format(entry.end ?? entry.time);
          timeNode.append(from, "–", to);
        } else {
          timeNode.textContent = timeFmt.format(entry.time);
          if (entry.kind === "sunrise") name.textContent = copy.sunriseMarker;
          else if (entry.kind === "midnight") name.textContent = copy.midnightMarker;
          else if (entry.kind === "lastThird") name.textContent = copy.lastThirdMarker;
          else {
            const isFridayDhuhr = entry.name === "Dhuhr" && friday;
            name.textContent = prayerName(entry.name, isFridayDhuhr);
            if (showAlt) {
              alt = document.createElement("span");
              alt.className = "row-alt";
              alt.lang = "ar";
              alt.dir = "rtl";
              alt.setAttribute("aria-hidden", "true");
              alt.textContent = altName(entry.name, isFridayDhuhr);
            }
            if (entry.kind === "nextFajr" && MiqatEngine.civilDay(entry.time, config.timezone) !== today) {
              const tag = document.createElement("small");
              tag.className = "row-tag";
              tag.textContent = copy.tomorrow;
              name.append(" ", tag);
            }
          }
        }
        row.append(mark, name);
        if (alt) row.append(alt);
        row.append(timeNode);
        if (entry.state === "next" || entry.state === "current") row.setAttribute("aria-current", entry.state === "current" ? "time" : "step");
        fragment.append(row);
      }
      rows.replaceChildren(fragment);
    }

    function drawClock(time) {
      const parts = clockFmt.formatToParts(time);
      const period = parts.find((part) => part.type === "dayPeriod")?.value ?? "";
      setText(clock.firstElementChild, parts
        .filter(({ type }) => type === "hour" || type === "minute")
        .map(({ value }) => value)
        .join(":"));
      setText(clock.lastElementChild, period);
      clock.lastElementChild.hidden = !period;
      clock.dateTime = new Date(time).toISOString();
    }

    function draw(time) {
      const context = MiqatEngine.getPrayerContext(schedule, time);
      drawReminder(time, context);
      const ledBoard = config.appearance.aesthetic === "led";
      const cycleOptions = {
        tahajjud: !ledBoard && config.tahajjud,
        prohibited: false, // The wallpaper shows active warnings in drawContext, not as timeline rows.
        nextSunrise: config.sunrise,
        nextMidnight: config.midnight !== "off",
      };
      cycle = typeof MiqatEngine.getDayCycle === "function"
        ? MiqatEngine.getDayCycle(schedule, time, cycleOptions)
        : fallbackCycle(schedule, time, cycleOptions);
      drawContext(context, time);
      drawClock(time);
      const error = node(".wall-error");
      const usable = cycle.entries.some((entry) => entry.kind === "prayer");
      error.hidden = usable;
      node(".wall-stage").hidden = !usable;
      if (!usable) {
        setText(error, labels[rows.lang].unavailable);
        rows.replaceChildren();
        listKey = "";
      } else drawTimeline(time);
      if (scene) {
        scene.update({ now: time, sun: sunData, hijriDay: context.hijri?.day ?? null });
        const state = scene.sky();
        const daylight = state.altitude > 8 ? "day" : state.altitude > -8 ? "twilight" : "night";
        if (root.dataset.daylight !== daylight) root.dataset.daylight = daylight;
        if (root.dataset.phase !== state.phase) root.dataset.phase = state.phase;
      }
    }

    /** Content rectangles (fractions) the scene keeps the sun and moon out of. */
    let avoidKey = "";
    function measureAvoid() {
      if (!scene) return;
      const box = root.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const avoid = [];
      for (const element of root.querySelectorAll(".wall-calendar, .wall-context, .wall-clock, .wall-primary, .wall-secondary, .wall-reminder, .wall-panel")) {
        const r = element.getBoundingClientRect();
        if (!r.width || !r.height || element.closest("[hidden]")) continue;
        avoid.push([(r.left - box.left) / box.width, (r.top - box.top) / box.height, r.width / box.width, r.height / box.height].map((v) => Math.round(v * 1000) / 1000));
      }
      const key = JSON.stringify(avoid);
      if (key === avoidKey) return;
      avoidKey = key;
      scene.update({ avoid });
    }

    function ornamentStyles(aesthetic, ornaments) {
      const O = window.MiqatOrnaments;
      if (!O) return;
      const ink = ORNAMENT_INK[aesthetic] ?? ORNAMENT_INK.default;
      root.style.setProperty("--orn-band", ornaments ? O.bandCSS({ height: 22, color: ink }) : "none");
      root.style.setProperty("--orn-corner", ornaments ? O.cornerCSS({ color: ink, fillOpacity: aesthetic === "manuscript" ? 0.35 : 0.22 }) : "none");
      root.style.setProperty("--orn-pattern", ornaments ? O.patternCSS(aesthetic === "manuscript" ? "girih" : "khatam", { size: aesthetic === "manuscript" ? 90 : 46, color: ink, width: 1 }) : "none");
      const wantsArch = ornaments && (aesthetic === "ottoman" || aesthetic === "manuscript");
      if (wantsArch) arch = O.attachArch(panel, { ratio: 0.9, gap: aesthetic === "manuscript" ? 5 : 7, max: 0.24 });
      else if (arch) {
        arch.dispose();
        arch = null;
      }
    }

    function update(next) {
      const display = MiqatEngine.normalizeAppearance(next);
      const previous = config;
      const engine = MiqatEngine.normalizeEngineConfig(next);
      const reminders = MiqatEngine.normalizeReminderSettings(next);
      config = { ...next, ...engine, ...display, reminders };
      if (staticMode) config.scene = { ...config.scene, motion: "off" };
      led?.update(display);
      const aesthetic = config.appearance.aesthetic ?? "ottoman";
      const ornaments = config.appearance.ornaments !== false;
      root.dataset.arabicFont = config.appearance.arabicFont;
      root.dataset.aesthetic = aesthetic;
      root.dataset.ornaments = String(ornaments);
      root.dataset.mode = config.scene?.background ?? config.background ?? "sky";
      root.dataset.layout = config.layout.template;
      scene?.update({
        ...config.scene, aesthetic, lowPower: config.performance.lowPower, fps: config.performance.fps,
      });
      const engineChanged = !previous || Object.keys(engine).some(key =>
        JSON.stringify(previous[key]) !== JSON.stringify(config[key]));
      if (!previous || previous.appearance.aesthetic !== aesthetic || previous.appearance.ornaments !== ornaments)
        ornamentStyles(aesthetic, ornaments);
      if (engineChanged) scheduleDay = null;
      detailsKey = "";
      listKey = "";
      root.style.setProperty("--ink", config.textColor);
      root.style.setProperty("--accent", config.accentColor);
      root.style.setProperty("--scale", config.scale / 100);
      root.style.setProperty("--wall-font", fonts[config.font] || fonts.serif);
      node(".wall-location").textContent = config.location;
      const leftArabic = config.leftLanguage === "ar";
      const rightArabic = config.rightLanguage === "ar";
      const leftLocale = localeFor(config.leftLanguage);
      const rightLocale = localeFor(config.rightLanguage);
      const timeOptions = { hour: "2-digit", minute: "2-digit", hourCycle: config.format === "12" ? "h12" : "h23" };
      const leftNumerals = numeralsFor(config.leftLanguage, config.numerals);
      const rightNumerals = numeralsFor(config.rightLanguage, config.numerals);
      timeFmt = dateFormat(config.timezone, { ...timeOptions, numberingSystem: rightNumerals }, rightLocale);
      clockFmt = dateFormat(config.timezone, { ...timeOptions, numberingSystem: leftNumerals }, leftLocale);
      countdownNumber = new Intl.NumberFormat(rightLocale, { numberingSystem: rightNumerals, minimumIntegerDigits: 2, useGrouping: false });
      panel.hidden = config.layout.template === "minimal";
      clock.lang = leftArabic ? "ar" : "en";
      rows.lang = rightArabic ? "ar" : "en";
      rows.dir = rightArabic ? "rtl" : "ltr";
      rows.setAttribute("aria-label", labels[rows.lang].timeline);
      setText(node(".panel-title-text"), labels[rows.lang].title);
      for (const element of languageNodes) {
        element.lang = rows.lang;
        element.dir = rows.dir;
      }
      dayFmt = dateFormat(config.timezone, { weekday: "long", day: "numeric", month: "long", year: "numeric", calendar: "gregory", numberingSystem: rightNumerals }, rightLocale);
      rowDayFmt = dateFormat(config.timezone, { weekday: "short", day: "numeric", month: "short", calendar: "gregory", numberingSystem: rightNumerals }, rightLocale);
      tick();
      measureAvoid();
      syncPlayback(false);
    }

    function tick() {
      const time = now();
      refresh(time);
      draw(time);
      led?.invalidate();
    }
    function syncPlayback(catchUp = true) {
      clearInterval(timer);
      if (staticMode) return;
      const visible = !document.hidden && inView;
      led?.setVisible(visible);
      scene?.setVisible(visible);
      if (!visible) return;
      if (catchUp) tick();
      timer = setInterval(tick, config.performance.lowPower ? 2000 : 1000);
    }
    function onVisibility() {
      syncPlayback();
    }
    const intersection = !staticMode && typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === inView) return;
      inView = entry.isIntersecting;
      syncPlayback();
    }) : null;
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => measureAvoid()) : null;
    resize?.observe(root);
    resize?.observe(panel);
    update(initial);
    intersection?.observe(root);
    if (!staticMode) document.addEventListener("visibilitychange", onVisibility);

    const api = {
      update,
      setClock(fn) {
        clockFn = typeof fn === "function" ? fn : null;
        reminderState = null;
        tick();
      },
      render() {
        tick();
        scene?.render();
      },
      snapshot(options = {}) {
        if (!window.MiqatSnapshot) return Promise.reject(new Error("Snapshot support (snapshot.js) is not loaded."));
        return window.MiqatSnapshot.capture({ config, now: now(), mount, source: root }, options);
      },
      stop() {
        clearInterval(timer);
        intersection?.disconnect();
        resize?.disconnect();
        led?.dispose();
        scene?.stop();
        arch?.dispose();
        document.removeEventListener("visibilitychange", onVisibility);
      },
    };
    // Internal hooks for snapshot.js.
    Object.defineProperty(api, "_internals", { value: { scene, led, root, get config() { return config; } } });
    return api;
  }
  function locate(success, failure) {
    if (!navigator.geolocation) {
      failure("Location access is unavailable. Enter your coordinates below.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        success({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          location: "Current location",
        });
      },
      (err) =>
        failure(
          err.code === 1
            ? "Location access was declined. Your saved coordinates are still in use."
            : "Could not find your location. Your saved coordinates are still in use.",
        ),
      { timeout: 15000, maximumAge: 300000 },
    );
  }
  window.SalahWallpaper = { mount, locate };
})();
