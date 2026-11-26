import { record, consoleLogin, openShul } from './lib.mjs';
await record('gabbai-3-events', null, async (a) => {
  const p = a.p, f = (l) => p.locator(`label:has-text("${l}")`).first().locator('xpath=following-sibling::*[1]');
  await p.goto('http://localhost:5173');
  await a.scene('intro', async () => {});
  await consoleLogin(a, 'gabbai');
  await a.scene('open', async () => {
    await openShul(a); await a.click(p.getByText(/^אירועים/).first()); await p.waitForTimeout(1000);
    await a.click(p.getByRole('button', { name: /^ארכיון/ })); await p.waitForTimeout(800);
    await a.click(p.getByRole('button', { name: /^פעילות/ }));
  });
  await a.scene('new', async () => {
    await a.click(p.getByRole('button', { name: 'אירוע חדש' }));
    await a.type(f('כותרת'), 'סעודה שלישית לכל הקהילה');
  });
  await a.scene('category', async () => {
    await a.move(f('קטגוריה')); await f('קטגוריה').selectOption('community'); await p.waitForTimeout(800);
  });
  await a.scene('when', async () => {
    await a.click(f('תאריך ושעה')); await f('תאריך ושעה').fill('2026-11-28T16:00'); await p.waitForTimeout(600);
    await a.type(f('מיקום'), 'אולם בית הכנסת');
    await a.type(f('תיאור'), 'כולם מוזמנים, הכניסה חופשית');
  });
  await a.scene('urgent', async () => {
    await a.click(p.getByText('סמן כהודעה דחופה')); await p.waitForTimeout(700);
    await a.click(p.getByText('סמן כהודעה דחופה'));
  });
  await a.scene('community', async () => {
    await a.click(p.getByText('הגש לפרסום קהילתי')); await p.waitForTimeout(1500);
  });
  await a.scene('save', async () => {
    await a.click(p.getByRole('button', { name: 'שמור', exact: true }));
    await p.waitForTimeout(1500);
    const sv = p.getByRole('button', { name: 'שמור שינויים' });
    if (await sv.count()) { await a.click(sv); await p.waitForTimeout(1500); }
  });
  await a.scene('outro', async () => {});
});
