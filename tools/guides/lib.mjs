import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync, renameSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
const ROOT = path.resolve(import.meta.dirname, '../..');
export const creds = (role) => JSON.parse(readFileSync(`${ROOT}/assets/guides/credentials.local.json`, 'utf8'))[role];

const OVERLAY = `(() => {
  const mk = () => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div'); c.id='__cur';
    c.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;border-radius:50%;background:rgba(255,196,0,.55);border:2px solid #d99a00;transform:translate(-50%,-50%);left:-50px;top:-50px;transition:left .02s,top .02s';
    document.documentElement.appendChild(c);
    addEventListener('mousemove', e => { c.style.left=e.clientX+'px'; c.style.top=e.clientY+'px'; }, true);
    addEventListener('mousedown', e => { const r=document.createElement('div');
      r.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;border:3px solid #d99a00;left:'+e.clientX+'px;top:'+e.clientY+'px;width:10px;height:10px;transform:translate(-50%,-50%);transition:all .5s ease-out;opacity:1';
      document.documentElement.appendChild(r); requestAnimationFrame(()=>{r.style.width='70px';r.style.height='70px';r.style.opacity='0';}); setTimeout(()=>r.remove(),600); }, true);
  };
  if (document.readyState==='loading') addEventListener('DOMContentLoaded', mk); else mk();
})();`;

export async function record(name, scenes, run) {
  const dir = `${ROOT}/assets/guides/${name}`;
  const man = JSON.parse(readFileSync(`${dir}/narration/manifest.json`, 'utf8'));
  rmSync(`${dir}/raw`, { recursive: true, force: true });
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'he-IL',
    recordVideo: { dir: `${dir}/raw`, size: { width: 1280, height: 720 } } });
  await ctx.addInitScript(OVERLAY);
  const p = await ctx.newPage();
  const t0 = Date.now(); const marks = [];
  const api = {
    p,
    async move(loc) {
      const bx = await loc.boundingBox(); if (!bx) return;
      await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2, { steps: 25 });
      await p.waitForTimeout(250);
    },
    async click(loc) { await api.move(loc); await loc.click(); await p.waitForTimeout(500); },
    async type(loc, text) { await api.click(loc); await loc.fill(''); await loc.pressSequentially(text, { delay: 90 }); },
    async scene(id, fn) {
      const start = (Date.now() - t0) / 1000; marks.push({ id, start });
      await p.waitForTimeout(350);               // let the viewer see the screen before speaking
      await fn();
      const need = man[id] + 0.35 + 0.5 - ((Date.now() - t0) / 1000 - start);
      if (need > 0) await p.waitForTimeout(need * 1000);
    },
  };
  await run(api);
  const total = (Date.now() - t0) / 1000;
  await ctx.close(); await b.close();
  const vid = path.join(`${dir}/raw`, (await import('fs')).readdirSync(`${dir}/raw`)[0]);
  const meta = { marks, total };
  (await import('fs')).writeFileSync(`${dir}/marks.json`, JSON.stringify(meta, null, 1));
  return { dir, vid, marks, total };
}

// Shared console steps -------------------------------------------------------
export async function consoleLogin(a, role) {
  const c = creds(role), p = a.p;
  await a.type(p.locator('input[type=email]'), c.email);
  await a.type(p.locator('input[type=password]'), c.password);
  await a.click(p.locator('button[type=submit]'));
  await p.waitForSelector('tbody tr', { timeout: 15000 });
}
export async function openShul(a) {
  await a.click(a.p.locator('tbody tr').first());
  await a.p.waitForTimeout(1500);
}
