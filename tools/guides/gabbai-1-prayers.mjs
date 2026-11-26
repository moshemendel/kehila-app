import { record, consoleLogin, openShul } from './lib.mjs';
await record('gabbai-1-prayers', null, async (a) => {
  const p = a.p;
  await p.goto('http://localhost:5173');
  await a.scene('intro', async () => {});
  await consoleLogin(a, 'gabbai');
  await a.scene('list', async () => { await openShul(a); });
  await a.scene('tabs', async () => { await a.click(p.getByText('תפילות שבועיות').first()); await p.waitForTimeout(1200); });
  await a.scene('add', async () => {
    await a.click(p.getByText('הוסף זמן').nth(1));
    await a.type(p.locator('input[placeholder="07:30"]'), '17:05');
  });
  await a.scene('days', async () => {
    await a.click(p.getByRole('button', { name: 'כל', exact: true }));
    await p.waitForTimeout(800);
  });
  await a.scene('relative', async () => {
    const t = p.getByText('יחסי לזמן הלכתי').first();
    if (await t.count()) { await a.click(t); await p.waitForTimeout(800); const fx = p.getByText('זמן קבוע').first(); if (await fx.count()) await a.click(fx); }
  });
  await a.scene('save', async () => {
    await a.click(p.getByRole('button', { name: 'שמור', exact: true }));
    await p.waitForTimeout(600);
    await a.click(p.getByRole('button', { name: 'שמור שינויים' }));
    await p.waitForTimeout(1500);
  });
  await a.scene('edit', async () => {
    const row = p.getByText('17:05').first().locator('xpath=ancestor::div[.//button][1]');
    await a.click(row.locator('button').first());
    await p.waitForTimeout(1800);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    await a.move(row.locator('button').last());
  });
  await a.scene('shabbat', async () => {
    await a.click(p.getByText('שבת', { exact: true }).first()); await p.waitForTimeout(2500);
  });
  await a.scene('outro', async () => {});
});
