import * as THREE from 'three';
import { createLatteTexture, rng } from './textures';
import { createWoodMaterial } from './wood-material';

/** Active les ombres sur tous les meshes d'un groupe. */
function shadows<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = cast;
      c.receiveShadow = receive;
    }
  });
  return o;
}

const lathe = (pts: number[][], seg = 64) =>
  new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/* Bureau ------------------------------------------------------------- */

/** Plateau en noyer massif, procédural (voir wood-material.ts). */
export function createDesk(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 12, 1, 1), createWoodMaterial());
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/* Tasse de café + soucoupe ------------------------------------------ */

export function createMug(): THREE.Group {
  const g = new THREE.Group();
  const ceramic = new THREE.MeshPhysicalMaterial({
    color: '#e9e4dc',
    roughness: 0.28,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
  });
  // profil (rayon, hauteur) : extérieur puis intérieur → paroi épaisse
  const saucer = new THREE.Mesh(
    lathe([[0, 0], [0.32, 0], [0.47, 0.035], [0.5, 0.06], [0.49, 0.065], [0.44, 0.045], [0.3, 0.03], [0, 0.03]]),
    ceramic,
  );
  const cup = new THREE.Group();
  cup.position.y = 0.03;
  const body = new THREE.Mesh(
    lathe([[0, 0], [0.2, 0], [0.235, 0.025], [0.262, 0.3], [0.272, 0.52], [0.268, 0.545], [0.252, 0.545], [0.248, 0.5], [0.232, 0.08], [0, 0.07]]),
    ceramic,
  );
  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(0.246, 48),
    new THREE.MeshPhysicalMaterial({ map: createLatteTexture(), roughness: 0.35, clearcoat: 0.4 }),
  );
  coffee.name = 'coffee';
  coffee.position.y = 0.47;
  coffee.rotation.x = -Math.PI / 2;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 16, 32, Math.PI), ceramic);
  handle.position.set(0.285, 0.29, 0);
  handle.rotation.z = -Math.PI / 2;
  cup.add(body, coffee, handle);
  g.add(saucer, cup);
  return shadows(g);
}

/* Stylo -------------------------------------------------------------- */

function createPen(): THREE.Group {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.rotation.z = Math.PI / 2;
  inner.position.y = 0.036;
  const black = new THREE.MeshStandardMaterial({ color: '#121214', roughness: 0.25, metalness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: '#b89766', roughness: 0.25, metalness: 1 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.72, 32), black);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.012, 0.14, 32), gold);
  tip.position.y = -0.43;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 32), gold);
  cap.position.y = 0.37;
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.24, 0.012), gold);
  clip.position.set(0, 0.24, 0.04);
  inner.add(body, tip, cap, clip);
  g.add(inner);
  return shadows(g);
}

/* Petite plante (succulente en rosette, lisible vue de dessus) -------- */

function createPlant(): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(
    lathe([[0, 0], [0.25, 0], [0.3, 0.36], [0.31, 0.38], [0.28, 0.38], [0.27, 0.34], [0, 0.34]], 48),
    new THREE.MeshStandardMaterial({ color: '#b9b3a8', roughness: 0.9 }),
  );
  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.275, 32),
    new THREE.MeshStandardMaterial({ color: '#2a1d14', roughness: 1 }),
  );
  soil.position.y = 0.345;
  soil.rotation.x = -Math.PI / 2;
  g.add(pot, soil);

  const r = rng(41);
  const leafGeo = new THREE.SphereGeometry(1, 16, 10);
  const n = 26;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const t = i / n; // 0 = feuilles extérieures
    const a = i * golden;
    const len = 0.25 - t * 0.15;
    const tilt = 0.12 + t * 0.85; // les feuilles intérieures se redressent
    const dist = 0.05 + (1 - t) * 0.06;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * dist, 0.4 + t * 0.07, Math.sin(a) * dist);
    pivot.rotation.set(0, -a, tilt);
    const leaf = new THREE.Mesh(
      leafGeo,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(`hsl(${Math.round(125 + r() * 18)}, ${Math.round(18 + r() * 10)}%, ${Math.round(38 + t * 14 + r() * 6)}%)`),
        roughness: 0.55,
      }),
    );
    leaf.position.x = len * 0.9;
    leaf.scale.set(len, 0.04, 0.075 - t * 0.03);
    pivot.add(leaf);
    g.add(pivot);
  }
  return shadows(g);
}

/* Clavier (premier plan, flouté par la profondeur de champ) ----------- */

function createKeyboard(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(2.85, 0.05, 1.05),
    new THREE.MeshStandardMaterial({ color: '#3a3b3f', roughness: 0.35, metalness: 0.8 }),
  );
  base.position.y = 0.025;
  const rows = [14, 14, 13, 12, 9];
  const keys = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.165, 0.05, 0.165),
    new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.6 }),
    rows.reduce((a, b) => a + b, 0),
  );
  const m = new THREE.Matrix4();
  const pitch = 0.19;
  let i = 0;
  rows.forEach((count, row) => {
    for (let k = 0; k < count; k++) {
      m.makeTranslation(-1.3 + k * pitch + row * 0.05, 0.07, -0.38 + row * pitch);
      keys.setMatrixAt(i++, m);
    }
  });
  g.add(base, keys);
  return shadows(g);
}

/** Emplacement final de la tasse (apportée par une main, voir coffee-delivery.ts). */
export const MUG_SPOT = new THREE.Vector3(1.92, 0, -0.62);

/**
 * Objets de décor autour du livre. Le groupe est légèrement déplacé avec la souris (parallaxe).
 * La tasse n'est pas posée au départ : elle arrive à la deuxième double page.
 */
export function createProps(): THREE.Group {
  const g = new THREE.Group();
  const pen = createPen();
  pen.position.set(2.05, 0, 0.95); // hors de l'emprise du livre ouvert (x ≤ 1.43)
  pen.rotation.y = -0.95;
  const plant = createPlant();
  plant.position.set(-2.45, 0, 0.75);
  const keyboard = createKeyboard();
  keyboard.position.set(1.1, 0, 2.6);
  keyboard.rotation.y = -0.06;
  g.add(pen, plant, keyboard);
  return g;
}
