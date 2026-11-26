# -*- coding: utf-8 -*-
"""Scene-by-scene adb screen recording of the app. Each scene = one clip assets/guides/<name>/app-raw/<id>.mp4"""
import os, subprocess, time
import phone
from phone import ADB, sh, nodes, tap, swipe

class Rec:
    def __init__(self, name):
        self.name = name
        self.dir = os.path.join(phone.ROOT, "assets/guides", name, "app-raw")
        os.makedirs(self.dir, exist_ok=True)
        sh("settings", "put", "system", "show_touches", "1")

    def scene(self, sid, fn, lead=1.0, tail=1.5):
        remote = f"/sdcard/{sid}_{int(time.time())}.mp4"
        p = subprocess.Popen([ADB, "shell", "screenrecord", "--bit-rate", "6000000", "--time-limit", "170", remote])
        time.sleep(1.5 + lead)
        fn()
        time.sleep(tail)
        sh("pkill", "-INT", "screenrecord"); p.wait(timeout=20); time.sleep(1.5)
        dst = os.path.join(self.dir, sid + ".mp4")
        if os.path.exists(dst): os.remove(dst)
        subprocess.run([ADB, "pull", remote, dst], capture_output=True); sh("rm", "-f", remote)
        assert os.path.exists(dst), "pull failed " + sid
        print("scene", sid, "done", flush=True)

def find(s, exact=False):
    for t, x, y in nodes():
        if (t == s) if exact else (s in t): return x, y
    return None

def press(s, exact=False, wait=1.6):
    return phone.tap_text(s, exact=exact, wait=wait)

def scroll_to(s, exact=False, tries=10, down=True):
    """Slow human-looking scroll on the right margin until text s is visible, then centre it."""
    for _ in range(tries):
        pos = find(s, exact)
        if pos and 400 < pos[1] < 1900: return pos
        if down: sh("input", "swipe", "1050", "1700", "1050", "900", "900")
        else: sh("input", "swipe", "1050", "900", "1050", "1700", "900")
        time.sleep(1.2)
    return None

def type_text(s, wait=1.0):
    sh("input", "text", s.replace(" ", "%s")); time.sleep(wait)

import base64
IME_ADB = "com.android.adbkeyboard/.AdbIME"
IME_ORIG = "com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME"
def ime(on): sh("ime", "set", IME_ADB if on else IME_ORIG)
def type_he(s, wait=1.0):
    b = base64.b64encode(s.encode("utf-8")).decode()
    sh("am", "broadcast", "-a", "ADB_INPUT_B64", "--es", "msg", b); time.sleep(wait)

def _wheel(x, steps):
    """steps>0: move value down (earlier numbers), <0 up. 132px per step, slow drag."""
    d = 1 if steps > 0 else -1; n = abs(steps)
    while n > 0:
        k = min(n, 5)
        y1, y2 = (1650, 1650 + 132 * k) if d > 0 else (2050, 2050 - 132 * k)
        sh("input", "swipe", str(x), str(y1), str(x), str(y2), "2500"); time.sleep(1.0); n -= k

def set_time(h, m, cur=(0, 0)):
    """Wheel time picker (opened already). hour wheel x=433, minute x=648; wheel wraps."""
    dh = (cur[0] - h) % 24; dh = dh if dh <= 12 else dh - 24
    dm = (cur[1] - m) % 60; dm = dm if dm <= 30 else dm - 60
    _wheel(433, dh); _wheel(648, dm)
    press("אישור", exact=True, wait=1.5)
