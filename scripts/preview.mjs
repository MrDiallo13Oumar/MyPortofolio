// Capture la scène 3D (fermé → ouverture → ouvert) pour vérification visuelle.
// Usage : node scripts/preview.mjs [url] [dossier-sortie]
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:4200";
const out = process.argv[3] ?? ".";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && logs.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
await page.waitForFunction(() => !document.querySelector('[role="status"]'), null, { timeout: 120000 }).catch(() => logs.push("loader never hid"));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/1-closed.png` });
await page.mouse.click(720, 470);
await page.waitForTimeout(1300);
await page.screenshot({ path: `${out}/2-opening.png` });
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/3-open.png` });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/4-open-mobile-viewport.png` });
console.log(logs.slice(0, 30).join("\n") || "no console errors");
await browser.close();
