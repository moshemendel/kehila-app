# -*- coding: utf-8 -*-
"""
Resident-facing promo for Kehila: a ~60s vertical (1080x1920) spot with kinetic
Hebrew type, a cold open that names the problem, the "official source" reveal,
a tour of the modules, synthesised sound design, ducked music and narration.

    python scripts/make_resident_narration.py avri +10%   # once: voice clips
    python scripts/make_resident_promo.py                 # -> assets/promo/kehila-resident-promo-avri.mp4
    python scripts/make_resident_promo.py --voice hila
    python scripts/make_resident_promo.py --still 20,31   # dump frames (seconds) to look at

Frames are drawn with Pillow and piped to ffmpeg; Hebrew goes through
python-bidi because this Pillow build has no raqm.
"""
import argparse
import json
import math
import os
import random
import subprocess
import sys
import wave
from functools import lru_cache

import numpy as np
from bidi.algorithm import get_display
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
from scipy.signal import butter, lfilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "booklet", "raw")
CLEAN = os.path.join(ROOT, "assets", "booklet", "raw_clean")
PROMO = os.path.join(ROOT, "assets", "promo")
RES = os.path.join(PROMO, "resident")
MUSIC = os.path.join(PROMO, "music-track.mp3")

W, H, FPS, SR = 1080, 1920, 30, 44100
WIDE = False


def set_mode(wide):
    global W, H, WIDE
    WIDE = wide
    W, H = (1920, 1080) if wide else (1080, 1920)
    BG.clear()

NAVY_DEEP, NAVY = (12, 29, 56), (27, 58, 107)
GOLD, GOLD_LT = (217, 180, 74), (244, 214, 122)
INK, INK_2, MUTED = (255, 255, 255), (195, 208, 228), (137, 150, 171)
RED, GREEN = (232, 96, 96), (74, 196, 140)

F_HEAD = "C:/Windows/Fonts/gishabd.ttf"
F_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
F_REG = "C:/Windows/Fonts/segoeui.ttf"

OPT = {"cta": "", "city": ""}


# ---------------------------------------------------------------- basics
def rtl(s):
    return get_display(s)


@lru_cache(None)
def fnt(path, size):
    return ImageFont.truetype(path, size)


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def e_out(p):
    p = clamp(p)
    return 1 - (1 - p) ** 3


def e_inout(p):
    p = clamp(p)
    return 3 * p * p - 2 * p ** 3


def e_back(p, c=1.70158):
    p = clamp(p)
    return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2


def lerp(a, b, t):
    return a + (b - a) * t


def mix(c1, c2, t):
    return tuple(int(lerp(a, b, t)) for a, b in zip(c1, c2))


@lru_cache(maxsize=8192)
def txt(text, path, size, fill):
    """Tight RGBA sprite of one RTL string (4px pad each side)."""
    f = fnt(path, size)
    s = rtl(text)
    w = int(math.ceil(f.getlength(s))) + 8
    h = int(size * 1.5)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((4, int(size * 0.14)), s, font=f, fill=tuple(fill) + (255,))
    return im


def put(base, spr, x, y, a=1.0, s=1.0, anchor="tl"):
    if s != 1.0:
        spr = spr.resize((max(1, int(spr.width * s)), max(1, int(spr.height * s))), Image.BILINEAR)
    if anchor == "c":
        x, y = x - spr.width // 2, y - spr.height // 2
    elif anchor == "tc":
        x -= spr.width // 2
    elif anchor == "tr":
        x -= spr.width
    x, y = int(x), int(y)
    if a >= 0.999:
        base.paste(spr, (x, y), spr)
    elif a > 0.004:
        al = ImageChops.multiply(spr.getchannel("A"), Image.new("L", spr.size, int(255 * a)))
        base.paste(spr, (x, y), al)


def wrap(text, path, size, maxw):
    f = fnt(path, size)
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if f.getlength(rtl(t)) <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def words(base, lines, cx, y, path, size, fill, t, t0, stag=0.1, lh=1.18, rise=38, dur=0.4,
          align="center", right=None):
    """Word-by-word reveal, first word of a line enters first from the right."""
    n, gap = 0, int(size * 0.27)
    for line in lines:
        sp = [txt(w, path, size, fill) for w in line.split()]
        total = sum(s.width - 8 for s in sp) + gap * (len(sp) - 1)
        xr = (cx + total // 2) if align == "center" else right
        acc = 0
        for s in sp:
            p = clamp((t - (t0 + n * stag)) / dur)
            if p > 0:
                put(base, s, xr - acc - (s.width - 8) - 4, y + (1 - e_out(p)) * rise, a=e_out(p))
            acc += s.width - 8 + gap
            n += 1
        y += int(size * lh)
    return y


# ---------------------------------------------------------------- backgrounds
def _grad(top, bot, glow=None, gxy=(540, 1300), gr=900, ga=0.22):
    yy = np.linspace(0, 1, H)[:, None, None]
    a = np.array(top, dtype=np.float32)[None, None, :]
    b = np.array(bot, dtype=np.float32)[None, None, :]
    arr = np.repeat(a + (b - a) * yy, W, axis=1)
    if glow is not None:
        ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
        d = np.sqrt((xs - gxy[0]) ** 2 + ((ys - gxy[1]) * 1.15) ** 2) / gr
        g = np.clip(1 - d, 0, 1) ** 2 * ga
        arr = arr + (np.array(glow, dtype=np.float32) - arr) * g[:, :, None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


BG = {}


def bg(T, kind="dark"):
    if kind not in BG:
        BG["dark"] = _grad((24, 52, 98), (10, 24, 48), GOLD, (W / 2, H * .78), 950, 0.16)
        BG["bright"] = _grad((40, 88, 158), (16, 38, 78), GOLD_LT, (W / 2, H * .36), 1000, 0.34)
        BG["chat"] = _grad((16, 30, 52), (8, 16, 30))
    im = BG[kind].copy()
    d = ImageDraw.Draw(im)
    rng = random.Random(11)
    for _ in range(46):
        x0, y0 = rng.uniform(0, W), rng.uniform(0, H)
        v, r, ph, b = rng.uniform(14, 46), rng.choice([2, 2, 3, 3, 4, 5]), rng.uniform(0, 6.28), rng.uniform(.15, .5)
        y = (y0 - v * T) % (H + 60) - 30
        x = x0 + math.sin(T * 0.6 + ph) * 22
        tw = 0.65 + 0.35 * math.sin(T * 2.2 + ph)
        c = mix((30, 55, 96), GOLD_LT, b * tw)
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return im


# ---------------------------------------------------------------- sprites
def _ss(size, fn, k=4):
    """Draw at k x and downsample for anti-aliased shapes."""
    im = Image.new("RGBA", (size[0] * k, size[1] * k), (0, 0, 0, 0))
    fn(ImageDraw.Draw(im), k)
    return im.resize(size, Image.LANCZOS)


@lru_cache(None)
def check_dot(d=44, fill=GOLD, ink=NAVY_DEEP):
    def f(g, k):
        g.ellipse([0, 0, d * k - 1, d * k - 1], fill=fill)
        pts = [(d * .27 * k, d * .52 * k), (d * .44 * k, d * .68 * k), (d * .74 * k, d * .34 * k)]
        g.line(pts, fill=ink, width=int(d * .12 * k), joint="curve")
    return _ss((d, d), f)


@lru_cache(None)
def seal(d=300):
    def f(g, k):
        s = d * k
        g.ellipse([0, 0, s - 1, s - 1], fill=GOLD)
        g.ellipse([s * .035, s * .035, s * .965, s * .965], fill=NAVY_DEEP)
        g.ellipse([s * .07, s * .07, s * .93, s * .93], outline=GOLD, width=int(s * .012))
        pts = [(s * .29, s * .43), (s * .45, s * .58), (s * .72, s * .27)]
        g.line(pts, fill=GOLD_LT, width=int(s * .075), joint="curve")
    base = _ss((d, d), f)
    ImageDraw.Draw(base)
    t1 = txt("רשמי", F_HEAD, int(d * .17), GOLD_LT)
    t2 = txt("מידע מאומת", F_BOLD, int(d * .105), INK_2)
    put(base, t1, d // 2 - t1.width // 2, int(d * .60))
    put(base, t2, d // 2 - t2.width // 2, int(d * .76))
    return base


@lru_cache(None)
def chip(text, size=40, ghost=False):
    f = fnt(F_BOLD, size)
    s = rtl(text)
    tw = int(f.getlength(s))
    h = int(size * 2.0)
    icon = 0 if ghost else int(size * 1.15)
    w = tw + int(size * 1.7) + (icon + int(size * .5) if icon else 0)
    pad = 40
    im = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    if not ghost:
        sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([pad, pad + 12, pad + w, pad + h + 12], radius=h // 2, fill=(0, 0, 0, 120))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    g = ImageDraw.Draw(im)
    if ghost:
        g.rounded_rectangle([pad, pad, pad + w, pad + h], radius=h // 2, fill=(255, 255, 255, 20),
                            outline=(255, 255, 255, 60), width=2)
        col = MUTED
    else:
        g.rounded_rectangle([pad, pad, pad + w, pad + h], radius=h // 2, fill=(255, 255, 255, 246))
        col = NAVY_DEEP
    x = pad + w - int(size * .85)
    if icon:
        im.alpha_composite(check_dot(icon), (pad + w - int(size * .45) - icon, pad + (h - icon) // 2))
        x = pad + w - int(size * .45) - icon - int(size * .5)
    g.text((x - tw, pad + (h - size * 1.3) // 2 - size * .02), s, font=f, fill=col + (255,))
    return im


@lru_cache(None)
def qcard(text, size=72, w=930):
    lines = wrap(text, F_HEAD, size, w - 150)
    h = int(len(lines) * size * 1.22 + 70)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(im)
    g.rounded_rectangle([0, 0, w - 1, h - 1], radius=40, fill=(255, 255, 255, 30), outline=(255, 255, 255, 54), width=2)
    g.rounded_rectangle([w - 26, 34, w - 14, h - 34], radius=6, fill=GOLD)
    y = 34
    for ln in lines:
        s = rtl(ln)
        g.text((w - 64 - fnt(F_HEAD, size).getlength(s), y), s, font=fnt(F_HEAD, size), fill=INK)
        y += int(size * 1.22)
    return im


@lru_cache(None)
def bubble(text, mine, size=44, maxw=640):
    f = fnt(F_REG, size)
    lines = wrap(text, F_REG, size, maxw)
    tw = max(int(f.getlength(rtl(l))) for l in lines)
    w, h = tw + 80, int(len(lines) * size * 1.3 + 56)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(im)
    fill = (32, 112, 88, 255) if mine else (52, 62, 80, 255)
    g.rounded_rectangle([0, 0, w - 1, h - 1], radius=34, fill=fill)
    y = 26
    for ln in lines:
        s = rtl(ln)
        g.text((w - 40 - f.getlength(s), y), s, font=f, fill=(238, 244, 250))
        y += int(size * 1.3)
    return im


@lru_cache(None)
def icon_sprite(d):
    ic = Image.open(os.path.join(ROOT, "assets", "icon.png")).convert("RGBA").resize((d, d), Image.LANCZOS)
    m = Image.new("L", (d, d), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, d - 1, d - 1], radius=int(d * .23), fill=255)
    out = Image.new("RGBA", (d, d), (0, 0, 0, 0))
    out.paste(ic, (0, 0), m)
    return out


@lru_cache(None)
def glow(d, col=GOLD, a=110):
    im = Image.new("RGBA", (d, d), (0, 0, 0, 0))
    ImageDraw.Draw(im).ellipse([d * .22, d * .22, d * .78, d * .78], fill=col + (a,))
    return im.filter(ImageFilter.GaussianBlur(d * .11))


def shot_path(n):
    c = os.path.join(CLEAN, n + ".png")
    return c if os.path.exists(c) else os.path.join(RAW, n + ".png")


# phones -------------------------------------------------------------------
BEZ = 12


@lru_cache(None)
def screen_img(name, sw, sh):
    im = Image.open(shot_path(name)).convert("RGB")
    im = im.crop((0, 0, im.width, 2196))  # drop the Android nav bar
    return im.resize((sw, sh), Image.LANCZOS)


def phone_dims(h):
    sh = h - 2 * BEZ
    return int(sh * 1080 / 2196), sh


@lru_cache(None)
def _screen_mask(sw, sh):
    m = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, sw - 1, sh - 1], radius=int(sw * .075), fill=255)
    return m


@lru_cache(None)
def _bezel(sw, sh):
    dw, dh = sw + 2 * BEZ, sh + 2 * BEZ
    im = Image.new("RGBA", (dw, dh), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(sw * .075) + BEZ
    d.rounded_rectangle([0, 0, dw - 1, dh - 1], radius=r, fill=(8, 12, 20, 255))
    d.rounded_rectangle([0, 0, dw - 1, dh - 1], radius=r, outline=(255, 255, 255, 60), width=2)
    hole = Image.new("L", (dw, dh), 255)
    ImageDraw.Draw(hole).rounded_rectangle([BEZ, BEZ, BEZ + sw - 1, BEZ + sh - 1], radius=int(sw * .075), fill=0)
    im.putalpha(ImageChops.multiply(im.getchannel("A"), hole))
    return im


def phone(names, sw, sh, push=0.0):
    """names=(current,) or (prev, next) with push 0..1 sliding next in from the left."""
    scr = screen_img(names[0], sw, sh)
    if len(names) == 2 and push > 0:
        off = int(sw * e_inout(push))
        layer = Image.new("RGB", (sw, sh), NAVY_DEEP)
        layer.paste(scr, (off, 0))
        layer.paste(screen_img(names[1], sw, sh), (off - sw, 0))
        scr = layer
    elif len(names) == 2:
        scr = screen_img(names[1] if push >= 1 else names[0], sw, sh)
    out = Image.new("RGBA", (sw + 2 * BEZ, sh + 2 * BEZ), (0, 0, 0, 0))
    out.paste(scr, (BEZ, BEZ), _screen_mask(sw, sh))
    out.alpha_composite(_bezel(sw, sh))
    return out


@lru_cache(None)
def phone_shadow(sw, sh):
    pad = 90
    im = Image.new("RGBA", (sw + 2 * BEZ + 2 * pad, sh + 2 * BEZ + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([pad, pad + 40, pad + sw + 2 * BEZ, pad + sh + 2 * BEZ + 40],
                                         radius=int(sw * .1), fill=(0, 0, 0, 170))
    return im.filter(ImageFilter.GaussianBlur(40)), pad


def draw_phone(im, names, cx, top, h, t_alpha=1.0, scale=1.0, push=0.0, dy=0):
    sw, sh = phone_dims(h)
    spr = phone(names, sw, sh, push)
    shd, pad = phone_shadow(sw, sh)
    x = cx - spr.width * scale / 2
    put(im, shd, x - pad * scale, top + dy - pad * scale, a=t_alpha, s=scale)
    put(im, spr, x, top + dy, a=t_alpha, s=scale)


def along(pts, u):
    seg = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    d = u * sum(seg)
    for i, s in enumerate(seg):
        if d <= s or i == len(seg) - 1:
            k = clamp(d / s)
            return (lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k))
        d -= s


# ---------------------------------------------------------------- scenes
LEAD, TAIL = 0.45, 0.55


def pop_in(t, t0, d=0.42):
    p = clamp((t - t0) / d)
    return e_back(p), e_out(p)


def col_title(im, kicker, lines, t, top=300, size=104, right=1840):
    """Wide layout: kicker + title as a right-aligned column beside the phone."""
    if t > .1:
        put(im, txt(kicker, F_BOLD, 36, GOLD_LT), right, top - 70, a=e_out((t - .1) / .4), anchor="tr")
    words(im, lines, 0, top, F_HEAD, size, INK, t, .2, stag=.12, lh=1.12, align="right", right=right)


def col_chips(im, t, c, items, y0=640, step=125, right=1840, T=0):
    for i, (text, frac) in enumerate(items):
        s, a = pop_in(t, LEAD + frac * c)
        if a > 0:
            sp = chip(text)
            put(im, sp, right - sp.width + (1 - a) * 60, y0 + i * step + 3 * math.sin(T * 2 + i), a=a, s=.9 + .1 * s)


def build_h1(c):
    qs = ["מתי נכנסת שבת?", "איפה יש מניין עכשיו?", "והאם המסעדה הזאת באמת כשרה?"]
    ts = [LEAD + f * c for f in (0.0, 0.27, 0.55)]
    cards = [qcard(q, 64, 1100) if WIDE else qcard(q) for q in qs]
    gap = 36 if WIDE else 44
    y = (H - sum(cd.height for cd in cards) - gap * 2) // 2 if WIDE else 430
    ys = []
    for cd in cards:
        ys.append(y)
        y += cd.height + gap
    qm = txt("?", F_HEAD, 760 if WIDE else 900, GOLD)

    def render(t, T):
        im = bg(T, "dark")
        put(im, qm, (1230 if WIDE else 560) + 16 * math.sin(T * .8), (60 if WIDE else 250) + 12 * math.cos(T * .6), a=.09)
        for cd, y, t0 in zip(cards, ys, ts):
            s, a = pop_in(t, t0)
            if a > 0:
                put(im, cd, W // 2, y + cd.height / 2 + (1 - a) * 40, a=a, s=.84 + .16 * s, anchor="c")
        return im
    ev = [(t0, "pop", 0.8) for t0 in ts] + [(0.05, "riser_soft", 0.5)]
    return render, ev


def build_h2(c):
    msgs = [(False, "הדלקת נרות ב־18:40, אני כמעט בטוח"), (True, "לא, ב־18:56. ככה ראיתי"),
            (False, "מישהו יודע איפה יש מניין עכשיו?"), (False, "אצל כהן אולי? לא יודע"),
            (True, "המסעדה הזאת כשרה, אמרו לי"), (False, "מי אמר? יש בכלל תעודה?")]
    ts = [LEAD + f * c for f in (0.02, .17, .33, .5, .68, .84)]
    dx = (W - 1080) // 2
    spr = [bubble(tx, m, 38, 900) if WIDE else bubble(tx, m) for m, tx in msgs]
    gap = 22 if WIDE else 34
    ys, y = [], (175 if WIDE else 400)
    for b in spr:
        ys.append(y)
        y += b.height + gap
    hdr = txt("קבוצת התושבים", F_BOLD, 46, INK)
    hy, hh = (30, 100) if WIDE else (150, 140)

    def render(t, T):
        im = bg(T, "chat")
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([dx + 40, hy, dx + 1040, hy + hh], radius=36, fill=(28, 40, 62))
        put(im, hdr, dx + 990, hy + (hh - 70) // 2 + 4, anchor="tr")
        n = int(127 * e_out(t / (LEAD + c)))
        put(im, chip("%d הודעות שלא נקראו" % n, 34, ghost=True), dx + 32, hy + (hh - 106) // 2 + 2)
        shake = 7 * math.sin(t * 90) if t > LEAD + c * .9 else 0
        for (mine, _), b, y0, t0 in zip(msgs, spr, ys, ts):
            s, a = pop_in(t, t0, .3)
            if a <= 0:
                continue
            x = dx + ((1080 - 60 - b.width) if not mine else 60)
            x += shake + (1 - a) * (-50 if mine else 50)
            put(im, b, x, y0 + (1 - a) * 30, a=a)
        q = clamp((t - (LEAD + c * .93)) / .3)
        if q > 0:
            put(im, txt("?!", F_HEAD, 330, RED), 1560 if WIDE else 540, 540 if WIDE else 1500,
                a=e_out(q), s=.7 + .3 * e_back(q), anchor="c")
        return im
    ev = [(t0, "bubble", .7) for t0 in ts] + [(LEAD + c * .93, "buzz", .6)]
    return render, ev


def build_reveal(c):
    L = 0.55
    rng = random.Random(8)
    sparks = [(rng.uniform(0, 6.283), rng.uniform(260, 620), rng.choice([3, 4, 5, 7])) for _ in range(34)]
    ix, iy, isz = (960, 300, 230) if WIDE else (540, 640, 300)
    ic = icon_sprite(isz)
    ty, tsz, sy, ssz, by = (445, 150, 640, 54, 905) if WIDE else (835, 190, 1085, 62, 1420)

    def render(t, T):
        im = bg(T, "bright")
        for t0 in (0.22, 0.42):
            p = (t - t0) / 1.1
            if 0 < p < 1:
                r = isz // 2 + 520 * e_out(p) - (20 if WIDE else 0)
                ring = Image.new("RGBA", (1100, 1100), (0, 0, 0, 0))
                ImageDraw.Draw(ring).ellipse([550 - r, 550 - r, 550 + r, 550 + r], outline=GOLD_LT + (int(150 * (1 - p)),), width=5)
                put(im, ring, ix, iy, anchor="c")
        put(im, glow(900 if not WIDE else 760), ix, iy, a=.5 + .15 * math.sin(T * 3), anchor="c")
        s = e_back(clamp((t - 0.2) / .55))
        if t > .2:
            put(im, ic, ix, iy - int(10 * math.sin(T * 1.4)), s=max(.05, s), anchor="c")
        d = ImageDraw.Draw(im)
        for a_, sp, r in sparks:
            p = clamp((t - .25) / 1.4)
            if 0 < p < 1:
                dist = isz * .57 + sp * e_out(p)
                x, y = ix + math.cos(a_) * dist, iy + math.sin(a_) * dist
                rr = r * (1 - p * .7)
                d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=mix((40, 80, 140), GOLD_LT, 1 - p * .6))
        words(im, ["קהילה"], W // 2, ty, F_HEAD, tsz, INK, t, .75, stag=.1)
        words(im, ["האפליקציה הרשמית", "של המועצה הדתית"], W // 2, sy, F_BOLD, ssz, GOLD_LT, t, 1.1, stag=.12, lh=1.22)
        bs = e_back(clamp((t - 2.0) / .5))
        if bs > 0:
            put(im, chip("מידע רשמי ומאומת", 42), W // 2, by, s=max(.05, bs), a=clamp(bs), anchor="c")
        fl = 1 - clamp((t - .15) / .4)
        if fl > 0 and t > .15:
            im = Image.blend(im, Image.new("RGB", (W, H), (255, 246, 220)), fl * .85)
        return im
    ev = [(.12, "riser", .9), (.2, "impact", 1.0), (.25, "shimmer", .6), (2.0, "ding", .5)]
    return render, ev, L


def build_trust(c):
    L = LEAD
    src = ["הגבאים", "הרבנות", "פיקוח הכשרות"]
    cxm = W // 2
    cx = [cxm + 345, cxm, cxm - 345]
    tc = [L + f * c for f in (.36, .45, .55)]
    t_ghost, t_seal = L + c * .74, L + c * .98
    if WIDE:
        chy, node, nsz = 270, (cxm, 600), 150
        paths = [[(x, 322), (x, 395), (cxm, 450), (cxm, 505)] for x in cx]
        ghost_pos = [(cxm - 560, 540), (cxm - 560, 650)]
        seal_pos = (cxm + 560, 600)
        title = ["המידע מגיע ישירות מהמקור"]
        title_y, title_sz = 55, 84
    else:
        chy, node, nsz = 620, (540, 1010), 190
        paths = [[(x, 672), (x, 790), (540, 860), (540, 915)] for x in cx]
        ghost_pos = [(700, 1655), (380, 1655)]
        seal_pos = (540, 1385)
        title = ["המידע מגיע", "ישירות מהמקור"]
        title_y, title_sz = 175, 92
    cs = [chip(s, 35) for s in src]
    ghosts = [chip("שמועות", 40, ghost=True), chip("ניחושים", 40, ghost=True)]

    def render(t, T):
        im = bg(T, "dark")
        words(im, title, W // 2, title_y, F_HEAD, title_sz, INK, t, L, stag=.13)
        d = ImageDraw.Draw(im)
        for i, (c_, x, t0, pth) in enumerate(zip(cs, cx, tc, paths)):
            s, a = pop_in(t, t0, .38)
            if a <= 0:
                continue
            pr = clamp((t - t0 - .15) / .5)
            if pr > 0:
                tot_len = sum(math.dist(pth[j], pth[j + 1]) for j in range(len(pth) - 1))
                done = 0
                for j in range(len(pth) - 1):
                    sg = math.dist(pth[j], pth[j + 1])
                    take = clamp((pr * tot_len - done) / sg)
                    if take > 0:
                        p0, p1 = pth[j], pth[j + 1]
                        d.line([p0, (lerp(p0[0], p1[0], take), lerp(p0[1], p1[1], take))], fill=(96, 124, 176), width=5)
                    done += sg
                if pr >= 1:
                    px, py = along(pth, (T * .55 + i * .33) % 1)
                    d.ellipse([px - 9, py - 9, px + 9, py + 9], fill=GOLD_LT)
            put(im, c_, x, chy + (1 - a) * 30, a=a, s=.8 + .2 * s, anchor="c")
        ns = e_back(clamp((t - tc[0] - .35) / .5))
        if ns > 0:
            put(im, glow(520), node[0], node[1], a=.5, anchor="c")
            put(im, icon_sprite(nsz), node[0], node[1], s=max(.05, ns), anchor="c")
            put(im, txt("קהילה", F_HEAD, 54, INK), node[0], node[1] + nsz * .79, a=clamp(ns), anchor="tc")
        for g, (gx, gy), k in zip(ghosts, ghost_pos, (0, 1)):
            p = clamp((t - t_ghost - k * .18) / .35)
            if p > 0:
                put(im, g, gx, gy, a=e_out(p), anchor="c")
                sp = clamp((t - t_ghost - k * .18 - .3) / .22)
                if sp > 0:
                    w = g.width - 80
                    d.line([(gx + w / 2, gy), (gx + w / 2 - w * e_out(sp), gy)], fill=RED, width=7)
        p = clamp((t - t_seal) / .3)
        if p > 0:
            sc = lerp(2.6, 1.0, e_out(p))
            if p >= 1:
                sc = 1 + .03 * math.sin((t - t_seal) * 4) * math.exp(-(t - t_seal - .3))
            spr = seal(330).rotate(-9, resample=Image.BICUBIC, expand=True)
            put(im, glow(700), seal_pos[0], seal_pos[1] - 5, a=.35 * e_out(p), anchor="c")
            put(im, spr, seal_pos[0], seal_pos[1], a=e_out(p), s=sc, anchor="c")
        return im
    ev = [(t0, "ding", .35) for t0 in tc] + [(tc[0] + .35, "pop", .6), (t_ghost, "swipe", .5),
                                              (t_ghost + .2, "swipe", .5), (t_seal, "stamp", 1.0)]
    return render, ev, L


def build_feature(kicker, title, shots, chips, c, switch=None):
    L = LEAD
    PH, top, pcx = (980, 50, 600) if WIDE else (1130, 545, 540)

    def render(t, T):
        im = bg(T, "dark")
        put(im, glow(1100), pcx, top + PH * .5, a=.45 + .1 * math.sin(T * 1.7), anchor="c")
        if WIDE:
            col_title(im, kicker, title, t)
            col_chips(im, t, c, [(tx, f) for _, _, tx, f in chips], T=T)
        else:
            if t > .1:
                put(im, txt(kicker, F_BOLD, 34, GOLD_LT), 540, 140, a=e_out((t - .1) / .4), anchor="tc")
            words(im, title, 540, 195, F_HEAD, 96, INK, t, .2, stag=.12, lh=1.12)
        p = clamp((t - .12) / .7)
        y_off = (1 - e_back(p, 1.2)) * 620
        fl = 7 * math.sin(T * 2.0) if p >= 1 else 0
        sc = .94 + .06 * e_out(p) + .035 * clamp((t - .8) / 6)
        names, push = (shots[0],), 0.0
        if switch is not None and len(shots) > 1:
            names, push = (shots[0], shots[1]), clamp((t - (L + switch * c)) / .5)
        draw_phone(im, names, pcx, top, PH, t_alpha=e_out(p * 1.6), scale=sc, push=push, dy=y_off + fl)
        if not WIDE:
            for side, y, text, frac in chips:
                s, a = pop_in(t, L + frac * c)
                if a > 0:
                    sp = chip(text)
                    x = (W - 28 - sp.width) if side == "r" else 28
                    put(im, sp, x + (1 - a) * (60 if side == "r" else -60), y + 3 * math.sin(T * 2 + y), a=a, s=.9 + .1 * s)
        return im
    ev = [(0.15, "whoosh_soft", .35)] + [(L + f * c, "ding", .4) for _, _, _, f in chips]
    return render, ev


def build_more(c):
    L = LEAD
    if WIDE:
        specs = [("17_gemach", 230, 190, 760, .0), ("16_eruv", 890, 190, 760, .12), ("12_appointment_booking", 560, 90, 900, .25)]
        gc = (560, 540)
    else:
        specs = [("17_gemach", 200, 620, 920, .0), ("16_eruv", 880, 620, 920, .12), ("12_appointment_booking", 540, 650, 1080, .25)]
        gc = (540, 1150)
    items = [("קביעת תור אונליין", .06), ("מצב העירוב לשבת", .42), ("גמ״חים בחיוג ישיר", .68)]

    def render(t, T):
        im = bg(T, "dark")
        put(im, glow(1200), gc[0], gc[1], a=.5, anchor="c")
        if WIDE:
            col_title(im, "הכול במקום אחד", ["מקווה, עירוב", "וגמחים"], t)
            col_chips(im, t, c, items, T=T)
        else:
            put(im, txt("הכול במקום אחד", F_BOLD, 34, GOLD_LT), 540, 140, a=e_out((t - .1) / .4), anchor="tc")
            words(im, ["מקווה, עירוב", "וגמחים"], 540, 195, F_HEAD, 96, INK, t, .2, stag=.12, lh=1.12)
        for i, (name, cx, ttop, h, d0) in enumerate(specs):
            p = clamp((t - .15 - d0) / .7)
            draw_phone(im, (name,), cx, ttop, h, t_alpha=e_out(p * 1.6), scale=.94 + .06 * e_out(p),
                       dy=(1 - e_back(p, 1.1)) * 700 + (6 * math.sin(T * 1.9 + i) if p >= 1 else 0))
        if not WIDE:
            for (text, frac), side, y in zip(items, ("r", "l", "r"), (1480, 1590, 1700)):
                s, a = pop_in(t, L + frac * c)
                if a > 0:
                    sp = chip(text)
                    put(im, sp, (W - 28 - sp.width) if side == "r" else 28, y, a=a, s=.9 + .1 * s)
        return im
    ev = [(.15, "whoosh_soft", .35)] + [(L + f * c, "ding", .4) for _, f in items]
    return render, ev


def lock_sprite(closed):
    d = 220

    def f(g, k):
        g.rounded_rectangle([40 * k, 100 * k, 180 * k, 200 * k], radius=22 * k, fill=GOLD)
        g.ellipse([102 * k, 132 * k, 118 * k, 148 * k], fill=NAVY_DEEP)
        g.rectangle([107 * k, 144 * k, 113 * k, 168 * k], fill=NAVY_DEEP)
        top = 22 if closed else 2
        g.arc([66 * k, top * k, 154 * k, (top + 130) * k], 180, 360, fill=GOLD_LT, width=16 * k)
        g.line([(66 * k, (top + 65) * k), (66 * k, 104 * k)], fill=GOLD_LT, width=16 * k)
        if closed:
            g.line([(154 * k, (top + 65) * k), (154 * k, 104 * k)], fill=GOLD_LT, width=16 * k)
    return _ss((d, 220), f)


def build_shab(c):
    L = LEAD
    PH, top, pcx = (980, 50, 600) if WIDE else (1130, 545, 540)
    t_lock = L + c * .38
    lo, lc = lock_sprite(False), lock_sprite(True)
    ly = top + int(PH * (.78 if WIDE else .845))
    items = [("נועלת את עצמה", .38), ("נפתחת בצאת השבת", .62)]

    def render(t, T):
        im = bg(T, "dark")
        put(im, glow(1100), pcx, top + PH * .5, a=.5, anchor="c")
        if WIDE:
            col_title(im, "שמירת שבת", ["ובשבת,", "גם היא נחה"], t)
            col_chips(im, t, c, items, T=T)
        else:
            put(im, txt("שמירת שבת", F_BOLD, 34, GOLD_LT), 540, 140, a=e_out((t - .1) / .4), anchor="tc")
            words(im, ["ובשבת,", "גם היא נחה"], 540, 195, F_HEAD, 96, INK, t, .2, stag=.14, lh=1.12)
        p = clamp((t - .12) / .7)
        sc = .94 + .06 * e_out(p) + .03 * clamp((t - .8) / 5)
        draw_phone(im, ("32_shabbat_closed",), pcx, top, PH, t_alpha=e_out(p * 1.6), scale=sc,
                   dy=(1 - e_back(p, 1.2)) * 620 + (6 * math.sin(T * 2) if p >= 1 else 0))
        lp_ = clamp((t - (t_lock - .35)) / .35)
        if lp_ > 0:
            spr = lc if t >= t_lock else lo
            bump = 1 + (.16 * math.exp(-(t - t_lock) * 9) if t >= t_lock else 0)
            put(im, glow(420, GOLD, 140), pcx, ly, a=e_out(lp_) * (.6 if t >= t_lock else .3), anchor="c")
            put(im, spr, pcx, ly, a=e_out(lp_), s=bump * (.8 + .2 * e_out(lp_)), anchor="c")
        if not WIDE:
            for (text, frac), side, y in zip(items, ("r", "l"), (770, 1010)):
                s, a = pop_in(t, L + frac * c)
                if a > 0:
                    sp = chip(text)
                    put(im, sp, (W - 28 - sp.width) if side == "r" else 28, y, a=a, s=.9 + .1 * s)
        return im
    ev = [(.15, "whoosh_soft", .35), (t_lock, "lock", 1.0), (L + .62 * c, "ding", .4)]
    return render, ev


def build_end(c):
    L = LEAD
    t_btn = L + c * .55
    if WIDE:
        iy, isz, ty, tsz, gy, gsz, ey, bty, bw, bh, bfs, gl = 215, 200, 300, 150, 535, 62, 765, 935, 560, 120, 64, 380
    else:
        iy, isz, ty, tsz, gy, gsz, ey, bty, bw, bh, bfs, gl = 560, 260, 720, 180, 975, 78, 1260, 1440, 640, 150, 78, 640

    def render(t, T):
        im = bg(T, "bright")
        put(im, glow(1000), W // 2, gl, a=.55, anchor="c")
        s = e_back(clamp((t - .1) / .55))
        put(im, icon_sprite(isz), W // 2, iy - int(8 * math.sin(T * 1.4)), s=max(.05, s), anchor="c")
        words(im, ["קהילה"], W // 2, ty, F_HEAD, tsz, INK, t, .5, stag=.1)
        words(im, ["המידע הרשמי של העיר,", "ישר לכף היד"], W // 2, gy, F_HEAD, gsz, GOLD_LT, t, L + .1 * c, stag=.12, lh=1.18)
        put(im, txt("האפליקציה הרשמית של המועצה הדתית", F_BOLD, 34 if WIDE else 38, INK_2), W // 2, ey,
            a=e_out((t - L - .3 * c) / .4), anchor="tc")
        bp_ = e_back(clamp((t - t_btn) / .5))
        if bp_ > 0:
            pul = 1 + .035 * math.sin(T * 5)
            btn = Image.new("RGBA", (bw + 80, bh + 80), (0, 0, 0, 0))
            ImageDraw.Draw(btn).rounded_rectangle([40, 52, 40 + bw, 52 + bh], radius=bh // 2, fill=(0, 0, 0, 120))
            btn = btn.filter(ImageFilter.GaussianBlur(14))
            ImageDraw.Draw(btn).rounded_rectangle([40, 40, 40 + bw, 40 + bh], radius=bh // 2, fill=GOLD_LT)
            sx = int(40 + ((T * 280) % (bw + 300)) - 150)
            sh = Image.new("RGBA", btn.size, (0, 0, 0, 0))
            ImageDraw.Draw(sh).polygon([(sx, 40), (sx + 70, 40), (sx + 20, 40 + bh), (sx - 50, 40 + bh)], fill=(255, 255, 255, 120))
            m = Image.new("L", btn.size, 0)
            ImageDraw.Draw(m).rounded_rectangle([40, 40, 40 + bw, 40 + bh], radius=bh // 2, fill=255)
            sh.putalpha(ImageChops.multiply(sh.getchannel("A"), m))
            btn.alpha_composite(sh)
            lab = txt("עכשיו להורדה", F_HEAD, bfs, NAVY_DEEP)
            btn.alpha_composite(lab, (40 + (bw - lab.width) // 2, 40 + (bh - lab.height) // 2 - 2))
            put(im, btn, W // 2, bty, a=clamp(bp_), s=max(.05, bp_) * pul, anchor="c")
            if OPT["cta"]:
                put(im, txt(OPT["cta"], F_BOLD, 34 if WIDE else 40, INK), W // 2, bty + bh // 2 + 30, a=clamp(bp_), anchor="tc")
        return im
    ev = [(.1, "impact_soft", .7), (.12, "shimmer", .5), (t_btn, "pop", .9), (t_btn + .05, "ding", .6)]
    return render, ev


def feature_scenes():
    return {
        "pray": lambda c: build_feature("בתי כנסת ותפילות", ["מניין?", "מוצאים בשנייה"], ["03_synagogues", "06_prayertimes"],
                                        [("r", 760, "זמני כל התפילות", .12), ("l", 1000, "המניין הקרוב אליי", .62)], c, switch=.42),
        "zman": lambda c: build_feature("זמנים והלכה", ["זמני היום", "מדויקים לעיר"], ["07_zmanim"],
                                        [("r", 800, "הדלקת נרות וצאת שבת", .22), ("l", 1050, "לפי מיקום מדויק", .6)], c),
        "kash": lambda c: build_feature("כשרות ועסקים", ["כשרות", "שרואים בעיניים"], ["09_business_detail", "36_kashrut_updates"],
                                        [("l", 800, "התעודה עצמה", .14), ("r", 1000, "גורם מכשיר ותוקף", .33), ("l", 1130, "התראה על כל שינוי", .64)], c, switch=.58),
        "more": build_more,
        "shab": build_shab,
    }


SPEC = [  # (clip id, builder, transition into this scene)
    ("h1", build_h1, None),
    ("h2", build_h2, "slide"),
    ("reveal", build_reveal, "fade"),
    ("trust", build_trust, "slide"),
    ("pray", feature_scenes()["pray"], "slide"),
    ("zman", feature_scenes()["zman"], "slide"),
    ("kash", feature_scenes()["kash"], "slide"),
    ("more", feature_scenes()["more"], "slide"),
    ("shab", feature_scenes()["shab"], "slide"),
    ("end", build_end, "fade"),
]
OV = {"slide": 0.34, "fade": 0.45}


def plan(man):
    scenes, s = [], 0.0
    for i, (sid, builder, tr) in enumerate(SPEC):
        c = man[sid]["dur"]
        out = builder(c)
        render, ev = out[0], out[1]
        lead = out[2] if len(out) > 2 else LEAD
        dur = lead + c + TAIL
        if tr:
            s -= OV[tr]
        scenes.append(dict(id=sid, render=render, ev=ev, start=s, dur=dur, lead=lead, tr=tr, clip=c))
        s += dur
    total = s + 0.25
    return scenes, total


def frame_at(scenes, T):
    act = [sc for sc in scenes if sc["start"] <= T < sc["start"] + sc["dur"]]
    if not act:
        sc = scenes[-1]
        return sc["render"](sc["dur"], T)
    if len(act) == 1:
        sc = act[0]
        return sc["render"](T - sc["start"], T)
    a, b = act[0], act[1]
    p = clamp((T - b["start"]) / OV[b["tr"]])
    fa, fb = a["render"](T - a["start"], T), b["render"](T - b["start"], T)
    if b["tr"] == "fade":
        return Image.blend(fa, fb, e_inout(p))
    off = int(W * e_inout(p))
    out = Image.new("RGB", (W, H))
    out.paste(fa, (off, 0))
    out.paste(fb, (off - W, 0))
    return out


# ---------------------------------------------------------------- audio
def rd(path):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"])
    return np.frombuffer(raw, dtype=np.float32).copy()


def lp(x, fc, order=2):
    b, a = butter(order, fc / (SR / 2), "low")
    return lfilter(b, a, x)


def bp(x, f1, f2):
    b, a = butter(2, [f1 / (SR / 2), f2 / (SR / 2)], "band")
    return lfilter(b, a, x)


def tvec(d):
    return np.arange(int(SR * d)) / SR


def sfx(name):
    rng = np.random.default_rng(3)
    if name == "pop":
        t = tvec(.18); f = 620 * np.exp(-t * 14) + 280
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 30) * .8
    if name == "bubble":
        t = tvec(.16); f = 520 + 900 * t
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 28) * .7
    if name == "ding":
        t = tvec(1.1); y = np.zeros_like(t)
        for k, (m, g) in enumerate(((1, 1), (2.76, .35), (5.4, .15))):
            y += g * np.sin(2 * np.pi * 1568 * m * t) * np.exp(-t * (5 + 3 * k))
        return y * .5
    if name == "whoosh_soft" or name == "whoosh":
        d = .45; t = tvec(d); n = rng.standard_normal(t.size)
        env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
        y = lp(n, 500) * (1 - t / d) + bp(n, 1200, 5000) * (t / d) * .8
        return y * env * (1.1 if name == "whoosh" else .7)
    if name == "swipe":
        d = .3; t = tvec(d); n = rng.standard_normal(t.size)
        return bp(n, 900, 6000) * np.sin(np.pi * t / d) ** 2 * .5
    if name == "riser" or name == "riser_soft":
        d = 1.3 if name == "riser" else 1.8; t = tvec(d); n = rng.standard_normal(t.size)
        env = (t / d) ** 2.2
        f = 180 + 900 * (t / d) ** 2
        y = bp(n, 500, 6000) * .5 + np.sin(2 * np.pi * np.cumsum(f) / SR) * .35
        return y * env * (.9 if name == "riser" else .4)
    if name in ("impact", "impact_soft"):
        d = 1.6; t = tvec(d)
        f = 38 + 120 * np.exp(-t * 9)
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.6)
        y += lp(rng.standard_normal(t.size), 900) * np.exp(-t * 14) * .8
        y += bp(rng.standard_normal(t.size), 2000, 9000) * np.exp(-t * 9) * .25
        return y * (1.0 if name == "impact" else .6)
    if name == "shimmer":
        d = 1.8; y = np.zeros(int(SR * d))
        for i, f in enumerate((1568, 1976, 2349, 2637, 3136, 3951)):
            tt = tvec(1.0); s = np.sin(2 * np.pi * f * tt) * np.exp(-tt * 6) * .2
            o = int(SR * .055 * i); y[o:o + s.size] += s[:y.size - o]
        return y
    if name == "stamp":
        t = tvec(1.0); f = 90 * np.exp(-t * 12) + 45
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)
        y += lp(rng.standard_normal(t.size), 1800) * np.exp(-t * 40) * 1.0
        ding = sfx("ding")[:t.size]
        y[:ding.size] += ding * .55
        return y
    if name == "lock":
        y = np.zeros(int(SR * .9))
        for off, g in ((0, .9), (.11, 1.0)):
            t = tvec(.08); c = bp(rng.standard_normal(t.size), 1500, 7000) * np.exp(-t * 90) * g
            o = int(SR * off); y[o:o + c.size] += c
        t = tvec(.5); y[int(SR * .11):int(SR * .11) + t.size] += np.sin(2 * np.pi * 110 * t) * np.exp(-t * 14) * .6
        d_ = sfx("ding")[:int(SR * .8)]; o = int(SR * .12); y[o:o + d_.size] += d_[:y.size - o] * .5
        return y
    if name == "buzz":
        t = tvec(.5); return (np.sign(np.sin(2 * np.pi * 90 * t)) * .25 + lp(rng.standard_normal(t.size), 600) * .3) * np.exp(-t * 5)
    raise KeyError(name)


def build_audio(scenes, total, voice_dir, path):
    n = int((total + 1.0) * SR)
    mixv = np.zeros(n, dtype=np.float32)
    mixs = np.zeros(n, dtype=np.float32)

    def place(buf, x, t0, g=1.0):
        o = int(t0 * SR)
        if o < 0:
            x, o = x[-o:], 0
        m = min(len(x), n - o)
        if m > 0:
            buf[o:o + m] += x[:m] * g

    for sc in scenes:
        v = rd(os.path.join(voice_dir, sc["id"] + ".wav"))
        place(mixv, v / (np.max(np.abs(v)) + 1e-9) * .9, sc["start"] + sc["lead"])
        for rel, name, g in sc["ev"]:
            place(mixs, sfx(name).astype(np.float32), sc["start"] + rel, g * .55)
        if sc["tr"] == "slide":
            place(mixs, sfx("whoosh").astype(np.float32), sc["start"] - .02, .5)
        elif sc["tr"] == "fade":
            pass

    # music: loop-free slice of the licensed track, low-passed until the reveal opens it up
    m = rd(MUSIC)
    start = 22 * SR
    m = m[start:start + n]
    if len(m) < n:
        m = np.pad(m, (0, n - len(m)))
    m = m / (np.sqrt((m ** 2).mean()) + 1e-9) * .075
    t_rev = next(sc["start"] for sc in scenes if sc["id"] == "reveal") + .2
    k = np.clip((np.arange(n) / SR - (t_rev - .1)) / .6, 0, 1)
    m = lp(m, 700, 2) * (1 - k) * 1.3 + m * k
    # duck under narration
    act = np.convolve(np.abs(mixv), np.ones(int(SR * .05)) / (SR * .05), "same") > .015
    env = np.convolve(act.astype(np.float32), np.ones(int(SR * .35)) / (SR * .35), "same")
    m *= 1 - .58 * np.clip(env * 1.6, 0, 1)
    fade = np.ones(n); fo = int(SR * 2.2)
    end = int((total + .3) * SR)
    fade[end - fo:end] = np.linspace(1, 0, fo); fade[end:] = 0
    fade[:int(SR * .6)] = np.linspace(0, 1, int(SR * .6))
    mixall = np.clip(mixv + mixs + m * fade, -1, 1)
    mixall = mixall[: int((total + .3) * SR)]
    st = np.stack([mixall, mixall], 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype("<i2").tobytes())


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="avri")
    ap.add_argument("--still", help="comma-separated seconds; writes PNGs to the scratch folder and exits")
    ap.add_argument("--wide", action="store_true", help="1920x1080 layout")
    ap.add_argument("--reuse-audio", action="store_true")
    ap.add_argument("--cta", default="", help="extra line under the button, e.g. a link or store name")
    ap.add_argument("--out")
    ap.add_argument("--reuse-video", action="store_true", help="skip frame rendering, reuse the existing .silent.mp4")
    ap.add_argument("--outdir", default=RES)
    a = ap.parse_args()
    OPT["cta"] = a.cta
    set_mode(a.wide)
    vdir = os.path.join(RES, "narration-" + a.voice)
    man = json.load(open(os.path.join(vdir, "manifest.json"), encoding="utf-8"))
    scenes, total = plan(man)
    print("scenes:", [(s["id"], round(s["start"], 2), round(s["dur"], 2)) for s in scenes], "total %.1fs" % total)
    if a.still:
        os.makedirs(a.outdir, exist_ok=True)
        for s in a.still.split(","):
            f = frame_at(scenes, float(s))
            f.save(os.path.join(a.outdir, "still_%05.1f.png" % float(s)))
        return
    out = a.out or os.path.join(PROMO, "kehila-resident-promo-%s%s.mp4" % (a.voice, "-wide" if a.wide else ""))
    tmp = out + ".silent.mp4"
    nfr = int(total * FPS)
    if a.reuse_video:
        proc = subprocess.Popen(["python", "-c", "pass"], stdin=subprocess.PIPE)
    else:
      proc = subprocess.Popen(["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, H), "-r", str(FPS),
                             "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
                             "-movflags", "+faststart", tmp, "-loglevel", "error"], stdin=subprocess.PIPE)
    for i in range(0 if a.reuse_video else nfr):
        proc.stdin.write(frame_at(scenes, i / FPS).tobytes())
        if i % 150 == 0:
            print("frame", i, "/", nfr, flush=True)
    proc.stdin.close(); proc.wait()
    wav = os.path.join(RES, "mix-%s.wav" % a.voice)
    if not (a.reuse_audio and os.path.exists(wav)):
        build_audio(scenes, total, vdir, wav)
    subprocess.run(["ffmpeg", "-y", "-i", tmp, "-i", wav, "-c:v", "copy", "-af", "loudnorm=I=-15:TP=-1.5:LRA=9",
                    "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out, "-loglevel", "error"], check=True)
    os.remove(tmp)
    print("wrote", out)


if __name__ == "__main__":
    main()
