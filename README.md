# Miqat

A configurable live prayer wallpaper and GitHub Pages studio based on Salah Waybar. The clock, timeline, Hijri date, and hourglass can be displayed as an LED panel or in clean vector mode. Prayer calculation runs on-device.

## Open the studio

[Open Miqat on GitHub Pages](https://dospoint0.github.io/wallprayer/).

Install Node.js 24 and Python 3, then run `npm ci` and `python3 build.py` from the repository root. Open `dist/index.html` in a browser. For HTTP, run `python3 -m http.server --directory dist 8000` and open `http://localhost:8000`. The built studio and wallpaper archives also work directly from disk without Node, Python, or a connection.

## Use the wallpaper

Choose **Download wallpaper**, extract the ZIP into a dedicated directory, and open its `index.html`. In Wallpaper Engine, drag the extracted HTML entry point onto **Create Wallpaper**. Lively Wallpaper can import the ZIP. These desktop applications use their own copy of imported files. Edit the active copy of `config.js` and reload it when making later changes.

For Hyprland or Sway, run `python3 wayland.py` in the extracted directory. The launcher opens a click-through background on each monitor, using GTK 3, gtk-layer-shell, WebKit2GTK 4.1, PyGObject and Pycairo. Press Ctrl+C in its terminal to stop it. Set coordinates in the studio before exporting for hosts without location permission.

[Wallpaper Engine web wallpaper guide](https://docs.wallpaperengine.io/en/web/first/gettingstarted.html) · [Lively web wallpapers](https://github.com/lively-community/lively/wiki)

## Configure

All wallpaper settings are available in the studio and in `config.js`. The preview persists edits in the browser. **Export config** downloads a replacement configuration. The ZIP contains the selected settings, the renderer, the calculation library, local fonts and their licenses.

| Setting | Values |
| --- | --- |
| locationMode, location, cityId | Manual coordinates, a bundled city, or device location. The default location is Riyadh. |
| latitude, longitude, timezone | Decimal coordinates and an IANA zone, e.g. `Asia/Riyadh`. Device location uses the browser's geolocation permission and the device's configured time zone. It falls back to saved values. |
| method | Muslim World League, Umm al-Qura, ISNA, Egyptian, Karachi, Tehran, Jafari, France, Russia, Malaysia, and Singapore. Select the convention separately from the city. |
| school, sunrise | 0 standard Asr or 1 Hanafi. Sunrise adds a sixth event. |
| highLatitude, polarFallback | Angle-based, middle-of-night, one-seventh, or astronomical twilight only. Choose an estimate at 48.5° in the same hemisphere or show unavailable times when sunrise or sunset cannot be computed. |
| midnight, duhaOffset, imsakOffset, tahajjud | The Daily times panel shows the midnight midpoint from sunset to the next Fajr, or to sunrise if selected. The `off` value omits midnight from the timeline. Duha starts 15 minutes after astronomical sunrise by default. Imsak is a reminder 10 minutes before adjusted Fajr by default. Tahajjud display is optional. |
| fridayMode, ramadanMode | Emphasize Friday Dhuhr with the Jumu’ah label and prioritize Imsak/Suhoor or Iftar during Ramadan. Jumu’ah shows the calculated start of Dhuhr. Set iqamah offsets separately. |
| hijriCalendar, hijriCorrection, hijriSunset, numerals | Umm al-Qura or Islamic civil, correction of −2 to +2 calendar days, optional sunset rollover, and Latin or Arabic-Indic digits. |
| leftDisplay, leftLanguage, rightLanguage | hourglass, clock, or both, with English (en) or Arabic (ar) selectable independently on each side. |
| adjustments | Minute offsets per named event, from −60 to +60. |
| iqamahOffsets | Optional offsets in minutes after each obligatory prayer start. An empty field or `null` disables that countdown. |
| format, font, scale | 12 or 24 as strings, mono/sans/serif, 75–135 percent. |
| textColor, accentColor, fullColor, emptyColor | Six-digit hex colours. The hourglass interpolates between the two endpoints. |
| background | `courtyard` for an Ottoman mosque photo with a gradient fallback, `adaptive-local` for offline colors, `adaptive` for online landscapes, or `black`. Adaptive backgrounds follow the current prayer interval, including the change at sunrise. |

The default courtyard photo is by elif sa. It loads from Pexels and falls back to a sand-and-blue gradient when offline. [Photo on Pexels](https://www.pexels.com/photo/majestic-view-of-ottoman-style-mosque-in-istanbul-41144947/) · [Pexels license](https://www.pexels.com/license/)

The studio reads the previous saved settings and portable `config.js` files, including numeric method IDs and `autoLocation`. Prayer calculation happens on-device. The optional online landscapes request public-domain National Park Service photographs from Wikimedia Commons without sending the configured coordinates. File names and photographer credits are in `background.js`. [MediaWiki imageinfo API](https://www.mediawiki.org/wiki/API:Imageinfo)

## LED display

In **Appearance**, choose **LED dots** or **Clean vector**, a preset, and a split, centered, sidebar, or minimal layout. Open **LED elements** under **Display mode** to choose which widgets use dots. The clock digits and hourglass artwork are selected by default. **LED styling** sets dot shape, size, spacing, glow, colors, brightness, gradients, and clock motion. Its **Style** picker lets a widget override global settings. Classic 5×7 and seven-segment faces cover Latin clock digits. Arabic-Indic clock digits and text are sampled from the selected font. Short previews prioritize the clock and timeline in the centered layout.

The [renderer](src/renderer/index.ts) keeps the HTML controls and accessible text in place. It shapes text in a local canvas, samples it into dots, caches the resulting masks and static canvas stamps, and repaints the parts that change. The **Performance** controls set a 30 FPS ceiling by default. Low power updates the display every two seconds, limits paint to 10 FPS and 1× pixel density, and disables glow and clock animation. The renderer pauses for hidden documents and out-of-view previews, and follows reduced-motion preferences.

| Idle standalone wallpaper | Main-thread CPU equivalent | Canvas updates |
| --- | ---: | --- |
| Visible, default split LED preset | 5.9% of one core | Largest cleared region was 1.8% of the viewport |
| Visible, low power | 3.0% of one core | Six clears in 12 seconds |
| Simulated hidden document | Below 0.1% of one core | Zero clears |

Measured over 12 seconds per state on a Ryzen 9 7940HS in headless Brave 158 using software rendering, 1440×900 at 1× pixel density. This baseline predates the reminders card. The figures report DevTools main-thread task time divided by elapsed time. Total browser CPU, GPU utilization, and native wallpaper-host performance require separate measurements.

DM Sans and Instrument Serif are bundled under their included OFL notices. The subset Miqat Mono, Miqat Naskh, and Miqat Kufi fonts derive from Noto Sans Mono, Noto Naskh Arabic UI, and Noto Kufi Arabic. Their OpenType shaping and mark positioning are retained. The bitmap numerals were drawn for Miqat. [Bundled Noto license](fonts/noto-OFL.txt) · [Noto documentation](https://notofonts.github.io/noto-docs/website/use/)

## Contextual reminders

The card beneath the clock draws from [19 curated entries](src/content/reminders.json) bundled with the wallpaper. It sits below the hourglass when the clock is hidden. Open a card to read the Arabic and English alongside its reference, grading, and any prescribed repeat count. Pin a card to keep it across prayer windows and reloads. **Appearance → Reminders** sets the language and rotation interval, disables the card, or clears the pin. Studio exports include those settings.

Reminders follow the local prayer schedule, weekday, and corrected Hijri calendar. Newly opening high-priority windows can switch the card immediately. Within a window, the default eight-minute rotation favors eligible entries shown least recently. Post-prayer prompts start five minutes after scheduled iqamah, or five minutes after the calculated prayer start when no iqamah offset is configured. The app uses times from the schedule to cue reminders.

The [content review notes](docs/reminder-review.md) cover translation, grading, trigger conventions, and entries held for review. The dataset is pending project author review before release. Source links open only when selected.

## Calculation and validation

The [prayer-times module](src/prayer-times/index.ts) wraps the vendored MIT-licensed [PrayTime implementation](vendor/praytime.js). It produces absolute timestamps that can be displayed in any supported location time zone. Visible prayer starts use nearest-minute rounding before per-prayer offsets. The Hijri calendar uses the unrounded sunset instant, independently of Maghrib offsets. When Umm al-Qura is selected, Isha uses 120 minutes after calculated Maghrib on Ramadan evenings and 90 otherwise. The selected Hijri calendar and correction determine those evenings independently of the display rollover toggle. [PrayTimes calculation methods](https://praytimes.org/docs/calculation)

The progress indicator follows the calculated starts of consecutive prayers, with Fajr ending at sunrise and Isha's displayed window ending at the next Fajr. The separate Islamic midnight and last-third times are also available in Daily times. Published schedules may apply different twilight methods and safety margins. Imsak is a configurable early reminder. The calculated Hijri date can differ from local moon-sighting announcements.

Run `npm run typecheck` and `npm test` to check the engine. The [comparison fixtures](tests/timetables.json) reference the published rows and use unadjusted engine output. Values below are **Miqat minus published prayer start**, in minutes. London uses the MWL angle-based preset for comparison with the separate London Unified convention. The mosque documents sunrise, Dhuhr, and Maghrib margins and uses Hizbul Ulama for twilight. Summer Isha differed by 44 minutes, so the MWL preset cannot reproduce this timetable. [East London Mosque methodology](https://www.eastlondonmosque.org.uk/prayer-times-and-calendar-explained)

| City and source | Local date | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Riyadh, [Alhabib’s calculated Umm al-Qura timetable](https://www.al-habib.info/prayer-time/for/Saudi%20Arabia/Riyadh%2C%20Riyadh/NT_vBiI9G92Xrl7iFlRtaDqaB/2026/) | 2026-06-21 | +1 | +1 | −3 | −1 | −2 | −2 |
| Riyadh, Alhabib | 2026-12-01 | +1 | 0 | −4 | −1 | −1 | −1 |
| London, [East London Mosque](https://www.eastlondonmosque.org.uk/Handlers/Download.ashx?IDMF=0a9e5418-6204-4d81-a374-9b7836148e2d) | 2026-06-21 | −10 | +3 | −5 | 0 | −4 | +44 |
| London, East London Mosque | 2026-12-02 | −17 | +3 | −5 | −1 | −4 | +14 |
| Singapore, [MUIS](https://isomer-user-content.by.gov.sg/48/f989baef-c5eb-440e-b3bb-874626a0664e/Prayer%20timetable%202026.pdf) | 2026-06-21 | −1 | −1 | −2 | 0 | 0 | 0 |
| Singapore, MUIS | 2026-12-02 | 0 | −1 | −2 | −1 | 0 | −1 |

Asr in the table uses the Standard school. London’s Hanafi Asr differed by 0 minutes on June 21 and −2 minutes on December 2. Test envelopes reflect the published differences for these sampled dates and conventions.

## GitHub Pages

Push the project to the repository's `main` branch. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**. Run the **Deploy Miqat to GitHub Pages** workflow; later pushes to `main` deploy automatically. All asset links are relative so the site can be hosted at a project URL.

[GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
