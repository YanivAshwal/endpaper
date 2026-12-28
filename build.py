#!/usr/bin/env python3
"""Builds both editions from src/ into dist/.

  endpaper-<version>.zip      for addons.mozilla.org (Firefox and Zen, no spaces)
  endpaper-zen-<version>.xpi  for Zen, with spaces and per-space dividers

The editions have different IDs on purpose: with one ID, the store would
"update" the Zen edition to the store edition and spaces would vanish.
"""
import json, zipfile
from pathlib import Path

ROOT = Path(__file__).parent
SRC, DIST = ROOT / "src", ROOT / "dist"
ZEN_ID = "endpaper-zen@bookmarks.addon"
REPO = "YanivAshwal/endpaper"


def build(edition):
    manifest = json.loads((SRC / "manifest.json").read_text())
    if edition == "zen":
        manifest["name"] = "Endpaper for Zen"
        manifest["browser_specific_settings"]["gecko"]["id"] = ZEN_ID
        # Zen checks this file for new versions, since the store can't host this edition.
        manifest["browser_specific_settings"]["gecko"]["update_url"] = f"https://raw.githubusercontent.com/{REPO}/main/updates.json"
        link = f"https://github.com/{REPO}/releases/download/v{manifest['version']}/endpaper-zen-{manifest['version']}.xpi"
        updates = {"addons": {ZEN_ID: {"updates": [{"version": manifest["version"], "update_link": link}]}}}
        (ROOT / "updates.json").write_text(json.dumps(updates, indent=2) + "\n")
    else:
        del manifest["experiment_apis"]
    version = manifest["version"]
    out = DIST / (f"endpaper-zen-{version}.xpi" if edition == "zen" else f"endpaper-{version}.zip")
    out.unlink(missing_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(p for p in SRC.rglob("*") if p.is_file() and not p.name.startswith(".")):
            name = path.relative_to(SRC).as_posix()
            if edition == "store" and name.startswith("zen/"):
                continue
            data = path.read_bytes()
            if name == "manifest.json":
                data = json.dumps(manifest, indent=2, ensure_ascii=False).encode()
            elif name == "edition.js" and edition == "zen":
                data = data.replace(b'"store"', b'"zen"')
            z.writestr(name, data)
    print(out.relative_to(ROOT), f"{out.stat().st_size // 1024} KB")


DIST.mkdir(exist_ok=True)
build("store")
build("zen")
