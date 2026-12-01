import * as THREE from 'three';

/**
 * Plateau de table en bois massif (noyer), entièrement procédural, calculé dans le shader.
 *
 * Chaque planche est « débitée » dans une grume virtuelle : l'axe du tronc suit la longueur
 * de la planche, et la face visible passe à une distance variable du cœur. Les cernes de
 * croissance (bois de printemps clair → bois d'été sombre, transition franche) dessinent
 * alors les arches typiques d'un débit sur dosse. S'y ajoutent : pores étirés dans le sens
 * du fil, teinte propre à chaque planche, joints entre planches et en bout, relief (cernes et
 * pores légèrement creusés) et un vernis satiné (clearcoat) qui accroche la lumière du spot.
 *
 * Aucun texel : les veines restent nettes même en très gros plan ; les détails fins
 * s'estompent avec la distance (anti-crénelage par dérivées écran).
 */

const PARS_VERTEX = /* glsl */ `
varying vec2 vWood;
`;

const PARS_FRAGMENT = /* glsl */ `
varying vec2 vWood;
uniform float uBump;

float woodHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float woodNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(woodHash(i), woodHash(i + vec2(1.0, 0.0)), u.x),
             mix(woodHash(i + vec2(0.0, 1.0)), woodHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float woodFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * woodNoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
vec3 woodSrgb(vec3 c) { return pow(c, vec3(2.2)); }

struct WoodSample { vec3 color; float rough; float height; };

WoodSample woodAt(vec2 p) {
  // plateau de table : larges planches (≈ 17 cm) sur toute la longueur, collées à chant
  const float PW = 1.15;
  float row = floor(p.y / PW);
  float v = p.y / PW - row;                       // 0 → 1 en travers de la planche
  float seed = woodHash(vec2(row * 7.13, 1.7));
  float seed2 = woodHash(vec2(seed * 91.7, row + 0.5));
  float x = p.x + seed * 37.0;                    // le long du fil

  // --- cernes : distance au cœur dans la section de la grume ---
  float yb = (v - 0.5 + (seed - 0.5) * 1.2) * PW; // cœur décalé → arches asymétriques
  float dd = 0.03 + seed2 * 0.45
           + 0.09 * sin(x * (0.22 + seed * 0.25) + seed * 6.28)
           + 0.12 * (woodFbm(vec2(x * 0.16, seed * 10.0)) - 0.5);
  dd = max(dd, 0.005);
  float warp = (woodFbm(vec2(x * 0.45, yb * 2.0 + seed * 20.0)) - 0.5) * 0.08
             + (woodNoise(vec2(x * 1.2, yb * 9.0)) - 0.5) * 0.0025;
  float r = sqrt(yb * yb + dd * dd) + warp;
  float freq = 28.0 + seed * 16.0;
  float rings = r * freq + 1.8 * woodFbm(vec2(r * 3.0, seed * 5.0));   // cernes d'épaisseur irrégulière
  float t = fract(rings);
  // bois d'été : ligne fine et sombre, précédée d'un dégradé doux ; rupture franche ensuite
  float line = pow(t, 5.0) * smoothstep(1.0, 0.95, t);
  float grad = t * t;
  float ringAA = 1.0 - smoothstep(0.25, 0.9, fwidth(rings));
  line = mix(0.12, line, ringAA);
  grad = mix(0.33, grad, ringAA);

  // fibres : elles suivent la courbe des cernes (pas des lignes droites)
  float fc = rings * 3.0 + yb * 22.0;
  float fib = woodNoise(vec2(x * 3.0, fc));
  float fibAA = 1.0 - smoothstep(0.2, 0.7, fwidth(fc));
  fib = mix(0.5, fib, fibAA);

  // pores : traits courts et sombres étirés dans le fil
  float pc = yb * 420.0 + rings * 3.0;
  float pn = woodNoise(vec2(x * 26.0, pc)) * woodNoise(vec2(x * 9.0 + 3.1, pc * 0.31));
  float poreAA = 1.0 - smoothstep(0.25, 0.7, fwidth(pc));
  float pore = smoothstep(0.3, 0.6, pn) * poreAA * (1.0 - line * 0.6);

  // veines minérales : quelques longues traînées plus sombres
  float streak = smoothstep(0.62, 0.92, woodFbm(vec2(x * 0.35, rings * 0.35 + seed * 9.0)));

  // --- couleur (noyer) ---
  vec3 early = woodSrgb(vec3(0.40, 0.255, 0.165));
  vec3 lateC = woodSrgb(vec3(0.13, 0.075, 0.045));
  vec3 c = mix(early, lateC, grad * 0.42 + line * 0.5);
  // variations de teinte à l'intérieur des cernes (le bois n'est jamais uni)
  c *= 0.92 + 0.16 * woodNoise(vec2(x * 1.5, rings * 1.3));
  c *= 0.95 + 0.1 * fib;
  c *= 1.0 - pore * 0.45;
  c *= 1.0 - streak * 0.3;
  // teinte propre à chaque planche, discrète
  c *= 0.82 + seed * 0.3;
  c = mix(c, c * vec3(1.08, 0.97, 0.88), seed2);
  // un peu moins saturé que le rendu brut (le spot est déjà chaud)
  c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), 0.18);
  // patine : marbrures très douces
  c *= 0.88 + 0.24 * woodFbm(p * 0.5 + seed);
  c *= 0.82;

  // --- joint collé entre deux planches ---
  float edge = min(v, 1.0 - v) * PW;
  float seam = 1.0 - smoothstep(0.0, 0.004, edge);
  float bevel = 1.0 - smoothstep(0.0, 0.012, edge);
  c *= 1.0 - seam * 0.7;
  c *= 1.0 - bevel * 0.1;

  WoodSample s;
  s.color = c;
  s.rough = clamp(0.46 + line * 0.1 + pore * 0.35 + seam * 0.4 + (woodFbm(p * 5.0) - 0.5) * 0.12, 0.2, 1.0);
  s.height = -line * 0.18 - grad * 0.06 - pore * 0.6 - (fib - 0.5) * 0.1 - seam * 1.0;
  return s;
}

vec3 woodPerturbNormal(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sx = normalize(dFdx(surfPos));
  vec3 sy = normalize(dFdy(surfPos));
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;

export function createWoodMaterial(): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 1, // multiplié par la rugosité calculée
    metalness: 0,
    clearcoat: 0.25, // vernis satiné
    clearcoatRoughness: 0.42,
  });
  const uniforms = { uBump: { value: 0.0011 } };

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS_VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWood = position.xy;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS_FRAGMENT}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nWoodSample wd = woodAt(vWood);\ndiffuseColor.rgb *= wd.color;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor *= wd.rough;`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\nnormal = woodPerturbNormal(-vViewPosition, normal, vec2(dFdx(wd.height), dFdy(wd.height)) * uBump * 100.0, faceDirection);`,
      );
  };
  mat.customProgramCacheKey = () => 'walnut-desk-v4';
  return mat;
}
