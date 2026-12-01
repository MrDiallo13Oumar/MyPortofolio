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
import type { BookPhase } from '../book-state.service';
import { BookMesh } from './book-mesh';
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

const FOV = 30;
const HALF_TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** En dessous de ce ratio (portrait / mobile), le livre ouvert est cadré sur une seule page. */
const SINGLE_PAGE_ASPECT = 0.85;

const DIR_CLOSED = new THREE.Vector3(0, 0.8, 0.6).normalize();
const DIR_OPEN = new THREE.Vector3(0, 0.94, 0.34).normalize();
const LOOK_CLOSED = new THREE.Vector3(0, 0, 0.2);
const LOOK_OPEN = new THREE.Vector3(0, 0, 0.06);

/** Distance de caméra pour qu'une zone (largeur × profondeur) tienne à l'écran. */
function fit(w: number, d: number, aspect: number): number {
  return Math.max(d / (2 * HALF_TAN), w / (2 * HALF_TAN * aspect));
}

/**
 * Scène complète : bureau, décor, livre, lumière, post-traitement.
 * Indépendante d'Angular : le composant la crée hors NgZone et lui transmet les changements de phase.
 */
export class BookScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  private readonly composer: EffectComposer;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(); // brut
  private readonly smoothPointer = new THREE.Vector2(); // amorti (parallaxe)
  private readonly props: THREE.Group;
  private readonly camState = { t: 0 };
  private readonly resizeObserver: ResizeObserver;
  private book?: BookMesh;
  private timeline?: gsap.core.Timeline;
  private phase: BookPhase = 'closed';
  private frame = 0;
  private raf = 0;
  private disposed = false;
  private pointerDirty = false;

  // vecteurs réutilisés
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly lookOpen = new THREE.Vector3();

  constructor(
    private readonly host: HTMLElement,
    private readonly mobile: boolean,
    private readonly cb: SceneCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping; // fait par le ToneMappingEffect
    this.renderer.setClearColor('#050404');
    this.renderer.domElement.setAttribute('aria-label', 'Livre portfolio en 3D posé sur un bureau');
    this.renderer.domElement.style.display = 'block';
    host.appendChild(this.renderer.domElement);
    cb.onProgress(25);

    this.scene.fog = new THREE.Fog('#050404', 7, 15);
    this.addLights();
    this.addEnvironment();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.scene.add(createDesk(maxAniso));
    this.props = createProps();
    this.scene.add(this.props);

    this.composer = this.createComposer();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('click', this.onClick);
    el.addEventListener('pointerleave', this.onPointerLeave);

    this.loop();
    void this.loadBook(maxAniso);
  }

  /** Appelé par le composant quand la phase change (clic HUD, clavier…). */
  setPhase(p: BookPhase): void {
    this.phase = p;
    if (!this.timeline) return;
    if (p === 'opening') this.timeline.timeScale(1).play();
    if (p === 'closing') this.timeline.timeScale(1.25).reverse();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.timeline?.kill();
    this.resizeObserver.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('click', this.onClick);
    el.removeEventListener('pointerleave', this.onPointerLeave);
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
    el.remove();
  }

  /* ---------------------------------------------------------------- */

  private async loadBook(maxAniso: number): Promise<void> {
    await loadFonts(FONTS);
    if (this.disposed) return;
    this.cb.onProgress(55);
    this.book = new BookMesh(FONTS, maxAniso);
    this.scene.add(this.book.object);
    this.timeline = this.book.buildTimeline(
      this.camState,
      () => this.cb.onPhase('open'),
      () => this.cb.onPhase('closed'),
    );
    this.cb.onProgress(75);
  }

  private addLights(): void {
    // un seul spot chaud au centre
    const spot = new THREE.SpotLight(SCENE_COLORS.spot, 160, 0, 0.42, 1, 2);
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

    composer.addPass(new EffectPass(this.camera, dof));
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

  private readonly onPointerMove = (e: PointerEvent): void => {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.pointerDirty = true;
  };

  private readonly onPointerLeave = (): void => {
    this.book?.setHovered(false);
    this.renderer.domElement.style.cursor = '';
  };

  private readonly onClick = (e: MouseEvent): void => {
    this.onPointerMove(e as PointerEvent);
    if (this.phase === 'closed' && this.hitBook()) this.cb.onPhase('opening');
  };

  private hitBook(): boolean {
    if (!this.book) return false;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects(this.book.hitTargets, false).length > 0;
  }

  private updateCamera(dt: number): void {
    const aspect = this.camera.aspect;
    const t = this.camState.t;

    // plan large : livre fermé + une partie du décor
    const dClosed = fit(5.4, 3.5, aspect);
    // plan rapproché : double page (ou une seule page en portrait) avec un peu de bureau autour
    const single = aspect < SINGLE_PAGE_ASPECT;
    const dOpen = single ? fit(BOOK.width + 0.25, BOOK.depth + 0.35, aspect) : fit(BOOK.width * 2 + 1.3, BOOK.depth + 1.0, aspect);
    this.lookOpen.copy(LOOK_OPEN);
    if (single) this.lookOpen.x = BOOK.width / 2;

    this.a.copy(DIR_CLOSED).multiplyScalar(dClosed).add(LOOK_CLOSED);
    this.b.copy(DIR_OPEN).multiplyScalar(dOpen).add(this.lookOpen);
    this.camera.position.lerpVectors(this.a, this.b, t);
    this.look.lerpVectors(LOOK_CLOSED, this.lookOpen, t);

    // parallaxe souris (amortie), plus discrète une fois le livre ouvert
    this.smoothPointer.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    const amp = THREE.MathUtils.lerp(0.22, 0.08, t);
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

    if (this.pointerDirty && this.book) {
      this.pointerDirty = false;
      const over = this.phase === 'closed' && this.hitBook();
      this.book.setHovered(over);
      this.renderer.domElement.style.cursor = over ? 'pointer' : '';
    }

    this.updateCamera(dt);
    this.book?.update(dt, this.phase === 'closed');
    this.composer.render(dt);

    // « prêt » après quelques frames avec le livre (shaders compilés, textures envoyées au GPU)
    if (this.book && ++this.frame === 4) this.cb.onReady();
  };
}
