(() => {
  const $ = (selector) => document.querySelector(selector);
  const {
    CITIES, PRAYERS, LAYOUTS, LED_FIELDS, LED_PRESETS, LED_WIDGETS,
    normalizeEngineConfig, normalizeAppearance, normalizeReminderSettings, validZone,
  } = MiqatEngine;
  const storage = "miqat.studio.v2";
  const defaults = {
    ...window.SALAH_CONFIG, ...normalizeEngineConfig(window.SALAH_CONFIG), ...normalizeAppearance(window.SALAH_CONFIG),
    reminders: normalizeReminderSettings(window.SALAH_CONFIG),
  };
  let config = structuredClone(defaults);
  const numeric = new Set(["latitude", "longitude", "school", "scale", "duhaOffset", "imsakOffset", "hijriCorrection"]);
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? localStorage.getItem("miqat.studio.v1")) || {};
    for (const [key, choices] of Object.entries({
      background: ["courtyard", "adaptive-local", "adaptive", "black"], font: ["mono", "sans", "serif"],
      leftDisplay: ["hourglass", "clock", "both"], leftLanguage: ["en", "ar"], rightLanguage: ["en", "ar"],
    })) {
      if (choices.includes(saved[key])) config[key] = saved[key];
    }
    for (const key of ["accentColor", "textColor", "emptyColor", "fullColor"])
      if (typeof saved[key] === "string" && /^#[a-f0-9]{6}$/i.test(saved[key])) config[key] = saved[key];
    if (Number.isFinite(saved.scale)) config.scale = Math.min(135, Math.max(75, saved.scale));
    Object.assign(config, normalizeAppearance({ ...window.SALAH_CONFIG, ...saved }), normalizeEngineConfig({
      ...window.SALAH_CONFIG, ...saved,
      locationMode: saved.locationMode ?? (typeof saved.autoLocation === "boolean" ? undefined : defaults.locationMode),
    }));
    config.reminders = normalizeReminderSettings({ ...window.SALAH_CONFIG, ...saved });
  } catch {}
  fillSalahIcons(document);
  const citySearch = $("#city-search");
  for (const city of CITIES) {
    for (const [value, label] of [[city.label, city.arabic], [city.arabic, city.label]]) {
      const option = new Option(label, value);
      $("#city-options").append(option);
    }
  }
  function addOffsets(names, selector, key, min, max, required) {
    for (const name of names) {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = name;
      const input = document.createElement("input");
      input.type = "number";
      input.min = min;
      input.max = max;
      input.step = 1;
      input.required = required;
      input.dataset[key] = name;
      label.append(input);
      $(selector).append(label);
    }
  }
  addOffsets(Object.keys(defaults.adjustments), "#offsets", "offset", -60, 60, true);
  addOffsets(PRAYERS, "#iqamah-offsets", "iqamah", 0, 180, false);
  for (const zone of (
    Intl.supportedValuesOf?.("timeZone") || [
      "Asia/Riyadh",
      "Asia/Karachi",
      "Europe/London",
      "America/New_York",
    ]
  ).concat("UTC")) {
    const opt = document.createElement("option");
    opt.value = zone;
    $("#zones").append(opt);
  }
  const renderMode = $("#render-mode");
  const preset = $("#led-preset");
  const layout = $("#wall-layout");
  const arabicFont = $("#wall-arabic-font");
  const widget = $("#led-widget");
  const resetOverride = $("#led-reset");
  const fps = $("#wall-fps");
  const lowPower = $("#wall-low-power");
  const bezel = $("#led-bezel");
  const scanlines = $("#led-scanlines");
  const ledChecklist = $("#led-elements");
  for (const [name, theme] of Object.entries(LED_PRESETS)) preset.add(new Option(theme.label, name));
  preset.add(new Option("Custom", "custom"));
  for (const [name, label] of Object.entries(LAYOUTS)) layout.add(new Option(label, name));
  const ledElements = Object.entries(LED_WIDGETS).map(([name, caption]) => {
    widget.add(new Option(caption, name));
    const label = document.createElement("label");
    label.className = "check-label";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    label.append(input, caption);
    ledChecklist.append(label);
    return input;
  });
  ledChecklist.onchange = () => {
    config.appearance.ledWidgets = ledElements.filter(input => input.checked).map(input => input.value);
    save();
  };

  const ledFields = Object.entries(LED_FIELDS).map(([key, field]) => {
    const label = document.createElement("label");
    label.className = field.type === "checkbox" ? "check-label" : "field";
    const input = document.createElement(field.type === "select" ? "select" : "input");
    let output;
    if (field.type === "select") {
      for (const option of field.options) input.add(new Option(option, option));
    } else {
      input.type = field.type === "number" ? "range" : field.type;
      if (field.type === "number") {
        label.classList.add("range-field");
        input.min = field.min;
        input.max = field.max;
        input.step = field.step;
        const title = document.createElement("span");
        title.textContent = field.label + " ";
        output = document.createElement("output");
        title.append(output);
        label.append(title);
      }
    }
    if (!output) label.append(field.label);
    if (field.type === "checkbox") label.prepend(input);
    else label.append(input);
    $("#led-fields").append(label);
    const event = input.type === "range" || input.type === "color" ? "input" : "change";
    input.addEventListener(event, () => {
      const value = input.type === "checkbox" ? input.checked : input.type === "range" ? input.valueAsNumber : input.value;
      if (widget.value) {
        config.appearance.widgets[widget.value] ??= {};
        config.appearance.widgets[widget.value][key] = value;
      } else {
        config.appearance.led[key] = value;
        config.appearance.preset = "custom";
      }
      syncLed();
      save();
    });
    return { key, input, label, output };
  });
  function syncLed() {
    renderMode.value = config.appearance.mode;
    ledChecklist.disabled = renderMode.value === "vector";
    for (const input of ledElements) input.checked = config.appearance.ledWidgets.includes(input.value);
    preset.value = config.appearance.preset;
    layout.value = config.layout.template;
    arabicFont.value = config.appearance.arabicFont;
    fps.value = config.performance.fps;
    $("#fps-output").value = config.performance.fps + " fps";
    lowPower.checked = config.performance.lowPower;
    bezel.checked = config.appearance.bezel;
    scanlines.checked = config.appearance.scanlines;
    const override = config.appearance.widgets[widget.value];
    resetOverride.disabled = !override || !Object.keys(override).length;
    for (const { key, input, label, output } of ledFields) {
      const value = override?.[key] ?? config.appearance.led[key];
      label.hidden = !!widget.value && widget.value !== "clock" && ["transition", "face", "flicker"].includes(key);
      if (input.type === "checkbox") input.checked = value;
      else input.value = value;
      if (output) output.value = value;
    }
  }
  widget.onchange = syncLed;
  resetOverride.onclick = () => {
    delete config.appearance.widgets[widget.value];
    syncLed();
    save();
  };
  preset.onchange = () => {
    if (preset.value !== "custom") config.appearance.led = {};
    config.appearance.preset = preset.value;
    Object.assign(config, normalizeAppearance(config));
    syncLed();
    save();
  };
  for (const [input, target, key] of [
    [renderMode, "appearance", "mode"], [layout, "layout", "template"],
    [arabicFont, "appearance", "arabicFont"],
    [bezel, "appearance", "bezel"], [scanlines, "appearance", "scanlines"],
    [fps, "performance", "fps"], [lowPower, "performance", "lowPower"],
  ]) {
    input.addEventListener(input.type === "range" ? "input" : "change", () => {
      config[target][key] = input.type === "checkbox" ? input.checked : input.type === "range" ? input.valueAsNumber : input.value;
      syncLed();
      save();
    });
  }
  const reminderEnabled = $("#show-reminders");
  const reminderInterval = $("#reminder-interval");
  const reminderLanguage = $("#reminder-language");
  const reminderUnpin = $("#reminder-unpin");
  function syncReminders() {
    reminderEnabled.checked = config.reminders.enabled;
    reminderInterval.value = config.reminders.intervalMinutes;
    reminderLanguage.value = config.reminders.language;
    reminderUnpin.hidden = !config.reminders.pinnedId;
  }
  for (const [input, key] of [
    [reminderEnabled, "enabled"], [reminderInterval, "intervalMinutes"], [reminderLanguage, "language"],
  ]) {
    input.addEventListener("change", () => {
      if (!input.reportValidity()) return;
      config.reminders[key] = input.type === "checkbox" ? input.checked
        : input.type === "number" ? input.valueAsNumber : input.value;
      save();
    });
  }
  function pinReminder(id) {
    config.reminders.pinnedId = id;
    syncReminders();
    save();
  }
  reminderUnpin.onclick = () => pinReminder(null);

  const fields = [...document.querySelectorAll("[data-field],[data-offset],[data-iqamah]")];
  function sync() {
    for (const el of fields) {
      const value = el.dataset.offset
        ? config.adjustments[el.dataset.offset]
        : el.dataset.iqamah ? config.iqamahOffsets[el.dataset.iqamah] : config[el.dataset.field];
      el.setCustomValidity("");
      if (el.type === "radio") el.checked = el.value === value;
      else if (el.type === "checkbox") el.checked = value;
      else el.value = value ?? "";
    }
    $("#scale-output").value = config.scale + "%";
    syncLed();
    syncReminders();
    $("#city-field").hidden = config.locationMode !== "city";
    $("#retry-location").hidden = config.locationMode !== "device";
    citySearch.value = CITIES.find(city => city.id === config.cityId)?.label ?? "";
    $("#location-status").textContent = config.locationMode === "city" && !config.cityId
      ? "Choose a city to apply its coordinates and time zone." : "Using saved coordinates.";
  }
  sync();
  const wallpaper = SalahWallpaper.mount(
    $("#preview"),
    config,
    (status) => ($("#source-status").textContent = status),
    pinReminder,
  );
  let locationRequest = 0,
    toastTimer;
  function notify(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 3500);
  }
  function save() {
    wallpaper.update(config);
    try {
      localStorage.setItem(storage, JSON.stringify(config));
    } catch {}
  }
  function detect() {
    const request = ++locationRequest;
    $("#location-status").textContent = "Finding your location…";
    SalahWallpaper.locate(
      (position) => {
        if (request !== locationRequest || config.locationMode !== "device") return;
        Object.assign(config, position);
        sync();
        save();
        $("#location-status").textContent = "Using your device coordinates and time zone.";
      },
      (message) => {
        if (request !== locationRequest) return;
        $("#location-status").textContent = message;
      },
    );
  }
  function chooseCity(allowPartial) {
    const query = citySearch.value.trim().toLowerCase();
    const exact = CITIES.find(city => city.label.toLowerCase() === query || city.arabic === query);
    const matches = query && allowPartial
      ? CITIES.filter(city => city.label.toLowerCase().includes(query) || city.arabic.includes(query)) : [];
    const city = exact ?? (matches.length === 1 ? matches[0] : null);
    if (!city) {
      $("#location-status").textContent = "Choose a city from the list. Using saved coordinates.";
      return;
    }
    locationRequest++;
    const { id, label, latitude, longitude, timezone } = city;
    Object.assign(config, { locationMode: "city", cityId: id, location: label, latitude, longitude, timezone });
    sync();
    save();
    $("#location-status").textContent = "Using bundled city coordinates and time zone.";
  }
  citySearch.addEventListener("change", () => chooseCity(false));
  citySearch.addEventListener("keydown", (event) => {
    if (event.key === "Enter") chooseCity(true);
  });
  $("#retry-location").onclick = detect;
  for (const field of fields) {
    const key = field.dataset.field;
    const live = field.type === "range" || field.type === "color";
    field.addEventListener(live ? "input" : "change", () => {
      field.setCustomValidity("");
      if (key === "timezone" && !validZone(field.value.trim()))
        field.setCustomValidity("Enter an IANA time zone, such as Asia/Riyadh.");
      if (key === "location" && !field.value.trim())
        field.setCustomValidity("Enter a location name.");
      if (!field.reportValidity()) return;
      if (field.dataset.offset) {
        config.adjustments[field.dataset.offset] = Number(field.value);
      } else if (field.dataset.iqamah) {
        config.iqamahOffsets[field.dataset.iqamah] = field.value === "" ? null : Number(field.value);
      } else if (field.type === "checkbox") config[key] = field.checked;
      else config[key] = numeric.has(key) ? Number(field.value) : field.value.trim();

      if (key === "locationMode") {
        locationRequest++;
        if (config.locationMode !== "city") config.cityId = "";
        sync();
        if (config.locationMode === "device") detect();
      } else if (["latitude", "longitude", "timezone", "location"].includes(key)) {
        locationRequest++;
        config.locationMode = "manual";
        config.cityId = "";
        sync();
      }
      $("#scale-output").value = config.scale + "%";
      save();
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
  }
  if (config.locationMode === "device") detect();
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function activate(tab) {
    for (const el of tabs) {
      const selected = el === tab;
      el.setAttribute("aria-selected", selected);
      el.tabIndex = selected ? 0 : -1;
      document.getElementById(el.getAttribute("aria-controls")).hidden = !selected;
    }
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", (evt) => {
      const keys = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      if (!(evt.key in keys)) return;
      evt.preventDefault();
      const other = tabs[keys[evt.key]];
      activate(other);
      other.focus();
    });
  });
  $("#guide-open").onclick = () => $("#guide").showModal();
  $("#guide-close").onclick = () => $("#guide").close();
  $("#guide").addEventListener("click", (e) => {
    if (e.target === $("#guide")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        e.target.close();
    }
  });
  $("#reset").onclick = () => {
    locationRequest++;
    config = structuredClone(defaults);
    sync();
    save();
    if (config.locationMode === "device") detect();
    notify("Default configuration restored.");
  };
  function validEditor() {
    const bad = [...fields, reminderInterval].find((el) => !el.checkValidity());
    if (!bad) return true;
    const panel = bad.closest("[role=tabpanel]");
    activate(document.getElementById(panel.getAttribute("aria-labelledby")));
    const detail = bad.closest("details");
    if (detail) detail.open = true;
    bad.reportValidity();
    return false;
  }
  $("#export").onclick = () => {
    if (validEditor()) {
      MiqatExport.config(config);
      notify("Configuration exported.");
    }
  };
  $("#download").onclick = async () => {
    if (!validEditor()) return;
    const button = $("#download");
    button.disabled = true;
    try {
      await MiqatExport.wallpaper(structuredClone(config));
      notify("Wallpaper ZIP downloaded.");
    } catch {
      notify("Download failed. Reload the studio and try again.");
    } finally {
      button.disabled = false;
    }
  };
  const preview = $("#preview"),
    full = $("#fullscreen");
  function fullLabel() {
    const label =
      document.fullscreenElement || preview.classList.contains("expanded")
        ? "Exit full screen"
        : "Full screen";
    full.title = label;
    full.setAttribute("aria-label", label);
  }
  full.onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (preview.classList.contains("expanded")) preview.classList.remove("expanded");
    else {
      try {
        await preview.requestFullscreen();
      } catch {
        preview.classList.add("expanded");
      }
    }
    fullLabel();
  };
  document.addEventListener("fullscreenchange", fullLabel);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      preview.classList.remove("expanded");
      fullLabel();
    }
  });
})();
