# -*- coding: utf-8 -*-
import time, phone, phone_rec as r
from phone_rec import Rec, press, scroll_to, set_time, type_he, sh
SHUL = 'מעלות לדוד'
def dlg_scroll(up=False):
    a, b = (1000, 1850) if up else (1850, 1000)
    sh("input", "swipe", "540", str(a), "540", str(b), "900"); time.sleep(1.2)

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
    prep(); R = Rec('gabbai-app-1-prayers')
    R.scene('intro', lambda: time.sleep(3))
    def open_():
        press('ניהול בית כנסת'); time.sleep(1.5); press(SHUL, wait=3)
        time.sleep(2)
        # second way: synagogues tab -> the shul's page -> edit icon next to the report icon
        phone.back(); time.sleep(1); phone.back(); time.sleep(1.5)
        phone.tap(972, 2100); time.sleep(2)
        press('בתי כנסת', exact=True, wait=2.5)
        press(SHUL, wait=3)
        time.sleep(1.5)
        press('עריכת הפריט', wait=3)
        time.sleep(2)
    R.scene('open', open_)
    R.scene('weekly', lambda: scroll_to('לוח שבועי'))
    def add():
        for _ in range(8):
            if r.find('הוסף זמן תפילה', True): break
            sh('input', 'swipe', '1050', '1700', '1050', '900', '900'); time.sleep(1.2)
        press('הוסף זמן תפילה', exact=True, wait=2)
        press('מנחה', exact=True, wait=1.2)
        press('--:--', exact=True, wait=1.5)
        set_time(16, 55)
    R.scene('add', add, tail=2.5)
    def days():
        dlg_scroll()
        for d in ('ב', 'ג', 'ד'): press(d, exact=True, wait=1.0)
        press('שעון חורף', exact=True, wait=1.5)
    R.scene('days', days)
    def relative():
        dlg_scroll(up=True); dlg_scroll(up=True)
        press('זמן יחסי', exact=True, wait=1.5)
        press('בחר עוגן', wait=1.5); press('שקיעה', exact=True, wait=1.5)
        for _ in range(3): press('-1', exact=True, wait=0.8)
        press('דקות שוות', exact=True, wait=1.5)
        time.sleep(1.5)
        press('שעה קבועה', exact=True, wait=1.5)
    R.scene('relative', relative)
    def save():
        press('שמור', exact=True, wait=2.5)
        for _ in range(8):
            q = r.find('שמור שינויים')
            if q and 400 < q[1] < 1900: break
            sh('input', 'swipe', '1050', '1700', '1050', '900', '900'); time.sleep(1.2)
        time.sleep(1.5)
        press('שמור שינויים', wait=4)
    R.scene('save', save, tail=3)
    def edit():
        scroll_to('מנחה', exact=True, down=False)
        press('16:55', exact=True, wait=2.5)
        dlg_scroll(); time.sleep(1.5)
        press('ביטול', exact=True, wait=1.5)
    R.scene('edit', edit)
    def shabbat():
        scroll_to('לוח שבת')
        for _ in range(2): sh('input', 'swipe', '1050', '1700', '1050', '1100', '900'); time.sleep(1.2)
    R.scene('shabbat', shabbat)
    def outro():
        phone.back(); time.sleep(1.5); phone.back(); time.sleep(2)
    R.scene('outro', outro)
    r.ime(False)
main()
