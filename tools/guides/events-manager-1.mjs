import { record, creds } from './lib.mjs';
// Run `node scripts/reset-guide-demo.mjs --seed-pending` first. Never ticks "urgent" for real and
// never confirms a push: both would notify phones.
const c = creds('event_manager');
await record('events-manager-1', null, async (a) => {
  const p = a.p, f = (l) => p.locator(`label:has-text("${l}")`).first().locator('xpath=following-sibling::*[1]');
  const when = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10) + 'T19:00';
  const urgent = p.getByText('סמן כהודעה דחופה');
  await p.goto('http://localhost:5173');
  await a.type(p.locator('input[type=email]'), c.email);
  await a.type(p.locator('input[type=password]'), c.password);
  await a.click(p.locator('button[type=submit]'));
  await p.getByRole('button', { name: 'אירוע חדש' }).waitFor({ timeout: 15000 });   // lands on events
  await a.scene('intro', async () => {});
  await a.scene('tabs', async () => {
    for (const n of [/^פורסם/, /^ממתין לאישור/, /^ארכיון/]) { await a.move(p.getByRole('button', { name: n })); await p.waitForTimeout(1200); }
  });
  await a.scene('new', async () => {
    await a.click(p.getByRole('button', { name: 'אירוע חדש' }));
    await a.type(f('כותרת'), 'ערב קהילתי לתושבים');
    await a.click(f('תאריך ושעה')); await f('תאריך ושעה').fill(when);
    await a.type(f('מיקום'), 'המתנ"ס העירוני');
  });
  await a.scene('details', async () => {
    await a.move(f('קטגוריה')); await f('קטגוריה').selectOption('community'); await p.waitForTimeout(700);
    await a.move(f('למי מיועד'));
    await a.type(f('תיאור'), 'הכניסה חופשית, כולם מוזמנים');
  });
  await a.scene('urgent', async () => { await a.move(urgent); });
  await a.scene('publish', async () => {
    if (await p.locator('#isAlert').isChecked()) throw new Error('urgent is ticked, not publishing');
    await a.click(p.getByRole('button', { name: 'פרסם אירוע' })); await p.waitForTimeout(1500);
  });
  await a.scene('pending', async () => {
    await a.click(p.getByRole('button', { name: /^ממתין לאישור/ })); await p.waitForTimeout(800);
  });
  await a.scene('approve', async () => {
    const row = p.locator('tbody tr').filter({ hasText: 'סעודה שלישית' }).first();
    await a.move(row.getByTitle('דחה')); await p.waitForTimeout(600);
    await a.click(row.getByTitle('אשר')); await p.waitForTimeout(1500);
  });
  await a.scene('push', async () => {
    await a.click(p.getByRole('button', { name: /^פורסם/ }));
    await a.click(p.locator('tbody tr').filter({ hasText: 'ערב קהילתי' }).first().getByTitle('שלח התראה'));
    await p.waitForTimeout(3500);
    await a.click(p.getByRole('button', { name: 'ביטול' }).last());   // never "שלח התראה"
  });
  await a.scene('outro', async () => {});
});
