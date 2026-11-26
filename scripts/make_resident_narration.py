# -*- coding: utf-8 -*-
"""Synthesises the resident promo narration with Microsoft neural voices (edge-tts)."""
import asyncio, json, os, subprocess, sys
import edge_tts
sys.path.insert(0, os.path.dirname(__file__))
from resident_promo_script import LINES

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {"avri": "he-IL-AvriNeural", "hila": "he-IL-HilaNeural"}

def dur(path):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                          "-of", "csv=p=0", path]).decode().strip())

SR = 44100

def tighten(src, dst, keep=0.26, min_gap=0.40, thr=0.012):
    """Neural TTS leaves ~1s of air at every full stop. Shorten any pause longer
    than min_gap to `keep` seconds, trim the ends, and write mono 44.1k wav."""
    import numpy as np
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", src, "-f", "f32le", "-ac", "1",
                                   "-ar", str(SR), "-"])
    x = np.frombuffer(raw, dtype=np.float32)
    win = int(SR * 0.01)
    env = np.sqrt(np.convolve(x * x, np.ones(win) / win, mode="same"))
    loud = env > thr
    idx = np.flatnonzero(loud)
    x = x[idx[0]:idx[-1] + 1]; loud = loud[idx[0]:idx[-1] + 1]
    out, i, n = [], 0, len(x)
    while i < n:
        j = i
        while j < n and loud[j] == loud[i]:
            j += 1
        seg = x[i:j]
        if not loud[i] and len(seg) > min_gap * SR:
            k = int(keep * SR)
            seg = seg[:k // 2 + k % 2].copy() if False else np.concatenate([seg[:k // 2], seg[-(k - k // 2):]])
        out.append(seg)
        i = j
    y = np.concatenate(out)
    f = int(SR * 0.008)
    y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    import wave
    with wave.open(dst, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return len(y) / SR

async def main(voice, rate):
    out = os.path.join(ROOT, "assets", "promo", "resident", "narration-" + voice)
    os.makedirs(out, exist_ok=True)
    man = {}
    for sid, text in LINES:
        p = os.path.join(out, sid + ".mp3")
        await edge_tts.Communicate(text, VOICES[voice], rate=rate).save(p)
        d = tighten(p, os.path.join(out, sid + ".wav"))
        man[sid] = {"text": text, "dur": round(d, 3)}
        print(sid, man[sid]["dur"])
    json.dump(man, open(os.path.join(out, "manifest.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)

if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "avri", sys.argv[2] if len(sys.argv) > 2 else "+0%"))
