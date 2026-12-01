// Teste chaque méthode de navigation du livre dans un vrai navigateur.
// Usage : node scripts/test-navigation.mjs [url]   (ng serve doit tourner)
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4200';
const out = process.argv[3];
const browser = await chromium.launch({ args: (process.env.GPU ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']) });
const results = [];
const errors = [];

async function setup(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector('[role="status"]'), null, { timeout: 120000 });
  return page;
}
const indicator = (page) => page.locator('.pager__count').innerText();
const idle = (page) =>
  page.waitForFunction(() => document.querySelector('.pager')?.getAttribute('data-animating') === 'false', null, { timeout: 60000 });
async function settle(page) {
  await page.waitForTimeout(250);
  await idle(page);
  await page.waitForTimeout(250);
}
async function check(page, name, action, expected) {
  try {
    await action();
    await settle(page);
    const got = await indicator(page);
    const ok = got === expected;
    results.push(`${ok ? '✅' : '❌'} ${name} → ${got}${ok ? '' : ` (attendu ${expected})`}`);
  } catch (e) {
    results.push(`❌ ${name} → erreur : ${e.message.split('\n')[0]}`);
  }
}

/* ---------------- ordinateur ---------------- */
const page = await setup({ width: 1440, height: 900 });
const W = 1440, H = 900;
// position de la ligne « GuinéeTicket » dans la page sommaire (mesurée sur une capture)
const TOC_GT = { x: Number(process.env.TOC_X ?? 410), y: Number(process.env.TOC_Y ?? 465) };
await page.mouse.click(W / 2, H / 2); // ouvre le livre
await page.waitForFunction(() => document.querySelector('.pager.visible'), null, { timeout: 60000 });
await settle(page);
results.push(`${(await indicator(page)) === '01 / 20' ? '✅' : '❌'} Ouverture au clic → ${await indicator(page)}`);

// la double page occupe ~ x ∈ [255, 1185] ; reliure au centre
await check(page, 'Clic moitié droite', () => page.mouse.click(W / 2 + 250, H / 2), '02 / 20');
await check(page, 'Flèche →', () => page.keyboard.press('ArrowRight'), '03 / 20');
// (sur le sommaire, la page de gauche est faite de liens : on teste le clic gauche sur une page projet)
await check(page, 'Clic moitié gauche', () => page.mouse.click(W / 2 - 250, H / 2), '02 / 20');
await check(page, 'Flèche → puis ←', async () => { await page.keyboard.press('ArrowRight'); await settle(page); await page.keyboard.press('ArrowLeft'); }, '02 / 20');
await check(page, 'Molette (1 cran)', async () => { await page.mouse.move(W / 2, H / 2); await page.mouse.wheel(0, 100); }, '03 / 20');
await check(page, 'Molette arrière', () => page.mouse.wheel(0, -100), '02 / 20');
await check(page, 'Molette : 12 événements rapides = 1 page', async () => {
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(16); }
}, '03 / 20');
await check(page, '5 × flèche → rapides (ignorées pendant l’animation)', async () => {
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
}, '04 / 20');
await page.keyboard.press('ArrowLeft'); await settle(page);
await page.keyboard.press('ArrowLeft'); await settle(page);

async function drag(fromX, toX, steps = 12) {
  await page.mouse.move(fromX, H / 2 + 60);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(fromX + ((toX - fromX) * i) / steps, H / 2 + 60);
    await page.waitForTimeout(30);
  }
  if (out && steps === 12 && toX < fromX) await page.screenshot({ path: `${out}/drag-mid.png` });
  await page.mouse.up();
}
await check(page, 'Glisser vers la gauche (page suivante)', () => drag(W / 2 + 400, W / 2 - 200), '03 / 20');
await check(page, 'Glisser vers la droite (page précédente)', () => drag(W / 2 - 400, W / 2 + 200), '02 / 20');
await check(page, 'Glisser trop court (la page revient)', () => drag(W / 2 + 400, W / 2 + 330, 4), '02 / 20');
await check(page, 'Bouton HTML ›', () => page.getByRole('button', { name: 'Page suivante' }).click(), '03 / 20');
await check(page, 'Bouton HTML ‹', () => page.getByRole('button', { name: 'Page précédente' }).click(), '02 / 20');
await page.keyboard.press('ArrowRight'); await settle(page);
await page.keyboard.press('ArrowRight'); await settle(page);
if (out) await page.screenshot({ path: `${out}/toc.png` });
await check(page, 'Clic sur la ligne « GuinéeTicket » du sommaire (canvas)', () => page.mouse.click(TOC_GT.x, TOC_GT.y), '07 / 20');
if (out) await page.screenshot({ path: `${out}/project.png` });
await check(page, 'Sommaire HTML → Contact', async () => {
  await page.locator('.pager__count').click();
  await page.locator('.toc-panel button', { hasText: 'Contact' }).click();
}, '20 / 20');
if (out) await page.screenshot({ path: `${out}/contact.png` });
await check(page, 'Sommaire HTML → GuinéeTicket', async () => {
  await page.locator('.pager__count').click();
  await page.locator('.toc-panel button', { hasText: 'GuinéeTicket' }).click();
}, '07 / 20');
await check(page, 'Clavier : focus sur › puis Entrée', async () => {
  await page.getByRole('button', { name: 'Page suivante' }).focus();
  await page.keyboard.press('Enter');
}, '08 / 20');
await check(page, 'Échap : feuillette jusqu’au début, referme ; puis réouverture', async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.pager.visible'), null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  if (out) await page.screenshot({ path: `${out}/closed-again.png` });
  await page.mouse.click(W / 2, H / 2);
  await page.waitForFunction(() => document.querySelector('.pager.visible'), null, { timeout: 60000 });
}, '01 / 20');
await check(page, '« Me contacter » (livre ouvert)', () => page.locator('.hud .btn-contact').click(), '20 / 20');
await check(page, '« Me contacter » (livre fermé : ouvre puis y va)', async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.pager.visible'), null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.locator('.hud .btn-contact').click();
  await page.waitForFunction(() => document.querySelector('.pager.visible'), null, { timeout: 60000 });
  await page.waitForTimeout(500);
}, '20 / 20');

/* ---------------- mobile ---------------- */
const m = await setup({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await m.touchscreen.tap(195, 422);
await m.waitForFunction(() => document.querySelector('.pager.visible'), null, { timeout: 60000 });
await settle(m);
results.push(`${(await indicator(m)) === '01 / 39' ? '✅' : '❌'} Mobile : ouverture, une page → ${await indicator(m)}`);
async function swipe(p, dx) {
  await p.evaluate(async (dx) => {
    const el = document.querySelector('canvas');
    const r = el.getBoundingClientRect();
    const x0 = r.left + r.width / 2, y = r.top + r.height / 2;
    const ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }));
    ev('pointerdown', x0);
    for (let i = 1; i <= 8; i++) { ev('pointermove', x0 + (dx * i) / 8); await new Promise((r) => setTimeout(r, 16)); }
    ev('pointerup', x0 + dx);
  }, dx);
}
await check(m, 'Mobile : swipe ← (page suivante)', () => swipe(m, -200), '02 / 39');
if (out) await m.screenshot({ path: `${out}/mobile-left.png` });
await check(m, 'Mobile : swipe ← (page de droite)', () => swipe(m, -200), '03 / 39');
if (out) await m.screenshot({ path: `${out}/mobile-right.png` });
await check(m, 'Mobile : swipe → (retour)', () => swipe(m, 200), '02 / 39');
await check(m, 'Mobile : swipe ← ×2 (page projet)', async () => { await swipe(m, -200); await settle(m); await swipe(m, -200); }, '04 / 39');
if (out) await m.screenshot({ path: `${out}/mobile-project.png` });
await check(m, 'Mobile : tap moitié droite', () => m.touchscreen.tap(330, 300), '05 / 39');
if (out) await m.screenshot({ path: `${out}/mobile-shot.png` });
await check(m, 'Mobile : tap moitié gauche', () => m.touchscreen.tap(60, 300), '04 / 39');

console.log(results.join('\n'));
console.log(errors.length ? `\nErreurs console :\n${[...new Set(errors)].slice(0, 10).join('\n')}` : '\nAucune erreur console.');
await browser.close();
