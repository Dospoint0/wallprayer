# Hourglass archive

[hourglass.patch](hourglass.patch) restores the ASCII animation, LED renderer support, display controls, and related documentation from commit `3ec635a`. The studio and wallpaper ZIP are built without the archive.

From the repository root, run `git apply --check docs/archive/hourglass.patch` to check that the patch still fits the current code. Then run `git apply docs/archive/hourglass.patch` to restore the feature.
