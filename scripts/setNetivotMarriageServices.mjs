/**
 * Sets cities/<id>.marriageServices for Netivot — the cards shown above the list
 * in the mikveh tab. Source: netivot.md.gov.il (docs/netivot-import/netivot-services-info.md).
 *
 *   node scripts/setNetivotMarriageServices.mjs --city <cityId>          # prints the plan
 *   node scripts/setNetivotMarriageServices.mjs --city <cityId> --write  # replaces the field
 *
 * Replaces only the `marriageServices` field of that one city; re-running writes the same data.
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const CITY = arg('--city');
if (!CITY) { console.error('Missing --city <cityId>'); process.exit(1); }

const services = [
  {
    id: 'marriage-register', kind: 'register', title: 'רישום נישואין',
    description: 'רשם הנישואין: הרב מאיר ועקנין. פתיחת תיק – לא יאוחר מ-45 יום לפני החתונה (מגיל 18; מתחת לגיל זה נדרש אישור בית משפט לענייני משפחה).\n'
      + 'קבלת קהל: א׳–ה׳ 12:00–16:00 · ג׳ גם 08:00–12:00 · ד׳ גם 15:00–18:00. ביום ב׳ אין קבלת קהל לרישום.',
    phone: '050-3500909', email: 'moazh565@gmail.com',
    url: 'https://shirathayam.m-datit.org.il/rishum/48',
  },
  {
    id: 'marriage-process', kind: 'info', title: 'שלבי התהליך והמסמכים',
    description: 'פתיחת תיק ← תעודת רווקות ← חופה וקידושין ← קבלת כתובה (כשבוע לפני החתונה) ← תעודת נישואין.\n'
      + 'להביא: ת״ז + ספח + תמונת פספורט לכל אחד מבני הזוג, תעודת נישואין של ההורים, שני עדים (לא קרובים, מעל גיל 18) ואגרה.\n'
      + 'גרוש/ה, אלמן/ה, גר/גיורת, מאומץ, תייר/עולה, בירור כהונה והריון – מקרים מיוחדים, כדאי לפנות מראש. גר/גיורת – פגישה עם הרב אהרן כ״ץ לפני פתיחת תיק.',
    phone: '08-9933555',
  },
  {
    id: 'marriage-discount', kind: 'info', title: 'הנחה של 40% באגרה',
    description: 'זכאים: חייל/שירות לאומי, סטודנט או תלמיד ישיבה עד גיל 30, עולה בשנתיים הראשונות, נכה או לקוי ראייה, ומקרה סעד.',
    url: 'https://www.gov.il/he/pages/fees_of_religious_councils',
  },
  {
    id: 'marriage-officiants', kind: 'info', title: 'רבני חופה וקידושין',
    description: 'הרשימה הממשלתית של רבנים המוסמכים לערוך חופה וקידושין.',
    url: 'https://www.gov.il/he/Departments/DynamicCollectors/list_of_rabbis_for_kidushin',
  },
];

console.log(`city ${CITY}: ${services.length} marriage services`);
services.forEach((s) => console.log(' -', s.title));
if (!process.argv.includes('--write')) { console.log('Dry run. Add --write to apply.'); process.exit(0); }

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(JSON.parse(readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8'))) });
const ref = getFirestore().collection('cities').doc(CITY);
if (!(await ref.get()).exists) { console.error('City not found'); process.exit(1); }
await ref.update({ marriageServices: services });
console.log('Written.');
