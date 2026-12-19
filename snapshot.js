/* Prayer wallpaper PNG export (studio only; not shipped in the wallpaper ZIP).
 * MiqatSnapshot.capture({ config, now, mount }, { width, height, pixelRatio = 1, type = "image/png", quality })
 * Composition, bottom to top:
 *   1. SalahScene.renderStill — sky / pattern / parchment / photo (photos fetched with CORS; gradient on failure)
 *   2. the DOM overlay (text, ornaments, sun path) rendered through an SVG <foreignObject> with the
 *      wallpaper CSS and fonts inlined as data: URIs
 *   3. the LED dot-matrix canvas
 * If the foreignObject route is unavailable (or would taint the canvas) the overlay text is painted
 * directly with canvas fillText at the laid-out positions, so export always resolves with an image.
 */
(() => {
  const FONT_FILES = ["fraunces.woff2", "hanken-grotesk.woff2", "miqat-mono.woff2", "miqat-naskh.woff2", "miqat-kufi.woff2"];
  let cssPromise = null;

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const withTimeout = (promise, ms) => Promise.race([promise, delay(ms).then(() => null)]);

  function decodeBase64(text) {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  function bytesToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  async function assetText(name) {
    const bundled = window.MIQAT_ASSETS?.[name];
    if (bundled) return decodeBase64(bundled);
    const response = await fetch(name);
    if (!response.ok) throw new Error("Missing " + name);
    return response.text();
  }
  async function assetBase64(name) {
    const bundled = window.MIQAT_ASSETS?.[name];
    if (bundled) return bundled;
    const response = await fetch(name);
    if (!response.ok) throw new Error("Missing " + name);
    return bytesToBase64(await response.arrayBuffer());
  }
  function sheetText(match) {
    for (const sheet of document.styleSheets) {
      if (!sheet.href || !sheet.href.includes(match)) continue;
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
      } catch {
        return null;
      }
    }
    return null;
  }

  /** Wallpaper CSS + @font-face rules with fonts embedded as data: URIs. */
  function inlineCSS() {
    cssPromise ??= (async () => {
      let css = await assetText("wallpaper.css").catch(() => sheetText("wallpaper.css"));
      if (!css) throw new Error("Wallpaper stylesheet unavailable");
      let fonts = await assetText("fonts.css").catch(() => sheetText("fonts.css") ?? "");
      for (const file of FONT_FILES) {
        const data = await assetBase64("fonts/" + file).catch(() => null);
        if (data) fonts = fonts.split(`url("fonts/${file}")`).join(`url("data:font/woff2;base64,${data}")`)
          .split(`url(fonts/${file})`).join(`url("data:font/woff2;base64,${data}")`);
      }
      // Drop anything that still points outside (SVG images cannot load external resources).
      fonts = fonts.replace(/url\((?!["']?data:)[^)]*\)/g, "local(none)");
      return fonts + "\n" + css;
    })();
    cssPromise.catch(() => { cssPromise = null; });
    return cssPromise;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "sync";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Overlay render failed"));
      img.src = src;
    });
  }

  async function overlayImage(host, width, height, pixelRatio) {
    const css = await inlineCSS();
    const clone = host.cloneNode(true);
    clone.querySelectorAll(".wall-art > *, .wall-led, dialog, script").forEach((node) => node.remove());
    clone.removeAttribute("id");
    clone.style.position = "relative";
    clone.style.width = width + "px";
    clone.style.height = height + "px";
    clone.style.background = "transparent";
    clone.style.left = clone.style.top = "0";
    const wrapper = document.createElement("div");
    wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    wrapper.style.cssText = `width:${width}px;height:${height}px;margin:0;`;
    const style = document.createElement("style");
    style.textContent = css + "\n.wallpaper{background:transparent!important}";
    wrapper.append(style, clone);
    const markup = new XMLSerializer().serializeToString(wrapper);
    const W = Math.round(width * pixelRatio), H = Math.round(height * pixelRatio);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${markup}</foreignObject></svg>`;
    return loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
  }

  /** Canvas fallback: paint visible text runs where the layout put them. */
  function paintTextFallback(ctx, host, scale) {
    const origin = host.getBoundingClientRect();
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    ctx.save();
    ctx.scale(scale, scale);
    ctx.textBaseline = "alphabetic";
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const value = text.textContent.trim();
      const element = text.parentElement;
      if (!value || !element || element.closest(".wall-art, dialog, [hidden], svg")) continue;
      if (element.closest("details:not([open])") && !element.closest("summary")) continue;
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none" || style.color === "rgba(0, 0, 0, 0)") continue;
      range.selectNodeContents(text);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      ctx.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      ctx.fillStyle = style.color;
      ctx.globalAlpha = Number(style.opacity) || 1;
      ctx.direction = style.direction === "rtl" ? "rtl" : "ltr";
      ctx.textAlign = style.direction === "rtl" ? "right" : "left";
      if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const transformed = style.textTransform === "uppercase" ? text.textContent.toUpperCase() : text.textContent;
      const metrics = ctx.measureText(transformed);
      const baseline = rect.top - origin.top + (rect.height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
      ctx.fillText(transformed.trim(), (style.direction === "rtl" ? rect.right : rect.left) - origin.left, baseline);
    }
    ctx.restore();
  }

  /** Inline SVG ornaments (arch panels, sun path) with computed paint, drawn as plain SVG images. */
  async function paintSvgFallback(ctx, host, scale) {
    const origin = host.getBoundingClientRect();
    for (const svg of host.querySelectorAll(".orn-layer svg")) {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const clone = svg.cloneNode(true);
      const source = [svg, ...svg.querySelectorAll("*")];
      [clone, ...clone.querySelectorAll("*")].forEach((node, i) => {
        const style = getComputedStyle(source[i]);
        for (const key of ["fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width", "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight", "font-style"]) {
          node.setAttribute(key, style.getPropertyValue(key));
        }
      });
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      try {
        const image = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone)));
        ctx.drawImage(image, (rect.left - origin.left) * scale, (rect.top - origin.top) * scale, rect.width * scale, rect.height * scale);
      } catch {}
    }
  }

  function tainted(ctx) {
    try {
      ctx.getImageData(0, 0, 1, 1);
      return false;
    } catch {
      return true;
    }
  }

  function toBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Image encoding failed"))), type, quality);
    });
  }

  async function capture({ config, now, mount }, options = {}) {
    const width = Math.max(64, Math.min(8192, Math.round(options.width || 1920)));
    const height = Math.max(64, Math.min(8192, Math.round(options.height || 1080)));
    const pixelRatio = Math.max(0.25, Math.min(4, Number(options.pixelRatio) || 1));
    const type = options.type || "image/png";
    const W = Math.round(width * pixelRatio), H = Math.round(height * pixelRatio);

    // 1. Lay out a private, static wallpaper instance at the requested CSS size.
    const host = document.createElement("main");
    host.className = "wallpaper";
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = `position:fixed;left:${-width - 4000}px;top:0;width:${width}px;height:${height}px;pointer-events:none;`;
    document.body.append(host);
    const instance = mount(host, config, () => {}, () => {}, { static: true });
    try {
      instance.setClock(() => now);
      await withTimeout(document.fonts?.ready ?? Promise.resolve(), 4000);
      instance.render();
      for (let i = 0; i < 4; i++) await nextFrame();
      await delay(60);

      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d", { willReadFrequently: true });

      // 2. Scene still (CORS-safe photo or gradient fallback).
      if (window.SalahScene) {
        const scene = document.createElement("canvas");
        scene.width = W;
        scene.height = H;
        await withTimeout(window.SalahScene.renderStill(scene, { config, now, width, height, cors: true }), 9000);
        ctx.drawImage(scene, 0, 0);
        if (tainted(ctx)) {
          ctx.clearRect(0, 0, W, H);
          window.SalahScene.renderStill(scene, { config: { ...config, scene: { ...(config.scene || {}), image: null, background: "adaptive-local" } }, now, width, height });
          ctx.drawImage(scene, 0, 0);
        }
      }

      // 3. DOM overlay via foreignObject; fall back to direct text painting.
      let overlayDone = false;
      try {
        const image = await withTimeout(overlayImage(host, width, height, pixelRatio), 8000);
        if (image) {
          ctx.drawImage(image, 0, 0, W, H);
          // Some engines taint canvases that drew foreignObject SVG; repaint without it then.
          overlayDone = !tainted(ctx);
        }
      } catch {
        overlayDone = false;
      }
      let target = out;
      if (!overlayDone) {
        target = document.createElement("canvas");
        target.width = W;
        target.height = H;
        const fresh = target.getContext("2d", { willReadFrequently: true });
        if (window.SalahScene) {
          const scene = document.createElement("canvas");
          scene.width = W;
          scene.height = H;
          await withTimeout(window.SalahScene.renderStill(scene, { config, now, width, height, cors: true }), 9000);
          fresh.drawImage(scene, 0, 0);
          if (tainted(fresh)) fresh.clearRect(0, 0, W, H);
        }
        await paintSvgFallback(fresh, host, pixelRatio);
        paintTextFallback(fresh, host, pixelRatio);
      }

      // 4. LED dots on top.
      const led = host.querySelector(".wall-led");
      if (led && led.width && host.dataset.renderMode === "dot") target.getContext("2d").drawImage(led, 0, 0, W, H);
      return await toBlob(target, type, options.quality);
    } finally {
      instance.stop();
      host.remove();
    }
  }

  window.MiqatSnapshot = Object.freeze({ capture });
})();
