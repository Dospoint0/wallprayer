(() => {
  const $ = (selector) => document.querySelector(selector);
  const defaults = structuredClone(window.SALAH_CONFIG),
    storage = "miqat.studio.v1";
  let config = structuredClone(defaults);
  const numeric = new Set(["latitude", "longitude", "method", "school", "scale"]);
  const validZone = (value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return !!value;
    } catch {
      return false;
    }
  };
  // Only accept persisted values that belong to this version of the editor.
  try {
    const saved = JSON.parse(localStorage.getItem(storage)) || {};
    for (const [key, value] of Object.entries(defaults)) {
      if (key === "adjustments") {
        for (const name of Object.keys(value))
          if (
            Number.isInteger(saved.adjustments?.[name]) &&
            Math.abs(saved.adjustments[name]) <= 60
          )
            config.adjustments[name] = saved.adjustments[name];
      } else if (typeof saved[key] === typeof value) config[key] = saved[key];
    }
    if (!validZone(config.timezone)) config.timezone = defaults.timezone;
    for (const [key, max] of [
      ["latitude", 90],
      ["longitude", 180],
    ])
      if (Math.abs(config[key]) > max) config[key] = defaults[key];
    for (const key of ["accentColor", "textColor", "emptyColor", "fullColor"])
      if (!/^#[a-f0-9]{6}$/i.test(config[key])) config[key] = defaults[key];
    config.scale = Math.min(135, Math.max(75, config.scale));
  } catch {}
  fillSalahIcons(document);
  for (const name of Object.keys(defaults.adjustments)) {
    const label = document.createElement("label");
    label.className = "field";
    label.textContent = name;
    const input = document.createElement("input");
    input.type = "number";
    input.min = -60;
    input.max = 60;
    input.step = 1;
    input.required = true;
    input.dataset.offset = name;
    label.append(input);
    $("#offsets").append(label);
  }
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
  const fields = [...document.querySelectorAll("[data-field],[data-offset]")];
  function sync() {
    for (const el of fields) {
      const value = el.dataset.offset
        ? config.adjustments[el.dataset.offset]
        : config[el.dataset.field];
      el.setCustomValidity("");
      if (el.type === "radio") el.checked = el.value === value;
      else if (el.type === "checkbox") el.checked = value;
      else el.value = value;
    }
    $("#scale-output").value = config.scale + "%";
  }
  sync();
  const wallpaper = SalahWallpaper.mount(
    $("#preview"),
    config,
    (source) => ($("#source-status").textContent = "Times from " + source),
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
        if (request !== locationRequest || !config.autoLocation) return;
        Object.assign(config, position);
        sync();
        save();
        $("#location-status").textContent = "Using your device coordinates and time zone.";
      },
      (message) => {
        if (request !== locationRequest) return;
        config.autoLocation = false;
        sync();
        save();
        $("#location-status").textContent = message;
      },
    );
  }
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
        config.adjustments = { ...config.adjustments, [field.dataset.offset]: Number(field.value) };
      } else if (field.type === "checkbox") config[key] = field.checked;
      else config[key] = numeric.has(key) ? Number(field.value) : field.value.trim();
      if (key === "autoLocation") {
        if (config.autoLocation) detect();
        else {
          locationRequest++;
          $("#location-status").textContent = "Using saved coordinates.";
        }
      } else if (["latitude", "longitude", "timezone", "location"].includes(key)) {
        locationRequest++;
        config.autoLocation = false;
        $('[data-field="autoLocation"]').checked = false;
        $("#location-status").textContent = "Using saved coordinates.";
      }
      $("#scale-output").value = config.scale + "%";
      save();
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
  }
  if (config.autoLocation) detect();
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
    $("#location-status").textContent = "Use your device coordinates and time zone.";
    notify("Default configuration restored.");
  };
  function validEditor() {
    const bad = fields.find((el) => !el.checkValidity());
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
