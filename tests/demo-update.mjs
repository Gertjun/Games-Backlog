// Echte browserupdate op dezelfde origin/scope, met een bestaande synthetische kluis.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';

import { chromium } from '@playwright/test';
assert.ok(process.argv[2], 'Vaste baseline-checkout vereist');
const candidate = process.cwd(), baseline = resolve(process.argv[2]);
const mime = { '.js':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.json':'application/json', '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml', '.webp':'image/webp', '.ico':'image/x-icon' };
let root = baseline;
const server = createServer(async (req,res) => {
  const pathname = new URL(req.url,'http://localhost').pathname;
  if (pathname === '/games/test-install.html') {
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<!doctype html><title>Synthetische installatie</title>');
    return;
  }
  const path = pathname.startsWith('/games/') ? pathname.slice('/games/'.length) || 'index.html' : '';
  if (path==='js/seed.js') {
    res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end('export const SEED = [["modern","Testserie","Testspel Alfa",["PS5"],"backlog"],["modern","Testserie","Testspel Beta",["PS5"],"backlog"]];');return;
  }
  const type = mime[extname(path)];
  if (!type || !/^[a-zA-Z0-9._/-]+$/.test(path) || path.split('/').includes('..')) {
    res.writeHead(404).end(); return;
  }
  try {
    const bytes=await readFile(resolve(root,path));
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser, context;
try {
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  browser=await chromium.launch(executablePath?{executablePath}:{});
  const origin='http://127.0.0.1:'+server.address().port, scope=origin+'/games/';
  context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'allow'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await context.newPage(), errors=[];
  await page.addInitScript(()=>{
    localStorage.setItem('games-backlog:bio-offer-dismissed','1');
    const original=window.fetch.bind(window);
    window.fetch=(input,init)=>new URL(input instanceof Request?input.url:String(input),location.href).origin===location.origin?original(input,init):Promise.reject(new TypeError('Synthetic external network blocked'));
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const oldCache='shell:/games/:1.35.0', newCache='shell:/games/:1.36.0', sibling='shell:/sibling/:9.9.9';
  const password='Synthetic upgrade password 42';
  const version=()=>page.locator('[data-app-version]').first().textContent();
  const awaitVersion=expected=>page.waitForFunction(v=>document.querySelector('[data-app-version]')?.textContent==='v'+v,expected);
  // Installatie apart stabiliseren; geen valse updatebanner bij eerste installatie.
  await page.goto(scope+'test-install.html');
  await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw.js');});
  await page.waitForFunction(async()=>{
    const reg=await navigator.serviceWorker.getRegistration();
    return Boolean(reg?.active?.state==='activated' && navigator.serviceWorker.controller && !reg.installing && !reg.waiting);
  },null,{timeout:30000});
  await page.goto(scope);
  await awaitVersion('1.35.0');
  await page.locator('#form-setup-new').waitFor();
  assert.equal(await page.locator('#update-banner').isVisible(),false);
  const setup=page.locator('#form-setup-new');
  await setup.locator('[name=password]').fill(password);
  await setup.locator('[name=confirm]').fill(password);
  await setup.locator('[type=submit]').click();
  const status=(name,from,to)=>page.getByRole('button',{name:name+': '+from+'. Tik voor '+to,exact:true});
  await status('Testspel Alfa','Backlog','Bezig').click();
  await status('Testspel Alfa','Bezig','Uitgespeeld').waitFor();
  const snapshot=async()=>page.evaluate(async()=>{
    const v=await import('/games/js/core/vault.js');await v.flush();
    const d=v.getData();return {schema:d.schema,games:d.games};
  });
  const before=await snapshot();
  assert.equal(before.schema,9);assert.equal(before.games.length,2);
  const original=before.games.find(x=>x.title==='Testspel Alfa');
  assert.equal(original.status,'playing');assert.ok(original.updatedAt>1);
  await page.evaluate(async name=>{
    const cache=await caches.open(name);
    await cache.put('/sibling/index.html',new Response('sibling-marker'));
  },sibling);
  assert.ok((await page.evaluate(()=>caches.keys())).includes(oldCache));
  await page.locator('#btn-lock').click();
  await page.locator('#form-unlock').waitFor();

  // Wissel alleen de geserveerde bron; origin, scope, browser en lokale kluis blijven.
  root=candidate;
  await page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration();
    await reg.update();
  });
  await page.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.waiting),null,{timeout:30000});
  await page.locator('#update-btn').waitFor({state:'visible'});
  assert.equal(await version(),'v1.35.0');
  await page.locator('#update-btn').click();
  await awaitVersion('1.36.0');
  await page.locator('#form-unlock').waitFor();
  await page.waitForFunction(async({oldCache,newCache,sibling})=>{
    const keys=await caches.keys();
    return !keys.includes(oldCache)&&keys.includes(newCache)&&keys.includes(sibling);
  },{oldCache,newCache,sibling},{timeout:30000});
  assert.equal(await page.evaluate(async name=>(await (await caches.open(name)).match('/sibling/index.html')).text(),sibling),'sibling-marker');
  const workerVersion=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{navigator.serviceWorker.removeEventListener('message',onMessage);reject(Error('Geen worker-versie'));},10000);
    function onMessage(e){if(e.data?.type==='VERSION'){clearTimeout(timeout);navigator.serviceWorker.removeEventListener('message',onMessage);resolve(e.data.version);}}
    navigator.serviceWorker.addEventListener('message',onMessage);
    navigator.serviceWorker.controller.postMessage({type:'GET_VERSION'});
  }));
  assert.equal(workerVersion,'1.36.0');
  const unlock=async()=>{
    await page.locator('#form-unlock [name=password]').fill(password);
    await page.locator('#form-unlock [type=submit]').click();
    await page.locator('#screen-app').waitFor();
  };
  await unlock();await status('Testspel Alfa','Bezig','Uitgespeeld').waitFor();assert.deepEqual(await snapshot(),before);
  await page.locator('#btn-lock').click();await page.locator('#form-unlock').waitFor();
  await context.setOffline(true);
  await page.reload({waitUntil:'load'});await awaitVersion('1.36.0');await unlock();
  assert.deepEqual(await snapshot(),before);
  await status('Testspel Beta','Backlog','Bezig').click();
  await status('Testspel Beta','Bezig','Uitgespeeld').waitFor();
  const after=await snapshot();assert.equal(after.games.length,2);
  assert.deepEqual(after.games.find(x=>x.id===original.id),original);
  const beta=after.games.find(x=>x.title==='Testspel Beta');
  assert.equal(beta.status,'playing');assert.ok(beta.updatedAt>1);
  await page.locator('#btn-lock').click();await page.locator('#form-unlock').waitFor();
  await page.reload({waitUntil:'load'});await unlock();
  await status('Testspel Beta','Bezig','Uitgespeeld').waitFor();assert.deepEqual(await snapshot(),after);
  assert.deepEqual(errors,[]);
  console.log('PASS WP9.4 Games: 1.35.0/Core1.4.0 → 1.36.0/Core1.6.0, updatebanner, echte worker/cache, bestaande kluis, sibling-cache en offline mutatie/herstart');
} finally {
  await context?.close();
  await browser?.close();
  await new Promise(r=>server.close(r));
}
