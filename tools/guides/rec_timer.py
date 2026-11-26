# -*- coding: utf-8 -*-
"""Small always-on-top recording timer. Usage: rec_timer.py <video> <scene>. Closes itself when scrcpy exits."""
import sys, os, json, time, subprocess, tkinter as tk
video, scene = sys.argv[1], sys.argv[2]
root_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
target = None
try:
    m = json.load(open(os.path.join(root_dir, "assets/guides", video, "narration/manifest.json"), encoding="utf-8"))
    target = m.get(scene)
except Exception: pass

def scrcpy_alive():
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq scrcpy.exe", "/NH"], capture_output=True, text=True,
                         creationflags=0x08000000).stdout
    return "scrcpy.exe" in out

w = tk.Tk(); w.title("REC"); w.attributes("-topmost", True); w.geometry("260x110+30+30"); w.configure(bg="#101820")
lbl = tk.Label(w, text="00:00", font=("Segoe UI", 38, "bold"), fg="#ff4d4d", bg="#101820"); lbl.pack(pady=(8, 0))
sub = tk.Label(w, text=f"{scene}" + (f"  |  קריינות {target:.0f} ש'" if target else ""), font=("Segoe UI", 11), fg="#cfd8e3", bg="#101820"); sub.pack()
t0 = time.time(); started = False

def tick():
    global started
    alive = scrcpy_alive()
    if alive: started = True
    if started and not alive: w.destroy(); return
    e = int(time.time() - t0)
    lbl.config(text=f"{e // 60:02d}:{e % 60:02d}")
    if target:
        lbl.config(fg="#4dd47a" if e < target else "#ffb84d")
    w.after(1000, tick)
tick(); w.mainloop()
