import gsap from 'gsap';
import * as THREE from 'three';
import { BOOK, SCENE_COLORS } from './config';
import {
  Fonts,
  createCoverTextures,
  createEndpaperTexture,
  createPageEdgeTexture,
  createTitlePageTexture,
} from './textures';

const { width: W, depth: D, thickness: H, cover: C, overhang: O } = BOOK;
const CW = W + O; // largeur couverture (depuis la charnière)
const CD = D + O * 2;

/**
 * Le livre 3D.
 *
 * Repère local : la reliure est sur l'axe z en x = 0, les pages s'étendent vers +x.
 * Fermé, le livre est décalé de -W/2 pour être centré ; ouvert, la reliure est au centre.
 * La couverture pivote autour d'une charnière placée à mi-épaisseur : après un demi-tour
 * elle se retrouve exactement à plat sur le bureau, à gauche.
 */
export class BookMesh {
  /** Objet à ajouter à la scène. */
  readonly object = new THREE.Group(); // placement global (rotation, soulèvement)
  /** Meshes cliquables (raycast). */
  readonly hitTargets: THREE.Object3D[] = [];

  private readonly hover = new THREE.Group();
  private readonly root = new THREE.Group();
  private readonly coverPivot = new THREE.Group();
  private readonly lift = { v: 0 };
  private hovered = false;

  constructor(fonts: Fonts, maxAniso: number) {
    const cover = createCoverTextures(fonts);
    const endpaper = createEndpaperTexture(fonts);
    const title = createTitlePageTexture(fonts);
    const edge = createPageEdgeTexture();
    for (const t of [cover.map, cover.bump, cover.metalness, cover.roughness, endpaper, title]) t.anisotropy = maxAniso;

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
    const pageTop = new THREE.MeshStandardMaterial({ map: title, roughness: 0.88 });
    const pageEdge = new THREE.MeshStandardMaterial({ map: edge, roughness: 0.95 });
    const paper = new THREE.MeshStandardMaterial({ color: SCENE_COLORS.paper, roughness: 0.95 });

    // ordre des faces BoxGeometry : +x, -x, +y, -y, +z, -z
    const box = (w: number, h: number, d: number, mats: THREE.Material | THREE.Material[]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
      m.castShadow = m.receiveShadow = true;
      this.hitTargets.push(m);
      return m;
    };

    const back = box(CW, C, CD, [coverEdge, coverEdge, backInner, coverEdge, coverEdge, coverEdge]);
    back.position.set(CW / 2, C / 2, 0);

    // bloc de pages (remplacé par les pages animées à l'étape 2)
    const block = box(W - 0.008, H - C * 2, D, [pageEdge, paper, pageTop, paper, pageEdge, pageEdge]);
    block.position.set(W / 2 + 0.004, H / 2, 0);

    const spine = box(C, H, CD, coverEdge);
    spine.position.set(-C / 2, H / 2, 0);

    const front = box(CW, C, CD, [coverEdge, coverEdge, coverOuter, inner, coverEdge, coverEdge]);
    front.position.set(CW / 2, H / 2 - C / 2, 0);
    this.coverPivot.position.set(0, H / 2, 0);
    this.coverPivot.add(front);

    this.root.position.x = -W / 2;
    this.root.add(back, block, spine, this.coverPivot);
    this.hover.add(this.root);
    this.object.add(this.hover);
    this.object.rotation.y = -0.16;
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

  setHovered(v: boolean): void {
    this.hovered = v;
  }

  update(dt: number, closed: boolean): void {
    const target = this.hovered && closed ? 0.035 : 0;
    this.hover.position.y = THREE.MathUtils.damp(this.hover.position.y, target, 8, dt);
    this.object.position.y = this.lift.v;
  }
}
