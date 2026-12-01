import { PROJECTS, Project } from '../../data/projects';
import { EDUCATION, EXPERIENCE, HIGHLIGHTS, NOTABLE_PROJECTS, PROFILE } from '../../data/profile';
import { SKILLS, SKILLS_NOTE } from '../../data/skills';
import { SITE } from '../data/site';
import { SCENE_COLORS } from '../scene/config';
import { Fonts, paperBase, spaced } from '../scene/textures';
import { displayUrl, shown, shownList } from './format';
import { PageDef, TOC_LEFT_ROWS, folio, tocEntries } from './page-model';

/** Mise en page dans un repère fixe 1024 × 1390 (ratio d'une page), mis à l'échelle à l'export. */
export const PAGE_W = 1024;
export const PAGE_H = 1390;
const M = 92; // marge

/** Zone cliquable, en coordonnées normalisées (0–1, origine en haut à gauche). */
export interface HitRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  action: { type: 'goto'; spread: number } | { type: 'link'; url: string };
}

export interface RenderContext {
  fonts: Fonts;
  /** image si déjà chargée, sinon null (et le chargement est lancé) */
  image(src: string): HTMLImageElement | null;
}

type Side = 'left' | 'right';
const INK = SCENE_COLORS.ink;
const MUTED = 'rgba(27,25,22,0.55)';
const FAINT = 'rgba(27,25,22,0.5)';

/* ------------------------------------------------------------------ */

export function renderPage(
  ctx: CanvasRenderingContext2D,
  def: PageDef,
  side: Side,
  spread: number,
  rc: RenderContext,
): HitRegion[] {
  const regions: HitRegion[] = [];
  const hit = (x: number, y: number, w: number, h: number, action: HitRegion['action']) =>
    regions.push({ x: x / PAGE_W, y: y / PAGE_H, w: w / PAGE_W, h: h / PAGE_H, action });

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  switch (def.kind) {
    case 'title':
      paper(ctx, side, 13);
      drawTitle(ctx, rc.fonts);
      break;
    case 'profile':
      paper(ctx, side, 21);
      drawProfile(ctx, rc.fonts);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'timeline':
      paper(ctx, side, 22);
      drawTimeline(ctx, rc.fonts);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'highlights':
      paper(ctx, side, 23);
      drawHighlights(ctx, rc.fonts);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'notable':
      paper(ctx, side, 24);
      drawNotable(ctx, rc.fonts);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'toc':
      paper(ctx, side, 31 + def.part);
      drawToc(ctx, rc.fonts, def.part, hit);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'project-info':
      paper(ctx, side, 50 + def.index);
      drawProjectInfo(ctx, rc.fonts, def.project, def.index, hit);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'project-shot':
      drawProjectShot(ctx, rc, def.project, side);
      break;
    case 'skills':
      paper(ctx, side, 90);
      drawSkills(ctx, rc.fonts);
      folioMark(ctx, rc.fonts, spread, side);
      break;
    case 'contact':
      paper(ctx, side, 91);
      drawContact(ctx, rc.fonts, hit);
      break;
    case 'colophon':
    case 'endpaper':
      paper(ctx, side, 92);
      drawColophon(ctx, rc.fonts);
      break;
  }
  ctx.restore();
  return regions;
}

/* Fond papier + ombre de reliure côté pli ------------------------------- */

function paper(ctx: CanvasRenderingContext2D, side: Side, seed: number) {
  paperBase(ctx, PAGE_W, PAGE_H, seed);
  gutter(ctx, side, 0.14);
}

function gutter(ctx: CanvasRenderingContext2D, side: Side, alpha: number) {
  const x0 = side === 'right' ? 0 : PAGE_W;
  const g = ctx.createLinearGradient(x0, 0, side === 'right' ? 90 : PAGE_W - 90, 0);
  g.addColorStop(0, `rgba(40,25,10,${alpha})`);
  g.addColorStop(1, 'rgba(40,25,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(side === 'right' ? 0 : PAGE_W - 90, 0, 90, PAGE_H);
}

function folioMark(ctx: CanvasRenderingContext2D, f: Fonts, spread: number, side: Side) {
  ctx.fillStyle = FAINT;
  ctx.font = `500 15px ${f.sans}`;
  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.fillText(String(folio(spread, side)).padStart(2, '0'), side === 'left' ? M : PAGE_W - M, PAGE_H - 70);
  ctx.textAlign = side === 'left' ? 'right' : 'left';
  ctx.fillText(SITE.name.toUpperCase(), side === 'left' ? PAGE_W - M : M, PAGE_H - 70);
}

/** Retour à la ligne simple ; renvoie la position y après le dernier mot. */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines = 99): number {
  const words = text.split(/\s+/);
  let line = '';
  let lines = 0;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      if (++lines >= maxLines) {
        ctx.fillText(`${line}…`, x, y);
        return y + lh;
      }
      ctx.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, start: number, maxW: number, min: number): number {
  let px = start;
  ctx.font = font(px);
  while (px > min && ctx.measureText(text).width > maxW) {
    px -= 4;
    ctx.font = font(px);
  }
  return px;
}

/* Page de garde ---------------------------------------------------------- */

function drawTitle(ctx: CanvasRenderingContext2D, f: Fonts) {
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = `500 18px ${f.sans}`;
  spaced(ctx, 'PORTFOLIO — ÉDITION 2026', PAGE_W / 2, 180, 7);

  const [first, ...rest] = SITE.name.split(' ');
  ctx.font = `150px ${f.serif}`;
  ctx.fillText(first, PAGE_W / 2, 590);
  ctx.font = `italic 150px ${f.serif}`;
  ctx.fillText(rest.join(' '), PAGE_W / 2, 730);
  ctx.fillRect(PAGE_W / 2 - 40, 800, 80, 2);

  ctx.font = `500 19px ${f.sans}`;
  spaced(ctx, `${SITE.title.toUpperCase()} · ${SITE.city.toUpperCase()}`, PAGE_W / 2, 870, 4);

  ctx.font = `italic 40px ${f.serif}`;
  ctx.fillStyle = 'rgba(27,25,22,0.75)';
  wrap(ctx, SITE.tagline, PAGE_W / 2, 990, PAGE_W * 0.66, 52);

  ctx.font = `500 16px ${f.sans}`;
  ctx.fillStyle = FAINT;
  spaced(ctx, 'DEVFUSION · ZIMBA360 · AFRIDIGICOM', PAGE_W / 2, PAGE_H - 140, 6);
}

/* Sommaire ---------------------------------------------------------------- */

function drawToc(ctx: CanvasRenderingContext2D, f: Fonts, part: 0 | 1, hit: (x: number, y: number, w: number, h: number, a: HitRegion['action']) => void) {
  const all = tocEntries();
  const rows = part === 0 ? all.slice(0, TOC_LEFT_ROWS) : all.slice(TOC_LEFT_ROWS);
  let y: number;
  if (part === 0) {
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.font = `128px ${f.serif}`;
    ctx.fillText('Contents', M, 250);
    ctx.font = `italic 40px ${f.serif}`;
    ctx.fillStyle = MUTED;
    ctx.fillText('Sommaire — cliquez sur une ligne', M + 4, 310);
    y = 405;
  } else {
    y = 200;
  }
  const rowH = part === 0 ? 100 : 108;
  for (const r of rows) {
    // trait de séparation
    ctx.fillStyle = 'rgba(27,25,22,0.12)';
    ctx.fillRect(M, y - 56, PAGE_W - M * 2, 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = FAINT;
    ctx.font = `500 16px ${f.sans}`;
    spacedLeft(ctx, r.number, M, y - 6, 3);
    ctx.fillStyle = INK;
    fitFont(ctx, r.title, (px) => `${px}px ${f.serif}`, 46, PAGE_W - M * 2 - 160, 30);
    ctx.fillText(r.title, M + 70, y);
    ctx.fillStyle = MUTED;
    ctx.font = `italic 24px ${f.serif}`;
    ctx.fillText(r.subtitle, M + 70, y + 34);
    ctx.textAlign = 'right';
    ctx.fillStyle = FAINT;
    ctx.font = `500 16px ${f.sans}`;
    ctx.fillText(`p. ${String(folio(r.spread, 'left')).padStart(2, '0')}  →`, PAGE_W - M, y - 6);
    hit(M - 10, y - 56, PAGE_W - M * 2 + 20, rowH - 4, { type: 'goto', spread: r.spread });
    y += rowH;
  }
}

function spacedLeft(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

/* Profil ------------------------------------------------------------------- */

function sectionKicker(ctx: CanvasRenderingContext2D, f: Fonts, text: string, y: number) {
  ctx.fillStyle = INK;
  ctx.fillRect(M, y - 6, 36, 3);
  ctx.fillStyle = MUTED;
  ctx.font = `500 16px ${f.sans}`;
  spacedLeft(ctx, text, M + 52, y, 3);
}

function drawProfile(ctx: CanvasRenderingContext2D, f: Fonts) {
  const maxW = PAGE_W - M * 2;
  ctx.textAlign = 'left';
  sectionKicker(ctx, f, 'PROFIL', 150);
  ctx.fillStyle = INK;
  ctx.font = `100px ${f.serif}`;
  ctx.fillText('Ingénieur logiciel', M, 280);
  ctx.font = `italic 100px ${f.serif}`;
  ctx.fillText('Full Stack & IA', M, 375);
  ctx.fillStyle = MUTED;
  ctx.font = `500 17px ${f.sans}`;
  spacedLeft(ctx, PROFILE.stackLine.toUpperCase(), M, 440, 3);

  ctx.fillStyle = 'rgba(27,25,22,0.86)';
  ctx.font = `31px ${f.serif}`;
  let y = wrap(ctx, PROFILE.summary, M, 530, maxW, 44);
  ctx.fillStyle = MUTED;
  ctx.font = `italic 30px ${f.serif}`;
  y = wrap(ctx, PROFILE.values, M, y + 14, maxW, 42);

  // chiffres clés
  const stats = [PROFILE.stats[0], { value: String(PROJECTS.length), label: 'sites livrés' }, PROFILE.stats[1]];
  const sy = Math.max(y + 90, 1130);
  ctx.fillStyle = 'rgba(27,25,22,0.14)';
  ctx.fillRect(M, sy - 95, maxW, 1);
  stats.forEach((st, i) => {
    const x = M + i * (maxW / 3);
    ctx.fillStyle = INK;
    ctx.font = `72px ${f.serif}`;
    ctx.fillText(st.value, x, sy);
    ctx.fillStyle = FAINT;
    ctx.font = `500 14px ${f.sans}`;
    spacedLeft(ctx, st.label.toUpperCase(), x, sy + 34, 2);
  });
  ctx.fillStyle = MUTED;
  ctx.font = `italic 24px ${f.serif}`;
  ctx.fillText(PROFILE.languages.join(' · '), M, sy + 100);
}

function drawTimeline(ctx: CanvasRenderingContext2D, f: Fonts) {
  const maxW = PAGE_W - M * 2 - 44;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `112px ${f.serif}`;
  ctx.fillText('Parcours', M, 230);
  ctx.fillStyle = MUTED;
  ctx.font = `italic 34px ${f.serif}`;
  ctx.fillText('de 2022 à aujourd’hui', M + 4, 285);

  let y = 380;
  const x = M + 44;
  // fil du temps
  ctx.fillStyle = 'rgba(27,25,22,0.18)';
  ctx.fillRect(M + 7, y - 10, 1.5, 7 * 132 - 40);
  for (const e of EXPERIENCE) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(M + 8, y - 6, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = FAINT;
    ctx.font = `500 14px ${f.sans}`;
    spacedLeft(ctx, e.period.toUpperCase(), x, y, 2);
    ctx.fillStyle = INK;
    ctx.font = `34px ${f.serif}`;
    const role = e.role;
    ctx.fillText(role, x, y + 42);
    const rw = ctx.measureText(`${role} `).width;
    ctx.font = `italic 34px ${f.serif}`;
    const oneLine = rw + ctx.measureText(`— ${e.company}`).width < maxW;
    if (oneLine) ctx.fillText(`— ${e.company}`, x + rw, y + 42);
    else {
      ctx.font = `italic 26px ${f.serif}`;
      ctx.fillText(e.company, x, y + 72);
    }
    ctx.fillStyle = MUTED;
    ctx.font = `19px ${f.sans}`;
    wrap(ctx, e.summary, x, y + (oneLine ? 74 : 102), maxW, 26, oneLine ? 2 : 1);
    y += 132;
  }
}

/* Réalisations -------------------------------------------------------------- */

function drawHighlights(ctx: CanvasRenderingContext2D, f: Fonts) {
  const maxW = PAGE_W - M * 2 - 90;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `112px ${f.serif}`;
  ctx.fillText('Réalisations', M, 230);
  ctx.fillStyle = MUTED;
  ctx.font = `italic 34px ${f.serif}`;
  ctx.fillText('ce dont je suis le plus fier', M + 4, 285);

  let y = 410;
  HIGHLIGHTS.forEach((h, i) => {
    ctx.fillStyle = 'rgba(27,25,22,0.14)';
    ctx.fillRect(M, y - 58, PAGE_W - M * 2, 1);
    ctx.fillStyle = FAINT;
    ctx.font = `italic 48px ${f.serif}`;
    ctx.fillText(String(i + 1).padStart(2, '0'), M, y + 6);
    ctx.fillStyle = INK;
    ctx.font = `40px ${f.serif}`;
    ctx.fillText(h.title, M + 90, y);
    ctx.fillStyle = 'rgba(27,25,22,0.78)';
    ctx.font = `27px ${f.serif}`;
    wrap(ctx, h.detail, M + 90, y + 46, maxW, 36, 3);
    y += 215;
  });
}

function drawNotable(ctx: CanvasRenderingContext2D, f: Fonts) {
  const maxW = PAGE_W - M * 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `96px ${f.serif}`;
  ctx.fillText('Projets', M, 220);
  ctx.font = `italic 96px ${f.serif}`;
  ctx.fillText('significatifs', M, 310);

  let y = 420;
  for (const p of NOTABLE_PROJECTS) {
    ctx.fillStyle = 'rgba(27,25,22,0.14)';
    ctx.fillRect(M, y - 44, maxW, 1);
    ctx.fillStyle = INK;
    ctx.font = `500 24px ${f.sans}`;
    ctx.fillText(p.title, M, y);
    ctx.fillStyle = MUTED;
    ctx.font = `27px ${f.serif}`;
    wrap(ctx, p.detail, M, y + 40, maxW, 36, 2);
    y += 140;
  }

  // formation
  y += 40;
  sectionKicker(ctx, f, 'FORMATION', y);
  for (const e of EDUCATION) {
    ctx.fillStyle = INK;
    ctx.font = `38px ${f.serif}`;
    ctx.fillText(e.title, M, y + 60);
    ctx.fillStyle = MUTED;
    ctx.font = `19px ${f.sans}`;
    ctx.fillText(`${e.place} · ${e.period}`, M, y + 96);
    y += 110;
  }
  ctx.fillStyle = INK;
  ctx.font = `italic 32px ${f.serif}`;
  ctx.fillText(PROFILE.availability + '.', M, Math.max(y + 60, 1240));
}

/* Projet : page de gauche -------------------------------------------------- */

function drawProjectInfo(
  ctx: CanvasRenderingContext2D,
  f: Fonts,
  p: Project,
  index: number,
  hit: (x: number, y: number, w: number, h: number, a: HitRegion['action']) => void,
) {
  const maxW = PAGE_W - M * 2;
  ctx.textAlign = 'left';

  // repère couleur + numéro
  ctx.fillStyle = p.primaryColor;
  ctx.fillRect(M, 150, 36, 4);
  ctx.fillStyle = MUTED;
  ctx.font = `500 16px ${f.sans}`;
  spacedLeft(ctx, `PROJET ${String(index + 1).padStart(2, '0')}  ·  ${shown(p.sector).toUpperCase()}`, M + 52, 158, 3);

  // titre : dernier mot en italique s'il y en a plusieurs
  const words = p.name.split(' ');
  const last = words.length > 1 ? words.pop()! : '';
  const head = words.join(' ');
  const size = fitFont(ctx, p.name, (px) => `${px}px ${f.serif}`, 132, maxW, 64);
  ctx.fillStyle = INK;
  let y = 330;
  ctx.font = `${size}px ${f.serif}`;
  if (ctx.measureText(p.name).width <= maxW) {
    ctx.fillText(head, M, y);
    if (last) {
      const w = ctx.measureText(`${head} `).width;
      ctx.font = `italic ${size}px ${f.serif}`;
      ctx.fillText(last, M + w, y);
    }
  } else {
    ctx.fillText(head, M, y);
    y += size * 0.95;
    ctx.font = `italic ${size}px ${f.serif}`;
    ctx.fillText(last, M, y);
  }

  // sous-titre
  y += 72;
  ctx.fillStyle = MUTED;
  ctx.font = `italic 40px ${f.serif}`;
  ctx.fillText(shown(p.sector), M, y);

  // description
  y += 90;
  ctx.fillStyle = 'rgba(27,25,22,0.85)';
  ctx.font = `34px ${f.serif}`;
  y = wrap(ctx, shown(p.description) === '—' ? 'Description à venir.' : p.description, M, y, maxW, 48, 7);

  // fiche : rôle / stack / année
  y = Math.max(y + 50, 940);
  ctx.fillStyle = 'rgba(27,25,22,0.14)';
  ctx.fillRect(M, y - 50, maxW, 1);
  const cols: [string, string][] = [
    ['RÔLE', shown(p.role)],
    ['ANNÉE', shown(p.year)],
  ];
  cols.forEach(([label, value], i) => {
    const x = M + i * (maxW / 2);
    ctx.fillStyle = FAINT;
    ctx.font = `500 14px ${f.sans}`;
    spacedLeft(ctx, label, x, y, 3);
    ctx.fillStyle = INK;
    ctx.font = `500 24px ${f.sans}`;
    wrap(ctx, value, x, y + 40, maxW / 2 - 30, 32, 2);
  });
  y += 120;
  ctx.fillStyle = FAINT;
  ctx.font = `500 14px ${f.sans}`;
  spacedLeft(ctx, 'STACK', M, y, 3);
  ctx.fillStyle = INK;
  ctx.font = `500 24px ${f.sans}`;
  wrap(ctx, shownList(p.stack), M, y + 40, maxW, 32, 2);

  // lien
  const ly = PAGE_H - 170;
  ctx.fillStyle = INK;
  ctx.font = `500 26px ${f.sans}`;
  const label = 'Visiter le site ↗';
  const lw = ctx.measureText(label).width;
  ctx.fillText(label, M, ly);
  ctx.fillRect(M, ly + 10, lw, 2);
  ctx.fillStyle = MUTED;
  ctx.font = `italic 26px ${f.serif}`;
  ctx.fillText(displayUrl(p.url), M + lw + 24, ly);
  hit(M - 12, ly - 40, lw + 40, 64, { type: 'link', url: p.url });
}

/* Projet : page de droite (capture dans un mockup, fond couleur de la marque) --- */

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Dessine l'image en mode « cover », calée en haut. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, w: number, h: number, fallback: string, f: Fonts) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (img) {
    const s = Math.max(w / img.width, h / img.height);
    ctx.drawImage(img, x + (w - img.width * s) / 2, y, img.width * s, img.height * s);
  } else {
    ctx.fillStyle = '#e9e6e1';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.font = `italic 28px ${f.serif}`;
    ctx.textAlign = 'center';
    ctx.fillText(fallback, x + w / 2, y + h / 2);
  }
  ctx.restore();
}

function drawProjectShot(ctx: CanvasRenderingContext2D, rc: RenderContext, p: Project, side: Side) {
  const f = rc.fonts;
  const base = p.primaryColor;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  // lumière douce + grain
  const g = ctx.createRadialGradient(PAGE_W * 0.45, PAGE_H * 0.35, 50, PAGE_W * 0.5, PAGE_H * 0.5, PAGE_W);
  g.addColorStop(0, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  gutter(ctx, side, 0.25);

  const light = luminance(base) > 0.45;
  const fg = light ? 'rgba(20,18,16,0.8)' : 'rgba(255,255,255,0.85)';
  const desktop = p.images ? rc.image(p.images.desktop) : null;
  const mobile = p.images ? rc.image(p.images.mobile) : null;
  const label = displayUrl(p.url);
  const pending = p.images ? label : 'Capture à venir';

  // ordinateur portable
  const sw = 780;
  const sh = Math.round(sw * (800 / 1280));
  const sx = (PAGE_W - sw) / 2 - 40;
  const sy = 360;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 30;
  ctx.fillStyle = '#121214';
  roundRect(ctx, sx - 18, sy - 18, sw + 36, sh + 36, 22);
  ctx.fill();
  ctx.restore();
  drawCover(ctx, desktop, sx, sy, sw, sh, pending, f);
  // base du portable
  ctx.fillStyle = '#2a2b2f';
  ctx.beginPath();
  ctx.moveTo(sx - 70, sy + sh + 18);
  ctx.lineTo(sx + sw + 70, sy + sh + 18);
  ctx.lineTo(sx + sw + 40, sy + sh + 46);
  ctx.lineTo(sx - 40, sy + sh + 46);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#16171a';
  ctx.fillRect(sx + sw / 2 - 70, sy + sh + 18, 140, 8);

  // téléphone, par-dessus
  const pw = 230;
  const ph = Math.round(pw * (1266 / 585));
  const px = PAGE_W - M - pw + 10;
  const py = sy + sh - ph * 0.5;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = '#0d0d0f';
  roundRect(ctx, px - 12, py - 12, pw + 24, ph + 24, 40);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 30);
  ctx.clip();
  drawCover(ctx, mobile, px, py, pw, ph, '', f);
  ctx.restore();

  // légende
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.font = `500 16px ${f.sans}`;
  spacedLeft(ctx, label.toUpperCase(), M, 170, 4);
  ctx.font = `italic 40px ${f.serif}`;
  ctx.fillText(p.name, M, PAGE_H - 110);
}

/* Compétences ----------------------------------------------------------- */

function drawSkills(ctx: CanvasRenderingContext2D, f: Fonts) {
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `112px ${f.serif}`;
  ctx.fillText('Compétences', M, 250);
  ctx.font = `italic 112px ${f.serif}`;
  ctx.fillText('& stack', M, 360);
  let y = 470;
  for (const cat of SKILLS) {
    ctx.fillStyle = 'rgba(27,25,22,0.14)';
    ctx.fillRect(M, y - 50, PAGE_W - M * 2, 1);
    ctx.fillStyle = FAINT;
    ctx.font = `500 15px ${f.sans}`;
    spacedLeft(ctx, cat.label.toUpperCase(), M, y, 3);
    ctx.fillStyle = INK;
    ctx.font = `30px ${f.serif}`;
    y = wrap(ctx, cat.items.join(' · '), M, y + 44, PAGE_W - M * 2, 40) + 62;
  }
  ctx.fillStyle = MUTED;
  ctx.font = `italic 32px ${f.serif}`;
  wrap(ctx, SKILLS_NOTE, M, Math.min(Math.max(y, 1180), 1250), PAGE_W - M * 2, 42);
}

/* Contact ----------------------------------------------------------------- */

function drawContact(ctx: CanvasRenderingContext2D, f: Fonts, hit: (x: number, y: number, w: number, h: number, a: HitRegion['action']) => void) {
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `112px ${f.serif}`;
  ctx.fillText('Travaillons', M, 250);
  ctx.font = `italic 112px ${f.serif}`;
  ctx.fillText('ensemble.', M, 360);

  const c = SITE.contact;
  const wa = c.whatsapp.replace(/[^\d]/g, '');
  const rows: [string, string, string][] = [
    ['EMAIL', c.email, `mailto:${c.email}`],
    ['WHATSAPP', c.whatsapp, `https://wa.me/${wa}`],
    ['LINKEDIN', c.linkedin.replace(/^https?:\/\/(www\.)?/, ''), c.linkedin],
    ['GITHUB', c.github.replace(/^https?:\/\/(www\.)?/, ''), c.github],
  ];
  let y = 520;
  for (const [label, value, url] of rows) {
    ctx.fillStyle = 'rgba(27,25,22,0.14)';
    ctx.fillRect(M, y - 50, PAGE_W - M * 2, 1);
    ctx.fillStyle = FAINT;
    ctx.font = `500 15px ${f.sans}`;
    spacedLeft(ctx, label, M, y, 3);
    ctx.fillStyle = INK;
    fitFont(ctx, value, (px) => `${px}px ${f.serif}`, 40, PAGE_W - M * 2 - 60, 24);
    ctx.fillText(value, M, y + 50);
    ctx.textAlign = 'right';
    ctx.font = `500 22px ${f.sans}`;
    ctx.fillText('↗', PAGE_W - M, y + 46);
    ctx.textAlign = 'left';
    hit(M - 10, y - 45, PAGE_W - M * 2 + 20, 110, { type: 'link', url });
    y += 140;
  }

  // studios (wordmarks provisoires — TODO : remplacer par les vrais logos)
  y = PAGE_H - 200;
  ctx.fillStyle = 'rgba(27,25,22,0.14)';
  ctx.fillRect(M, y - 60, PAGE_W - M * 2, 1);
  ctx.fillStyle = FAINT;
  ctx.font = `500 14px ${f.sans}`;
  spacedLeft(ctx, 'CO-FONDATEUR', M, y - 20, 3);
  ctx.fillStyle = INK;
  ctx.font = `700 40px ${f.sans}`;
  ctx.fillText('DevFusion', M, y + 40);
  const w = ctx.measureText('DevFusion').width;
  ctx.font = `900 40px ${f.sans}`;
  ctx.fillText('ZIMBA360', M + w + 70, y + 40);
}

/* Colophon / dernière page ------------------------------------------------- */

function drawColophon(ctx: CanvasRenderingContext2D, f: Fonts) {
  ctx.textAlign = 'center';
  ctx.fillStyle = FAINT;
  ctx.font = `italic 40px ${f.serif}`;
  ctx.fillText('Fin.', PAGE_W / 2, PAGE_H / 2);
  ctx.font = `500 14px ${f.sans}`;
  spaced(ctx, `${SITE.city.toUpperCase()} · 2026`, PAGE_W / 2, PAGE_H / 2 + 50, 6);
}
