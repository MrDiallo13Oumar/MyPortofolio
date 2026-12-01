import gsap from 'gsap';
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import * as THREE from 'three';
import type { BookDriver, PageSide } from '../book-navigation.service';
import type { BookPhase } from '../book-state.service';
import { BookMesh } from './book-mesh';
import { CoffeeDelivery } from './coffee-delivery';
import { BOOK, FONTS, SCENE_COLORS } from './config';
import { createDesk, createProps } from './props';
import { loadFonts } from './textures';

// Les animations gardent leur durée réelle même si une frame est lente.
gsap.ticker.lagSmoothing(0);

export interface SceneCallbacks {
  onProgress(p: number): void;
  onReady(): void;
  onPhase(p: BookPhase): void;
}

/** Ce que la scène demande à la navigation (appels déjà ramenés dans la zone Angular). */
export interface NavBridge {
  next(): void;
  previous(): void;
  goTo(spread: number): void;
  beginManual(): boolean;
  endManual(spread: number): void;
  isAnimating(): boolean;
  single(): boolean;
  setSingle(v: boolean): void;
  soundOn(): boolean;
}

const FOV = 30;
const HALF_TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** En dessous de ce ratio (portrait / mobile), le livre ouvert est cadré sur une seule page. */
const SINGLE_PAGE_ASPECT = 0.85;
/** Distance (px) au-delà de laquelle un appui devient un glisser. */
const DRAG_THRESHOLD = 8;

const DIR_CLOSED = new THREE.Vector3(0, 0.8, 0.6).normalize();
const DIR_OPEN = new THREE.Vector3(0, 0.94, 0.34).normalize();
const LOOK_CLOSED = new THREE.Vector3(0, 0, 0.2);
const LOOK_OPEN = new THREE.Vector3(0, 0, 0.06);

/** Distance de caméra pour qu'une zone (largeur × profondeur) tienne à l'écran. */
function fit(w: number, d: number, aspect: number): number {
  return Math.max(d / (2 * HALF_TAN), w / (2 * HALF_TAN * aspect));
}

interface PointerGesture {
  id: number;
  x: number;
  y: number;
  mode: 'pending' | 'drag' | 'swipe' | 'ignore';
  dir: 1 | -1;
  pagePx: number;
  samples: { x: number; t: number }[];
}

/**
 * Scène complète : bureau, décor, livre, lumière, post-traitement, et entrées utilisateur
 * sur le canvas (clic, glisser, swipe, molette). Indépendante d'Angular : le composant la crée
 * hors NgZone et la relie au BookNavigationService.
 */
export class BookScene implements BookDriver {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  private readonly composer: EffectComposer;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(); // NDC
  private readonly smoothPointer = new THREE.Vector2(); // amorti (parallaxe)
  private readonly props: THREE.Group;
  private readonly coffee: CoffeeDelivery;
  private readonly camState = { t: 0 };
  /** mode une page : x du point visé par la caméra (droite = +W/2) */
  private readonly focusState = { x: BOOK.width / 2 };
  private readonly resizeObserver: ResizeObserver;
  private book?: BookMesh;
  private timeline?: gsap.core.Timeline;
  private phase: BookPhase = 'closed';
  private frame = 0;
  private raf = 0;
  private disposed = false;
  private pointerDirty = false;
  private pointerInside = false;
  private gesture: PointerGesture | null = null;
  private single: boolean | null = null;
  private wheelAcc = 0;
  private wheelLast = 0;
  private wheelNeedsPause = false;
  private audio?: AudioContext;
  private nav?: NavBridge;
  private dofPass?: EffectPass;
  private readonly lastProps = new THREE.Vector2(NaN, NaN);
  /** qualité adaptative : fenêtre de mesure des fps */
  private perf = { frames: 0, since: 0, drops: 0 };

  // vecteurs réutilisés
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly lookOpen = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly host: HTMLElement,
    private readonly mobile: boolean,
    private readonly cb: SceneCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    // mobile : la page remplit l'écran → densité 2 pour un texte net (la qualité adaptative baisse si besoin)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 2 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // la carte d'ombres n'est recalculée que si quelque chose bouge (voir loop)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.NoToneMapping; // fait par le ToneMappingEffect
    this.renderer.setClearColor('#050404');
    const el = this.renderer.domElement;
    el.setAttribute('aria-label', 'Livre portfolio en 3D posé sur un bureau');
    el.style.display = 'block';
    el.style.touchAction = 'none'; // le swipe ne fait pas défiler la page
    host.appendChild(el);
    cb.onProgress(25);

    this.scene.fog = new THREE.Fog('#050404', 7, 15);
    this.addLights();
    this.addEnvironment();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.scene.add(createDesk());
    this.props = createProps();
    this.coffee = new CoffeeDelivery(() => this.playClink());
    this.props.add(this.coffee.object);
    this.scene.add(this.props);

    this.composer = this.createComposer();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();

    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('pointerleave', this.onPointerLeave);
    // passive: false → on peut empêcher le défilement de la page
    el.addEventListener('wheel', this.onWheel, { passive: false });

    this.loop();
    void this.loadBook(maxAniso);
  }

  /** Relie la scène à la navigation (après construction). */
  connect(nav: NavBridge): void {
    this.nav = nav;
    if (this.single !== null) nav.setSingle(this.single);
  }

  /** Appelé par le composant quand la phase change (clic HUD, clavier…). */
  setPhase(p: BookPhase): void {
    this.phase = p;
    if (!this.timeline) return;
    if (p === 'opening') this.timeline.timeScale(1).play();
    if (p === 'closing') this.timeline.timeScale(1.25).reverse();
  }

  /* BookDriver ----------------------------------------------------------- */

  turnTo(target: number, fast = false): Promise<void> {
    return this.book ? this.book.turnTo(target, fast) : Promise.resolve();
  }

  focus(side: PageSide): Promise<void> {
    const x = side === 'right' ? BOOK.width / 2 : -BOOK.width / 2;
    return new Promise((resolve) => {
      gsap.to(this.focusState, { x, duration: 0.7, ease: 'power2.inOut', overwrite: true, onComplete: resolve });
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.timeline?.kill();
    gsap.killTweensOf(this.focusState);
    this.resizeObserver.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('wheel', this.onWheel);
    this.book?.dispose();
    this.coffee.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    void this.audio?.close();
    el.remove();
  }

  /* Chargement -------------------------------------------------------------- */

  private async loadBook(maxAniso: number): Promise<void> {
    await loadFonts(FONTS);
    if (this.disposed) return;
    this.cb.onProgress(55);
    this.book = new BookMesh(FONTS, maxAniso, this.mobile, () => this.playTurnSound());
    this.scene.add(this.book.object);
    this.timeline = this.book.buildTimeline(
      this.camState,
      () => this.cb.onPhase('open'),
      () => this.cb.onPhase('closed'),
    );
    this.coffee.prewarm(this.renderer, this.scene, this.camera);
    this.cb.onProgress(75);
  }

  private addLights(): void {
    // un seul spot chaud au centre
    const spot = new THREE.SpotLight(SCENE_COLORS.spot, 170, 0, 0.52, 1, 2);
    spot.position.set(0.5, 6.2, 1.4);
    spot.castShadow = true;
    const size = this.mobile ? 1024 : 2048;
    spot.shadow.mapSize.set(size, size);
    spot.shadow.bias = -0.0002;
    spot.shadow.normalBias = 0.015;
    spot.shadow.camera.near = 2;
    spot.shadow.camera.far = 10;
    this.scene.add(spot, spot.target);
    // très faible ambiance pour ne pas boucher les noirs
    this.scene.add(new THREE.HemisphereLight('#3b3a44', '#1a120c', 0.12));
  }

  /** Environnement sombre généré (équivalent d'un HDRI studio très bas) : sert uniquement aux reflets. */
  private addEnvironment(): void {
    const env = new THREE.Scene();
    env.background = new THREE.Color('#050404');
    const panel = (color: string, intensity: number, pos: [number, number, number], scale: [number, number]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
      );
      m.position.set(...pos);
      m.scale.set(scale[0], scale[1], 1);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    const k = 0.35; // intensité globale de l'environnement
    panel('#ffd6ad', 3 * k, [0, 5, 1], [3, 2]);
    panel('#9aa4b8', 0.8 * k, [-5, 2, -2], [4, 1]);
    panel('#ffcf9e', 0.6 * k, [4, 3, 3], [1.5, 1.5]);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(env, 0.02).texture;
    pmrem.dispose();
    env.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }

  private createComposer(): EffectComposer {
    const composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: this.mobile ? 0 : 4,
    });
    composer.addPass(new RenderPass(this.scene, this.camera));

    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    const vignette = new VignetteEffect({ offset: this.mobile ? 0.2 : 0.15, darkness: this.mobile ? 0.85 : 0.92 });

    if (this.mobile) {
      composer.addPass(new EffectPass(this.camera, tone, vignette));
      return composer;
    }

    const dof = new DepthOfFieldEffect(this.camera, { focalLength: 0.06, bokehScale: 4, height: 540 });
    dof.target = new THREE.Vector3(0, 0, 0);
    const bloom = new BloomEffect({ luminanceThreshold: 0.85, intensity: 0.25, mipmapBlur: true });
    const noise = new NoiseEffect({ blendFunction: BlendFunction.SCREEN, premultiply: true });
    noise.blendMode.opacity.value = 0.35;

    this.dofPass = new EffectPass(this.camera, dof);
    composer.addPass(this.dofPass);
    composer.addPass(new EffectPass(this.camera, bloom, tone, noise, vignette));
    return composer;
  }

  private resize(): void {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /* Entrées --------------------------------------------------------------- */

  /** Coordonnées normalisées à partir du rectangle du canvas (pas de la fenêtre). */
  private setPointer(e: { clientX: number; clientY: number }): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.gesture) return;
    this.setPointer(e);
    this.gesture = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      mode: 'pending',
      dir: 1,
      pagePx: 1,
      samples: [{ x: e.clientX, t: performance.now() }],
    };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* pointeur déjà relâché */
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    this.setPointer(e);
    this.pointerDirty = true;
    this.pointerInside = true;
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    g.samples.push({ x: e.clientX, t: performance.now() });
    if (g.samples.length > 6) g.samples.shift();

    if (g.mode === 'pending' && Math.hypot(dx, dy) > DRAG_THRESHOLD) this.startGesture(g, dx);
    if (g.mode === 'drag') this.book?.dragSet(this.dragProgress(g, dx));
  };

  private startGesture(g: PointerGesture, dx: number): void {
    if (this.phase !== 'open' || !this.nav || !this.book || this.nav.isAnimating()) {
      g.mode = 'ignore';
      return;
    }
    // mobile (une page) : simple swipe, la page tourne au relâchement
    if (this.nav.single()) {
      g.mode = 'swipe';
      return;
    }
    // ordinateur : la page suit la souris
    const dir: 1 | -1 = dx < 0 ? 1 : -1;
    if (!this.nav.beginManual()) {
      g.mode = 'ignore';
      return;
    }
    if (!this.book.dragStart(dir)) {
      this.nav.endManual(this.book.spread);
      g.mode = 'ignore';
      return;
    }
    g.mode = 'drag';
    g.dir = dir;
    g.pagePx = this.pagePixels();
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private dragProgress(g: PointerGesture, dx: number): number {
    // traverser ~1,6 largeur de page à l'écran = page entièrement tournée
    return (g.dir === 1 ? -dx : dx) / (g.pagePx * 1.6);
  }

  private readonly onPointerUp = (e: PointerEvent): void => {
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    this.gesture = null;
    const el = this.renderer.domElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;

    if (g.mode === 'drag' && this.book && this.nav) {
      // vitesse sur les derniers échantillons (px/ms), positive dans le sens du glisser
      const first = g.samples[0];
      const last = { x: e.clientX, t: performance.now() };
      const v = ((last.x - first.x) / Math.max(1, last.t - first.t)) * (g.dir === 1 ? -1 : 1);
      const complete = this.dragProgress(g, dx) > 0.33 || v > 0.45;
      const nav = this.nav;
      void this.book.dragEnd(complete).then((spread) => nav.endManual(spread));
      this.pointerDirty = true;
      return;
    }
    if (g.mode === 'swipe') {
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) this.nav?.next();
        else this.nav?.previous();
      }
      return;
    }
    if (g.mode === 'pending') this.tap(e);
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    this.gesture = null;
    if (g.mode === 'drag' && this.book && this.nav) {
      const nav = this.nav;
      void this.book.dragEnd(false).then((spread) => nav.endManual(spread));
    }
  };

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
    this.book?.setHovered(false);
    if (!this.gesture) this.renderer.domElement.style.cursor = '';
  };

  /** Clic / tap sans glisser. */
  private tap(e: PointerEvent): void {
    this.setPointer(e);
    if (!this.book) return;
    if (this.phase === 'closed') {
      if (this.hitCover()) this.cb.onPhase('opening');
      return;
    }
    if (this.phase !== 'open' || !this.nav) return;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.book.pick(this.raycaster);
    const action = hit?.region?.action;
    if (action?.type === 'link') {
      window.open(action.url, '_blank', 'noopener');
      return;
    }
    if (action?.type === 'goto') {
      this.nav.goTo(action.spread);
      return;
    }
    // moitié droite = suivante, moitié gauche = précédente
    const r = this.renderer.domElement.getBoundingClientRect();
    const splitX = this.nav.single() ? r.left + r.width / 2 : this.screenX(this.book.spineWorld(this.tmp), r);
    if (e.clientX >= splitX) this.nav.next();
    else this.nav.previous();
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'open' || !this.nav) return;
    e.preventDefault();
    const now = performance.now();
    const gap = now - this.wheelLast;
    this.wheelLast = now;
    // une page par geste : après un déclenchement on attend une pause (inertie des trackpads)
    if (this.wheelNeedsPause) {
      if (gap < 180) return;
      this.wheelNeedsPause = false;
    }
    if (gap > 250) this.wheelAcc = 0;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    this.wheelAcc += e.deltaMode === 1 ? delta * 40 : delta;
    if (this.nav.isAnimating() || Math.abs(this.wheelAcc) < 40) return;
    if (this.wheelAcc > 0) this.nav.next();
    else this.nav.previous();
    this.wheelAcc = 0;
    this.wheelNeedsPause = true;
  };

  private hitCover(): boolean {
    if (!this.book) return false;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects(this.book.coverTargets, false).length > 0;
  }

  private screenX(world: THREE.Vector3, r: DOMRect): number {
    const p = world.clone().project(this.camera);
    return r.left + ((p.x + 1) / 2) * r.width;
  }

  /** Largeur d'une page à l'écran, en pixels. */
  private pagePixels(): number {
    if (!this.book) return 300;
    const r = this.renderer.domElement.getBoundingClientRect();
    const a = this.screenX(this.book.spineWorld(new THREE.Vector3()), r);
    const b = this.screenX(this.book.edgeWorld(new THREE.Vector3()), r);
    return Math.max(120, Math.abs(b - a));
  }

  private updateHover(): void {
    if (!this.book || this.gesture || !this.pointerInside) return;
    const el = this.renderer.domElement;
    if (this.phase === 'closed') {
      const over = this.hitCover();
      this.book.setHovered(over);
      el.style.cursor = over ? 'pointer' : '';
      return;
    }
    this.book.setHovered(false);
    if (this.phase !== 'open') {
      el.style.cursor = '';
      return;
    }
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.book.pick(this.raycaster);
    el.style.cursor = hit?.region ? 'pointer' : hit ? 'grab' : '';
  }

  /** Petit bruit de papier synthétisé (pas de fichier audio à charger). */
  private playTurnSound(): void {
    if (!this.nav?.soundOn()) return;
    try {
      const ctx = (this.audio ??= new AudioContext());
      const dur = 0.5;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length;
        d[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * t), 2) * (0.5 + 0.5 * Math.random());
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2200;
      filter.Q.value = 0.5;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
    } catch {
      /* audio indisponible : silencieux */
    }
  }

  /** « Tac » de porcelaine quand la tasse touche le bureau. */
  private playClink(): void {
    if (!this.nav?.soundOn()) return;
    try {
      const ctx = (this.audio ??= new AudioContext());
      const now = ctx.currentTime;
      for (const [f, g] of [[2380, 0.08], [3910, 0.04], [1220, 0.05]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(g, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        o.connect(gain).connect(ctx.destination);
        o.start(now);
        o.stop(now + 0.4);
      }
    } catch {
      /* audio indisponible */
    }
  }

  /* Boucle ------------------------------------------------------------------ */

  private updateCamera(dt: number): void {
    const aspect = this.camera.aspect;
    const t = this.camState.t;

    const single = aspect < SINGLE_PAGE_ASPECT;
    if (single !== this.single) {
      this.single = single;
      this.nav?.setSingle(single);
    }

    // plan large : livre fermé + une partie du décor
    const dClosed = fit(5.4, 3.5, aspect);
    // plan rapproché : double page (ou une seule page en portrait) avec un peu de bureau autour
    const dOpen = single ? fit(BOOK.width + 0.25, BOOK.depth + 0.35, aspect) : fit(BOOK.width * 2 + 2.0, BOOK.depth + 1.1, aspect);
    this.lookOpen.copy(LOOK_OPEN);
    if (single) this.lookOpen.x = this.focusState.x;

    this.a.copy(DIR_CLOSED).multiplyScalar(dClosed).add(LOOK_CLOSED);
    this.b.copy(DIR_OPEN).multiplyScalar(dOpen).add(this.lookOpen);
    this.camera.position.lerpVectors(this.a, this.b, t);
    this.look.lerpVectors(LOOK_CLOSED, this.lookOpen, t);

    // parallaxe souris (amortie), plus discrète une fois le livre ouvert, coupée pendant un glisser
    if (!this.gesture) this.smoothPointer.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    const amp = THREE.MathUtils.lerp(0.22, 0.05, t);
    this.camera.position.x += this.smoothPointer.x * amp;
    this.camera.position.z += -this.smoothPointer.y * amp * 0.6;
    this.camera.lookAt(this.look);

    // les objets glissent très légèrement à l'opposé → profondeur
    this.props.position.x = -this.smoothPointer.x * 0.035;
    this.props.position.z = this.smoothPointer.y * 0.025;
  }

  private readonly loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);

    this.updateCamera(dt);
    this.camera.updateMatrixWorld();
    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.updateHover();
    }
    this.book?.update(dt, this.phase === 'closed');

    // la tasse arrive à la 2e double page ; elle repart quand on referme le livre
    if (this.phase === 'open' && this.book && this.book.spread >= 1) this.coffee.bringIn();
    if (this.phase === 'closing' || this.phase === 'closed') this.coffee.takeAway();
    this.coffee.update(dt, this.camera);

    // ombres : seulement si un objet a bougé (la caméra n'influe pas sur la carte d'ombres)
    const propsMoved = this.props.position.x !== this.lastProps.x || this.props.position.z !== this.lastProps.y;
    this.lastProps.set(this.props.position.x, this.props.position.z);
    if (propsMoved || this.book?.busy || this.coffee.busy || this.phase === 'opening' || this.phase === 'closing' || this.frame < 8) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    // profondeur de champ inutile une fois le livre ouvert (tout est au même plan)
    if (this.dofPass) this.dofPass.enabled = this.camState.t < 0.98;

    this.composer.render(dt);
    this.adaptQuality();

    // « prêt » après quelques frames avec le livre (shaders compilés, textures envoyées au GPU)
    if (this.book && ++this.frame === 4) this.cb.onReady();
  };

  /** Si la machine n'arrive pas à suivre (< 50 fps sur 2 s), on baisse la densité de pixels. */
  private adaptQuality(): void {
    const now = performance.now();
    if (!this.perf.since || document.hidden) {
      this.perf = { ...this.perf, frames: 0, since: now };
      return;
    }
    this.perf.frames++;
    const elapsed = now - this.perf.since;
    if (elapsed < 2000) return;
    const fps = (this.perf.frames * 1000) / elapsed;
    this.perf.frames = 0;
    this.perf.since = now;
    const ratio = this.renderer.getPixelRatio();
    if (fps < 50 && ratio > 1 && this.perf.drops < 4) {
      this.perf.drops++;
      this.renderer.setPixelRatio(Math.max(1, ratio - 0.25));
      this.resize();
    }
  }
}
