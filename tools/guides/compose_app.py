# -*- coding: utf-8 -*-
"""Composes a phone guide: python tools/guides/compose_app.py gabbai-app-1-prayers
Each scene clip is sped up (or last-frame-held) to narration length + padding; narration is mixed in; subtitles in a bar under the phone."""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
name = sys.argv[1]
D = os.path.join(ROOT, "assets/guides", name)
subprocess.run([sys.executable, os.path.join(ROOT, "scripts/import_guide_narration.py"), name], check=True, stdout=subprocess.DEVNULL)
guide = json.load(open(os.path.join(ROOT, "tools/guides/guides", name + ".json"), encoding="utf-8"))
man = json.load(open(os.path.join(D, "narration/manifest.json")))
LEAD, PAD = 0.35, 0.9
W, H, BAR = 720, 1460, 240            # phone area 720x1460 (cropped, 1080x2190 -> scale 2/3) + subtitle bar
def dur(p): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout)
def ts(s): return f"{int(s//3600)}:{int(s%3600//60):02d}:{s%60:05.2f}"
ass = f"[Script Info]\nScriptType: v4.00+\nPlayResX: {W}\nPlayResY: {H+BAR}\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV\nStyle: D,Segoe UI,34,&H00FFFFFF,&H00000000,&H00000000,1,1,0,0,2,30,30,22\n\n[Events]\nFormat: Layer,Start,End,Style,Text\n"
ins, parts, adel, t0 = [], [], [], 0.0
for i, sc in enumerate(guide["scenes"]):
    sid = sc["id"]; clip = os.path.join(D, "app-raw", sid + ".mp4"); n = man[sid]
    T = n + LEAD + PAD; d = dur(clip); f = min(max(d / T, 1.0), 10.0)
    ins += ["-i", clip]
    parts.append(f"[{i}:v]fps=30,crop=1080:2190:0:0,scale={W}:{H},setpts=PTS/{f:.4f},tpad=stop_mode=clone:stop_duration={T:.1f},trim=duration={T:.3f},setpts=PTS-STARTPTS[v{i}]")
    ass += f"Dialogue: 0,{ts(t0+LEAD)},{ts(t0+LEAD+n)},D,‏{sc['text']}‏\n"
    adel.append((sid, int((t0 + LEAD) * 1000))); t0 += T
    print(f"{sid}: clip {d:.1f}s -> {T:.1f}s (x{f:.1f})")
open(os.path.join(D, "subs.ass"), "w", encoding="utf-8-sig").write(ass)
n_sc = len(adel)
for sid, _ in adel: ins += ["-i", os.path.join(D, "narration", sid + ".wav")]
fc = ";".join(parts) + ";" + "".join(f"[v{i}]" for i in range(n_sc)) + f"concat=n={n_sc}:v=1:a=0[vc];[vc]pad={W}:{H+BAR}:0:0:0x101820,subtitles=subs.ass[v];"
fc += ";".join(f"[{n_sc+i}:a]adelay={ms}|{ms}[a{i}]" for i, (_, ms) in enumerate(adel)) + ";" + "".join(f"[a{i}]" for i in range(n_sc)) + f"amix=inputs={n_sc}:normalize=0[a]"
out = os.path.join(ROOT, "assets/guides/out", name + ".mp4"); os.makedirs(os.path.dirname(out), exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-t", f"{t0:.2f}", out], cwd=D, check=True)
print(out, f"{t0:.0f}s")
