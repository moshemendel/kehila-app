# -*- coding: utf-8 -*-
"""Turns ElevenLabs recordings into the wavs + manifest the recorder expects.
    python scripts/import_guide_narration.py gabbai-1-prayers
Reads assets/guides/<name>/narration-el/<scene id>.(mp3|wav|m4a), trims the silences, writes narration/."""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from make_resident_narration import tighten

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
name = sys.argv[1]
src = os.path.join(ROOT, "assets", "guides", name, "narration-el")
out = os.path.join(ROOT, "assets", "guides", name, "narration")
os.makedirs(out, exist_ok=True)
scenes = json.load(open(os.path.join(ROOT, "tools", "guides", "guides", name + ".json"), encoding="utf-8"))["scenes"]
man, missing = {}, []
for sc in scenes:
    f = [p for p in glob.glob(os.path.join(src, sc["id"] + ".*"))]
    if not f: missing.append(sc["id"]); continue
    man[sc["id"]] = round(tighten(f[0], os.path.join(out, sc["id"] + ".wav")), 3)
    print(sc["id"], man[sc["id"]])
if missing: sys.exit("missing recordings: " + ", ".join(missing))
json.dump(man, open(os.path.join(out, "manifest.json"), "w"), indent=1)
