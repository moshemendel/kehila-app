# ערים שהתוכן שלהן הוסתר (parked)

## רמלה

- **קוד העיר (cityId):** `3pNY38qHXF5uaTUn`
- **הקוד שתחתיו התוכן מוחנה:** `3pNY38qHXF5uaTUn__parked`
- **הוסתר ב:** 23–24.11.2026, עד שייחתם חוזה עם המועצה הדתית.
- **מה הוסתר:** 104 בתי כנסת, 146 עסקים, 8 מקוואות, 2 בתי עלמין ומצב עירוב אחד.
  גיבויים: `data/parked-3pNY38qHXF5uaTUn-*.json`.
- **חיפוש נפטרים:** כובה בהגדרות העיר (`deceasedSearch: false`, היה `true`).
  20,695 רשומות הנפטרים נשארו במקומן, והסנכרון השבועי ממשיך לעדכן אותן.
- **העיר עצמה** נשארה, מוסתרת מהתושבים (`hidden: true`), יחד עם האזור שלה.

### שחזור

```
node scripts/park-city-content.mjs 3pNY38qHXF5uaTUn unpark synagogues businesses mikvaot cemeteries eruvStatus --write
```

אחר כך להחזיר את חיפוש הנפטרים: `deceasedSearch: true` במסמך `cities/3pNY38qHXF5uaTUn`.

אחרי השחזור צריך לעבור עם המועצה על כל בתי הכנסת, הגבאים והעסקים ולאמת את הנתונים.
