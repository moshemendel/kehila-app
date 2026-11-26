# -*- coding: utf-8 -*-
import time, phone, phone_rec as r
from phone_rec import Rec, press, scroll_to, set_time, type_he, sh
SHUL = 'מעלות לדוד'
def dlg_scroll(up=False):
    a, b = (900, 1850) if up else (1850, 900)
    sh("input", "swipe", "540", str(a), "540", str(b), "900"); time.sleep(1.2)
def to_add():
    for _ in range(20):
        pos = r.find('הוסף אירוע', True)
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
    prep(); R = Rec('gabbai-app-3-events')
    R.scene('intro', lambda: time.sleep(3))
    def open_():
        press('ניהול בית כנסת'); time.sleep(1.5); press(SHUL, wait=4); to_add()
    R.scene('open', open_)
    def new():
        press('הוסף אירוע', exact=True, wait=2)
        press('לדוגמה: שיעור גמרא שבועי', wait=1); type_he('סעודה שלישית לכל הקהילה')
        press('פרטים על האירוע...', wait=1); type_he('כולם מוזמנים, הכניסה חופשית', wait=1.5)
        phone.tap(540, 710); time.sleep(1)
    R.scene('new', new, tail=2.5)
    def category():
        press('קהילה', exact=True, wait=1.5)
    R.scene('category', category)
    def when():
        press('יום רביעי', wait=2)
        press('25', exact=True, wait=1.2); press('אישור', exact=True, wait=2)
        if phone.has('אישור'): press('אישור', exact=True, wait=2)
        dlg_scroll()
        press('כתובת / שם האולם', wait=1); type_he('אולם בית הכנסת', wait=1.5)
        press('כולם', exact=True, wait=1.5)
    R.scene('when', when)
    def urgent():
        y = r.find('התראה דחופה', True)[1]
        phone.tap(167, y); time.sleep(2.5); phone.tap(167, y); time.sleep(1.5)
    R.scene('urgent', urgent)
    def community():
        y = r.find('הגש לפרסום קהילתי')[1]
        phone.tap(967, y); time.sleep(2.5)
    R.scene('community', community)
    def save():
        for _ in range(3):
            if not press('הוסף ושלח לאישור', wait=2.5): press('הוסף לבית הכנסת', wait=2.5)
            if not phone.has('הוספת אירוע לבית הכנסת'): break
        time.sleep(1.5); press('אישור', exact=True, wait=2)
        for _ in range(10):
            q = r.find('שמור שינויים')
            if q and 400 < q[1] < 1900: break
            sh('input', 'swipe', '1050', '1700', '1050', '900', '900'); time.sleep(1.2)
        time.sleep(1.5); press('שמור שינויים', wait=4)
    R.scene('save', save, tail=3)
    def outro():
        press('אישור', exact=True, wait=1.5)
        phone.back(); time.sleep(1.5); phone.back(); time.sleep(2)
    R.scene('outro', outro)
    r.ime(False)
main()
