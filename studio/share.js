// Share dialog: the whole design travels in the URL fragment (#s=<code>) — compressed by
// MiqatEngine.encodeShare (deflate-raw + base64url), never sent to a server. Shows a QR
// code (vendored qrcode-generator, MIT), copy-to-clipboard and the Web Share API.
// Opening a shared link applies it with an Undo toast.
(() => {
  const studio = window.MiqatStudio;
  const E = window.MiqatEngine;
  const $ = (id) => document.getElementById(id);
  const dialog = $("share");
  if (!studio || !dialog) return;
  const LOCATION_KEYS = ["location", "latitude", "longitude", "timezone", "cityId", "locationMode", "autoLocation"];

  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const encode = (obj) => typeof E.encodeShare === "function"
    ? E.encodeShare(obj)
    : Promise.resolve("0." + b64url(new TextEncoder().encode(JSON.stringify(obj))));
  async function decode(code) {
    if (typeof E.decodeShare === "function") return E.decodeShare(code);
    try {
      const body = code.replace(/^#?s=/, "").replace(/^0\./, "").replace(/-/g, "+").replace(/_/g, "/");
      const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0))));
      return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  }

  /** The portable part of the config: no pinned reminder, no local/data images. */
  function shareable(includeLocation) {
    const config = structuredClone(studio.config);
    if (config.reminders) delete config.reminders.pinnedId;
    if (config.scene && (!config.scene.image || /^(data:|blob:|assets\/background\.)/.test(config.scene.image))) {
      if (config.scene.background === "custom") config.scene.background = "sky";
      config.scene.image = null;
    }
    delete config.background;
    if (!includeLocation) for (const key of LOCATION_KEYS) delete config[key];
    if (includeLocation && config.locationMode === "device") config.locationMode = "manual";
    return config;
  }
  function baseUrl() {
    return location.href.split("#")[0];
  }

  // ── Dialog ──────────────────────────────────────────────────────────────────
  const urlInput = $("share-url"), qrHost = $("share-qr"), status = $("share-status"), includeLoc = $("share-location");
  const nativeBtn = $("share-native");
  nativeBtn.hidden = typeof navigator.share !== "function";
  let currentUrl = "";

  function drawQr(text) {
    qrHost.replaceChildren();
    if (typeof window.qrcode !== "function") return;
    try {
      const qr = window.qrcode(0, "L");
      qr.addData(text, "Byte");
      qr.make();
      const n = qr.getModuleCount();
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", `-2 -2 ${n + 4} ${n + 4}`);
      svg.setAttribute("shape-rendering", "crispEdges");
      svg.setAttribute("aria-hidden", "true");
      let d = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "#15344a");
      svg.append(path);
      qrHost.append(svg);
      qrHost.setAttribute("aria-label", "QR code for the share link");
    } catch {
      const p = document.createElement("p");
      p.className = "qr-empty";
      p.textContent = "This design is too detailed for a QR code — copy the link instead.";
      qrHost.append(p);
    }
  }

  async function refresh() {
    const config = studio.config;
    $("share-place").textContent = `(${config.location})`;
    status.textContent = "";
    try {
      const code = await encode(shareable(includeLoc.checked));
      currentUrl = `${baseUrl()}#s=${code}`;
      urlInput.value = currentUrl;
      drawQr(currentUrl);
      if (location.protocol === "file:")
        status.textContent = "This studio is opened from a file, so the link only works on this computer. Share from the published site for others.";
    } catch (error) {
      currentUrl = "";
      urlInput.value = "";
      status.textContent = error instanceof RangeError ? "This design is too large to share as a link." : "Could not create a link.";
    }
  }
  dialog.addEventListener("miqat:open", refresh);
  includeLoc.addEventListener("change", refresh);
  $("share-open").addEventListener("click", () => studio.openDialog("share"));
  urlInput.addEventListener("focus", () => urlInput.select());
  $("share-copy").addEventListener("click", async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
    } catch {
      urlInput.select();
      document.execCommand?.("copy");
    }
    status.textContent = "Link copied.";
  });
  nativeBtn.addEventListener("click", async () => {
    try {
      await navigator.share({ title: "My Miqat wallpaper", text: "A prayer-times wallpaper I designed in Miqat", url: currentUrl });
    } catch {}
  });

  // ── Receiving a shared link ─────────────────────────────────────────────────
  async function receive() {
    if (!/^#s=/.test(location.hash)) return;
    const code = location.hash;
    history.replaceState(null, "", location.pathname + location.search);
    const shared = await decode(code);
    if (!shared) return studio.toast("That share link could not be read.");
    const before = structuredClone(studio.config);
    const hasLocation = LOCATION_KEYS.some((key) => key in shared);
    const next = { ...before, ...shared };
    if (!hasLocation) for (const key of LOCATION_KEYS) if (key in before) next[key] = before[key];
    studio.replace(next, "share");
    studio.toast(hasLocation ? `Shared design applied — ${studio.config.location}.` : "Shared design applied — your location kept.", {
      action: "Undo",
      onAction: () => {
        studio.replace(before, "undo");
        studio.toast("Your previous settings are back.");
      },
    });
    document.getElementById("studio")?.scrollIntoView({ block: "start" });
  }
  window.addEventListener("hashchange", receive);
  receive();
})();
