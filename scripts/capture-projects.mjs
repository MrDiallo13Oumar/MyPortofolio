// Capture chaque site listé dans src/app/data/projects.ts (desktop + mobile) en WebP,
// et relève quelques infos (titre, description, couleur dominante) pour remplir les fiches.
// Usage : npm run capture            → tous les projets
//         npm run capture -- maridor → un seul slug
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('src/app/data/projects.ts', 'utf8');
const projects = [...src.matchAll(/slug:\s*'([^']+)'[\s\S]*?url:\s*'([^']+)'/g)].map((m) => ({ slug: m[1], url: m[2] }));
const only = process.argv[2];
const list = only ? projects.filter((p) => p.slug === only) : projects;

const browser = await chromium.launch();
const encoder = await (await browser.newContext()).newPage();

/** Redimensionne + encode en WebP dans Chromium (pas de dépendance d'image côté Node). */
async function toWebp(png, width, quality = 0.8) {
  return encoder.evaluate(
    async ({ b64, width, quality }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const h = Math.round((img.height * width) / img.width);
      const c = document.createElement('canvas');
      c.width = width;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, width, h);
      // couleur dominante : teinte saturée la plus fréquente
      const data = ctx.getImageData(0, 0, width, h).data;
      const bins = new Map();
      for (let i = 0; i < data.length; i += 4 * 37) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max - min < 50 || max < 50) continue; // ignore gris / noirs
        const key = `${r >> 5},${g >> 5},${b >> 5}`;
        const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += r; e.g += g; e.b += b;
        bins.set(key, e);
      }
      const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
      const hex = best
        ? '#' + [best.r, best.g, best.b].map((v) => Math.round(v / best.n).toString(16).padStart(2, '0')).join('')
        : null;
      const url = c.toDataURL('image/webp', quality);
      return { b64: url.split(',')[1], color: hex };
    },
    { b64: png.toString('base64'), width, quality },
  );
}

// on complète le rapport existant (capturer un seul projet ne doit pas effacer les autres)
const reportPath = 'scripts/capture-report.json';
const report = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : {};
for (const p of list) {
  const dir = `src/assets/projects/${p.slug}`;
  mkdirSync(dir, { recursive: true });
  const info = { url: p.url };
  try {
    for (const [kind, viewport, out, scale] of [
      ['desktop', { width: 1440, height: 900 }, 1280, 1],
      ['mobile', { width: 390, height: 844 }, 585, 2],
    ]) {
      const ctx = await browser.newContext({
        viewport,
        deviceScaleFactor: scale,
        isMobile: kind === 'mobile',
        hasTouch: kind === 'mobile',
        userAgent:
          kind === 'mobile'
            ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
            : undefined,
      });
      const page = await ctx.newPage();
      await page.goto(p.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(Number(process.env.CAPTURE_WAIT ?? 2500)); // animations d'entrée (CAPTURE_WAIT=8000 pour les sites à intro)
      if (kind === 'desktop') {
        Object.assign(
          info,
          await page.evaluate(() => ({
            finalUrl: location.href,
            title: document.title,
            description:
              document.querySelector('meta[name="description"]')?.content ??
              document.querySelector('meta[property="og:description"]')?.content ?? null,
            themeColor: document.querySelector('meta[name="theme-color"]')?.content ?? null,
            headings: [...document.querySelectorAll('h1,h2')].slice(0, 6).map((h) => h.textContent.trim().replace(/\s+/g, ' ').slice(0, 120)),
            text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 600),
          })),
        );
      }
      const png = await page.screenshot({ type: 'png' });
      const { b64, color } = await toWebp(png, out);
      writeFileSync(`${dir}/${kind}.webp`, Buffer.from(b64, 'base64'));
      if (kind === 'desktop') info.dominantColor = color;
      await ctx.close();
    }
    console.log(`✔ ${p.slug}`);
  } catch (e) {
    info.error = String(e.message ?? e).split('\n')[0];
    console.log(`✘ ${p.slug} — ${info.error}`);
  }
  report[p.slug] = info;
}
writeFileSync(reportPath, JSON.stringify(report, null, 2));
await browser.close();
