import gsap from 'gsap';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SCENE_COLORS } from './config';
import { MUG_SPOT, createMug } from './props';

/**
 * La tasse de café n'est pas sur le bureau au départ : une main l'apporte quand on arrive
 * à la deuxième double page, la pose, ouvre les doigts et repart. De la vapeur monte ensuite.
 * À la fermeture du livre, la main revient la reprendre.
 *
 * Repère de la main : centre de la tasse à l'origine, le bras arrive selon +X (vers le haut
 * à droite de l'écran une fois tourné), y vers le haut. Les doigts épousent la tasse.
 */

type State = 'away' | 'arriving' | 'placed' | 'leaving';

const CUP_R = 0.3 * 0.85; // rayon de prise (paroi de la tasse + épaisseur d'un doigt)
const ARM_YAW = 0.22; // le bras arrive par la droite de l'écran, légèrement du fond
const ARM_DIR = new THREE.Vector3(Math.cos(ARM_YAW), 0, -Math.sin(ARM_YAW));
const OFFSTAGE = ARM_DIR.clone().multiplyScalar(2.2).add(new THREE.Vector3(0, 0.75, 0));
const HOVER = new THREE.Vector3(0, 0.22, 0);

/** Point sur le cercle de prise, dans le repère de la main (angle positif = vers -z). */
const onCup = (phi: number, y: number, r = CUP_R) =>
  new THREE.Vector3(r * Math.cos(phi), y, -r * Math.sin(phi));
const deg = THREE.MathUtils.degToRad;

/**
 * Doigt : tube le long d'une courbe, effilé vers le bout, avec un léger renflement
 * aux articulations (un tube de rayon constant fait « boudin »).
 */
function fingerGeometry(curve: THREE.Curve<THREE.Vector3>, radius: number, segments = 32, radial = 12): THREE.TubeGeometry {
  const geo = new THREE.TubeGeometry(curve, segments, radius, radial, false);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, center);
    const joint = 0.06 * Math.exp(-((t - 0.38) ** 2) / 0.004) + 0.05 * Math.exp(-((t - 0.7) ** 2) / 0.003);
    const k = THREE.MathUtils.lerp(1.0, 0.72, t * t) + joint;
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(k).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const STEAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STEAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uSeed;
varying vec2 vUv;

float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p *= 2.02; a *= 0.5; } return s; }

void main() {
  float y = vUv.y;
  // la colonne de vapeur ondule et s'élargit en montant
  float sway = (fbm(vec2(y * 1.6 - uTime * 0.22, uSeed)) - 0.5) * 0.55 * y;
  float x = vUv.x - 0.5 - sway;
  float w = mix(0.07, 0.3, y);
  float body = exp(-(x * x) / (w * w));
  float n = fbm(vec2(x * 4.5 + uSeed * 3.0, y * 3.2 - uTime * 0.5));
  float wisp = smoothstep(0.42, 0.78, n);
  float fade = smoothstep(0.0, 0.15, y) * (1.0 - smoothstep(0.45, 1.0, y));
  float a = body * wisp * fade * uOpacity;
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * 0.9, a * 0.42);
}
`;

export class CoffeeDelivery {
  /** À ajouter au groupe du décor (suit la parallaxe). */
  readonly object = new THREE.Group();
  state: State = 'away';

  private readonly mug: THREE.Group;
  private readonly hand = new THREE.Group(); // repère de la main (orienté vers le bras)
  private readonly fingers: THREE.Group[] = [];
  private readonly thumb = new THREE.Group();
  private readonly steam: THREE.Mesh[] = [];
  private readonly steamMats: THREE.ShaderMaterial[] = [];
  private readonly mugOffset = new THREE.Vector3();
  private readonly handOffset = new THREE.Vector3();
  private readonly grip = { open: 0 }; // 0 = doigts serrés, 1 = ouverts
  private readonly steamLevel = { v: 0 };
  private timeline?: gsap.core.Timeline;
  private time = 0;

  constructor(private readonly onPlaced?: () => void) {
    this.mug = createMug();
    this.mug.rotation.y = -2.2; // anse vers l'avant-gauche, loin de la main
    this.mug.scale.setScalar(0.85); // tasse 7 cm : elle tient dans le cadre à côté du livre
    // le « </> » du latte art reste lisible depuis la caméra malgré la rotation de la tasse
    const coffee = this.mug.getObjectByName('coffee');
    if (coffee) coffee.rotation.z = -this.mug.rotation.y;
    this.mug.visible = false;

    this.buildHand();
    this.hand.rotation.y = ARM_YAW;
    this.hand.visible = false;

    // vapeur : quelques billboards qui font face à la caméra, posés sur le café
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(0.55, 1.05);
      geo.translate(0, 0.525, 0);
      const mat = new THREE.ShaderMaterial({
        vertexShader: STEAM_VERT,
        fragmentShader: STEAM_FRAG,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uSeed: { value: i * 3.7 + 1.3 } },
        transparent: true,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set((i - 1) * 0.05, 0.46, (i - 1) * 0.035);
      m.visible = false;
      m.renderOrder = 5;
      this.steam.push(m);
      this.steamMats.push(mat);
    }

    this.object.position.copy(MUG_SPOT);
    this.object.add(this.mug, this.hand, ...this.steam);
  }

  /**
   * Compile les shaders de la main, de la tasse et de la vapeur pendant le chargement
   * (sinon la première apparition de la main provoque un à-coup).
   */
  prewarm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const objs = [this.mug, this.hand, ...this.steam];
    const before = objs.map((o) => o.visible);
    objs.forEach((o) => (o.visible = true));
    renderer.compile(scene, camera);
    objs.forEach((o, i) => (o.visible = before[i]));
  }

  /** Vrai si quelque chose bouge (ombres à recalculer). */
  get busy(): boolean {
    return this.state === 'arriving' || this.state === 'leaving';
  }

  /** La main apporte la tasse. */
  bringIn(): void {
    if (this.state !== 'away') return;
    this.state = 'arriving';
    this.timeline?.kill();
    this.mug.visible = this.hand.visible = true;
    this.mugOffset.copy(OFFSTAGE);
    this.handOffset.copy(OFFSTAGE);
    this.grip.open = 0;
    const carry = (o: gsap.TweenVars) => ({ ...o, onUpdate: () => {
      this.mugOffset.copy(this.handOffset);
    } });
    this.timeline = gsap
      .timeline({ onComplete: () => {
        this.state = 'placed';
      } })
      // approche en arc, puis descente douce
      .to(this.handOffset, carry({ x: HOVER.x, y: HOVER.y, z: HOVER.z, duration: 2.0, ease: 'power1.inOut' }))
      .to(this.handOffset, carry({ y: 0, duration: 0.55, ease: 'sine.inOut' }))
      .add(() => {
        this.mugOffset.set(0, 0, 0);
        this.onPlaced?.();
      })
      // les doigts s'ouvrent, la main recule puis repart
      .to(this.grip, { open: 1, duration: 0.3, ease: 'power1.out' }, '+=0.05')
      .to(this.handOffset, { x: ARM_DIR.x * 0.18, y: 0.1, z: ARM_DIR.z * 0.18, duration: 0.35, ease: 'power1.out' })
      .to(this.handOffset, { x: OFFSTAGE.x, y: OFFSTAGE.y, z: OFFSTAGE.z, duration: 1.3, ease: 'power1.in' })
      .add(() => {
        this.hand.visible = false;
      })
      .to(this.steamLevel, { v: 1, duration: 2.2, ease: 'sine.inOut' }, '-=1.2');
  }

  /** La main revient reprendre la tasse (fermeture du livre). */
  takeAway(): void {
    if (this.state !== 'placed') return;
    this.state = 'leaving';
    this.timeline?.kill();
    this.hand.visible = true;
    this.handOffset.copy(OFFSTAGE);
    this.grip.open = 1;
    const carry = (o: gsap.TweenVars) => ({ ...o, onUpdate: () => {
      this.mugOffset.copy(this.handOffset);
    } });
    this.timeline = gsap
      .timeline({
        onComplete: () => {
          this.state = 'away';
          this.mug.visible = this.hand.visible = false;
        },
      })
      .to(this.steamLevel, { v: 0, duration: 0.6 }, 0)
      .to(this.handOffset, { x: ARM_DIR.x * 0.18, y: 0.1, z: ARM_DIR.z * 0.18, duration: 0.9, ease: 'power2.out' }, 0)
      .to(this.handOffset, { x: 0, y: 0, z: 0, duration: 0.3, ease: 'sine.inOut' })
      .to(this.grip, { open: 0, duration: 0.25 })
      .to(this.handOffset, carry({ y: HOVER.y, duration: 0.35, ease: 'sine.inOut' }))
      .to(this.handOffset, carry({ x: OFFSTAGE.x, y: OFFSTAGE.y, z: OFFSTAGE.z, duration: 1.0, ease: 'power2.in' }));
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    this.mug.position.copy(this.mugOffset);
    this.hand.position.copy(this.handOffset);
    // petit balancement naturel pendant le transport
    const moving = this.busy ? 1 : 0;
    this.hand.rotation.z = Math.sin(this.time * 3.1) * 0.03 * moving;
    this.hand.rotation.x = Math.sin(this.time * 2.3) * 0.02 * moving;
    if (this.mugOffset.lengthSq() > 0) this.mug.rotation.z = this.hand.rotation.z * 0.6;
    else this.mug.rotation.z = 0;

    // doigts : on les écarte de la tasse en les faisant pivoter à la base
    const open = this.grip.open;
    this.fingers.forEach((f, i) => (f.rotation.y = -open * (0.32 + i * 0.04)));
    this.thumb.rotation.y = open * 0.4;

    // vapeur
    const level = this.steamLevel.v;
    for (let i = 0; i < this.steam.length; i++) {
      const m = this.steam[i];
      m.visible = level > 0.01 && this.mug.visible;
      if (!m.visible) continue;
      m.quaternion.copy(camera.quaternion);
      const u = this.steamMats[i].uniforms;
      u['uTime'].value = this.time + i * 1.7;
      u['uOpacity'].value = level * (0.75 + 0.25 * Math.sin(this.time * 0.7 + i * 2.1));
    }
  }

  dispose(): void {
    this.timeline?.kill();
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat.dispose());
    });
  }

  /** Ongle posé sur le dessus du bout du doigt (côté extérieur, loin de la tasse). */
  private addNail(parent: THREE.Object3D, curve: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material): void {
    const end = curve.getPointAt(0.96);
    const tangent = curve.getTangentAt(0.96).normalize();
    // extérieur = s'éloigner de l'axe de la tasse (dans le repère de la main)
    const world = parent.position.clone().add(end);
    const out = new THREE.Vector3(world.x, 0, world.z).normalize();
    const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat);
    nail.scale.set(r * 0.85, r * 0.28, r * 1.25);
    nail.position.copy(end).addScaledVector(out, r * 0.78).addScaledVector(tangent, -r * 0.35);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), tangent, out);
    nail.quaternion.setFromRotationMatrix(m);
    nail.castShadow = true;
    parent.add(nail);
  }

  /* Construction de la main ------------------------------------------------ */

  private buildHand(): void {
    const skin = new THREE.MeshPhysicalMaterial({
      color: SCENE_COLORS.skin,
      roughness: 0.52,
      sheen: 0.6,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#c48a66'),
    });
    // maille : le « sheen » fait briller les fibres en lumière rasante → la silhouette du bras se détache
    // ongle : plus clair et plus brillant que la peau
    const nail = new THREE.MeshPhysicalMaterial({ color: '#c9a08c', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const sleeve = new THREE.MeshPhysicalMaterial({
      color: SCENE_COLORS.sleeve,
      roughness: 0.92,
      sheen: 1,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color('#9aa0ad'),
    });
    const add = (m: THREE.Mesh, parent: THREE.Object3D = this.hand) => {
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // paume, à plat contre la tasse
    // dos de la main incliné vers le haut (poignet roulé, comme quand on pose une tasse) → visible de dessus
    const palm = add(new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.3, 0.3, 4, 0.06), skin));
    palm.position.set(CUP_R + 0.1, 0.3, -0.01);
    palm.rotation.z = -0.5;
    // jointures : petite bosse sur le dos de la main, côté doigts
    const knuckles = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 6, 12), skin));
    knuckles.position.set(CUP_R + 0.09, 0.3, -0.13);
    knuckles.rotation.set(0, 0, -0.5);

    // quatre doigts qui épousent la tasse (index en haut)
    const specs = [
      { y: 0.38, r: 0.031, end: 112 },
      { y: 0.31, r: 0.033, end: 118 },
      { y: 0.24, r: 0.031, end: 108 },
      { y: 0.175, r: 0.026, end: 94 },
    ];
    for (const s of specs) {
      const pivot = new THREE.Group(); // articulation à la base du doigt
      const base = new THREE.Vector3(CUP_R + 0.04, s.y, -0.12);
      pivot.position.copy(base);
      const pts = [new THREE.Vector3(0, 0, 0)];
      for (let a = 22; a <= s.end; a += 12) pts.push(onCup(deg(a), s.y).sub(base));
      const curve = new THREE.CatmullRomCurve3(pts);
      add(new THREE.Mesh(fingerGeometry(curve, s.r), skin), pivot);
      const end = pts[pts.length - 1];
      const tip = add(new THREE.Mesh(new THREE.SphereGeometry(s.r * 0.72, 14, 10), skin), pivot);
      tip.position.copy(end);
      this.addNail(pivot, curve, s.r * 0.72, nail);
      const knuckle = add(new THREE.Mesh(new THREE.SphereGeometry(s.r * 1.25, 12, 10), skin), pivot);
      knuckle.position.set(0, 0, 0);
      this.fingers.push(pivot);
      this.hand.add(pivot);
    }

    // pouce, de l'autre côté
    const tBase = new THREE.Vector3(CUP_R + 0.05, 0.27, 0.12);
    this.thumb.position.copy(tBase);
    const tPts = [new THREE.Vector3(0, 0, 0)];
    for (let a = -22; a >= -72; a -= 10) tPts.push(onCup(deg(a), 0.36, CUP_R + 0.005).sub(tBase));
    const tCurve = new THREE.CatmullRomCurve3(tPts);
    add(new THREE.Mesh(fingerGeometry(tCurve, 0.04), skin), this.thumb);
    const tTip = add(new THREE.Mesh(new THREE.SphereGeometry(0.04 * 0.72, 14, 10), skin), this.thumb);
    tTip.position.copy(tPts[tPts.length - 1]);
    this.addNail(this.thumb, tCurve, 0.04 * 0.72, nail);
    this.hand.add(this.thumb);

    // poignet et avant-bras qui remontent vers le hors-champ
    const up = new THREE.Vector3(1, 0.42, 0).normalize();
    const segment = (from: THREE.Vector3, len: number, r0: number, r1: number, mat: THREE.Material) => {
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 20), mat));
      m.position.copy(from).addScaledVector(up, len / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      return m;
    };
    const wrist = new THREE.Vector3(CUP_R + 0.17, 0.36, -0.01);
    segment(wrist, 0.36, 0.085, 0.095, skin);
    const cuffStart = wrist.clone().addScaledVector(up, 0.3);
    segment(cuffStart, 0.08, 0.135, 0.14, sleeve); // revers de la manche
    segment(cuffStart.clone().addScaledVector(up, 0.06), 3.2, 0.13, 0.16, sleeve);
  }
}
