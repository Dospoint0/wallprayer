(() => {
  const fonts = {
    mono: 'ui-monospace,"DejaVu Sans Mono",Consolas,monospace',
    sans: '"Miqat Sans",Arial,sans-serif',
    serif: '"Miqat Serif",Georgia,serif',
  };
  const pad = (n) => String(n).padStart(2, "0");
  const dateFormat = (timezone, options) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone, ...options });
  function interpolate(a, b, p) {
    const channel = (value, i) => parseInt(value.slice(i, i + 2), 16);
    return (
      "rgb(" +
      [1, 3, 5].map((i) => Math.round(channel(a, i) * (1 - p) + channel(b, i) * p)).join(",") +
      ")"
    );
  }
  // Each row has a known capacity. Fill from the neck up and the base up.
  const widths = [16, 16, 15, 14, 13, 11, 9, 7, 5, 3, 2, 1];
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
      rows.unshift(
        " ".repeat(16 - w) +
          '<span class="glass">' +
          (upper ? "\\" : "/") +
          '</span><span class="sand-grain">' +
          grains +
          '</span><span class="glass">' +
          (upper ? "/" : "\\") +
          "</span>",
      );
    }
    return rows.join("\n");
  }
  function glass(p, sec) {
    const cap = '<span class="frame">+' + "=".repeat(33) + "+</span>";
    return (
      cap +
      "\n " +
      bulb(true, p, sec).replaceAll("\n", "\n ") +
      "\n " +
      bulb(false, 1 - p, sec).replaceAll("\n", "\n ") +
      "\n" +
      cap
    );
  }
  function mount(root, initial, onSource = () => {}) {
    const node = (sel) => root.querySelector(sel);
    root.insertAdjacentHTML(
      "afterbegin",
      '<div class="wall-art" aria-hidden="true"></div><div class="wall-shade"></div><div class="wall-stage"><div class="hour-unit"><pre aria-hidden="true"></pre><div class="remain"><b></b> <span>remaining</span></div><div class="meter" aria-hidden="true"><i></i></div></div><div class="prayer-list" aria-label="Prayer timeline"></div></div><div class="wall-meta"><span><i data-icon="pin"></i><span class="wall-location"></span><i class="date-sep"></i><span class="wall-date"></span></span><span><i data-icon="mountain"></i><span class="wall-scene"></span></span></div><div class="wall-error" hidden></div>',
    );
    fillSalahIcons(root);
    let config,
      events = [],
      listKey = "",
      queryKey = "",
      lastAttempt = 0,
      source = "Local calculation",
      timeFmt,
      dayFmt,
      dateKeyFmt;
    const rows = node(".prayer-list"),
      art = node(".wall-art"),
      hour = node(".hour-unit pre");
    function setEvents(newEvents, label) {
      events = newEvents;
      listKey = "";
      source = label;
      onSource(label);
    }
    function refresh(now) {
      const key = JSON.stringify([
        dateKeyFmt.format(now),
        config.latitude,
        config.longitude,
        config.timezone,
        config.method,
        config.school,
        config.sunrise,
        config.adjustments,
        config.source,
      ]);
      const changed = key !== queryKey;
      if (changed) {
        queryKey = key;
        lastAttempt = 0;
        setEvents(SalahTimings.localEvents(config, now), "Local calculation");
      }
      if (
        config.source === "aladhan" &&
        (changed || (source !== "AlAdhan" && now - lastAttempt > 15 * 60 * 1000))
      ) {
        lastAttempt = now;
        SalahTimings.onlineEvents({ ...config }, now)
          .then((result) => {
            if (queryKey === key && result.length) {
              setEvents(result, "AlAdhan");
              draw(Date.now());
            }
          })
          .catch(() => {
            if (queryKey === key) {
              onSource("Local calculation · AlAdhan unavailable");
            }
          });
      }
    }
    function draw(now) {
      const index = events.findIndex((e) => e.time > now),
        previous = events[index - 1],
        next = events[index];
      const error = node(".wall-error");
      if (!previous || !next) {
        error.textContent = "Prayer times are unavailable for this location.";
        error.hidden = false;
        node(".wall-stage").hidden = true;
        return;
      }
      error.hidden = true;
      node(".wall-stage").hidden = false;
      const visible = events.slice(index - 2, index + (config.sunrise ? 4 : 3));
      const key = visible.map((e) => e.name + e.time).join("|");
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
          if (active) {
            const label = document.createElement("span");
            label.className = "next-label";
            label.textContent = "Next " + (event.name === "Sunrise" ? "event" : "prayer");
            row.append(label);
          }
          const name = document.createElement("span");
          name.textContent = event.name;
          if (active) name.className = "prayer-name";
          const time = document.createElement("time");
          time.dateTime = new Date(event.time).toISOString();
          time.textContent = timeFmt.format(event.time);
          time.title = dayFmt.format(event.time);
          row.append(name, time);
          if (active) {
            const count = document.createElement("span");
            count.className = "countdown";
            row.append(count);
          }
          if (active) rows.insertBefore(row, futureGroup);
          else (event.time <= now ? pastGroup : futureGroup).append(row);
        }
        listKey = key;
      }
      const seconds = Math.max(0, Math.ceil((next.time - now) / 1000));
      const frac = Math.max(0, Math.min(1, (next.time - now) / (next.time - previous.time)));
      node(".countdown").textContent =
        pad(Math.floor(seconds / 3600)) +
        ":" +
        pad(Math.floor(seconds / 60) % 60) +
        ":" +
        pad(seconds % 60);
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      hour.innerHTML = glass(frac, still ? 0 : seconds);
      node(".remain b").textContent = Math.round(frac * 100) + "%";
      node(".meter i").style.width = frac * 100 + "%";
      root.style.setProperty("--sand", interpolate(config.emptyColor, config.fullColor, frac));
      node(".wall-date").textContent = dayFmt.format(now);
      SalahLandscape.mount(art, next.name, config.background);
    }
    function update(next) {
      config = next;
      root.dataset.mode = config.background;
      root.style.setProperty("--ink", config.textColor);
      root.style.setProperty("--accent", config.accentColor);
      root.style.setProperty("--scale", config.scale / 100);
      root.style.setProperty("--wall-font", fonts[config.font] || fonts.mono);
      node(".wall-location").textContent = config.location;
      node(".wall-scene").textContent =
        config.background === "black" ? "Solid black" : "Adaptive landscape";
      timeFmt = dateFormat(config.timezone, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: config.format === "12" ? "h12" : "h23",
      });
      dayFmt = dateFormat(config.timezone, { day: "numeric", month: "short", year: "numeric" });
      dateKeyFmt = dateFormat(config.timezone, {
        day: "numeric",
        month: "numeric",
        year: "numeric",
      });
      listKey = "";
      tick();
    }
    function tick() {
      const now = Date.now();
      refresh(now);
      draw(now);
    }
    update(initial);
    const timer = setInterval(tick, 1000);
    return { update, stop: () => clearInterval(timer) };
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
