# Asset slots

The project ships **no raster artwork of its own**. The built-in artwork combines code-drawn geometry
and skies with a [Vecteezy mosque skyline](https://www.vecteezy.com/free-vector/mosque-silhouette)
vector in the studio hero. The slots below let you swap in your own files without touching any code.

## How to use a slot

1. Put the file in this `assets/` folder (for example `assets/hero.jpg`), or host it anywhere on
   `https://`.
2. Open `assets/slots.js` and set the slot to the path or URL, e.g.
   `heroImage: "assets/hero.jpg",`.
3. Add a credit when the licence asks for one (CC BY / CC BY-SA always do). A credit slot accepts a
   string (`"Photo: Jane Doe, CC BY-SA 4.0"`) or an object
   (`{ text: "Photo: Jane Doe, CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:…" }`).
4. Rebuild (`python3 build.py`) for build-time slots; runtime slots apply on the next reload.

Every slot is `null` by default and **all code works with every slot left `null`**: each one falls
back to the built-in artwork or the documented public photo. Images placed in `assets/`
are copied into `dist/` and into the wallpaper ZIP by `build.py`. If a slot points to a file that
does not exist, the build prints a warning and keeps the default.

Remote images must allow cross-origin use (`upload.wikimedia.org` does) — otherwise the
studio's PNG export cannot include them and falls back to the gradient. When in doubt, download
the file into `assets/` and use the relative path.

## Slots

| Slot | Read by | Recommended file | Default when `null` |
| --- | --- | --- | --- |
| `heroImage` | studio (`studio/hero.js`, runtime) | portrait JPEG/WebP, ≥ 1600 × 2000, < 600 KB | code-drawn sky and star lattice behind the Vecteezy mosque skyline |
| `heroImageCredit` | studio (runtime) | string or `{ text, url }` | — (shown in the hero and the footer credits when `heroImage` is set) |
| `ogImage` | `build.py` → `<meta property="og:image">` | 1200 × 630 PNG/JPEG, < 1 MB; use an absolute `https://` URL for social sites | no social preview image |
| `favicon` | `build.py` → `<link rel="icon">` | SVG, or 48 × 48 PNG | `brand.svg` (code-drawn khatam star) |
| `icon192` | `build.py` → manifest icon + `apple-touch-icon` | 192 × 192 PNG | `brand.svg` (`sizes: any`) |
| `icon512` | `build.py` → manifest icon | 512 × 512 PNG | `brand.svg` |
| `iconMaskable` | `build.py` → manifest icon (`purpose: maskable`) | 512 × 512 PNG, artwork inside the central 80 % | none |
| `wallpaperBackground` | wallpaper (`scene.js`, runtime) | landscape JPEG/WebP, ≥ 2560 × 1440 (≥ 1170 × 2532 portrait for phones) | used only by the “Your image” scene when no image was uploaded; otherwise that scene shows the procedural sky |
| `wallpaperBackgroundCredit` | wallpaper (runtime) | string or `{ text, url }` | no credit line |
| `courtyardImage` | wallpaper (`scene.js`, runtime) | landscape JPEG/WebP, ≥ 2560 × 1440 | Pexels photo “Majestic view of Ottoman-style mosque in Istanbul” by elif sa ([Pexels licence](https://www.pexels.com/license/)), loaded online; offline the scene falls back to a gradient |
| `courtyardImageCredit` | wallpaper (runtime) | string or `{ text, url }` | the Pexels credit above |

Icons (`favicon`, `icon192`, `icon512`, `iconMaskable`) have no photo source: export
`brand.svg` to PNG at the listed sizes with any vector editor (Inkscape: *File → Export*) if you
want PNG icons for older Android launchers.

A background uploaded in the studio is different from these slots: it lives in your browser
(IndexedDB) and is written into the downloaded ZIP as `assets/background.<ext>`, with
`scene.image` in `config.js` pointing at it.

## Suggested public sources

All verified to exist on 2026-12-07 through the
[Wikimedia Commons API](https://commons.wikimedia.org/w/api.php) and the
[Met Collection API](https://metmuseum.github.io/). Check the file page for the current licence
before use and keep the attribution. CC BY-SA images require the credit *and* the licence name.

### `heroImage` (portrait)

- **Sultan Ahmet Mosque, February 2013** — Arild Vågen, CC BY-SA 3.0, 3788 × 4420.
  Page: <https://commons.wikimedia.org/wiki/File:Sultan_Ahmet_Mosque_February_2013.jpg>
  File: <https://upload.wikimedia.org/wikipedia/commons/0/0e/Sultan_Ahmet_Mosque_February_2013.jpg>
  Credit: `"Photo: Arild Vågen, CC BY-SA 3.0, via Wikimedia Commons"`
- **Edirne Selimiye Mosque courtyard 051** — Dosseman, CC BY-SA 4.0, 4111 × 6352.
  Page: <https://commons.wikimedia.org/wiki/File:Edirne_Selimiye_Mosque_Courtyard_051.jpg>
  File: <https://upload.wikimedia.org/wikipedia/commons/4/42/Edirne_Selimiye_Mosque_Courtyard_051.jpg>

### `courtyardImage` and `ogImage` (landscape)

- **Courtyard of the Süleymaniye Mosque, Istanbul 001** — Moonik, CC BY-SA 3.0, 4075 × 2842.
  Page: <https://commons.wikimedia.org/wiki/File:Courtyard_of_the_S%C3%BCleymaniye_Mosque,_Istanbul,_Turkey_001.jpg>
  File: <https://upload.wikimedia.org/wikipedia/commons/e/e4/Courtyard_of_the_S%C3%BCleymaniye_Mosque%2C_Istanbul%2C_Turkey_001.jpg>
- **Edirne Selimiye Mosque courtyard in 2017 (3155)** — Dosseman, CC BY-SA 4.0, 4928 × 3280.
  Page: <https://commons.wikimedia.org/wiki/File:Edirne_Selimiye_Mosque_Courtyard_in_2017_3155.jpg>
  File: <https://upload.wikimedia.org/wikipedia/commons/e/e1/Edirne_Selimiye_Mosque_Courtyard_in_2017_3155.jpg>
- **Interior of Sultan Ahmed Mosque 01** — Ank Kumar, CC BY-SA 4.0, 6000 × 4000.
  Page: <https://commons.wikimedia.org/wiki/File:Interior_of_Sultan_Ahmed_Mosque,_Istanbul,_Turkey_(Ank_Kumar)_01.jpg>

For `ogImage`, crop one of these to 1200 × 630 and keep the credit in the page footer.

### `wallpaperBackground` (tilework, quiet enough to sit behind text)

- **Tile Panel, Iznik, second half 16th century** — The Met, Open Access (CC0 / public domain),
  object 447013.
  Page: <https://www.metmuseum.org/art/collection/search/447013>
  File: <https://images.metmuseum.org/CRDImages/is/original/DT11978.jpg>
  Credit: `"Tile panel, Iznik, 16th c. — The Metropolitan Museum of Art (CC0)"`
- **Tile Panel with Wavy-vine Design, 16th–17th century** — The Met, Open Access (CC0).
  Page: <https://www.metmuseum.org/art/collection/search/447608>
  File: <https://images.metmuseum.org/CRDImages/is/original/DP240309.jpg>
- **Rüstem Pasha Mosque tiles (Istanbul Rustem Pasha 229)** — Dosseman, CC BY-SA 4.0, 6064 × 3855.
  Page: <https://commons.wikimedia.org/wiki/File:Istanbul_Rustem_Pasha_229.jpg>
  File: <https://upload.wikimedia.org/wikipedia/commons/4/49/Istanbul_Rustem_Pasha_229.jpg>

Tile photos are busy; lower the wallpaper's display contrast with the scene's pattern opacity or
pick a darker crop so the clock stays readable.

To verify another Commons file yourself:

```
https://commons.wikimedia.org/w/api.php?action=query&titles=File:NAME.jpg&prop=imageinfo&iiprop=url|extmetadata&format=json
```
