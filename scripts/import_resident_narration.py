# -*- coding: utf-8 -*-
"""Imports ElevenLabs clips (h1.mp3 ... end.mp3) from assets/promo/resident/narration-eleven
into wav + manifest.json, trimming dead air at the ends but keeping the voice's own pauses."""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from make_resident_narration import tighten, ROOT
from resident_promo_script import LINES

src_dir = os.path.join(ROOT, "assets", "promo", "resident", "elevenlabs_voice")
d = os.path.join(ROOT, "assets", "promo", "resident", "narration-eleven")
os.makedirs(d, exist_ok=True)
man = {}
for sid, text in LINES:
    src = [p for p in glob.glob(os.path.join(src_dir, sid + ".*"))]
    src = [p for p in src if p.lower().endswith((".mp3", ".wav", ".m4a", ".ogg", ".flac"))]
    if not src:
        sys.exit("missing clip: %s.* in %s" % (sid, src_dir))
    p = src[0]
    out = os.path.join(d, sid + ".norm.wav")
    dur = tighten(p, out, keep=0.45, min_gap=0.9)
    os.replace(out, os.path.join(d, sid + ".wav"))
    man[sid] = {"text": text, "dur": round(dur, 3)}
    print(sid, man[sid]["dur"])
json.dump(man, open(os.path.join(d, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
