// PNG export dialog: renders the wallpaper at the previewed moment (scrubber clock included)
// through wallpaper.snapshot({ width, height, pixelRatio }) for phones, lock screens and
// hosts that cannot run HTML.
(() => {
  const studio = window.MiqatStudio;
  const $ = (id) => document.getElementById(id);
  const dialog = $("png");
  if (!studio || !dialog) return;
  const PRESETS = [
    ["fhd", "Full HD", 1920, 1080],
    ["qhd", "QHD", 2560, 1440],
    ["4k", "4K UHD", 3840, 2160],
    ["uw", "Ultrawide", 3440, 1440],
    ["iphone", "iPhone", 1170, 2532],
    ["android", "Android", 1080, 2400],
    ["custom", "Custom", null, null],
  ];
  const host = $("png-presets");
  for (const [id, label, w, h] of PRESETS) {
    const el = document.createElement("label");
    el.className = "preset";
    el.innerHTML = `<input type="radio" name="png-size" value="${id}" /><b>${label}</b><span>${w ? `${w} × ${h}` : "Any size"}</span>`;
    host.append(el);
  }
  const custom = $("png-custom"), preview = $("png-preview"), go = $("png-go");
  const selected = () => PRESETS.find(([id]) => id === host.querySelector("input:checked")?.value) ?? PRESETS[0];
  host.addEventListener("change", () => {
    custom.hidden = selected()[0] !== "custom";
  });
  let lastUrl;
  dialog.addEventListener("miqat:open", () => {
    const device = document.getElementById("device")?.dataset.device;
    const pick = device === "phone" ? "iphone" : device === "ultrawide" ? "uw" : "fhd";
    if (!host.querySelector("input:checked")) host.querySelector(`input[value="${pick}"]`).checked = true;
    custom.hidden = selected()[0] !== "custom";
    preview.replaceChildren();
  });
  $("png-open").addEventListener("click", () => studio.openDialog("png"));
  $("png-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    let [, label, width, height] = selected();
    if (!width) {
      const wi = $("png-w"), hi = $("png-h");
      if (!wi.reportValidity() || !hi.reportValidity()) return;
      width = wi.valueAsNumber;
      height = hi.valueAsNumber;
      label = "Custom";
    }
    if (typeof studio.wallpaper.snapshot !== "function") {
      preview.innerHTML = "<p>Image export is not available in this build.</p>";
      return;
    }
    const ratio = Number($("png-ratio").value) || 1;
    go.disabled = true;
    preview.innerHTML = "<p>Rendering…</p>";
    try {
      const blob = await studio.wallpaper.snapshot({ width: Math.round(width / ratio), height: Math.round(height / ratio), pixelRatio: ratio, type: "image/png" });
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      lastUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.alt = `Preview of the ${width} × ${height} image`;
      img.src = lastUrl;
      preview.replaceChildren(img);
      MiqatExport.save(blob, `miqat-${width}x${height}.png`);
      studio.toast(`${label} image saved (${width} × ${height}).`);
    } catch (error) {
      console.error(error);
      window.dispatchEvent(new CustomEvent("bug:activity", { detail: "PNG failed" }));
      preview.innerHTML = "<p>Rendering failed. Try a smaller size.</p>";
    } finally {
      go.disabled = false;
    }
  });
})();
