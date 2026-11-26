import { record, creds } from './lib.mjs';
const c = creds('gabbai');
await record('common-login', null, async (a) => {
  const p = a.p;
  await p.goto('http://localhost:5173');
  await a.scene('intro', async () => {});
  await a.scene('account', async () => {});
  await a.scene('email', async () => {
    await a.type(p.locator('input[type=email]'), c.email);
    await a.type(p.locator('input[type=password]'), c.password);
  });
  await a.scene('google', async () => {
    const g = p.getByText('כניסה עם Google'); if (await g.count()) await a.move(g);
  });
  await a.scene('app', async () => {});
  await a.scene('forgot', async () => {
    const f = p.getByText('שכחתי סיסמה'); if (await f.count()) await a.move(f);
  });
  await a.scene('outro', async () => {});
});
