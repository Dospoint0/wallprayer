"""Build a portable studio and its wallpaper download payload with Python 3."""
import base64
import json
import shutil
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "dist"
ASSETS = [
    "wallpaper.html", "wallpaper.css", "fonts.css", "icons.js",
    "background.js", "wallpaper.js", "vendor/praytime.js", "INSTALL.txt",
    "project.json", "LivelyInfo.json", "wayland.py", "images/ottoman-courtyard.webp",
]
ASSETS.extend(str(file.relative_to(ROOT)) for file in sorted((ROOT / "fonts").glob("*")))
OUT.mkdir(exist_ok=True)
subprocess.run([
    "node", "-e",
    """require('esbuild').buildSync({
      entryPoints: ['src/engine.ts'], bundle: true, format: 'iife',
      globalName: 'MiqatEngine', outfile: 'dist/engine.js', target: 'es2022',
    });""",
], cwd=ROOT, check=True)
for name in ["studio.css", "studio.js", "config.js", "export.js", "brand.svg", *ASSETS]:
    dest = OUT / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / name, dest)
wallpaper_assets = [*ASSETS, "engine.js"]
payload = {name: base64.b64encode((OUT / name).read_bytes()).decode() for name in wallpaper_assets}
(OUT / "bundle-assets.js").write_text("window.MIQAT_ASSETS=" + json.dumps(payload) + ";\n")
markup = (ROOT / "index.html").read_text().replace(
    '<script src="export.js">', '<script src="bundle-assets.js"></script><script src="export.js">'
)
(OUT / "index.html").write_text(markup)
(OUT / ".nojekyll").touch()
with ZipFile(OUT / "miqat-wallpaper.zip", "w", compression=ZIP_DEFLATED) as archive:
    for name in [*wallpaper_assets, "config.js"]:
        archive.write(OUT / name, "index.html" if name == "wallpaper.html" else name)
print("Built dist/index.html and dist/miqat-wallpaper.zip")
