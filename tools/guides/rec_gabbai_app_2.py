# -*- coding: utf-8 -*-
import time, phone, phone_rec as r
from phone_rec import Rec, press, scroll_to, set_time, type_he, sh
SHUL = 'מעלות לדוד'
def dlg_scroll(up=False):
    a, b = (900, 1850) if up else (1850, 900)
    sh("input", "swipe", "540", str(a), "540", str(b), "900"); time.sleep(1.2)
def to_add():
    for _ in range(16):
        pos = r.find('הוסף שיעור', True)
        if pos and 500 < pos[1] < 1500: break
        sh('input', 'swipe', '1050', '1700', '1050', '900', '900'); time.sleep(1.2)
def prep():
    r.ime(True)
    phone.sh('am', 'start', '-n', 'com.mmapps.kehilapp/.MainActivity'); time.sleep(3)
    press('ביטול', exact=True, wait=1)
    for _ in range(3):
        if phone.has('תזכורות'): break
        phone.back()
        if not phone.has('ניהול') and not phone.has('תזכורות') and not phone.has('מעלות לדוד'):
            phone.sh('am', 'start', '-n', 'com.mmapps.kehilapp/.MainActivity'); time.sleep(3)
    phone.tap(972, 2100); time.sleep(2)
    phone.go_profile()
    for _ in range(3): phone.swipe(540, 700, 540, 1900, 250)

def main():
    prep(); R = Rec('gabbai-app-2-shiurim')
    R.scene('intro', lambda: time.sleep(3))
    def open_():
        press('ניהול בית כנסת'); time.sleep(1.5); press(SHUL, wait=4); to_add()
    R.scene('open', open_)
    def add():
        press('הוסף שיעור', exact=True, wait=2)
        press('לדוגמה: גמרא מסכת ברכות', wait=1); type_he('דף יומי')
        press('שם הרב / המרצה', wait=1); type_he('הרב כהן')
    R.scene('add', add, tail=2.5)
    def time_():
        for _ in range(3):
            press('--:--', exact=True, wait=1.8)
            if phone.has('אישור'): break
        set_time(20, 0)
        dlg_scroll()
        press('ו', exact=True, wait=1.2)
    R.scene('time', time_)
    def topic():
        press('גמרא', exact=True, wait=1.5); press('כולם', exact=True, wait=1.5)
        press('פרטים נוספים על השיעור...', wait=1); type_he('שיעור יומי בעיון, פתוח לכולם', wait=1.5)
    R.scene('topic', topic)
    def save():
        for _ in range(3):
            press('שמור', exact=True, wait=2.5)
            if not phone.has('הוסף שיעור'): break
        for _ in range(8):
            q = r.find('שמור שינויים')
            if q and 400 < q[1] < 1900: break
            sh('input', 'swipe', '1050', '1700', '1050', '900', '900'); time.sleep(1.2)
        time.sleep(1.5); press('שמור שינויים', wait=4)
    R.scene('save', save, tail=3)
    def edit():
        press('אישור', exact=True, wait=1.5)
        to_add(); sh('input', 'swipe', '1050', '900', '1050', '1300', '900'); time.sleep(1.2)
        press('דף יומי', wait=2.5); time.sleep(2)
        press('ביטול', exact=True, wait=1.5)
    R.scene('edit', edit)
    def outro():
        phone.back(); time.sleep(1.5); phone.back(); time.sleep(2)
    R.scene('outro', outro)
    r.ime(False)
main()
