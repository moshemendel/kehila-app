import { record, consoleLogin, openShul } from './lib.mjs';
await record('gabbai-2-shiurim', null, async (a) => {
  const p = a.p, f = (l) => p.locator(`label:has-text("${l}")`).first().locator('xpath=following-sibling::*[1]');
  await p.goto('http://localhost:5173');
  await a.scene('intro', async () => {});
  await consoleLogin(a, 'gabbai');
  await a.scene('open', async () => { await openShul(a); await a.click(p.getByText(/^שיעורים \(/).first()); await p.waitForTimeout(1000); });
  await a.scene('add', async () => {
    await a.click(p.getByRole('button', { name: 'הוסף שיעור' }));
    await a.type(f('כותרת'), 'דף יומי');
    await a.type(f('שם הרב'), 'הרב כהן');
  });
  await a.scene('time', async () => {
    await a.type(f('שעה'), '20:00');
    for (const d of ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳']) await a.click(p.getByRole('button', { name: d, exact: true }));
  });
  await a.scene('topic', async () => {
    await a.move(f('נושא')); await f('נושא').selectOption('גמרא'); await p.waitForTimeout(700);
    await a.move(f('קהל יעד')); await f('קהל יעד').selectOption('all'); await p.waitForTimeout(700);
  });
  await a.scene('save', async () => {
    await a.type(p.locator('textarea').last(), 'שיעור יומי בעיון, פתוח לכולם');
    await a.click(p.getByRole('button', { name: 'שמור', exact: true }));
    await p.waitForTimeout(1500);
    const sv = p.getByRole('button', { name: 'שמור שינויים' });
    if (await sv.count()) { await a.click(sv); await p.waitForTimeout(1500); }
  });
  await a.scene('edit', async () => {
    const card = p.locator('div.bg-white', { hasText: 'נושא: דף יומי' }).last();
    await a.click(card.locator('button').first());
    await a.type(f('שעה'), '20:30');
    await a.click(p.getByRole('button', { name: 'שמור', exact: true }));
    await p.waitForTimeout(1500);
    const sv = p.getByRole('button', { name: 'שמור שינויים' });
    if (await sv.count()) { await a.click(sv); await p.waitForTimeout(1500); }
    await a.move(card.locator('button').nth(1));
  });
  await a.scene('outro', async () => {});
});
