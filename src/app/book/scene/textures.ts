import * as THREE from 'three';

import { SITE } from '../data/site';
import { SCENE_COLORS } from './config';

export type Fonts = { readonly serif: string; readonly sans: string };

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */

/** PRNG déterministe : les textures sont identiques à chaque chargement. */
export function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

export function toTexture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, color: string, r: () => number, size = 1.4) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) ctx.fillRect(r() * w, r() * h, r() * size + 0.4, r() * size + 0.4);
}

/** Attend que les polices des textures soient chargées (sinon le canvas dessine en fallback). */
export async function loadFonts(f: Fonts): Promise<void> {
  await Promise.all([
    document.fonts.load(`64px ${f.serif}`),
    document.fonts.load(`italic 64px ${f.serif}`),
    document.fonts.load(`500 32px ${f.sans}`),
  ]).catch(() => undefined);
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  // letter-spacing manuel (canvas.letterSpacing n'est pas partout)
  const chars = [...text];
  const total = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
  ctx.textAlign = align;
}

/* ------------------------------------------------------------------ */
/* Bois du bureau                                                      */
/* ------------------------------------------------------------------ */

export function createWoodTextures() {
  const W = 2048;
  const H = 1024;
  const { c, ctx } = makeCanvas(W, H);
  const r = rng(11);
  const planks = 3;
  const ph = H / planks;

  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const tone = r();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, W, ph);
    ctx.clip();
    ctx.fillStyle = `hsl(${20 + tone * 6}, ${42 + tone * 8}%, ${15 + tone * 5}%)`;
    ctx.fillRect(0, y0, W, ph);

    // veines : fréquences entières → texture qui se répète sans couture
    for (let i = 0; i < 260; i++) {
      const gy = y0 + r() * ph;
      const k = 1 + Math.floor(r() * 3);
      const f = (Math.PI * 2 * k) / W;
      const amp = 2 + r() * 14;
      const phase = r() * Math.PI * 2;
      const light = r() > 0.55;
      ctx.strokeStyle = light
        ? `rgba(170,105,60,${0.025 + r() * 0.06})`
        : `rgba(6,3,1,${0.05 + r() * 0.14})`;
      ctx.lineWidth = 0.6 + r() * 2.6;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const y = gy + Math.sin(x * f + phase) * amp + Math.sin(x * f * 3 + phase * 2) * amp * 0.25;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // reflets longs et doux
    const g = ctx.createLinearGradient(0, y0, 0, y0 + ph);
    g.addColorStop(0, 'rgba(255,190,130,0.0)');
    g.addColorStop(0.5, `rgba(255,190,130,${0.02 + tone * 0.03})`);
    g.addColorStop(1, 'rgba(255,190,130,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, W, ph);
    ctx.restore();

    // joints
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, y0, W, 3);
    ctx.fillRect(r() * W, y0, 3, ph);
  }
  speckle(ctx, W, H, 9000, 'rgba(0,0,0,0.25)', r, 1.2);

  const map = toTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 2.6);

  // rugosité : on garde le grain mais plus contrasté
  const { c: rc, ctx: rctx } = makeCanvas(1024, 512);
  rctx.filter = 'grayscale(1) contrast(1.6) brightness(2.6)';
  rctx.drawImage(c, 0, 0, 1024, 512);
  const roughness = toTexture(rc, false);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.copy(map.repeat);

  return { map, roughness };
}

/* ------------------------------------------------------------------ */
/* Couverture : noir mat + nom en relief argenté                        */
/* ------------------------------------------------------------------ */


function drawCoverLayout(ctx: CanvasRenderingContext2D, W: number, H: number, f: Fonts, ink: string) {
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // double filet
  ctx.lineWidth = 3;
  ctx.strokeRect(70, 70, W - 140, H - 140);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(86, 86, W - 172, H - 172);

  // monogramme
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.36, 170, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `italic 210px ${f.serif}`;
  ctx.fillText(SITE.initials, W / 2, H * 0.36 + 70);

  ctx.font = `500 52px ${f.sans}`;
  spaced(ctx, SITE.name.toUpperCase(), W / 2, H * 0.6, 18);

  ctx.fillRect(W / 2 - 60, H * 0.635, 120, 2);

  ctx.font = `italic 60px ${f.serif}`;
  ctx.fillText('Interactive Portfolio', W / 2, H * 0.7);

  ctx.font = `500 26px ${f.sans}`;
  spaced(ctx, `${SITE.city.toUpperCase()} · MMXXVI`, W / 2, H - 150, 10);
}

export function createCoverTextures(fonts: Fonts) {
  const W = 1024;
  const H = Math.round(1024 * (1.96 / 1.46));

  // couleur
  const { c, ctx } = makeCanvas(W, H);
  ctx.fillStyle = SCENE_COLORS.coverBlack;
  ctx.fillRect(0, 0, W, H);
  const r = rng(3);
  speckle(ctx, W, H, 26000, 'rgba(255,255,255,0.025)', r, 1.6);
  speckle(ctx, W, H, 12000, 'rgba(0,0,0,0.5)', r, 1.6);
  drawCoverLayout(ctx, W, H, fonts, SCENE_COLORS.silver);
  const map = toTexture(c);

  // masque (blanc = argent) → métal + relief
  const { c: mc, ctx: mctx } = makeCanvas(W, H);
  mctx.fillStyle = '#000';
  mctx.fillRect(0, 0, W, H);
  drawCoverLayout(mctx, W, H, fonts, '#fff');
  const metalness = toTexture(mc, false);

  const { c: bc, ctx: bctx } = makeCanvas(W, H);
  bctx.filter = 'blur(2px)';
  bctx.drawImage(mc, 0, 0);
  const bump = toTexture(bc, false);

  // rugosité : couverture très mate, argent plus lisse
  const { c: rc, ctx: rctx } = makeCanvas(W, H);
  rctx.fillStyle = 'rgb(225,225,225)';
  rctx.fillRect(0, 0, W, H);
  speckle(rctx, W, H, 20000, 'rgba(255,255,255,0.4)', r, 2);
  drawCoverLayout(rctx, W, H, fonts, 'rgb(80,80,80)');
  const roughness = toTexture(rc, false);

  return { map, metalness, bump, roughness };
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

export function paperBase(ctx: CanvasRenderingContext2D, W: number, H: number, seed = 5, color: string = SCENE_COLORS.paper) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  const r = rng(seed);
  speckle(ctx, W, H, 9000, 'rgba(90,70,40,0.05)', r, 1.3);
  speckle(ctx, W, H, 5000, 'rgba(255,255,255,0.25)', r, 1.3);
  // vignettage très léger du papier
  const g = ctx.createRadialGradient(W / 2, H / 2, W * 0.2, W / 2, H / 2, W * 0.95);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(70,50,20,0.10)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** Page de garde intérieure de la couverture (papier noir + petit monogramme argent). */
export function createEndpaperTexture(fonts: Fonts) {
  const W = 1024;
  const H = Math.round(1024 * (1.96 / 1.46));
  const { c, ctx } = makeCanvas(W, H);
  paperBase(ctx, W, H, 9, '#16151a');
  const r = rng(21);
  // motif discret
  ctx.strokeStyle = 'rgba(200,202,208,0.05)';
  ctx.lineWidth = 1;
  for (let y = 40; y < H; y += 48) {
    for (let x = 40; x < W; x += 48) {
      ctx.beginPath();
      ctx.arc(x + (r() - 0.5) * 2, y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(200,202,208,0.75)';
  ctx.textAlign = 'center';
  ctx.font = `italic 64px ${fonts.serif}`;
  ctx.fillText(SITE.initials, W / 2, H - 170);
  ctx.font = `500 18px ${fonts.sans}`;
  spaced(ctx, 'EX LIBRIS', W / 2, H - 120, 8);
  const tex = toTexture(c);
  // la couverture est retournée d'un demi-tour à l'ouverture : on compense
  tex.center.set(0.5, 0.5);
  tex.rotation = Math.PI;
  return tex;
}

/** Page de titre (phase 1 : aperçu du contenu, remplacée ensuite par le système de pages). */
export function createTitlePageTexture(fonts: Fonts) {
  const W = 1024;
  const H = Math.round(1024 * (1.9 / 1.4));
  const { c, ctx } = makeCanvas(W, H);
  paperBase(ctx, W, H, 13);
  ctx.textAlign = 'center';
  ctx.fillStyle = SCENE_COLORS.ink;

  ctx.font = `500 20px ${fonts.sans}`;
  spaced(ctx, 'PORTFOLIO — ÉDITION 2026', W / 2, 180, 7);

  ctx.font = `150px ${fonts.serif}`;
  ctx.fillText('Diallo', W / 2, H * 0.42);
  ctx.font = `italic 150px ${fonts.serif}`;
  ctx.fillText('Oumar', W / 2, H * 0.42 + 140);

  ctx.fillRect(W / 2 - 40, H * 0.42 + 210, 80, 2);

  ctx.font = `500 26px ${fonts.sans}`;
  spaced(ctx, `${SITE.title.toUpperCase()} · ${SITE.city.toUpperCase()}`, W / 2, H * 0.42 + 280, 6);

  ctx.font = `italic 40px ${fonts.serif}`;
  ctx.fillStyle = 'rgba(27,25,22,0.75)';
  const words = SITE.tagline.split(' ');
  let line = '';
  let y = H * 0.42 + 400;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > W * 0.66) {
      ctx.fillText(line, W / 2, y);
      line = w;
      y += 52;
    } else line = test;
  }
  ctx.fillText(line, W / 2, y);

  ctx.font = `500 18px ${fonts.sans}`;
  ctx.fillStyle = 'rgba(27,25,22,0.5)';
  spaced(ctx, 'DEVFUSION · ZIMBA360 · AFRIDIGICOM', W / 2, H - 140, 6);
  return toTexture(c);
}

/** Tranche du bloc de pages : fines lignes horizontales. */
export function createPageEdgeTexture() {
  const W = 64;
  const H = 512;
  const { c, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#e4dccd';
  ctx.fillRect(0, 0, W, H);
  const r = rng(17);
  for (let y = 0; y < H; y += 3) {
    ctx.fillStyle = `rgba(110,90,60,${0.08 + r() * 0.18})`;
    ctx.fillRect(0, y, W, 1);
  }
  return toTexture(c);
}

/* ------------------------------------------------------------------ */
/* Latte art                                                           */
/* ------------------------------------------------------------------ */

export function createLatteTexture() {
  const S = 512;
  const { c, ctx } = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#8b5a34');
  g.addColorStop(0.75, '#6e3f1f');
  g.addColorStop(1, '#3d2010');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const r = rng(29);
  speckle(ctx, S, S, 2500, 'rgba(40,20,8,0.25)', r, 2);

  // rosetta : cœurs empilés + trait de coupe
  ctx.save();
  ctx.translate(S / 2, S / 2 + 20);
  ctx.filter = 'blur(2.5px)';
  ctx.fillStyle = '#f1e2cc';
  const layers = 7;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const w = 150 - t * 95;
    const y = 120 - t * 230;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.ellipse(0, y, w, 26 - t * 8, 0, Math.PI, 0, true);
    ctx.fill();
    ctx.fillStyle = '#7c4826';
    ctx.beginPath();
    ctx.ellipse(0, y - 6, w * 0.86, 18 - t * 6, 0, Math.PI, 0, true);
    ctx.fill();
    ctx.fillStyle = '#f1e2cc';
  }
  ctx.beginPath();
  ctx.moveTo(0, -150);
  ctx.quadraticCurveTo(-70, -210, -40, -120);
  ctx.quadraticCurveTo(0, -60, 40, -120);
  ctx.quadraticCurveTo(70, -210, 0, -150);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#f1e2cc';
  ctx.beginPath();
  ctx.moveTo(0, -170);
  ctx.lineTo(0, 170);
  ctx.stroke();
  ctx.restore();
  return toTexture(c);
}
