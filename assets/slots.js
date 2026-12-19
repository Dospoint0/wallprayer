// Prayer wallpaper asset slots — optional overrides for your own images.
//
// Every slot is null by default, which keeps the built-in code-drawn artwork or the
// documented public fallback. Set a slot to a path relative to the site / wallpaper root
// (for example "assets/hero.jpg") or to an https:// URL. Read assets/README.md for the
// recommended size and format of each slot and for suggested public-domain sources.
// Credit slots are shown next to the image; please keep the author and licence.
window.MIQAT_SLOTS = {
  // ── Studio site (read at runtime) ───────────────────────────────────────────
  heroImage: null, //        photo layer behind the hero arch geometry (≥ 1600×2000, JPEG/WebP)
  heroImageCredit: null, //  "Photo: … (CC0)" or { text: "Photo: … (CC0)", url: "https://…" }

  // ── Studio site (read by build.py when building dist/) ─────────────────────
  ogImage: null, //          social preview card, 1200×630 PNG/JPEG
  favicon: null, //          favicon override (SVG or 48×48 PNG); default brand.svg
  icon192: null, //          PWA icon 192×192 PNG
  icon512: null, //          PWA icon 512×512 PNG
  iconMaskable: null, //     PWA maskable icon 512×512 PNG (safe zone: central 80 %)

  // ── Wallpaper (read at runtime by the downloaded wallpaper) ────────────────
  wallpaperBackground: null, // default photo for the "custom" scene when no image is chosen
  wallpaperBackgroundCredit: null, // "Photo: … (CC0)" or { text, url } shown with it
  courtyardImage: null, //   replaces the Pexels courtyard photo (≥ 2560×1440, JPEG/WebP)
  courtyardImageCredit: null, // "Photo: … (CC BY-SA 4.0)" or { text, url } shown instead of the Pexels credit
};
