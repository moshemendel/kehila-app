import { record, creds } from './lib.mjs';
// Shows the add-user form but cancels instead of creating, so a re-record leaves nothing behind.
const c = creds('city_admin');
await record('city-admin-1-users', null, async (a) => {
  const p = a.p, f = (l) => p.locator(`label:has-text("${l}")`).first().locator('xpath=following-sibling::*[1]');
  await p.goto('http://localhost:5173');
  await a.type(p.locator('input[type=email]'), c.email);
  await a.type(p.locator('input[type=password]'), c.password);
  await a.click(p.locator('button[type=submit]'));
  const users = p.getByRole('link', { name: 'משתמשים' });
  await users.waitFor({ timeout: 15000 });
  await a.scene('intro', async () => {});
  await a.scene('open', async () => { await a.click(users); await p.waitForSelector('tbody tr'); });
  await a.scene('add', async () => {
    await a.click(p.getByRole('button', { name: 'הוסף משתמש' }));
    await a.type(f('שם מלא'), 'דוד כהן');
    await a.type(f('אימייל'), 'david@example.com');
  });
  await a.scene('password', async () => { await a.click(p.getByRole('button', { name: 'הצע סיסמה' })); });
  await a.scene('role', async () => { await a.click(p.getByRole('button', { name: 'גבאי', exact: true })); });
  await a.scene('assign', async () => {
    await a.click(p.locator('form input[type=checkbox]').first());
  });
  await a.scene('create', async () => {
    await a.move(p.getByRole('button', { name: 'צור משתמש' })); await p.waitForTimeout(2000);
    await a.click(p.getByRole('button', { name: 'ביטול' }).last());
  });
  await a.scene('edit', async () => {
    await a.click(p.getByTitle('עריכת תפקידים').first()); await p.waitForTimeout(2500);
    await a.click(p.getByRole('button', { name: 'ביטול' }).last());
  });
  await a.scene('outro', async () => {});
});
