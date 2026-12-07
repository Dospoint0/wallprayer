# Hourglass archive

[hourglass.patch](hourglass.patch) restores the ASCII animation, LED renderer support, display controls, and related documentation from commit `3ec635a`. The studio and wallpaper ZIP are built without the archive.

From the repository root, run `git apply --check docs/archive/hourglass.patch` to check that the patch still fits the current code. Then run `git apply docs/archive/hourglass.patch` to restore the feature.

# Timetable & Under the hood archive

[sections.patch](sections.patch) restores the studio's section III (Timetable: monthly table, print stylesheet, CSV and `.ics` downloads, and the Prayer alerts card) and section IV (Under the hood), together with their navigation and footer links, styles, the `studio/timetable.js` and `studio/notify.js` modules, the service worker's notification-click handler, and the related README and manifest text, as of commit `9bb8bbd`. The engine functions `buildTimetable`, `timetableToCSV` and `timetableToICS` were not archived and remain in `MiqatEngine`. The studio is built without these sections.

The patch was written right after the sections were removed and before the later studio redesign, so its `index.html`, `studio.css` and README hunks have the pre-redesign context. From the repository root, run `git apply --check docs/archive/sections.patch` to check that the patch still fits the current code, then `git apply docs/archive/sections.patch` to restore the sections. If the check fails because the studio has changed since, `git apply --reject docs/archive/sections.patch` restores the two modules and applies every hunk that still fits, leaving `.rej` files for the markup and styles to merge by hand.

# Celestial archive

[celestial.patch](celestial.patch) restores the "Celestial" aesthetic as of commit `9bb8bbd`: its entry in `AESTHETICS`/`AESTHETIC_NAMES` (`src/config/appearance.ts`), the sun-path arc widget (`.wall-sunpath` markup and drawing code in `wallpaper.js`, its styles and the celestial layout rules in `wallpaper.css`), the scene's disc-less sun for that look (`scene.js`), the snapshot hook for the arc SVG (`snapshot.js`), the dev-query example in `wallpaper.html`, and the matching tests. The shared sky scene stays in `scene.js`, because Ottoman uses it. While the look is archived, saved configs with `appearance.aesthetic: "celestial"` open as Ottoman (`normalizeAestheticName`, `RETIRED_AESTHETICS`); the patch removes that mapping again.

The patch was written right after celestial was removed and before the wallpaper's later event, LED-board and chrome changes, so some `wallpaper.js`/`wallpaper.css` hunks have the earlier context. From the repository root, run `git apply --check docs/archive/celestial.patch`; if it fits, `git apply docs/archive/celestial.patch` restores the look. If it no longer applies cleanly, run `git apply --3way docs/archive/celestial.patch` on a clean restoration branch and resolve conflicts. Alternatively, `git apply --reject docs/archive/celestial.patch` applies the matching hunks and writes the remaining ones to `.rej` files for manual merging. Run `npm test` after restoring the style.

Both archives can also be inspected in their original working context without applying either patch: `git worktree add --detach ../miqat-archive-preview 9bb8bbd`.
