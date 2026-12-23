import { test, start, release } from './helpers.mjs';
import { get } from 'node:http';
const ask = p => new Promise(r => get('http://localhost:4173' + p, x => { let s = ''; x.on('data', d => s += d); x.on('end', () => r(s)); }));
for (const how of ['cookie', 'server']) test('diag ' + how, async ({ page, context }) => {
  await ask('/__set='); await ask('/__log');
  await start(page); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForTimeout(3000);
  const st = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ i: r.installing?.state, w: r.waiting?.state, a: r.active?.state, ctl: !!navigator.serviceWorker.controller, caches: await caches.keys(), rel: self.__release, m: document.querySelector('meta[name=release]')?.content, hid: document.hidden, up: typeof PPUpdate }); }).catch(String);
  const say = async w => console.log(how, w, await st(), '\n' + await ask('/__log'));
  await say('before');
  if (how === 'cookie') await release(context, 'new'); else await ask('/__set=new');
  await page.reload(); await page.waitForTimeout(6000); await say('after reload');
  console.log('update()', await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); return 'ok'; }).catch(String));
  await page.waitForTimeout(6000); await say('after update()');
  await page.reload(); await page.waitForTimeout(4000); await say('after 2nd reload');
});
