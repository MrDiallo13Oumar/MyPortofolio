import * as THREE from 'three';
import { Fonts, paperBase } from '../scene/textures';
import { SPREADS } from './page-model';
import { HitRegion, PAGE_H, PAGE_W, renderPage } from './page-renderer';

export type Side = 'left' | 'right';
export const pageKey = (spread: number, side: Side) => `${spread}:${side}`;

interface Entry {
  spread: number;
  side: Side;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  regions: HitRegion[];
  /** images manquantes au dernier rendu */
  waiting: Set<string>;
}

/**
 * Textures des pages, générées à la demande (une par frame pour éviter les à-coups)
 * et libérées quand on s'éloigne. Les pages de gauche sont des versos : texture inversée en x.
 */
export class PageTextures {
  readonly blankRight: THREE.CanvasTexture;
  readonly blankLeft: THREE.CanvasTexture;
  private readonly entries = new Map<string, Entry>();
  private readonly queue: string[] = [];
  private readonly images = new Map<string, { img: HTMLImageElement; ok: boolean }>();
  private wanted = new Set<string>();

  constructor(
    private readonly fonts: Fonts,
    private readonly maxAniso: number,
    private readonly width: number,
    private readonly keep = 10,
  ) {
    const blank = document.createElement('canvas');
    blank.width = 256;
    blank.height = Math.round((256 * PAGE_H) / PAGE_W);
    paperBase(blank.getContext('2d')!, blank.width, blank.height, 3);
    this.blankRight = this.makeTexture(blank, 'right');
    this.blankLeft = this.makeTexture(blank, 'left');
  }

  /** Texture prête ou null (alors mise en file). */
  get(spread: number, side: Side): THREE.Texture | null {
    const key = pageKey(spread, side);
    const e = this.entries.get(key);
    if (e) return e.texture;
    if (spread >= 0 && spread < SPREADS.length && !this.queue.includes(key)) this.queue.push(key);
    return null;
  }

  regions(spread: number, side: Side): HitRegion[] {
    return this.entries.get(pageKey(spread, side))?.regions ?? [];
  }

  /** Pages à garder en priorité (autour de la double page courante). */
  want(keys: string[]): void {
    this.wanted = new Set(keys);
    // priorité : ce qui est voulu passe devant
    this.queue.sort((a, b) => Number(this.wanted.has(b)) - Number(this.wanted.has(a)));
    if (this.entries.size <= this.keep) return;
    for (const [key, e] of this.entries) {
      if (this.entries.size <= this.keep) break;
      if (this.wanted.has(key)) continue;
      e.texture.dispose();
      this.entries.delete(key);
    }
  }

  /** Génère au plus une page en attente. Renvoie true si une texture a changé. */
  tick(): boolean {
    const key = this.queue.shift();
    if (!key) return false;
    const [s, side] = key.split(':') as [string, Side];
    const spread = Number(s);
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = Math.round((this.width * PAGE_H) / PAGE_W);
    const entry: Entry = {
      spread,
      side,
      canvas,
      texture: this.makeTexture(canvas, side),
      regions: [],
      waiting: new Set(),
    };
    this.draw(entry);
    this.entries.set(key, entry);
    return true;
  }

  dispose(): void {
    for (const e of this.entries.values()) e.texture.dispose();
    this.entries.clear();
    this.blankLeft.dispose();
    this.blankRight.dispose();
  }

  /* ---------------------------------------------------------------- */

  private makeTexture(canvas: HTMLCanvasElement, side: Side): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.maxAniso;
    if (side === 'left') {
      // verso d'une feuille retournée : u va de la reliure vers l'extérieur → miroir
      t.wrapS = THREE.RepeatWrapping;
      t.repeat.x = -1;
      t.offset.x = 1;
    }
    return t;
  }

  private draw(e: Entry): void {
    const ctx = e.canvas.getContext('2d')!;
    ctx.setTransform(e.canvas.width / PAGE_W, 0, 0, e.canvas.height / PAGE_H, 0, 0);
    e.waiting.clear();
    const def = SPREADS[e.spread][e.side];
    e.regions = renderPage(ctx, def, e.side, e.spread, {
      fonts: this.fonts,
      image: (src) => {
        const img = this.image(src);
        if (!img) e.waiting.add(src);
        return img;
      },
    });
    e.texture.needsUpdate = true;
  }

  /** Charge une image (WebP) une seule fois ; redessine les pages qui l'attendent. */
  private image(src: string): HTMLImageElement | null {
    const known = this.images.get(src);
    if (known) return known.ok ? known.img : null;
    const img = new Image();
    img.decoding = 'async';
    const rec = { img, ok: false };
    this.images.set(src, rec);
    img.onload = () => {
      rec.ok = true;
      for (const e of this.entries.values()) if (e.waiting.has(src)) this.draw(e);
    };
    img.src = src;
    return null;
  }
}
