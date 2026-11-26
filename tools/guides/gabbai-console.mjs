import { record, creds } from './lib.mjs';
const c = creds('gabbai');
await record('gabbai-console', null, async (a) => {
  const p = a.p;
  await p.goto('http://localhost:5173');
  await a.scene('intro', async () => {});
  await a.scene('login', async () => {
    await a.type(p.locator('input[type=email]'), c.email);
    await a.type(p.locator('input[type=password]'), c.password);
    await a.click(p.locator('button[type=submit]'));
    await p.waitForSelector('tbody tr', { timeout: 15000 });
  });
  await a.scene('list', async () => { await a.click(p.locator('tbody tr').first()); await p.waitForTimeout(1500); });
  await a.scene('tabs', async () => { await a.click(p.getByText('תפילות שבועיות').first()); await p.waitForTimeout(1200); });
  await a.scene('add', async () => {
    await a.click(p.getByText('הוסף זמן').nth(1));
    await a.type(p.locator('input[placeholder="07:30"]'), '17:05');
    await a.click(p.getByRole('button', { name: 'כל', exact: true }));
    await a.click(p.getByRole('button', { name: 'שמור', exact: true }));
    await p.waitForTimeout(800);
  });
  await a.scene('save', async () => {
    await a.click(p.getByRole('button', { name: 'שמור שינויים' }));
    await p.waitForTimeout(1500);
  });
  await a.scene('shabbat', async () => { await a.click(p.getByText('שבת', { exact: true }).first()); await p.waitForTimeout(2500); });
  await a.scene('outro', async () => {});
});
