# -*- coding: utf-8 -*-
"""Netivot pitch narration with ElevenLabs (male voice Nimrod). Key is read from kehila-app/.env, never printed.
   python make_netivot_eleven_short.py  -> eleven-short/<n>_<scene>.mp3, manifest-eleven-short.json"""
import json, os, re, subprocess, sys, urllib.request, urllib.error
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
VOICE = "ZiofZHcEBTn5sRySe5h8"  # Nimrod - Warm & Confident
KEY = [l.split("=",1)[1].strip().strip('"') for l in open(os.path.join(ROOT,".env"),encoding="utf-8") if l.startswith("ELEVENLABS_API_KEY=")][0]
src = open(os.path.join(HERE,"make_netivot_narration.py"),encoding="utf-8").read()
SCRIPT = json.load(open(os.path.join(HERE,"narration_short.json"),encoding="utf-8"))  # short version (v4)
os.makedirs(os.path.join(HERE,"eleven-short"), exist_ok=True); man = {}
def dur(p): return float(subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p],capture_output=True,text=True).stdout)
ONLY = sys.argv[1:]
for i,(sid,text) in enumerate(SCRIPT,1):
    if ONLY and sid not in ONLY: continue
    body = json.dumps({"text":text,"model_id":"eleven_v3","language_code":"he","voice_settings":{"stability":0.5,"similarity_boost":0.8}}).encode()
    req = urllib.request.Request("https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=mp3_44100_128"%VOICE, body, {"xi-api-key":KEY,"Content-Type":"application/json"})
    try: audio = urllib.request.urlopen(req, timeout=120).read()
    except urllib.error.HTTPError as e: print(sid, "HTTP", e.code, e.read()[:300].decode("utf-8","replace")); sys.exit(1)
    p = os.path.join(HERE,"eleven-short","%d_%s.mp3"%(i,sid)); open(p,"wb").write(audio); man[sid]=round(dur(p),2); print(sid, man[sid])
json.dump({"voice":"Nimrod","voice_id":VOICE,"model":"eleven_v3","durations":man}, open(os.path.join(HERE,"manifest-eleven-short.json"),"w"), indent=1)
print("total %.1fs"%sum(man.values()))
