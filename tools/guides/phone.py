# -*- coding: utf-8 -*-
"""adb helpers for driving the app on the USB phone: dump UI, tap by text, screenshot, login/logout."""
import json, os, re, subprocess, time, xml.etree.ElementTree as ET
ADB = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def sh(*a): return subprocess.run([ADB, "shell", *a], capture_output=True, text=True, encoding="utf-8").stdout
def nodes():
    sh("uiautomator", "dump", "/sdcard/ui.xml")
    xml = subprocess.run([ADB, "exec-out", "cat", "/sdcard/ui.xml"], capture_output=True).stdout.decode("utf-8", "replace")
    out = []
    for n in ET.fromstring(xml[xml.index("<"):]).iter("node"):
        t = n.get("text") or n.get("content-desc") or ""
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds", ""))
        if m and t: x1, y1, x2, y2 = map(int, m.groups()); out.append((t, (x1 + x2) // 2, (y1 + y2) // 2))
    return out
def texts(): return [t for t, _, _ in nodes()]
def tap(x, y): sh("input", "tap", str(x), str(y))
def tap_text(s, exact=False, wait=1.5):
    for t, x, y in nodes():
        if (t == s) if exact else (s in t):
            tap(x, y); time.sleep(wait); return True
    return False
def shot(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True).stdout)
def back(): sh("input", "keyevent", "KEYCODE_BACK"); time.sleep(1)

def creds(role): return json.load(open(os.path.join(ROOT, "assets/guides/credentials.local.json")))[role]
def has(s): return any(s in t for t in texts())
def swipe(x1, y1, x2, y2, ms=350): sh("input", "swipe", str(x1), str(y1), str(x2), str(y2), str(ms)); time.sleep(1)

def login(role):
    c = creds(role)
    tap(540, 880); time.sleep(0.8); sh("input", "text", c["email"]); time.sleep(0.6)
    tap(540, 1210); time.sleep(0.8); sh("input", "keyevent", "KEYCODE_MOVE_END")
    sh("input", "keyevent", *(["KEYCODE_DEL"] * 30)); sh("input", "text", c["password"]); time.sleep(0.8)
    back(); tap(540, 1540); time.sleep(10)

def go_profile():
    for _ in range(4):
        if tap_text("פרופיל", exact=True, wait=2.5): return True
        swipe(200, 680, 900, 680)
    return False

def logout():
    go_profile()
    for _ in range(6):
        if tap_text("התנתקות", exact=True, wait=1.5): break
        swipe(540, 1900, 540, 700)
    tap_text("התנתק", exact=True, wait=5)

def shots_for(role):
    d = os.path.join(ROOT, "assets/guides/app-shots", role); n = 0
    def s(name):
        nonlocal n; n += 1; shot(os.path.join(d, f"{n:02d}-{name}.png"))
    sh("am", "start", "-n", "com.mmapps.kehilapp/.MainActivity"); time.sleep(2)
    s("home")
    go_profile()
    for _ in range(4): swipe(540, 700, 540, 1900, 250)
    s("profile")
    clean = lambda t: re.sub(r"[-]", "", t).strip(" ,")
    rows = [r for r in dict.fromkeys(clean(t) for t in texts()) if re.match(r"^(ניהול|דיווחים)", r) and r != "ניהול"]
    print(role, "rows:", rows)
    for r in rows:
        if not tap_text(r, wait=3.5): continue
        s("manage"); swipe(540, 1700, 540, 700); s("manage-scrolled")
        back(); time.sleep(1)

def _bright(path):
    from PIL import Image, ImageStat
    return ImageStat.Stat(Image.open(path).convert("L").resize((60, 130))).mean[0]

def shot_ok(path, wait=75):
    """Screenshot once the screen isn't black (biometric prompt up = secure window renders black)."""
    end = time.time() + wait
    while time.time() < end:
        shot(path)
        if _bright(path) > 40: return True
        time.sleep(2)
    return False

def capture_role(role):
    """After login: profile shots, then every management row (list, first item, scrolls). Needs one fingerprint approval."""
    d = os.path.join(ROOT, "assets/guides/app-shots", role)
    for f in os.listdir(d) if os.path.isdir(d) else []: os.remove(os.path.join(d, f))
    n = 0
    def s(name, wait=3):
        nonlocal n; n += 1; p = os.path.join(d, f"{n:02d}-{name}.png")
        if not shot_ok(p, wait): os.remove(p); n -= 1; return False
        return True
    sh("am", "start", "-n", "com.mmapps.kehilapp/.MainActivity"); time.sleep(2)
    s("home"); go_profile(); time.sleep(2)
    for _ in range(4): swipe(540, 700, 540, 1900, 250)
    s("profile")
    clean = lambda t: re.sub(r"[-]", "", t).strip(" ,")
    rows = [r for r in dict.fromkeys(clean(t) for t in texts()) if re.match(r"^(ניהול|דיווחים)", r) and r != "ניהול"]
    print(role, "rows:", rows, flush=True)
    for r in rows:
        if not tap_text(r, wait=2): continue
        if not s("manage", 90): print("not unlocked:", r); back(); continue
        swipe(540, 1700, 540, 700); s("manage-scrolled"); swipe(540, 700, 540, 1700)
        tap(540, 795); time.sleep(3)
        if s("detail"):
            for _ in range(3): swipe(540, 1700, 540, 600); s("detail-scroll")
            back()
        back(); time.sleep(1)
