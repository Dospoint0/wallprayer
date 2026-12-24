# Prayer Wallpaper Studio

A live prayer-times desktop wallpaper with an Ottoman-architecture-inspired look, plus a studio
website to design, preview and download it. Prayer times, the Hijri date and the times to avoid
voluntary prayer are calculated on-device; nothing is sent to a server. The wallpaper runs in
Wallpaper Engine, Lively Wallpaper, a Wayland launcher (Hyprland/Sway) or any browser; the studio
is an installable, offline-capable web app.

[Open the studio](https://naiflohani.com/wallprayer/).

## Features

**Wallpaper**

- Five looks (`appearance.aesthetic`): **Ottoman** (arch-framed composition, gold hairlines,
  code-drawn tile bands), **Minimal** (clock, next prayer and countdown), **Celestial** (sky driven by
  the real sun altitude, stars, moon phase from the Hijri day, sun-path arc), **Manuscript**
  (procedural parchment, illuminated frame, crimson rubrics) and **LED board** (dot-matrix renderer).
- Canvas background scenes: living sky, drifting geometric pattern (khatam, girih or rumi grid),
  Ottoman courtyard photo, offline adaptive colour wash, online public-domain landscapes, solid colour
  or your own image. Motion is `full`, `subtle` or `off`; the scene is frame-capped (8 fps subtle,
  ≤ 20 fps full), pauses when hidden and is static under reduced motion or low power.
- Day-cycle timeline from Fajr to the next Fajr: the five prayers, Sunrise (end of Fajr), Midnight
  (end of Isha), optional last third of the night, and compact rows for the times to avoid prayer.
- Prohibited (makruh) times: from sunrise until Duha, `zawalMinutes` (0–30, default 10) before
  Dhuhr, and `sunsetMinutes` (0–60, default 15) before Maghrib. They can be turned off with
  `prohibited: false`. The active window is also shown beside the clock.
- Hijri date, Friday and Ramadan modes, iqamah countdowns, contextual reminders, English/Arabic
  with RTL and Arabic-Indic numerals, LED or clean vector rendering, low-power mode.

**Studio**

- A sand and powder blue light theme and a deep crimson and antique gold dark theme. The page follows the system setting until you choose a theme and remembers your choice.
- A shimmering geometric pattern in the hero and an arched sky that follows local prayer times. Both stay still when reduced motion is enabled; the rest of the studio uses static tile ornament.
- Live preview with a Desktop / Ultrawide / Phone aspect switch and full-screen mode.
- **Time-travel scrubber**: a 24-hour track with prayer markers, sunrise/sunset, shaded windows to
  avoid prayer and a sky strip. Drag it, step days, play the day at 1–60 min/s, or return to **Now**.
  The preview follows through `wallpaper.setClock()` / `render()`.
- Style gallery: one click applies a look's defaults (with Undo).
- Settings tabs for look, scene, place, prayers and Hijri. The studio shows only the controls that affect the current look and background. To upload a background, choose **Your image** under **Scene**.
  The upload stays in your browser (IndexedDB) and is written into the ZIP as
  `assets/background.<ext>`.
- **Share**: the design is compressed into the link fragment (`#s=…`, deflate + base64url, never sent
  to a server), with copy, QR code and the Web Share API. Location is included only if you tick it,
  and uploaded images are never included. Opening a link applies it with an Undo toast.
- **Save as image**: PNG export at 1920×1080, 2560×1440, 3840×2160, 3440×1440, 1170×2532,
  1080×2400 or a custom size, rendered at the scrubber's moment — for phones, lock screens and hosts
  that cannot run HTML.
- **Download ZIP** with your `config.js`, or export `config.js` alone.
- PWA: web app manifest, versioned service worker that precaches the whole studio (including the
  ZIP builder), and an Install button when the browser offers one. The service worker only runs
  over http(s), not from `file://`.

## Build and run

Install Node.js 24 and Python 3, then run `npm ci` and `python3 build.py` from the repository root
(`python3 build.py --out DIR` builds elsewhere). Open `dist/index.html` in a browser, or serve it:
`python3 -m http.server --directory dist 8000` and open `http://localhost:8000` (needed for the
service worker and install prompt). The built studio and wallpaper also work directly
from disk without Node, Python or a connection.

Checks: `npm run typecheck` and `npm test`.

## Use the wallpaper

Choose **Download ZIP**, extract it into a dedicated directory, and open its `index.html`. In Wallpaper Engine, drag the extracted HTML entry point onto **Create Wallpaper**. Lively Wallpaper can import the ZIP. These desktop applications use their own copy of imported files. Edit the active copy of `config.js` and reload it when making later changes.

For Hyprland or Sway, run `python3 wayland.py` in the extracted directory. The launcher opens a click-through background on each monitor, using GTK 3, gtk-layer-shell, WebKit2GTK 4.1, PyGObject and Pycairo. Press Ctrl+C in its terminal to stop it. Set coordinates in the studio before exporting for hosts without location permission.

[Wallpaper Engine web wallpaper guide](https://docs.wallpaperengine.io/en/web/first/gettingstarted.html) · [Lively web wallpapers](https://github.com/lively-community/lively/wiki)

## Configure

`config.js` holds the wallpaper settings. The studio shows the options for the current look and saves your edits in the browser. **Export config.js** downloads a replacement configuration. The ZIP contains the selected settings, the renderer, the calculation library, local fonts and their licenses, `assets/slots.js` and any uploaded background.

| Setting | Values |
| --- | --- |
| locationMode, location, cityId | Manual coordinates, a bundled city, or device location. The default location is Riyadh. |
| latitude, longitude, timezone | Decimal coordinates and an IANA zone, e.g. `Asia/Riyadh`. Device location uses the browser's geolocation permission and the device's configured time zone. It falls back to saved values. |
| method | Muslim World League, Umm al-Qura, ISNA, Egyptian, Karachi, Tehran, Jafari, France, Russia, Malaysia, and Singapore. Select the convention separately from the city. |
| school, sunrise | 0 standard Asr or 1 Hanafi. Sunrise adds a sixth event. |
| highLatitude, polarFallback | Angle-based, middle-of-night, one-seventh, or astronomical twilight only. Choose an estimate at 48.5° in the same hemisphere or show unavailable times when sunrise or sunset cannot be computed. |
| midnight, duhaOffset, imsakOffset, tahajjud | The Daily times panel shows the midnight midpoint from sunset to the next Fajr, or to sunrise if selected. Midnight always appears in the day-cycle timeline as the end of Isha. Duha starts 15 minutes after astronomical sunrise by default. Imsak is a reminder 10 minutes before adjusted Fajr by default. Tahajjud adds the last third of the night. |
| prohibited, zawalMinutes, sunsetMinutes | Show the times to avoid voluntary prayer (default on, 10 and 15 minutes). |
| fridayMode, ramadanMode | Emphasize Friday Dhuhr with the Jumu’ah label and prioritize Imsak/Suhoor or Iftar during Ramadan. Jumu’ah shows the calculated start of Dhuhr. Set iqamah offsets separately. |
| hijriCalendar, hijriCorrection, hijriSunset, numerals | Umm al-Qura or Islamic civil, correction of −2 to +2 calendar days, optional sunset rollover, and Latin or Arabic-Indic digits. |
| leftLanguage, rightLanguage | English (en) or Arabic (ar), selectable independently for the clock and timeline. |
| adjustments | Minute offsets per named event, from −60 to +60. |
| iqamahOffsets | Optional offsets in minutes after each obligatory prayer start. An empty field or `null` disables that countdown. |
| format, font, scale | 12 or 24 as strings, mono/sans/serif, 75–135 percent. |
| textColor, accentColor | Six-digit hex colors for the wallpaper text and countdown. |
| appearance.aesthetic, appearance.ornaments | `ottoman` (default), `minimal`, `manuscript` or `led`. Saved `celestial` presets now open as `ottoman`. Ornaments toggles decorative arches, bands and corners. |
| scene | `{ background, color, image, motion, pattern, patternOpacity }`. background: `sky` (default), `pattern`, `courtyard`, `adaptive-local`, `adaptive`, `solid` or `custom` (with `image`, a relative path or https URL). motion: `full`, `subtle`, `off`. pattern: `none`, `khatam`, `girih`, `rumi-grid`; patternOpacity 0–1. The older top-level `background` key (`courtyard`, `adaptive-local`, `adaptive`, `black`) is still read when `scene` is absent. |

The courtyard photo is by elif sa. It loads from Pexels and falls back to a gradient when offline. [Photo on Pexels](https://www.pexels.com/photo/majestic-view-of-ottoman-style-mosque-in-istanbul-41144947/) · [Pexels license](https://www.pexels.com/license/)

The studio reads the previous saved settings and portable `config.js` files, including numeric method IDs and `autoLocation`. The optional online landscapes request public-domain National Park Service photographs from Wikimedia Commons without sending the configured coordinates. File names and photographer credits are in `scene.js` (`SalahScene.LANDSCAPES`). [MediaWiki imageinfo API](https://www.mediawiki.org/wiki/API:Imageinfo)

## Asset slots

The project ships no raster artwork of its own: the geometry, arches, skies and icons are drawn in code.
[`assets/slots.js`](assets/slots.js) lets you plug in your own files — `heroImage`, `ogImage`,
`favicon`, `icon192`, `icon512`, `iconMaskable`, `wallpaperBackground`, `courtyardImage` and
matching credit slots. All are `null` by default and everything works without them.
[`assets/README.md`](assets/README.md) lists the size, format and purpose of each slot with
verified public-domain / CC sources (Wikimedia Commons, The Met Open Access).

## Architecture

| Part | Files | Notes |
| --- | --- | --- |
| Engine | `src/**` → `dist/engine.js` (global `MiqatEngine`) | TypeScript bundled by esbuild: prayer schedule and context, prohibited windows, `getDayCycle`, `buildTimetable` + CSV/ICS writers, share codec, config normalizers and `AESTHETICS`, LED renderer. Tested with `node --test`. |
| Wallpaper | `wallpaper.html`, `wallpaper.js`, `wallpaper.css`, `scene.js`, `ornaments.js`, `snapshot.js` | `SalahWallpaper.mount()` → `{ update, stop, setClock, render, snapshot }`; `SalahScene` draws the canvas backgrounds and gallery thumbnails. |
| Studio | `index.html`, `studio.css`, `studio.js`, `studio/*.js`, `export.js` | Vanilla JS, no framework. `studio.js` owns the config and exposes `window.MiqatStudio` (config, `onChange`, `replace`, `applyAesthetic`, `toast`, dialogs) to feature modules: `theme`, `hero`, `geometry`, `scrubber`, `gallery`, `share`, `png`, `pwa`. |
| Export | `export.js`, `bundle-assets.js` (generated) | Builds the wallpaper ZIP in the browser from base64-embedded files, so downloads work offline and from `file://`. |
| Build | `build.py` | Bundles the engine, copies the studio and wallpaper, embeds the ZIP payload, applies build-time slots, writes `miqat-wallpaper.zip`, and stamps `sw.js` with a content hash and precache list. |
| Offline | `sw.js`, `manifest.webmanifest` | Network-first for the page, cache-first for versioned files; old caches are deleted on activation. |

## LED display

In **Look**, choose **LED dots** or **Clean vector**, a preset, and a split, centered, sidebar, or minimal layout. Open **LED elements** under **Display mode** to choose which widgets use dots. The clock digits are selected by default. **LED styling** sets dot shape, size, spacing, glow, colors, brightness, gradients, and clock motion. Its **Style** picker lets a widget override global settings. Classic 5×7 and seven-segment faces cover Latin clock digits. Arabic-Indic clock digits and text are sampled from the selected font. Short previews prioritize the clock and timeline in the centered layout.

The [renderer](src/renderer/index.ts) keeps the HTML controls and accessible text in place. It shapes text in a local canvas, samples it into dots, caches the resulting masks and static canvas stamps, and repaints the parts that change. The **Performance** controls set a 30 FPS ceiling for the LED renderer by default. Low power updates the display every two seconds, limits paint to 10 FPS and 1× pixel density, and disables glow and clock animation. The renderer pauses for hidden documents and out-of-view previews, and follows reduced-motion preferences.

| Idle standalone wallpaper | Main-thread CPU equivalent | Canvas updates |
| --- | ---: | --- |
| Visible, default split LED preset | 5.9% of one core | Largest cleared region was 1.8% of the viewport |
| Visible, low power | 3.0% of one core | Six clears in 12 seconds |
| Simulated hidden document | Below 0.1% of one core | Zero clears |

Measured over 12 seconds per state on a Ryzen 9 7940HS in headless Brave 158 using software rendering, 1440×900 at 1× pixel density. This baseline predates the reminders card. The figures report DevTools main-thread task time divided by elapsed time. Total browser CPU, GPU utilization, and native wallpaper-host performance require separate measurements.

Fraunces (instanced at Soft 100, Wonky on) and Hanken Grotesk are bundled under their included OFL notices. The subset Miqat Mono, Miqat Naskh, and Miqat Kufi fonts derive from Noto Sans Mono, Noto Naskh Arabic UI, and Noto Kufi Arabic. Their OpenType shaping and mark positioning are retained. The bitmap numerals were drawn for Miqat. [Bundled Noto license](fonts/noto-OFL.txt) · [Noto documentation](https://notofonts.github.io/noto-docs/website/use/)

## Contextual reminders

The card beneath the clock draws from [19 curated entries](src/content/reminders.json) bundled with the wallpaper. Open a card to read the Arabic and English alongside its reference, grading, and any prescribed repeat count. Pin a card to keep it across prayer windows and reloads. **Look → Reminders** sets the language and rotation interval, disables the card, or clears the pin. Studio exports include those settings.

Reminders follow the local prayer schedule, weekday, and corrected Hijri calendar. Newly opening high-priority windows can switch the card immediately. Within a window, the default eight-minute rotation favors eligible entries shown least recently. Post-prayer prompts start five minutes after scheduled iqamah, or five minutes after the calculated prayer start when no iqamah offset is configured. The app uses times from the schedule to cue reminders.

The [content review notes](docs/reminder-review.md) cover translation, grading, trigger conventions, and entries held for review. The dataset is pending project author review before release. Source links open only when selected.

## Calculation and validation

The [prayer-times module](src/prayer-times/index.ts) wraps the vendored MIT-licensed [PrayTime implementation](vendor/praytime.js). It produces absolute timestamps that can be displayed in any supported location time zone. Visible prayer starts use nearest-minute rounding before per-prayer offsets. The Hijri calendar uses the unrounded sunset instant, independently of Maghrib offsets. When Umm al-Qura is selected, Isha uses 120 minutes after calculated Maghrib on Ramadan evenings and 90 otherwise. The selected Hijri calendar and correction determine those evenings independently of the display rollover toggle. [PrayTimes calculation methods](https://praytimes.org/docs/calculation)

The progress indicator follows the calculated starts of consecutive prayers, with Fajr ending at sunrise and Isha's displayed window ending at the next Fajr. The separate Islamic midnight and last-third times are also available in Daily times. Published schedules may apply different twilight methods and safety margins. Imsak is a configurable early reminder. The calculated Hijri date can differ from local moon-sighting announcements.

Run `npm run typecheck` and `npm test` to check the engine. The [comparison fixtures](tests/timetables.json) reference the published rows and use unadjusted engine output. Values below are **calculated minus published prayer start**, in minutes. London uses the MWL angle-based preset for comparison with the separate London Unified convention. The mosque documents sunrise, Dhuhr, and Maghrib margins and uses Hizbul Ulama for twilight. Summer Isha differed by 44 minutes, so the MWL preset cannot reproduce this timetable. [East London Mosque methodology](https://www.eastlondonmosque.org.uk/prayer-times-and-calendar-explained)

| City and source | Local date | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Riyadh, [Alhabib’s calculated Umm al-Qura timetable](https://www.al-habib.info/prayer-time/for/Saudi%20Arabia/Riyadh%2C%20Riyadh/NT_vBiI9G92Xrl7iFlRtaDqaB/2026/) | 2026-06-21 | +1 | +1 | −3 | −1 | −2 | −2 |
| Riyadh, Alhabib | 2026-12-01 | +1 | 0 | −4 | −1 | −1 | −1 |
| London, [East London Mosque](https://www.eastlondonmosque.org.uk/Handlers/Download.ashx?IDMF=0a9e5418-6204-4d81-a374-9b7836148e2d) | 2026-06-21 | −10 | +3 | −5 | 0 | −4 | +44 |
| London, East London Mosque | 2026-12-02 | −17 | +3 | −5 | −1 | −4 | +14 |
| Singapore, [MUIS](https://isomer-user-content.by.gov.sg/48/f989baef-c5eb-440e-b3bb-874626a0664e/Prayer%20timetable%202026.pdf) | 2026-06-21 | −1 | −1 | −2 | 0 | 0 | 0 |
| Singapore, MUIS | 2026-12-02 | 0 | −1 | −2 | −1 | 0 | −1 |

Asr in the table uses the Standard school. London’s Hanafi Asr differed by 0 minutes on June 21 and −2 minutes on December 2. Test envelopes reflect the published differences for these sampled dates and conventions.


## Credits

- Fonts: Fraunces and Hanken Grotesk (SIL OFL); Miqat Mono, Miqat Naskh and Miqat Kufi are subsets of Noto Sans Mono, Noto Naskh Arabic UI and Noto Kufi Arabic (SIL OFL). Licences are in `fonts/`.
- Prayer calculation: [PrayTime](vendor/praytime.js) (MIT).
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT), vendored in `vendor-studio/`.
- Courtyard photo: elif sa on [Pexels](https://www.pexels.com/photo/majestic-view-of-ottoman-style-mosque-in-istanbul-41144947/).
- Online landscapes: U.S. National Park Service photographs (public domain) via Wikimedia Commons; individual credits in `scene.js`.
- Hero skyline: [Mosque Silhouette Vectors by Vecteezy](https://www.vecteezy.com/free-vector/mosque-silhouette).
- Geometric patterns, arches, skies and the brand mark are generated in code.

## Reporting bugs

Choose **Report a bug** or press **Ctrl+Shift+.** (**⌘+Shift+.** on Mac).
Describe how to reproduce the problem and optionally select a category. Review the logs before sending.
The app keeps up to 40 events in this tab, including connection or load failures and selected actions.
The preview adds the UTC time, browser version and viewport size. Reloading clears the history and draft.

**Send report** emails the developer privately through the site's Cloudflare Worker and Resend.
The description goes through as typed, so omit private details. Uncheck **Include recent logs**
to leave diagnostics out of all three actions. **Copy** and **Download** work locally without sending.
Email is available on the published site once the Worker is configured.
