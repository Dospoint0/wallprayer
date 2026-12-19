"""Build the portable Prayer Wallpaper Studio (PWA) and its wallpaper download payload with Python 3.

Usage: python3 build.py [--out DIR]   (default DIR: dist)

* Bundles src/engine.ts → engine.js with esbuild (global MiqatEngine).
* Wallpaper payload = every local file referenced by wallpaper.html plus fonts, docs and
  the asset slots. It is embedded in bundle-assets.js (so the studio can build a ZIP with
  the visitor's config offline) and also written to miqat-wallpaper.zip.
* Studio = index.html + every local file it references + studio modules + assets/.
* Build-time asset slots (ogImage, favicon, icon192, icon512, iconMaskable) are read from
  assets/slots.js and injected into index.html / manifest.webmanifest when the file exists.
* sw.js gets a content-hash VERSION and the full PRECACHE list for offline use.
"""
import base64
import hashlib
import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "dist"
if "--out" in sys.argv:
    OUT = Path(sys.argv[sys.argv.index("--out") + 1]).resolve()


class Refs(HTMLParser):
    """Collect local src/href references from an HTML file."""

    def __init__(self):
        super().__init__()
        self.refs = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        ref = attrs.get("src") if tag in ("script", "img") else attrs.get("href") if tag == "link" else None
        if ref and not re.match(r"^(?:[a-z]+:|//|#)", ref):
            self.refs.append(ref.split("?")[0].split("#")[0])


def local_refs(name):
    parser = Refs()
    parser.feed((ROOT / name).read_text(encoding="utf-8"))
    return parser.refs


def existing(names):
    seen, out = set(), []
    for name in names:
        if name not in seen and (ROOT / name).is_file():
            seen.add(name)
            out.append(name)
    return out


def tree(directory, pattern="*"):
    base = ROOT / directory
    return [str(p.relative_to(ROOT)) for p in sorted(base.rglob(pattern)) if p.is_file()] if base.is_dir() else []


GENERATED = {"engine.js", "bundle-assets.js"}

# ── Wallpaper payload (ZIP) ─────────────────────────────────────────────────────
wallpaper_refs = [ref for ref in local_refs("wallpaper.html") if ref not in GENERATED and ref != "config.js"]
ASSETS = existing([
    "wallpaper.html", *wallpaper_refs, "assets/slots.js", "assets/README.md",
    "vendor/praytime.js", "INSTALL.txt", "project.json", "LivelyInfo.json", "wayland.py",
])
ASSETS += [name for name in tree("fonts") if name not in ASSETS]
# Source archives are not runtime assets and should not be published or precached.
asset_files = [name for name in tree("assets") if not name.endswith(".zip")]
# Owner-supplied wallpaper slot files (images placed under assets/) ship with the ZIP.
ASSETS += [name for name in asset_files if name not in ASSETS and not name.endswith((".md", ".js"))]
missing = [ref for ref in wallpaper_refs if not (ROOT / ref).is_file()]
if missing:
    print("warning: wallpaper.html references missing files:", ", ".join(missing))

# ── Studio ──────────────────────────────────────────────────────────────────────
studio_refs = [ref for ref in local_refs("index.html") if ref not in GENERATED]
STUDIO = existing([
    *studio_refs, "studio.css", "studio.js", "config.js", "export.js", "brand.svg", "snapshot.js",
    *tree("studio", "*.js"), *tree("vendor-studio"), *asset_files,
])
missing = [ref for ref in studio_refs if not (ROOT / ref).is_file() and ref != "manifest.webmanifest"]
if missing:
    print("warning: index.html references missing files:", ", ".join(missing))

OUT.mkdir(parents=True, exist_ok=True)
subprocess.run([
    "node", "-e",
    f"""require('esbuild').buildSync({{
      entryPoints: ['src/engine.ts'], bundle: true, format: 'iife',
      globalName: 'MiqatEngine', outfile: {json.dumps(str(OUT / 'engine.js'))}, target: 'es2022',
    }});""",
], cwd=ROOT, check=True)
for name in [*STUDIO, *ASSETS]:
    dest = OUT / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / name, dest)

wallpaper_assets = [*ASSETS, "engine.js"]
payload = {name: base64.b64encode((OUT / name).read_bytes()).decode() for name in wallpaper_assets}
(OUT / "bundle-assets.js").write_text("window.MIQAT_ASSETS=" + json.dumps(payload) + ";\n")

# ── Build-time asset slots ──────────────────────────────────────────────────────
slots = {}
slots_file = ROOT / "assets" / "slots.js"
if slots_file.is_file():
    for key, value in re.findall(r"^\s*(\w+):\s*\"([^\"]+)\"", slots_file.read_text(encoding="utf-8"), re.M):
        slots[key] = value


def slot(key):
    value = slots.get(key)
    if not value:
        return None
    if value.startswith("https://") or (ROOT / value).is_file():
        return value
    print(f"warning: slot {key} points to missing file {value}; using the default")
    return None


markup = (ROOT / "index.html").read_text(encoding="utf-8").replace(
    '<script src="export.js">', '<script src="bundle-assets.js"></script><script src="export.js">'
)
if slot("ogImage"):
    markup = markup.replace(
        "<!-- @og-image -->",
        f'<meta property="og:image" content="{slot("ogImage")}" /><meta name="twitter:card" content="summary_large_image" />',
    )
if slot("favicon"):
    markup = markup.replace('<link rel="icon" href="brand.svg" type="image/svg+xml" />', f'<link rel="icon" href="{slot("favicon")}" />')
if slot("icon192"):
    markup = markup.replace('<link rel="apple-touch-icon" href="brand.svg" />', f'<link rel="apple-touch-icon" href="{slot("icon192")}" />')
(OUT / "index.html").write_text(markup, encoding="utf-8")

manifest = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
extra_icons = [
    {"src": slot(key), "sizes": size, "type": "image/png", **({"purpose": "maskable"} if key == "iconMaskable" else {})}
    for key, size in (("icon192", "192x192"), ("icon512", "512x512"), ("iconMaskable", "512x512"))
    if slot(key)
]
manifest["icons"] = [*manifest.get("icons", []), *extra_icons]
(OUT / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
(OUT / ".nojekyll").touch()

with ZipFile(OUT / "miqat-wallpaper.zip", "w", compression=ZIP_DEFLATED) as archive:
    for name in [*wallpaper_assets, "config.js"]:
        archive.write(OUT / name, "index.html" if name == "wallpaper.html" else name)

# ── Service worker: versioned precache of everything the studio needs offline ──
# Use this build's inputs, not the output directory: incremental builds may still
# contain obsolete files from another branch or a previously enabled feature.
precache = sorted(
    name for name in {*STUDIO, *ASSETS, *GENERATED, "index.html", "manifest.webmanifest"}
    if Path(name).name != "README.md" and not name.endswith(("-OFL.txt", "LICENSE.txt"))
)
digest = hashlib.sha256()
for name in precache:
    digest.update(name.encode())
    digest.update((OUT / name).read_bytes())
version = digest.hexdigest()[:12]
sw = (ROOT / "sw.js").read_text(encoding="utf-8")
sw = sw.replace('const VERSION = "dev";', f'const VERSION = "{version}";', 1)
sw = sw.replace("const PRECACHE = [];", "const PRECACHE = " + json.dumps(["./", *precache]) + ";", 1)
(OUT / "sw.js").write_text(sw, encoding="utf-8")
print(f"Built {OUT}/index.html and {OUT}/miqat-wallpaper.zip (sw {version}, {len(precache)} precached files)")
