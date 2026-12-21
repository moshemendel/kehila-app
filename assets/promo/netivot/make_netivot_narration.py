# -*- coding: utf-8 -*-
"""Narration for the Netivot pitch video. Draft voices via Edge TTS.
   python make_netivot_narration.py   -> avri/*.wav, hila/*.wav, manifest.json
Numbers are spelled out so TTS reads them right."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = [
 ("cover", "שלום לכולם. אני רוצה להראות לכם, בשתי דקות, מערכת אחת שמחברת בין המועצה הדתית, הגבאים והתושבים. אפליקציה, קונסולה, ומסכים בבתי הכנסת. קוראים לה: קהילה."),
 ("phones", "התושב פותח את האפליקציה, ורואה מיד: איפה המניין הקרוב אליו, איזה עסק עם תעודת כשרות בתוקף, מתי המקווה פתוח, זמני היום, והעירוב לשבת. בלי להתקשר, ובלי לחפש בקבוצות וואטסאפ."),
 ("three", "הסוד הוא, שאף אחד לא מזין פעמיים. הגבאי נכנס לקונסולה, משנה זמן תפילה, והשינוי מופיע מיד באפליקציה, ועל המסך בבית הכנסת. וכל בעל תפקיד רואה רק את מה שבאחריותו."),
 ("wall", "וזה המסך בבית הכנסת. מחשב קטן, וטלוויזיה. הוא מציג את זמני היום, את התפילות של היום, ואת כניסת השבת. ובמצב חירום, המוקד שולח הודעה אחת, והיא מופיעה בכל בתי הכנסת בעיר, בבת אחת."),
 ("extras", "ויש עוד כלים לגבאי ולמועצה. מוֹדָעַת אֵבֶל מעוצבת, עם סמל המועצה, שמתפרסמת ישר באפליקציה. עִדְכּוּנֵי כַּשְׁרוּת, שמגיעים כהתראה לכל התושבים. וגם ניהול קהילה בבית הכנסת, כולל בקשות הצטרפות והודעות. זה שירות נוסף, שאינו כלול."),
 ("netivot", "נתיבות כבר בפנים. מאה בתי כנסת, עם שם הגבאי. מאה שישים וחמישה עסקים. ושישה מקוואות. מה שחסר עכשיו הם זמני התפילות, ואותם רק הגבאים יכולים לתת."),
 ("ask", "הבקשה שלי מהגבאים: להצטרף. כל גבאי מקבל גישה אישית, מזין את זמני התפילות, ומשם העיר מחוברת. התושבים רואים בטלפון, והמסך בבית הכנסת מתעדכן לבד. קהילה. כל העיר, בכף היד."),
]
VOICES = {"avri": "he-IL-AvriNeural", "hila": "he-IL-HilaNeural"}
def dur(p):
    return float(subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p],capture_output=True,text=True).stdout)
man = {}
for name, voice in VOICES.items():
    d = os.path.join(HERE, name); os.makedirs(d, exist_ok=True); man[name] = {}
    for i,(sid,text) in enumerate(SCRIPT,1):
        mp3 = os.path.join(d, sid+".mp3"); wav = os.path.join(d, "%d_%s.wav"%(i,sid))
        subprocess.run([sys.executable,"-m","edge_tts","--voice",voice,"--rate=-4%","--text",text,"--write-media",mp3],check=True,capture_output=True)
        subprocess.run(["ffmpeg","-y","-i",mp3,"-ar","44100","-ac","1",wav,"-loglevel","error"],check=True); os.remove(mp3)
        man[name][sid] = round(dur(wav),2)
    print(name, "total %.1fs"%sum(man[name].values()), man[name])
json.dump({"script":SCRIPT,"durations":man}, open(os.path.join(HERE,"manifest.json"),"w",encoding="utf-8"), ensure_ascii=False, indent=1)
