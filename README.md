# Miqat

A configurable live prayer wallpaper and GitHub Pages studio based on Salah Waybar. Two passed events sit above the next prayer, and upcoming events sit below it. The schedule rotates across midnight using real dates. The ASCII hourglass empties and changes colour over the interval between events.

## Open the studio

Run `python3 build.py`, then open `dist/index.html` in a browser. The built studio works directly from disk, including downloads. For HTTP, run `python3 -m http.server --directory dist 8000` and open `http://localhost:8000`. The project has no build dependencies beyond Python 3.

## Use the wallpaper

Choose **Download wallpaper**, extract the ZIP into a dedicated directory, and open its `index.html`. In Wallpaper Engine, drag the extracted HTML entry point onto **Create Wallpaper**. Lively Wallpaper can import the ZIP. These desktop applications use their own copy of imported files. Edit the active copy of `config.js` and reload it when making later changes.

For Hyprland or Sway, run `python3 wayland.py` in the extracted directory. The launcher opens a click-through background on each monitor, using GTK 3, gtk-layer-shell, WebKit2GTK 4.1, PyGObject and Pycairo. Press Ctrl+C in its terminal to stop it. Set coordinates in the studio before exporting for hosts without location permission.

[Wallpaper Engine web wallpaper guide](https://docs.wallpaperengine.io/en/web/first/gettingstarted.html) · [Lively web wallpapers](https://github.com/lively-community/lively/wiki)

## Configure

All wallpaper settings are available in the studio and in `config.js`. The preview persists edits in the browser. **Export config** downloads a replacement configuration. The ZIP contains the selected settings, the renderer, the calculation library, local fonts and their licenses.

| Setting | Values |
| --- | --- |
| location, latitude, longitude | Display label and decimal coordinates. Defaults to Riyadh. |
| timezone, autoLocation | IANA zone, e.g. Asia/Riyadh. Device location uses browser permission and the device's configured zone. Saved values are the wallpaper host's fallback. |
| method | AlAdhan IDs 1 Karachi, 2 ISNA, 3 Muslim World League, 4 Umm al-Qura, 5 Egyptian. |
| school, sunrise | 0 standard Asr or 1 Hanafi. Sunrise adds a sixth event. |
| adjustments | Minute offsets per named event, from −60 to +60. |
| source | aladhan for cached online timings plus local fallback, or local for on-device calculation. |
| format, font, scale | 12 or 24 as strings, mono/sans/serif, 75–135 percent. |
| textColor, accentColor, fullColor, emptyColor | Six-digit hex colours. The hourglass interpolates between the two endpoints. |
| background | adaptive or black. Adaptive follows the next event, with a dawn scene for Fajr and a sunset scene for Maghrib. |

Online mode sends the configured coordinates to AlAdhan. A cached three-day schedule covers midnight and date changes. Offline mode uses PrayTime with angle-based high-latitude adjustment and substitutes 48.5° in the same hemisphere when the solar cycle is unavailable. Local calculations and published schedules may differ.

The landscape renderer requests public-domain US National Park Service photographs through the Wikimedia Commons imageinfo API. It immediately draws a local landscape while a photograph loads or when offline. File titles and photographer credits are recorded in `background.js`.

[AlAdhan API](https://aladhan.com/prayer-times-api) · [PrayTime](https://praytimes.org/) · [MediaWiki imageinfo API](https://www.mediawiki.org/wiki/API:Imageinfo)

## GitHub Pages

Push the project to the repository's `main` branch. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**. Run the **Deploy Miqat to GitHub Pages** workflow; later pushes to `main` deploy automatically. All asset links are relative so the site can be hosted at a project URL.

[GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
