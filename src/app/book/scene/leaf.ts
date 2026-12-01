import * as THREE from 'three';
import { BOOK } from './config';

const { width: W, depth: D } = BOOK;
const SEG_X = 36;
const SEG_Z = 6;

/**
 * Une feuille du livre (recto + verso) qui se courbe quand on la tourne.
 *
 * La feuille est une grille dont chaque colonne suit un arc de cercle :
 * l'angle de la tangente varie linéairement de `a0` (à la reliure) à `aT` (au bord libre).
 * Le bord libre est en avance sur la reliure → la page « roule » au lieu de pivoter à plat.
 * Le coin le plus proche du lecteur se courbe un peu plus, ce qui donne un pli en diagonale.
 */
export class Leaf {
  readonly object = new THREE.Group();
  readonly front: THREE.Mesh;
  readonly back: THREE.Mesh;
  /** 0 = à plat à droite, 1 = à plat à gauche */
  p = 0;
  /** sens du dernier mouvement : +1 vers la gauche (page suivante), -1 vers la droite */
  dir: 1 | -1 = 1;

  private readonly geometry: THREE.PlaneGeometry;
  private readonly rest: Float32Array;
  private lastP = -1;
  private lastDir = 0;

  constructor(readonly index: number, frontMat: THREE.MeshStandardMaterial, backMat: THREE.MeshStandardMaterial) {
    this.geometry = new THREE.PlaneGeometry(W, D, SEG_X, SEG_Z);
    this.geometry.rotateX(-Math.PI / 2);
    this.geometry.translate(W / 2, 0, 0);
    this.rest = (this.geometry.attributes['position'].array as Float32Array).slice();

    this.front = new THREE.Mesh(this.geometry, frontMat);
    this.back = new THREE.Mesh(this.geometry, backMat);
    this.front.receiveShadow = this.back.receiveShadow = true;
    this.front.userData['leaf'] = this;
    this.back.userData['leaf'] = this;
    this.object.add(this.front, this.back);
  }

  get animating(): boolean {
    return this.p > 0.0005 && this.p < 0.9995;
  }

  /** Recalcule la forme si la progression a changé. */
  deform(): void {
    if (this.p === this.lastP && this.dir === this.lastDir) return;
    this.lastP = this.p;
    this.lastDir = this.dir;

    // en marche arrière, on utilise la forme « aller » en miroir (le bord libre reste en tête)
    const q = this.dir === 1 ? this.p : 1 - this.p;
    const mirror = this.dir === -1;
    const pos = this.geometry.attributes['position'] as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const bend = 0.35 * Math.sin(q * Math.PI);
    const a0 = Math.PI * Math.pow(q, 1.6); // reliure : démarre lentement
    const aT = Math.PI * Math.min(1, q * 1.55); // bord libre : en avance

    for (let i = 0; i < arr.length; i += 3) {
      const s = this.rest[i]; // distance à la reliure
      const z = this.rest[i + 2];
      const zn = z / (D / 2); // -1 (haut de page) → +1 (bas, côté lecteur)
      const tip = Math.min(Math.PI, aT + bend * Math.max(0, zn) * (1 - q));
      const k = (tip - a0) / W;
      let x: number;
      let y: number;
      if (Math.abs(k) < 1e-5) {
        x = s * Math.cos(a0);
        y = s * Math.sin(a0);
      } else {
        x = (Math.sin(a0 + k * s) - Math.sin(a0)) / k;
        y = (Math.cos(a0) - Math.cos(a0 + k * s)) / k;
      }
      arr[i] = mirror ? -x : x;
      arr[i + 1] = y;
      arr[i + 2] = z;
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  dispose(): void {
    this.geometry.dispose();
    (this.front.material as THREE.Material).dispose();
    (this.back.material as THREE.Material).dispose();
  }
}
