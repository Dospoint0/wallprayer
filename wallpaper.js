(() => {
  const fonts = {
    mono: '"Miqat Mono",ui-monospace,"DejaVu Sans Mono",Consolas,monospace',
    sans: '"Miqat Sans",Arial,sans-serif',
    serif: '"Miqat Serif",Georgia,serif',
  };
  const arabicNames = {
    Fajr: "الفجر",
    Sunrise: "الشروق",
    Dhuhr: "الظهر",
    Asr: "العصر",
    Maghrib: "المغرب",
    Isha: "العشاء",
    Midnight: "منتصف الليل",
  };
  const dateFormat = (timezone, options, locale = "en-GB") =>
    new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options });
  const labels = {
    en: {
      in: "in", next: "Next prayer", iqamah: "Iqamah", window: "Prayer window", details: "Daily times",
      noWindow: "Between prayer windows", hijriUnavailable: "Hijri date unavailable", Duha: "Duha", SolarNoon: "Solar noon",
      LastThird: "Last third", Tahajjud: "Tahajjud", Jumuah: "Jumu’ah", Iftar: "Iftar",
      Imsak: "Imsak", Suhoor: "Suhoor", Sunset: "Sunset",
      ramadan: "Ramadan", "last-ten-nights": "Last ten nights", "odd-night": "Odd Ramadan night",
      arafah: "Day of Arafah", "eid-al-fitr": "Eid al-Fitr", "eid-al-adha": "Eid al-Adha",
      ashura: "Ashura", "white-days": "Ayyam al-Bid", "sunnah-fasting": "Sunnah fasting",
      friday: "Friday",
    },
    ar: {
      in: "بعد", next: "الصلاة التالية", iqamah: "الإقامة", window: "وقت الصلاة", details: "مواقيت اليوم",
      noWindow: "بين أوقات الصلاة", hijriUnavailable: "التاريخ الهجري غير متاح", Duha: "الضحى", SolarNoon: "الزوال",
      LastThird: "الثلث الأخير", Tahajjud: "التهجد", Jumuah: "الجمعة", Iftar: "الإفطار",
      Imsak: "الإمساك", Suhoor: "السحور", Sunset: "الغروب",
      ramadan: "رمضان", "last-ten-nights": "العشر الأواخر", "odd-night": "ليلة وترية",
      arafah: "يوم عرفة", "eid-al-fitr": "عيد الفطر", "eid-al-adha": "عيد الأضحى",
      ashura: "عاشوراء", "white-days": "الأيام البيض", "sunnah-fasting": "صيام السنة",
      friday: "الجمعة",
    },
  };
  const localeFor = (language) => (language === "ar" ? "ar" : "en-GB");
  const numeralsFor = (language, setting) => setting === "auto" ? (language === "ar" ? "arab" : "latn") : setting;
  function interpolate(a, b, p) {
    const channel = (value, i) => parseInt(value.slice(i, i + 2), 16);
    return (
      "rgb(" +
      [1, 3, 5].map((i) => Math.round(channel(a, i) * (1 - p) + channel(b, i) * p)).join(",") +
      ")"
    );
  }
  // Each row has a known capacity. Fill from the neck up and the base up.
  const widths = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  const capacity = widths.reduce((total, w) => total + 2 * w - 1, 0);
  function bulb(upper, amount, second) {
    let available = Math.round(amount * capacity);
    const rows = [];
    for (let j = widths.length - 1; j >= 0; j--) {
      const w = upper ? widths[j] : widths[widths.length - 1 - j];
      const inner = 2 * w - 1,
        filled = Math.min(inner, available);
      available -= filled;
      const start = Math.floor((inner - filled) / 2);
      let grains = "";
      for (let x = 0; x < inner; x++) {
        let glyph = " ";
        if (x >= start && x < start + filled)
          glyph = ".:+*"[(j * 7 + x * 3 + Math.floor(x / 3)) % 4];
        else if (!upper && x === w - 1 && (j + second) % 4 === 0 && amount < 1) glyph = ":";
        grains += glyph;
      }
      const margin = " ".repeat(widths[0] - w);
      rows.unshift(
        margin +
          '<span class="glass">' +
          (upper ? "\\" : "/") +
          '</span><span class="sand-grain">' +
          grains +
          '</span><span class="glass">' +
          (upper ? "/" : "\\") +
          "</span>" +
          margin,
      );
    }
    return rows.join("\n");
  }
  function glass(p, sec) {
    const cap = '<span class="frame">+' + "=".repeat(2 * widths[0] - 1) + "+</span>";
    const neck = '<span class="glass">' + " ".repeat(widths[0] - 1) + "|:|</span>";
    return [cap, bulb(true, p, sec), neck, bulb(false, 1 - p, sec), cap].join("\n");
  }
  function makeDotMatrix() {
    const matrix = document.createElement("div");
    matrix.className = "prayer-dots";
    matrix.setAttribute("aria-hidden", "true");
    for (let row = -12; row <= 12; row++) {
      const strength = (1 - Math.abs(row) / 13) ** 1.25;
      const strip = document.createElement("span");
      strip.style.setProperty("--dot-size", 0.5 + strength * 1.1 + "px");
      strip.style.opacity = 0.08 + strength * 0.48;
      matrix.append(strip);
    }
    return matrix;
  }
  function mount(root, initial, onStatus = () => {}, onPin = () => {}) {
    const node = (sel) => root.querySelector(sel);
    root.insertAdjacentHTML(
      "afterbegin",
      `<div class="wall-art" aria-hidden="true"></div>
       <div class="wall-shade"></div>
       <div class="wall-calendar" data-led-widget="calendar"><span class="wall-hijri" data-led="text"></span><span class="wall-observance" data-led="text" hidden></span></div>
       <div class="wall-stage">
         <div class="wall-left">
           <div class="wall-context">
             <div class="wall-primary" data-led-widget="countdown" hidden><span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi></div>
             <div class="wall-secondary" data-led-widget="countdown" hidden><span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi></div>
             <div class="wall-window" data-led-widget="progress"><span data-led="text"></span> <progress max="1" value="0" data-led="progress" hidden></progress></div>
           </div>
           <time class="wall-clock" data-led-widget="clock" dir="ltr" hidden><span data-led="clock"></span><small data-led-widget="clockPeriod" data-led="text"></small></time>
           <div class="hour-unit" data-led-widget="hourglass">
             <pre aria-hidden="true" dir="ltr" data-led="hourglass"></pre>
             <div class="remain" data-led-widget="progress"><b data-led="text"></b> <span data-led="text"></span></div>
             <div class="meter" aria-hidden="true" data-led-widget="progress" data-led="progress"><i></i></div>
           </div>
         </div>
         <div class="prayer-list" data-led-widget="timeline" aria-label="Prayer timeline"></div>
       </div>
       <div class="wall-meta">
         <span data-led-widget="metadata"><i data-icon="pin"></i><bdi class="wall-location" data-led="text"></bdi><i class="date-sep" data-led="divider" aria-hidden="true"></i><span class="wall-date" data-led="text" data-led-widget="calendar"></span></span>
         <details class="wall-details" data-led-widget="metadata"><summary><span data-led="text"></span></summary><dl></dl></details>
       </div>
       <a class="wall-photo-credit" href="https://www.pexels.com/photo/majestic-view-of-ottoman-style-mosque-in-istanbul-41144947/" target="_blank" rel="noopener noreferrer">Photo by elif sa on Pexels</a>
       <div class="wall-error" hidden></div>`,
    );
    fillSalahIcons(root);
    node(".wall-meta svg").dataset.led = "icon";
    const card = MiqatEngine.mountReminderCard(root, node(".wall-clock"), onPin);
    let reminderState = null;
    const led = MiqatEngine.mountLedRenderer(root);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer, inView = true, glassMarkup = "";
    let config, schedule, events = [], listKey = "", detailsKey = "", scheduleDay = null;
    let timeFmt, clockFmt, countdownNumber, percentFmt, dayFmt;
    let status = "";
    const rows = node(".prayer-list"),
      art = node(".wall-art"),
      hour = node(".hour-unit pre"),
      clock = node(".wall-clock"),
      hourUnit = node(".hour-unit"),
      calendar = node(".wall-calendar"),
      details = node(".wall-details"),
      languageNodes = [node(".wall-context"), calendar, details];
    rows.before(makeDotMatrix());

    function setText(element, value) {
      if (element.textContent !== value) element.textContent = value;
    }
    function refresh(now) {
      const day = MiqatEngine.civilDay(now, config.timezone);
      if (day === scheduleDay) return;
      scheduleDay = day;
      schedule = MiqatEngine.calculateSchedule(config, now);
      events = config.sunrise ? schedule.timeline : schedule.timeline.filter(event => event.name !== "Sunrise");
      listKey = "";
    }
    function countdown(time, now) {
      const seconds = Math.max(0, Math.ceil((time - now) / 1000));
      return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => countdownNumber.format(part)).join(":");
    }
    function supportedPrayerName(name, context, isFriday = context.flags.includes("friday")) {
      if (name === "Dhuhr" && config.fridayMode && isFriday) return labels[rows.lang].Jumuah;
      return rows.lang === "ar" ? arabicNames[name] : name;
    }
    function drawContext(context, next, now) {
      const language = rows.lang;
      const copy = labels[language];
      const { day, hijri, flags, nextPrayer, currentWindow, progress, nextIqamah, fastingReminder } = context;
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
        const timer = node(selector);
        timer.hidden = !event;
        if (event) {
          setText(timer.firstElementChild, label);
          setText(timer.lastElementChild, countdown(event.time, now));
        }
      }
      const seasonal = config.ramadanMode ? fastingReminder : null;
      const makePrayerLabel = event => {
        const friday = new Date(MiqatEngine.civilDay(event.time, config.timezone)).getUTCDay() === 5;
        return supportedPrayerName(event.name, context, friday);
      };
      const primary = seasonal ?? (config.layout.template === "minimal" || nextPrayer !== next ? nextPrayer : null);
      writeTimer(".wall-primary", primary, seasonal ? copy[seasonal.name]
        : primary ? copy.next + " · " + makePrayerLabel(primary) : "");
      writeTimer(".wall-secondary", nextIqamah, nextIqamah ? copy.iqamah + " · " + makePrayerLabel(nextIqamah) : "");
      const bar = node(".wall-window progress");
      bar.hidden = progress === null;
      if (progress !== null) {
        bar.value = progress;
        bar.dataset.ledValue = progress;
        bar.setAttribute("aria-label", copy.window + " · " + supportedPrayerName(currentWindow.name, context));
      }
      setText(node(".wall-window span"), currentWindow
        ? copy.window + " · " + supportedPrayerName(currentWindow.name, context)
        : copy.noWindow);

      setText(node(".wall-date"), dayFmt.format(now));
      setText(node(".wall-hijri"), hijri ? MiqatEngine.formatHijriDate(hijri, language,
        numeralsFor(language, config.numerals) === "arab") : copy.hijriUnavailable);
      const observance = node(".wall-observance");
      const priority = ["eid-al-fitr", "eid-al-adha", "arafah", "ashura", "odd-night",
        "last-ten-nights", "ramadan", "white-days", "sunnah-fasting", "friday"];
      const featured = priority.find(flag => flags.includes(flag));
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
      const formatTime = time => time === null ? "–" : timeFmt.format(time);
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
      for (const [label, time] of entries) {
        const term = document.createElement("dt");
        const value = document.createElement("dd");
        term.textContent = label;
        value.textContent = time;
        value.dir = "ltr";
        lines.append(term, value);
      }
      details.hidden = entries.length === 0;
    }
    function drawReminder(now, context) {
      const settings = config.reminders;
      if (card.reading && settings.enabled) {
        card.syncPin(settings.pinnedId);
        return;
      }
      const selection = settings.enabled
        ? MiqatEngine.selectReminder(MiqatEngine.getReminderContext(schedule, now, context), settings, reminderState)
        : { item: null, state: null, pinned: false };
      reminderState = selection.state;
      const language = settings.language === "auto" ? rows.lang : settings.language;
      card.update(selection.item, language, selection.pinned ? settings.pinnedId : null, numeralsFor(language, config.numerals));
    }
    function draw(now) {
      const context = MiqatEngine.getPrayerContext(schedule, now);
      drawReminder(now, context);
      const index = events.findIndex((e) => e.time > now),
        previous = events[index - 1],
        next = events[index];
      const error = node(".wall-error");
      drawContext(context, next, now);
      if (!previous || !next) {
        error.textContent = "Prayer times are unavailable for this location.";
        error.hidden = false;
        node(".wall-stage").hidden = true;
        return;
      }
      error.hidden = true;
      node(".wall-stage").hidden = false;
      // Show one full upcoming rotation, starting at the next event.
      const seen = new Set();
      const upcoming = events.slice(index).filter((event) => {
        if (seen.has(event.name)) return false;
        seen.add(event.name);
        return true;
      });
      const visible = [...events.slice(Math.max(0, index - 2), index), ...upcoming];
      const key = context.day?.civilDay + "|" + next.time + "|" + visible.map((event) => event.name + event.time).join("|");
      if (key !== listKey) {
        const pastGroup = document.createElement("div"),
          futureGroup = document.createElement("div");
        pastGroup.className = "past-group";
        futureGroup.className = "future-group";
        rows.replaceChildren(pastGroup, futureGroup);
        for (const event of visible) {
          const active = event === next,
            row = document.createElement("div");
          row.className =
            "prayer-row " + (active ? "active" : event.time < now ? "past" : "future");
          row.dataset.ledLevel = active ? "1" : event.time < now ? "0.68" : "0.86";
          const name = document.createElement("span");
          name.dataset.led = "text";
          const eventDay = new Date(MiqatEngine.civilDay(event.time, config.timezone)).getUTCDay();
          name.textContent = supportedPrayerName(event.name, context, eventDay === 5);
          if (active) name.className = "prayer-name";
          const time = document.createElement("time");
          time.dataset.led = "text";
          time.dateTime = new Date(event.time).toISOString();
          time.textContent = timeFmt.format(event.time);
          time.title = dayFmt.format(event.time);
          row.append(name, time);
          if (active) {
            const count = document.createElement("span");
            count.className = "countdown";
            count.dataset.ledWidget = "countdown";
            count.innerHTML = '<span data-led="text"></span> <bdi data-led="text" dir="ltr"></bdi>';
            count.firstElementChild.textContent = labels[rows.lang].in;
            row.append(count);
          }
          if (active) rows.insertBefore(row, futureGroup);
          else (event.time <= now ? pastGroup : futureGroup).append(row);
        }
        listKey = key;
      }
      const seconds = Math.max(0, Math.ceil((next.time - now) / 1000));
      const frac = Math.max(0, Math.min(1, (next.time - now) / (next.time - previous.time)));
      setText(node(".countdown bdi"), countdown(next.time, now));
      if (!clock.hidden) {
        const parts = clockFmt.formatToParts(now);
        const period = parts.find((part) => part.type === "dayPeriod")?.value ?? "";
        setText(clock.firstElementChild, parts
          .filter(({ type }) => type === "hour" || type === "minute")
          .map(({ value }) => value)
          .join(":"));
        setText(clock.lastElementChild, period);
        clock.lastElementChild.hidden = !period;
        clock.dateTime = new Date(now).toISOString();
      }
      if (!hourUnit.hidden) {
        const ledHourglass = config.appearance.mode === "dot" && config.appearance.ledWidgets.includes("hourglass");
        const still = motion.matches || config.performance.lowPower || ledHourglass;
        const markup = glass(frac, still ? 0 : seconds);
        if (markup !== glassMarkup) {
          glassMarkup = markup;
          hour.innerHTML = markup;
        }
        setText(node(".remain b"), percentFmt.format(frac));
        node(".meter i").style.width = frac * 100 + "%";
        node(".meter").dataset.ledValue = frac;
        root.style.setProperty("--sand", interpolate(config.emptyColor, config.fullColor, frac));
      }
      const currentPhase = schedule.timeline.reduce((phase, event) =>
        event.time <= now && event.name !== "Midnight" ? event.name : phase, undefined);
      SalahLandscape.mount(art, currentPhase, config.background);
    }
    function update(next) {
      const display = MiqatEngine.normalizeAppearance(next);
      const previous = config;
      const engine = MiqatEngine.normalizeEngineConfig(next);
      const reminders = MiqatEngine.normalizeReminderSettings(next);
      config = { ...next, ...engine, ...display, reminders };
      led?.update(display);
      root.dataset.arabicFont = config.appearance.arabicFont;
      const engineChanged = !previous || Object.keys(engine).some(key =>
        JSON.stringify(previous[key]) !== JSON.stringify(config[key]));
      const viewChanged = !previous || previous.layout.template !== config.layout.template ||
        ["background", "leftLanguage", "rightLanguage", "textColor", "accentColor", "fullColor", "emptyColor",
          "scale", "font", "leftDisplay"].some(key => previous[key] !== config[key]);
      if (!engineChanged && !viewChanged && previous.appearance.mode === config.appearance.mode) {
        const remindersChanged = JSON.stringify(previous.reminders) !== JSON.stringify(reminders);
        if (remindersChanged || previous.performance.lowPower !== config.performance.lowPower) {
          tick();
          syncPlayback(false);
        }
        return;
      }
      root.dataset.layout = config.layout.template;
      if (engineChanged) scheduleDay = null;
      detailsKey = "";
      root.dataset.mode = config.background;
      root.style.setProperty("--ink", config.textColor);
      root.style.setProperty("--accent", config.accentColor);
      root.style.setProperty("--scale", config.scale / 100);
      root.style.setProperty("--wall-font", fonts[config.font] || fonts.mono);
      node(".wall-location").textContent = config.location;
      const leftArabic = config.leftLanguage === "ar";
      const rightArabic = config.rightLanguage === "ar";
      const leftLocale = localeFor(config.leftLanguage);
      const rightLocale = localeFor(config.rightLanguage);
      const timeOptions = {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: config.format === "12" ? "h12" : "h23",
      };
      const leftNumerals = numeralsFor(config.leftLanguage, config.numerals);
      const rightNumerals = numeralsFor(config.rightLanguage, config.numerals);
      timeFmt = dateFormat(config.timezone, { ...timeOptions, numberingSystem: rightNumerals }, rightLocale);
      clockFmt = dateFormat(config.timezone, { ...timeOptions, numberingSystem: leftNumerals }, leftLocale);
      countdownNumber = new Intl.NumberFormat(rightLocale, {
        numberingSystem: rightNumerals, minimumIntegerDigits: 2,
        useGrouping: false,
      });
      percentFmt = new Intl.NumberFormat(leftLocale, { style: "percent", numberingSystem: leftNumerals });
      const minimal = config.layout.template === "minimal";
      clock.hidden = !minimal && config.leftDisplay !== "clock" && config.leftDisplay !== "both";
      hourUnit.hidden = minimal || config.leftDisplay === "clock";
      rows.hidden = minimal;
      root.dataset.leftDisplay = config.leftDisplay || "hourglass";
      clock.lang = leftArabic ? "ar" : "en";
      node(".remain").lang = clock.lang;
      node(".remain").dir = leftArabic ? "rtl" : "ltr";
      node(".remain span").textContent = leftArabic ? "متبقٍّ" : "remaining";
      rows.lang = rightArabic ? "ar" : "en";
      rows.dir = rightArabic ? "rtl" : "ltr";
      rows.setAttribute("aria-label", rightArabic ? "مواقيت الصلاة" : "Prayer timeline");
      for (const element of languageNodes) {
        element.lang = rows.lang;
        element.dir = rows.dir;
      }
      dayFmt = dateFormat(config.timezone, {
        day: "numeric", month: "short", year: "numeric", calendar: "gregory", numberingSystem: rightNumerals,
      }, rightLocale);
      listKey = "";
      tick();
      syncPlayback(false);
    }
    function tick() {
      const now = Date.now();
      refresh(now);
      draw(now);
      led?.invalidate();
    }
    function syncPlayback(catchUp = true) {
      clearInterval(timer);
      const visible = !document.hidden && inView;
      led?.setVisible(visible);
      if (!visible) return;
      if (catchUp) tick();
      timer = setInterval(tick, config.performance.lowPower ? 2000 : 1000);
    }
    function onVisibility() {
      syncPlayback();
    }
    const intersection = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === inView) return;
      inView = entry.isIntersecting;
      syncPlayback();
    }) : null;
    update(initial);
    intersection?.observe(root);
    document.addEventListener("visibilitychange", onVisibility);
    return {
      update,
      stop() {
        clearInterval(timer);
        intersection?.disconnect();
        led?.dispose();
        document.removeEventListener("visibilitychange", onVisibility);
      },
    };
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
