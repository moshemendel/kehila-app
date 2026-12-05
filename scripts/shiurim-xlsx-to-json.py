"""
Turns the council's shiurim spreadsheet into data/maale-shiurim-source.json.

  python -X utf8 scripts/shiurim-xlsx-to-json.py <shiurim.xlsx>

Source: https://maale-adumim.md.gov.il/home/synagogues/ -> "רשימת שיעורי תורה".
Columns are kept exactly as the council wrote them (time, rabbi, synagogue,
days, topic); every interpretation happens in scripts/importShiurim.mjs.
"""
import json, sys, openpyxl, datetime

ws = openpyxl.load_workbook(sys.argv[1], data_only=True).active
rows = []
for r in ws.iter_rows(min_row=2, values_only=True):
    r = r[:5]
    if not any(r):
        continue
    t = r[0]
    if isinstance(t, (datetime.time, datetime.datetime)):
        t = t.strftime('%H:%M')
    clean = lambda v: ' '.join(str(v).split()) if v is not None else ''
    rows.append({'time': clean(t), 'rabbi': clean(r[1]), 'synagogue': clean(r[2]), 'days': clean(r[3]), 'topic': clean(r[4])})

out = 'data/maale-shiurim-source.json'
json.dump({'source': 'maale-adumim.md.gov.il shiurim xlsx', 'fetched': '2026-12-05', 'rows': rows}, open(out, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(rows), 'rows ->', out)
