import gsap from 'gsap';
import * as THREE from 'three';
import { SPREADS } from '../pages/page-model';
import { HitRegion } from '../pages/page-renderer';
import { PageTextures, Side, pageKey } from '../pages/page-textures';
import { BOOK } from './config';
import { Leaf } from './leaf';
import { Fonts, createCoverTextures, createEndpaperTexture, createPageEdgeTexture } from './textures';

const { width: W, depth: D, thickness: H, cover: C, overhang: O } = BOOK;
const CW = W + O; // largeur couverture (depuis la charnière)
const CD = D + O * 2;
const S = SPREADS.length; // une feuille par double page (la dernière ne se tourne jamais)
const GAP = (H - C * 2) / S; // épaisseur d'une feuille

const TURN_DURATION = 0.9;
const FAST_DURATION = 0.55;
const FAST_STAGGER = 0.07;

export interface PageHit {
  spread: number;
  side: Side;
  /** coordonnées dans la page (0–1, origine en haut à gauche) */
  u: number;
  v: number;
  region: HitRegion | null;
}

/**
 * Le livre 3D.
 *
 * Repère local : la reliure est sur l'axe z en x = 0, les pages s'étendent vers +x.
 * Fermé, le livre est décalé de -W/2 pour être centré ; ouvert, la reliure est au centre.
 * La couverture pivote autour d'une charnière placée à mi-épaisseur : après un demi-tour
 * elle se retrouve exactement à plat sur le bureau, à gauche.
 *
 * Les pages sont des feuilles (recto/verso) empilées : la feuille k porte la page droite
 * de la double page k et la page gauche de la double page k+1.
 */
export class BookMesh {
  /** Objet à ajouter à la scène. */
  readonly object = new THREE.Group(); // placement global (rotation, soulèvement)
  /** Meshes cliquables quand le livre est fermé. */
  readonly coverTargets: THREE.Object3D[] = [];
  /** Double page affichée (ou visée pendant une animation). */
  spread = 0;

  private readonly hover = new THREE.Group();
  private readonly root = new THREE.Group();
  private readonly coverPivot = new THREE.Group();
  private readonly lift = { v: 0 };
  private readonly leaves: Leaf[] = [];
  private readonly stackRight: THREE.Mesh;
  private readonly stackLeft: THREE.Mesh;
  private readonly shadowRight: THREE.Mesh;
  private readonly shadowLeft: THREE.Mesh;
  private readonly textures: PageTextures;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private hovered = false;
  private dragLeaf: Leaf | null = null;
  private turning: gsap.core.Tween[] = [];

  constructor(fonts: Fonts, maxAniso: number, mobile: boolean, private readonly onTurnStart?: () => void) {
    this.textures = new PageTextures(fonts, maxAniso, mobile ? 1024 : 1280, mobile ? 6 : 10);

    const cover = createCoverTextures(fonts);
    const endpaper = createEndpaperTexture(fonts);
    const edge = createPageEdgeTexture();
    for (const t of [cover.map, cover.bump, cover.metalness, cover.roughness, endpaper]) t.anisotropy = maxAniso;

    const coverOuter = new THREE.MeshStandardMaterial({
      map: cover.map,
      metalnessMap: cover.metalness,
      metalness: 1,
      roughnessMap: cover.roughness,
      roughness: 1,
      bumpMap: cover.bump,
      bumpScale: 2.2,
    });
    const coverEdge = new THREE.MeshStandardMaterial({ color: '#0a0a0c', roughness: 0.75 });
    const inner = new THREE.MeshStandardMaterial({ map: endpaper, roughness: 0.92 });
    const backInner = new THREE.MeshStandardMaterial({ color: '#141317', roughness: 0.9 });
    const pageEdge = new THREE.MeshStandardMaterial({ map: edge, roughness: 0.95 });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(coverOuter, coverEdge, inner, backInner, pageEdge, hidden, edge);
    this.disposables.push(cover.map, cover.bump, cover.metalness, cover.roughness, endpaper, this.textures);

    // ordre des faces BoxGeometry : +x, -x, +y, -y, +z, -z
    const box = (w: number, h: number, d: number, mats: THREE.Material | THREE.Material[], target = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
      m.castShadow = m.receiveShadow = true;
      if (target) this.coverTargets.push(m);
      this.disposables.push(m.geometry);
      return m;
    };

    const back = box(CW, C, CD, [coverEdge, coverEdge, backInner, coverEdge, coverEdge, coverEdge]);
    back.position.set(CW / 2, C / 2, 0);

    const spine = box(C, H, CD, coverEdge);
    spine.position.set(-C / 2, H / 2, 0);

    const front = box(CW, C, CD, [coverEdge, coverEdge, coverOuter, inner, coverEdge, coverEdge]);
    front.position.set(CW / 2, H / 2 - C / 2, 0);
    this.coverPivot.position.set(0, H / 2, 0);
    this.coverPivot.add(front);

    // tranches des piles de pages (seuls les côtés sont visibles ; les feuilles font le dessus)
    const stackMats = [pageEdge, hidden, hidden, hidden, pageEdge, pageEdge];
    this.stackRight = box(W - 0.006, 1, D, stackMats);
    this.stackLeft = box(W - 0.006, 1, D, [hidden, pageEdge, hidden, hidden, pageEdge, pageEdge], false);
    this.stackRight.castShadow = this.stackLeft.castShadow = false;

    // feuilles
    for (let k = 0; k < S; k++) {
      const leaf = new Leaf(
        k,
        new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.FrontSide, map: this.textures.blankRight }),
        new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.BackSide, map: this.textures.blankLeft }),
      );
      this.leaves.push(leaf);
      this.root.add(leaf.object);
    }

    // ombre douce projetée par la page qui tourne sur la page du dessous
    const shadowTex = this.makeShadowTexture();
    this.disposables.push(shadowTex);
    const shadowPlane = (mirror: boolean) => {
      const geo = new THREE.PlaneGeometry(W, D);
      geo.rotateX(-Math.PI / 2);
      geo.translate(mirror ? -W / 2 : W / 2, 0, 0);
      const mat = new THREE.MeshBasicMaterial({
        color: '#000',
        alphaMap: shadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      if (mirror) {
        mat.alphaMap = shadowTex.clone();
        mat.alphaMap.repeat.x = -1;
        mat.alphaMap.offset.x = 1;
        mat.alphaMap.wrapS = THREE.RepeatWrapping;
        this.disposables.push(mat.alphaMap);
      }
      this.disposables.push(geo, mat);
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 2;
      return m;
    };
    this.shadowRight = shadowPlane(false);
    this.shadowLeft = shadowPlane(true);

    this.root.position.x = -W / 2;
    this.root.add(back, spine, this.coverPivot, this.stackRight, this.stackLeft, this.shadowRight, this.shadowLeft);
    this.hover.add(this.root);
    this.object.add(this.hover);
    this.object.rotation.y = -0.16;
  }

  /** Vrai si quelque chose bouge dans le livre (pour recalculer les ombres). */
  get busy(): boolean {
    return (
      this.dragLeaf !== null ||
      this.lift.v !== 0 ||
      Math.abs(this.hover.position.y - (this.hovered ? 0.035 : 0)) > 1e-4 ||
      this.leaves.some((l) => l.animating)
    );
  }

  get totalSpreads(): number {
    return S;
  }

  /**
   * Timeline d'ouverture (jouée en avant pour ouvrir, en arrière pour fermer).
   * `camera` est l'objet {t} animé de 0 (plan large) à 1 (plan rapproché).
   */
  buildTimeline(camera: { t: number }, onOpen: () => void, onClosed: () => void): gsap.core.Timeline {
    return gsap
      .timeline({ paused: true, onComplete: onOpen, onReverseComplete: onClosed })
      .to(camera, { t: 1, duration: 2.2, ease: 'power3.inOut' }, 0)
      .to(this.object.rotation, { y: 0, duration: 1.8, ease: 'power3.inOut' }, 0)
      .to(this.lift, { v: 0.14, duration: 0.6, ease: 'power2.out' }, 0)
      .to(this.lift, { v: 0, duration: 0.9, ease: 'power2.inOut' }, 1.25)
      .to(this.root.position, { x: 0, duration: 1.7, ease: 'power3.inOut' }, 0.25)
      .to(this.coverPivot.rotation, { z: Math.PI, duration: 1.7, ease: 'power2.inOut' }, 0.4);
  }

  /* Navigation ----------------------------------------------------------- */

  /**
   * Tourne les pages jusqu'à `target`. Plusieurs pages d'un coup (sommaire) :
   * elles défilent rapidement, en cascade. La promesse se résout à la fin.
   */
  turnTo(target: number, fast = false): Promise<void> {
    target = THREE.MathUtils.clamp(target, 0, S - 1);
    const from = this.spread;
    if (target === from) return Promise.resolve();
    this.killTurning();
    this.spread = target;
    const forward = target > from;
    // feuilles concernées, dans l'ordre où elles tournent
    const ids = forward ? range(from, target) : range(target, from).reverse();
    const many = ids.length > 1 || fast;
    this.onTurnStart?.();
    return new Promise((resolve) => {
      ids.forEach((k, i) => {
        const leaf = this.leaves[k];
        leaf.dir = forward ? 1 : -1;
        const tw = gsap.to(leaf, {
          p: forward ? 1 : 0,
          duration: many ? FAST_DURATION : TURN_DURATION,
          delay: many ? i * FAST_STAGGER : 0,
          ease: many ? 'power1.inOut' : 'power2.inOut',
          onComplete: i === ids.length - 1 ? () => resolve() : undefined,
        });
        this.turning.push(tw);
      });
    });
  }

  /** Début d'un glisser : renvoie false s'il n'y a pas de page à tourner dans ce sens. */
  dragStart(dir: 1 | -1): boolean {
    const k = dir === 1 ? this.spread : this.spread - 1;
    if (k < 0 || k >= S - 1) return false;
    this.killTurning();
    this.dragLeaf = this.leaves[k];
    this.dragLeaf.dir = dir;
    return true;
  }

  /** p : 0 → la page n'a pas bougé, 1 → elle est complètement tournée (dans le sens du glisser). */
  dragSet(progress: number): void {
    const leaf = this.dragLeaf;
    if (!leaf) return;
    const t = THREE.MathUtils.clamp(progress, 0, 1);
    leaf.p = leaf.dir === 1 ? t : 1 - t;
  }

  /** Relâchement : termine la page ou la ramène. Renvoie la double page finale. */
  dragEnd(complete: boolean): Promise<number> {
    const leaf = this.dragLeaf;
    this.dragLeaf = null;
    if (!leaf) return Promise.resolve(this.spread);
    const forward = leaf.dir === 1;
    const end = complete === forward ? 1 : 0;
    if (complete) {
      this.spread += forward ? 1 : -1;
      this.onTurnStart?.();
    }
    // si on annule, la page revient en déroulant la même courbe (pas de changement de sens → pas de saut)
    const remaining = Math.abs(end - leaf.p);
    return new Promise((resolve) => {
      this.turning.push(
        gsap.to(leaf, {
          p: end,
          duration: Math.max(0.25, TURN_DURATION * remaining),
          ease: 'power2.out',
          onComplete: () => resolve(this.spread),
        }),
      );
    });
  }

  /* Interaction ------------------------------------------------------------ */

  /** Page touchée par un rayon (et zone cliquable éventuelle). */
  pick(raycaster: THREE.Raycaster): PageHit | null {
    const targets: THREE.Object3D[] = [];
    for (const l of this.leaves) if (l.object.visible) targets.push(l.front, l.back);
    const hit = raycaster.intersectObjects(targets, false)[0];
    if (!hit || !hit.uv) return null;
    const leaf = hit.object.userData['leaf'] as Leaf;
    const isFront = hit.object === leaf.front;
    const spread = isFront ? leaf.index : leaf.index + 1;
    const side: Side = isFront ? 'right' : 'left';
    if (spread >= S) return null;
    // la texture du verso est en miroir : on remet u dans le sens de lecture
    const u = isFront ? hit.uv.x : 1 - hit.uv.x;
    const v = 1 - hit.uv.y;
    const region =
      this.textures.regions(spread, side).find((r) => u >= r.x && u <= r.x + r.w && v >= r.y && v <= r.y + r.h) ?? null;
    return { spread, side, u, v, region };
  }

  /** Rayon réutilisable pour les tests de survol. */
  get ray(): THREE.Raycaster {
    return this.raycaster;
  }

  /** Point de la reliure en coordonnées monde (pour savoir si on clique à gauche ou à droite). */
  spineWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.root.localToWorld(target.set(0, H / 2, 0));
  }

  /** Point du bord extérieur droit (pour convertir un glisser en pixels → progression). */
  edgeWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.root.localToWorld(target.set(W, H / 2, 0));
  }

  setHovered(v: boolean): void {
    this.hovered = v;
  }

  /* Boucle ---------------------------------------------------------------- */

  update(dt: number, closed: boolean): void {
    const target = this.hovered && closed ? 0.035 : 0;
    this.hover.position.y = THREE.MathUtils.damp(this.hover.position.y, target, 8, dt);
    this.object.position.y = this.lift.v;

    // épaisseur des piles (continue pendant les animations)
    let turned = 0;
    let shadow = 0;
    let shadowSide = 1;
    for (const l of this.leaves) {
      turned += l.p;
      const s = Math.sin(l.p * Math.PI);
      if (s > shadow) {
        shadow = s;
        shadowSide = l.p < 0.5 ? 1 : -1;
      }
    }
    const rightH = Math.max(0.0004, (S - turned) * GAP - GAP * 0.6);
    const leftH = Math.max(0.0004, turned * GAP - GAP * 0.6);
    this.stackRight.scale.y = rightH;
    this.stackRight.position.set(W / 2 + 0.003, C + rightH / 2, 0);
    this.stackLeft.scale.y = leftH;
    this.stackLeft.position.set(-W / 2 - 0.003, C + leftH / 2, 0);
    this.stackLeft.visible = turned > 0.01;

    // ombre portée : sur la pile que la page survole
    const sm = this.shadowRight.material as THREE.MeshBasicMaterial;
    const smL = this.shadowLeft.material as THREE.MeshBasicMaterial;
    sm.opacity = shadowSide === 1 ? shadow * 0.45 : 0;
    smL.opacity = shadowSide === -1 ? shadow * 0.45 : 0;
    this.shadowRight.position.y = C + rightH + GAP * 0.9;
    this.shadowLeft.position.y = C + leftH + GAP * 0.9;
    this.shadowRight.visible = sm.opacity > 0.01;
    this.shadowLeft.visible = smL.opacity > 0.01;

    // feuilles : position, forme, visibilité, textures
    const s = this.spread;
    const want: string[] = [];
    for (const l of this.leaves) {
      const k = l.index;
      const near = k >= s - 2 && k <= s + 1;
      const visible = near || l.animating;
      l.object.visible = visible;
      if (!visible) continue;
      const yR = C + (S - k) * GAP;
      const yL = C + (k + 1) * GAP;
      const e = l.p * l.p * (3 - 2 * l.p);
      l.object.position.y = yR + (yL - yR) * e + Math.sin(l.p * Math.PI) * 0.012;
      l.deform();
      // la page qui tourne projette une ombre réelle (spot) ; les pages à plat non (évite l'acné)
      l.front.castShadow = l.back.castShadow = l.animating;
      this.assign(l, want);
    }
    this.textures.want(want);
    this.textures.tick();
  }

  dispose(): void {
    this.killTurning();
    for (const l of this.leaves) l.dispose();
    for (const d of this.disposables) d.dispose();
  }

  /* ---------------------------------------------------------------- */

  private assign(l: Leaf, want: string[]): void {
    const k = l.index;
    const frontMat = l.front.material as THREE.MeshStandardMaterial;
    const backMat = l.back.material as THREE.MeshStandardMaterial;
    const front = this.textures.get(k, 'right') ?? this.textures.blankRight;
    const back = k + 1 < S ? this.textures.get(k + 1, 'left') ?? this.textures.blankLeft : this.textures.blankLeft;
    want.push(pageKey(k, 'right'), pageKey(k + 1, 'left'));
    if (frontMat.map !== front) {
      frontMat.map = front;
      frontMat.needsUpdate = true;
    }
    if (backMat.map !== back) {
      backMat.map = back;
      backMat.needsUpdate = true;
    }
  }

  private killTurning(): void {
    for (const t of this.turning) t.progress(1).kill();
    this.turning = [];
  }

  private makeShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 4;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.5, '#555');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 4);
    return new THREE.CanvasTexture(c);
  }
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i < b; i++) out.push(i);
  return out;
}
