# -*- coding: utf-8 -*-
"""Records the app's login screen on the USB-connected phone (adb screenrecord) with the demo gabbai account.
    python tools/guides/app-login.py        -> assets/guides/common-login/app-login.mp4 (+ marks)
The phone must be signed out and showing the login screen. Restores the 'show touches' setting."""
import json, os, subprocess, time
ADB = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
cred = json.load(open(os.path.join(ROOT, "assets/guides/credentials.local.json")))["gabbai"]
def adb(*a, bg=False):
    f = subprocess.Popen if bg else subprocess.run
    return f([ADB, *a])
def sh(*a): adb("shell", *a)
def tap(x, y): sh("input", "tap", str(x), str(y))
out = os.path.join(ROOT, "assets/guides/common-login"); os.makedirs(out, exist_ok=True)
prev = subprocess.run([ADB, "shell", "settings", "get", "system", "show_touches"], capture_output=True, text=True).stdout.strip()
sh("settings", "put", "system", "show_touches", "1")
marks = {}
try:
    rec = adb("shell", "screenrecord", "--time-limit", "90", "--bit-rate", "8000000", "/sdcard/login.mp4", bg=True)
    t0 = time.time(); time.sleep(5); marks["login_screen_shown"] = time.time() - t0
    tap(540, 880); time.sleep(1.2); marks["email_tap"] = time.time() - t0
    sh("input", "text", cred["email"]); time.sleep(1)
    tap(540, 1210); time.sleep(1.0)
    sh("input", "keyevent", "KEYCODE_MOVE_END"); sh("input", "keyevent", "--longpress", *(["KEYCODE_DEL"] * 30))  # clear any leftover
    sh("input", "text", cred["password"]); time.sleep(1.2)
    sh("input", "keyevent", "KEYCODE_BACK"); time.sleep(0.8)   # close keyboard
    marks["login_tap"] = time.time() - t0
    tap(540, 1540); time.sleep(9); marks["after_login"] = time.time() - t0
    sh("pkill", "-l", "SIGINT", "screenrecord"); rec.wait(timeout=30)
finally:
    sh("settings", "put", "system", "show_touches", prev if prev in ("0", "1") else "0")
time.sleep(1.5)
adb("pull", "/sdcard/login.mp4", os.path.join(out, "app-login.mp4")); sh("rm", "/sdcard/login.mp4")
json.dump(marks, open(os.path.join(out, "app-login-marks.json"), "w"), indent=1)
print(marks)
