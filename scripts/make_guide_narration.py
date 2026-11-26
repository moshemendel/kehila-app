# -*- coding: utf-8 -*-
"""Narration for a how-to guide.
    python scripts/make_guide_narration.py tools/guides/guides/gabbai-console.json [voice] [rate]
Reads {"scenes":[{"id","text"}]}, writes assets/guides/<name>/narration/*.wav + manifest.json."""
import asyncio, json, os, sys
import edge_tts
sys.path.insert(0, os.path.dirname(__file__))
from make_resident_narration import tighten, VOICES

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

async def main(path, voice="avri", rate="-4%"):
    name = os.path.splitext(os.path.basename(path))[0]
    out = os.path.join(ROOT, "assets", "guides", name, "narration")
    os.makedirs(out, exist_ok=True)
    man = {}
    for sc in json.load(open(path, encoding="utf-8"))["scenes"]:
        mp3 = os.path.join(out, sc["id"] + ".mp3")
        await edge_tts.Communicate(sc["text"], VOICES[voice], rate=rate).save(mp3)
        man[sc["id"]] = round(tighten(mp3, os.path.join(out, sc["id"] + ".wav")), 3)
        print(sc["id"], man[sc["id"]])
    json.dump(man, open(os.path.join(out, "manifest.json"), "w"), indent=1)

if __name__ == "__main__":
    a = sys.argv[1:]
    asyncio.run(main(*a))
