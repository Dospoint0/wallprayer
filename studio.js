// Studio core: owns the editable config, binds the settings form, mounts the live
// preview and exposes a tiny event API (window.MiqatStudio) for the feature modules in
// studio/*.js (scrubber, gallery, share, PNG export, PWA).
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const E = window.MiqatEngine;
  const {
    CITIES, PRAYERS, LAYOUTS, LED_FIELDS, LED_PRESETS, LED_WIDGETS,
    normalizeEngineConfig, normalizeAppearance, normalizeReminderSettings, validZone,
  } = E;
  const STORAGE = "miqat.studio.v2";
  const listeners = new Set();
  fillSalahIcons(document);

  // ── Config model ───────────────────────────────────────────────────────────
  const COLOR = /^#[0-9a-f]{6}$/i;
  /** Merge raw input with the portable defaults and run every engine normalizer. */
  function normalize(raw) {
    const base = { ...window.SALAH_CONFIG, ...raw };
    const out = {
      ...base,
      ...normalizeEngineConfig(base),
      ...normalizeAppearance(base),
      reminders: normalizeReminderSettings(base),
    };
    out.font = ["mono", "sans", "serif"].includes(base.font) ? base.font : "mono";
    for (const key of ["leftLanguage", "rightLanguage"]) out[key] = base[key] === "ar" ? "ar" : "en";
    out.scale = Number.isFinite(base.scale) ? Math.min(135, Math.max(75, Math.round(base.scale))) : 100;
    for (const [key, fallback] of [["textColor", "#fff5e4"], ["accentColor", "#bfe3ff"]])
      out[key] = typeof base[key] === "string" && COLOR.test(base[key]) ? base[key] : fallback;
    if (out.scene) delete out.background; // legacy key is folded into scene
    return out;
  }
  const defaults = normalize({});
  let config = defaults;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? localStorage.getItem("miqat.studio.v1"));
    if (saved && typeof saved === "object") {
      config = normalize({
        ...saved,
        locationMode: saved.locationMode ?? (typeof saved.autoLocation === "boolean" ? undefined : defaults.locationMode),
      });
    }
  } catch {}

  // ── Custom background (IndexedDB) ───────────────────────────────────────────
  const idb = (() => {
    let dbp;
    const open = () => (dbp ??= new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("IndexedDB unavailable"));
      const request = indexedDB.open("miqat-studio", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
    const run = (mode, fn) => open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      const req = fn(tx.objectStore("files"));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    }));
    return {
      get: (key) => run("readonly", (store) => store.get(key)).catch(() => null),
      put: (key, value) => run("readwrite", (store) => store.put(value, key)),
      delete: (key) => run("readwrite", (store) => store.delete(key)).catch(() => {}),
    };
  })();
  let customBg = null; // { blob, name, type, ext, preview }
  const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };

  async function previewUrl(blob) {
    try {
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 1920 / bitmap.width, 1920 / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close?.();
      return canvas.toDataURL("image/jpeg", 0.86);
    } catch {
      return null;
    }
  }

  /** Config handed to the wallpaper preview: substitutes the local upload for its ZIP path. */
  function previewConfig(source = config) {
    const out = structuredClone(source);
    if (out.scene?.background === "custom" && customBg?.preview && (!out.scene.image || out.scene.image.startsWith("assets/background.")))
      out.scene.image = customBg.preview;
    return out;
  }

  // ── Path helpers for nested settings (data-field="scene.motion") ────────────
  const getPath = (obj, path) => path.split(".").reduce((value, key) => value?.[key], obj);
  function setPath(obj, path, value) {
    const keys = path.split(".");
    let target = obj;
    for (const key of keys.slice(0, -1)) target = target[key] ??= {};
    target[keys.at(-1)] = value;
  }

  // ── Preview mount ───────────────────────────────────────────────────────────
  const preview = $("#preview");
  let statusText = "";
  const wallpaper = SalahWallpaper.mount(preview, previewConfig(), (status) => {
    statusText = status;
    $("#source-status").textContent = status;
  }, (id) => {
    config.reminders.pinnedId = id;
    commit({ sync: false });
  });

  function persist() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(config));
    } catch {}
  }
  let emitQueued = false;
  function emit(reason) {
    for (const fn of listeners) {
      try { fn(config, reason); } catch (error) { console.error(error); }
    }
  }
  /** Normalize, persist, refresh the preview and notify modules. */
  function commit({ sync: resync = true, reason = "edit" } = {}) {
    config = normalize(config);
    if (resync) sync();
    else syncMinor();
    wallpaper.update(previewConfig());
    persist();
    if (!emitQueued) {
      emitQueued = true;
      queueMicrotask(() => {
        emitQueued = false;
        emit(reason);
      });
    }
  }

  // ── Toast ───────────────────────────────────────────────────────────────────
  const toastEl = $("#toast");
  let toastTimer;
  function toast(message, { action, onAction, duration = 4200 } = {}) {
    $(".toast-text", toastEl).textContent = message;
    const button = $(".toast-action", toastEl);
    button.hidden = !action;
    button.textContent = action ?? "";
    button.onclick = action ? () => { toastEl.hidden = true; onAction?.(); } : null;
    toastEl.hidden = false;
    toastEl.classList.remove("show");
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), action ? Math.max(duration, 7000) : duration);
  }

  // ── Static option lists ─────────────────────────────────────────────────────
  for (const city of CITIES)
    for (const [value, label] of [[city.label, city.arabic], [city.arabic, city.label]])
      $("#city-options").append(new Option(label, value));
  for (const zone of (Intl.supportedValuesOf?.("timeZone") ?? ["Asia/Riyadh", "Europe/Istanbul", "Europe/London", "America/New_York"]).concat("UTC"))
    $("#zones").append(new Option("", zone));
  function addOffsets(names, selector, key, min, max, required) {
    for (const name of names) {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = name;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", min, max, step: 1, required });
      input.dataset[key] = name;
      label.append(input);
      $(selector).append(label);
    }
  }
  addOffsets(Object.keys(defaults.adjustments), "#offsets", "offset", -60, 60, true);
  addOffsets(PRAYERS, "#iqamah-offsets", "iqamah", 0, 180, false);

  const aestheticSelect = $("#aesthetic");
  const AESTHETICS = E.AESTHETICS ?? {};
  for (const [name, info] of Object.entries(AESTHETICS)) aestheticSelect.add(new Option(info.label ?? name, name));
  if (!aestheticSelect.options.length) aestheticSelect.closest("label").hidden = true;
  for (const [name, label] of Object.entries(LAYOUTS)) $("#wall-layout").add(new Option(label, name));
  const preset = $("#led-preset");
  for (const [name, theme] of Object.entries(LED_PRESETS)) preset.add(new Option(theme.label, name));
  preset.add(new Option("Custom", "custom"));

  // Scene background cards with live SalahScene thumbnails (CSS gradient fallback).
  const SCENES = {
    sky: ["Living sky", "Follows the sun"],
    pattern: ["Geometric", "Drifting star lattice"],
    courtyard: ["Courtyard", "Ottoman mosque photo"],
    "adaptive-local": ["Adaptive", "Offline colour wash"],
    adaptive: ["Landscapes", "Online NPS photos"],
    solid: ["Solid", "Your colour"],
    custom: ["Your image", "Upload below"],
  };
  const sceneValues = (E.SCENE_BACKGROUNDS ?? Object.keys(SCENES)).filter((value) => SCENES[value]);
  const sceneCanvases = new Map();
  for (const value of sceneValues) {
    const label = document.createElement("label");
    label.className = "scene-choice";
    label.innerHTML = `<input type="radio" name="scene-bg" value="${value}" data-field="scene.background" />
      <canvas class="scene-thumb thumb-${value}" width="120" height="80" aria-hidden="true"></canvas>
      <span class="scene-name">${SCENES[value][0]}</span><span class="scene-desc">${SCENES[value][1]}</span>`;
    sceneCanvases.set(value, $("canvas", label));
    $("#scene-options").append(label);
  }
  let thumbsKey = "";
  function drawSceneThumbs() {
    if (!window.SalahScene?.renderStill) return;
    const key = JSON.stringify([config.scene, config.latitude, config.longitude, config.timezone, customBg?.preview?.length, config.appearance?.aesthetic]);
    if (key === thumbsKey) return;
    thumbsKey = key;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const base = previewConfig();
    for (const [value, canvas] of sceneCanvases) {
      canvas.width = 120 * ratio;
      canvas.height = 80 * ratio;
      const scene = { ...base.scene, background: value };
      if (value === "custom" && !customBg) scene.image = null;
      try {
        window.SalahScene.renderStill(canvas, { config: { ...base, scene }, now: Date.now() })?.catch?.(() => {});
        canvas.classList.add("drawn");
      } catch {}
    }
  }

  // ── LED controls (from the original editor) ────────────────────────────────
  const widget = $("#led-widget");
  const resetOverride = $("#led-reset");
  const ledChecklist = $("#led-elements");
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
  ledChecklist.addEventListener("change", () => {
    config.appearance.ledWidgets = ledElements.filter((input) => input.checked).map((input) => input.value);
    commit();
  });
  const ledFields = Object.entries(LED_FIELDS).map(([key, field]) => {
    const label = document.createElement("label");
    label.className = field.type === "checkbox" ? "switch" : "field";
    const input = document.createElement(field.type === "select" ? "select" : "input");
    let output;
    if (field.type === "select") {
      for (const option of field.options) input.add(new Option(option, option));
    } else {
      input.type = field.type === "number" ? "range" : field.type;
      if (field.type === "number") {
        label.classList.add("range-field");
        Object.assign(input, { min: field.min, max: field.max, step: field.step });
        const title = document.createElement("span");
        title.textContent = field.label + " ";
        output = document.createElement("output");
        title.append(output);
        label.append(title);
      }
    }
    if (field.type === "checkbox") {
      const text = document.createElement("span");
      text.textContent = field.label;
      label.append(input, text);
    } else {
      if (!output) label.append(field.label);
      label.append(input);
    }
    if (field.type === "color") label.classList.add("color-field");
    $("#led-fields").append(label);
    input.addEventListener(input.type === "range" || input.type === "color" ? "input" : "change", () => {
      const value = input.type === "checkbox" ? input.checked : input.type === "range" ? input.valueAsNumber : input.value;
      if (widget.value) {
        config.appearance.widgets[widget.value] ??= {};
        config.appearance.widgets[widget.value][key] = value;
      } else {
        config.appearance.led[key] = value;
        config.appearance.preset = "custom";
      }
      commit();
    });
    return { key, input, label, output };
  });
  // A <label> names its first labelable descendant — the <output> readout, not the slider —
  // so give every range slider an explicit accessible name.
  for (const input of $$(".range-field input[type=range]")) {
    const title = input.closest("label")?.querySelector("span")?.firstChild?.textContent?.trim();
    if (title && !input.hasAttribute("aria-label")) input.setAttribute("aria-label", title);
  }

  function syncLed() {
    for (const input of ledElements) input.checked = config.appearance.ledWidgets.includes(input.value);
    preset.value = config.appearance.preset;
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
    commit();
  };
  preset.onchange = () => {
    if (preset.value !== "custom") config.appearance.led = {};
    config.appearance.preset = preset.value;
    commit();
  };

  // ── Generic field binding ───────────────────────────────────────────────────
  const fields = $$("[data-field],[data-offset],[data-iqamah]");
  const NUMERIC_SELECTS = new Set(["school"]);
  function valueOf(el) {
    if (el.dataset.offset) return config.adjustments[el.dataset.offset];
    if (el.dataset.iqamah) return config.iqamahOffsets[el.dataset.iqamah];
    return getPath(config, el.dataset.field);
  }
  function syncMinor() {
    $("#scale-output").value = config.scale + "%";
    $("#fps-output").value = config.performance.fps + " fps";
    $("#pattern-output").value = Math.round((config.scene?.patternOpacity ?? 0) * 100) + "%";
    $("#reminder-unpin").hidden = !config.reminders.pinnedId;
  }
  const controlGroups = $$("[data-control]");
  function syncControls() {
    const visible = new Set(E.controlsFor(config));
    for (const group of controlGroups) group.hidden = !visible.has(group.dataset.control);
    $(".colors").hidden = !visible.has("textColor") && !visible.has("accentColor");
    $("#panel-look > .inline-checks").hidden = !visible.has("ornaments");
    const sceneGrid = $("#panel-scene > .form-grid");
    sceneGrid.hidden = !Array.from(sceneGrid.children).some((child) => !child.hidden);
    $("#scene-note").hidden = !visible.has("background");
  }
  function sync() {
    for (const el of fields) {
      if (el === document.activeElement && el.type !== "checkbox" && el.type !== "radio" && el.tagName !== "SELECT") continue;
      const value = valueOf(el);
      el.setCustomValidity("");
      if (el.type === "radio") el.checked = el.value === value;
      else if (el.type === "checkbox") el.checked = !!value;
      else el.value = value ?? "";
    }
    syncMinor();
    syncLed();
    syncControls();
    for (const el of $$('[data-field="zawalMinutes"],[data-field="sunsetMinutes"]')) {
      el.closest("label").hidden = el.disabled = config.prohibited === false;
    }
    $(".avoid-box .note").hidden = config.prohibited === false;
    $("#city-field").hidden = config.locationMode !== "city";
    $("#retry-location").hidden = config.locationMode !== "device";
    $("#city-search").value = CITIES.find((city) => city.id === config.cityId)?.label ?? "";
    if (!locationMessage)
      $("#location-status").textContent = config.locationMode === "city" && !config.cityId
        ? "Choose a city to apply its coordinates and time zone." : `Using ${config.location} · ${config.latitude.toFixed(3)}, ${config.longitude.toFixed(3)} · ${config.timezone}`;
    syncUpload();
    drawSceneThumbs();
  }
  let locationMessage = "";
  function setLocationStatus(message) {
    locationMessage = message;
    $("#location-status").textContent = message;
  }

  for (const field of fields) {
    const key = field.dataset.field;
    const live = field.type === "range" || field.type === "color";
    field.addEventListener(live ? "input" : "change", () => {
      field.setCustomValidity("");
      if (key === "timezone" && !validZone(field.value.trim())) field.setCustomValidity("Enter an IANA time zone, such as Europe/Istanbul.");
      if (key === "location" && !field.value.trim()) field.setCustomValidity("Enter a location name.");
      if (!field.reportValidity()) return;
      if (field.dataset.offset) config.adjustments[field.dataset.offset] = Number(field.value);
      else if (field.dataset.iqamah) config.iqamahOffsets[field.dataset.iqamah] = field.value === "" ? null : Number(field.value);
      else if (key === "appearance.aesthetic") return applyAesthetic(field.value);
      else {
        const value = field.type === "checkbox" ? field.checked
          : field.type === "number" || field.type === "range" || NUMERIC_SELECTS.has(key) ? Number(field.value)
            : field.value.trim();
        setPath(config, key, value);
      }
      if (key === "scene.background" && config.scene) {
        delete config.background;
        if (field.value === "custom" && customBg) config.scene.image = `assets/background.${customBg.ext}`;
      }
      if (key === "locationMode") {
        locationRequest++;
        locationMessage = "";
        if (config.locationMode !== "city") config.cityId = "";
        if (config.locationMode === "device") detect();
      } else if (["latitude", "longitude", "timezone", "location"].includes(key)) {
        locationRequest++;
        locationMessage = "";
        config.locationMode = "manual";
        config.cityId = "";
      }
      commit({ sync: !live });
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
  }
  $("#reminder-unpin").onclick = () => {
    config.reminders.pinnedId = null;
    commit();
  };

  /** Apply an aesthetic's defaults (engine applyAesthetic when available). */
  function applyAesthetic(name, { announce = false } = {}) {
    const before = structuredClone(config);
    if (typeof E.applyAesthetic === "function") config = E.applyAesthetic(config, name);
    else {
      const defaultsFor = AESTHETICS[name]?.defaults ?? {};
      config = { ...config, ...structuredClone(defaultsFor), appearance: { ...config.appearance, ...(defaultsFor.appearance ?? {}), aesthetic: name, led: {} } };
    }
    if (config.scene?.background === "custom" && customBg) config.scene.image = `assets/background.${customBg.ext}`;
    commit({ reason: "aesthetic" });
    if (announce)
      toast(`${AESTHETICS[name]?.label ?? name} applied.`, { action: "Undo", onAction: () => replace(before, "undo") });
  }

  /** Replace the whole config (share links, undo, reset). */
  function replace(next, reason = "replace") {
    locationRequest++;
    locationMessage = "";
    config = normalize(next);
    commit({ reason });
    if (config.locationMode === "device") detect();
  }

  // ── Location ────────────────────────────────────────────────────────────────
  let locationRequest = 0;
  function detect() {
    const request = ++locationRequest;
    setLocationStatus("Finding your location…");
    SalahWallpaper.locate(
      (position) => {
        if (request !== locationRequest || config.locationMode !== "device") return;
        Object.assign(config, position);
        locationMessage = "";
        commit();
        setLocationStatus("Using your device coordinates and time zone.");
      },
      (message) => {
        if (request === locationRequest) setLocationStatus(message);
      },
    );
  }
  const citySearch = $("#city-search");
  function chooseCity(allowPartial) {
    const query = citySearch.value.trim().toLowerCase();
    const exact = CITIES.find((city) => city.label.toLowerCase() === query || city.arabic === query);
    const matches = query && allowPartial
      ? CITIES.filter((city) => city.label.toLowerCase().includes(query) || city.arabic.includes(query)) : [];
    const city = exact ?? (matches.length === 1 ? matches[0] : null);
    if (!city) return setLocationStatus("Choose a city from the list. Using saved coordinates.");
    locationRequest++;
    const { id, label, latitude, longitude, timezone } = city;
    Object.assign(config, { locationMode: "city", cityId: id, location: label, latitude, longitude, timezone });
    locationMessage = "";
    commit();
    setLocationStatus(`Using ${label} — bundled coordinates and time zone.`);
  }
  citySearch.addEventListener("change", () => chooseCity(false));
  citySearch.addEventListener("keydown", (event) => {
    if (event.key === "Enter") chooseCity(true);
  });
  $("#retry-location").onclick = detect;

  // ── Custom background upload ────────────────────────────────────────────────
  const bgFile = $("#bg-file"), bgRemove = $("#bg-remove"), bgStatus = $("#bg-status");
  function syncUpload() {
    bgRemove.hidden = !customBg;
    $("#upload-path").textContent = `assets/background.${customBg?.ext ?? "jpg"}`;
    if (customBg && !bgStatus.dataset.busy)
      bgStatus.textContent = `${customBg.name} · ${customBg.blob.size < 1048576 ? Math.max(1, Math.round(customBg.blob.size / 1024)) + " KB" : (customBg.blob.size / 1048576).toFixed(1) + " MB"}${config.scene?.background === "custom" ? " · in use" : " · select “Your image” above to use it"}`;
    else if (!customBg && !bgStatus.dataset.busy) bgStatus.textContent = "";
  }
  bgFile.addEventListener("change", async () => {
    const file = bgFile.files?.[0];
    bgFile.value = "";
    if (!file) return;
    if (!EXT[file.type]) return toast("Choose a JPEG, PNG, WebP, AVIF or GIF image.");
    if (file.size > 25 * 1048576) return toast("That image is over 25 MB — please choose a smaller one.");
    bgStatus.dataset.busy = "1";
    bgStatus.textContent = "Preparing preview…";
    const preview = await previewUrl(file);
    delete bgStatus.dataset.busy;
    if (!preview) return toast("This browser could not read that image.");
    customBg = { blob: file, name: file.name, type: file.type, ext: EXT[file.type], preview };
    try {
      await idb.put("background", { blob: file, name: file.name, type: file.type });
    } catch {
      window.dispatchEvent(new CustomEvent("bug:activity", { detail: "Storage unavailable" }));
      toast("Saved for this session only — browser storage is unavailable.");
    }
    config.scene = { ...(config.scene ?? {}), background: "custom", image: `assets/background.${customBg.ext}` };
    delete config.background;
    thumbsKey = "";
    commit();
    toast("Background added. It will be included in your ZIP.");
  });
  bgRemove.onclick = async () => {
    customBg = null;
    await idb.delete("background");
    if (config.scene?.background === "custom") config.scene = { ...config.scene, background: "sky", image: null };
    thumbsKey = "";
    commit();
    toast("Custom background removed.");
  };
  idb.get("background").then(async (stored) => {
    if (!stored?.blob) return;
    const preview = await previewUrl(stored.blob);
    if (!preview) return;
    customBg = { ...stored, ext: EXT[stored.type] ?? "jpg", preview };
    thumbsKey = "";
    commit({ reason: "background" });
  });

  // ── Tabs ────────────────────────────────────────────────────────────────────
  const tabs = $$('[role="tab"]');
  function activate(tab, focus = false) {
    for (const el of tabs) {
      const selected = el === tab;
      el.setAttribute("aria-selected", selected);
      el.tabIndex = selected ? 0 : -1;
      document.getElementById(el.getAttribute("aria-controls")).hidden = !selected;
    }
    if (focus) tab.focus();
    if (tab.id === "tab-scene") drawSceneThumbs();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", (event) => {
      const keys = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
      if (!(event.key in keys)) return;
      event.preventDefault();
      activate(tabs[keys[event.key]], true);
    });
  });

  // ── Dialogs ─────────────────────────────────────────────────────────────────
  function openDialog(id) {
    const dialog = document.getElementById(id);
    if (!dialog.open) dialog.showModal();
    dialog.dispatchEvent(new Event("miqat:open"));
    return dialog;
  }
  for (const dialog of $$("dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target.closest("[data-close]")) return dialog.close();
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
  }
  for (const opener of $$("[data-open]")) opener.addEventListener("click", () => openDialog(opener.dataset.open));
  $("#guide-open").onclick = () => openDialog("guide");

  // ── Actions ─────────────────────────────────────────────────────────────────
  $("#reset").onclick = () => {
    const before = structuredClone(config);
    replace(structuredClone(defaults), "reset");
    toast("Default settings restored.", { action: "Undo", onAction: () => replace(before, "undo") });
  };
  function validEditor() {
    const bad = fields.find((el) => !el.disabled && !el.closest("[data-control][hidden]") && !el.checkValidity());
    if (!bad) return true;
    const panel = bad.closest("[role=tabpanel]");
    activate(document.getElementById(panel.getAttribute("aria-labelledby")));
    const detail = bad.closest("details");
    if (detail) detail.open = true;
    bad.reportValidity();
    return false;
  }
  $("#export").onclick = () => {
    if (!validEditor()) return;
    MiqatExport.config(config);
    toast("config.js exported.");
  };
  async function download(button) {
    if (!validEditor()) return;
    for (const el of $$('[data-action="download"]')) el.disabled = true;
    try {
      window.dispatchEvent(new CustomEvent("bug:activity", { detail: "ZIP started" }));
      const extras = [];
      if (customBg && config.scene?.background === "custom")
        extras.push([`assets/background.${customBg.ext}`, new Uint8Array(await customBg.blob.arrayBuffer())]);
      await MiqatExport.wallpaper(structuredClone(config), extras);
      window.dispatchEvent(new CustomEvent("bug:activity", { detail: "ZIP completed" }));
      toast("Wallpaper ZIP downloaded — open the setup guide for next steps.", { action: "Guide", onAction: () => openDialog("guide") });
    } catch (error) {
      console.error(error);
      window.dispatchEvent(new CustomEvent("bug:activity", { detail: "ZIP failed" }));
      toast("Download failed. Reload the studio and try again.");
    } finally {
      for (const el of $$('[data-action="download"]')) el.disabled = false;
    }
  }
  for (const el of $$('[data-action="download"]')) el.addEventListener("click", () => download(el));

  // ── Device frame + fullscreen ───────────────────────────────────────────────
  const device = $("#device");
  for (const radio of $$('input[name="device"]'))
    radio.addEventListener("change", () => {
      device.dataset.device = radio.value;
      try { localStorage.setItem("miqat.device", radio.value); } catch {}
    });
  try {
    const savedDevice = localStorage.getItem("miqat.device");
    const radio = $(`input[name="device"][value="${savedDevice}"]`);
    if (radio) {
      radio.checked = true;
      device.dataset.device = savedDevice;
    }
  } catch {}
  const full = $("#fullscreen");
  function fullLabel() {
    const label = document.fullscreenElement || preview.classList.contains("expanded") ? "Exit full screen" : "Full screen";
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
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && preview.classList.contains("expanded")) {
      preview.classList.remove("expanded");
      fullLabel();
    }
  });

  // ── Public API for feature modules ──────────────────────────────────────────
  window.MiqatStudio = {
    get config() { return config; },
    get defaults() { return defaults; },
    get customBackground() { return customBg; },
    get status() { return statusText; },
    wallpaper,
    normalize,
    previewConfig,
    replace,
    applyAesthetic,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    toast,
    openDialog,
    activateTab: (id) => activate(document.getElementById(id)),
    scrollToPreview() {
      const stage = $(".stage");
      const rect = stage.getBoundingClientRect();
      if (rect.top < 0 || rect.top > innerHeight * 0.6)
        stage.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    },
  };

  sync();
  wallpaper.update(previewConfig());
  if (config.locationMode === "device") detect();
  // Feature modules load after this script; announce the initial config once all have run.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => emit("init"), { once: true });
  else setTimeout(() => emit("init"));
})();
