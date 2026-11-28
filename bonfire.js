/* ============================================================
   BONFIRE — model-driven pyre, with a graceful flame-only fallback
   • discovers .glb files in public/models (manifest first, then probes)
   • GLTFLoader + DRACOLoader + MeshoptDecoder, auto-center/scale,
     embedded animation clips
   • keeps the GLSL flame and the Feed the fire boost
   • ash ground with a radial alpha fade, ember ring, shadows,
     low fog, slow dolly-in + mouse parallax
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buildSeatedKnight } from "./knight-rig.js";

const reduceQuery = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- flame shaders ---------- */
const FLAME_VERT = `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FLAME_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSeed;
uniform float uBoost;
uniform float uOpacity;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uTip;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.3; a *= 0.5; }
  return v;
}
void main(){
  float y = vUv.y;
  float x = vUv.x - 0.5;
  float t = uTime;

  vec2 q = vec2(vUv.x * 2.3 + uSeed, y * 1.65 - t * 1.5);
  float n = fbm(q);
  float n2 = fbm(q * 2.1 + vec2(5.2, -t * 1.1));

  float sway = (n - 0.5) * 0.24 * (1.0 - y * 0.7);
  float px = x + sway;

  float width = 0.175 * pow(max(1.0 - y, 0.0), 0.85) + 0.032;
  float shape = smoothstep(width, width * 0.18, abs(px));
  shape *= smoothstep(0.0, 0.05, y);
  shape *= smoothstep(1.0, 0.58, y);

  float tongues = smoothstep(0.30, 0.88, n * 0.68 + n2 * 0.52 + (1.0 - y) * 0.22);
  float heat = clamp(shape * (0.42 + 0.98 * tongues) * uBoost, 0.0, 1.0);

  float radial = abs(px) / max(width, 0.0008);
  float core = smoothstep(0.62, 0.02, radial) * smoothstep(0.66, 0.04, y);

  vec3 col = mix(uTip, uMid, smoothstep(0.12, 0.52, heat));
  col = mix(col, uCore, core * 0.9);

  float alpha = clamp(heat * 1.55, 0.0, 0.95) * uOpacity;
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
}`;

/* ---------- textures ---------- */
function softTexture(inner, mid) {
  const s = document.createElement("canvas");
  s.width = s.height = 128;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, "rgba(120,20,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(s);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function contactShadowTexture() {
  const s = document.createElement("canvas");
  s.width = s.height = 128;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.78)");
  g.addColorStop(0.4, "rgba(0,0,0,0.36)");
  g.addColorStop(0.72, "rgba(0,0,0,0.12)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(s);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Tiny procedural equirect env: cool sky above, a warm lobe toward the fire.
// Metals have no diffuse response, so without this the armour only shows the
// narrow specular of the point lights and splits into bright/black halves.
function knightEnvironment() {
  const w = 64;
  const h = 32;
  const data = new Uint8Array(w * h * 4);
  const sky = [13, 16, 25];
  const warm = [116, 53, 20];
  const floor = [5, 5, 7];
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const horizon = Math.exp(-Math.pow((v - 0.58) / 0.3, 2));
    const base = v < 0.58 ? sky : floor;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const lobe = Math.cos((u - 0.5) * Math.PI * 2);
      const k = horizon * (0.22 + 0.78 * Math.max(0, lobe) * Math.max(0, lobe));
      const i = (y * w + x) * 4;
      data[i] = base[0] + (warm[0] - base[0]) * k;
      data[i + 1] = base[1] + (warm[1] - base[1]) * k;
      data[i + 2] = base[2] + (warm[2] - base[2]) * k;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function groundAlphaTexture() {
  const s = document.createElement("canvas");
  s.width = s.height = 256;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.5, "#f0f0f0");
  g.addColorStop(0.72, "#8a8a8a");
  g.addColorStop(0.88, "#2a2a2a");
  g.addColorStop(1, "#000000");
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(s);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      for (const k in m) {
        const v = m[k];
        if (v && v.isTexture) v.dispose();
      }
      m.dispose();
    });
  });
}

/* ---------- model discovery ---------- */
const MANIFESTS = ["./public/models/models.json", "./assets/models/models.json"];
const PROBES = ["bonfire.glb"];
const DIRS = ["./public/models/"];

const KNIGHT_MANIFEST = "./assets/models/models.json";
const KNIGHT_FALLBACK = "./assets/models/knight/knight.glb";
// The supplied knight.glb has no skeleton and no clips, so knight-rig.js builds
// one in code, skins the armour to it and seats him facing the flame.
const KNIGHT_POS = { x: 1.15, z: -0.75 };   // ~1.37 m from the flame, about a sword length
const KNIGHT_TURN = Math.atan2(-KNIGHT_POS.x, -KNIGHT_POS.z); // faces the flame, 3/4 to camera

// Step 1: the whole pyre is a small campfire now.
const BONFIRE_SCALE = 0.55;
const FIRE_SCALE = BONFIRE_SCALE;

async function findBonfireModel() {
  for (const manifest of MANIFESTS) {
    try {
      const res = await fetch(manifest, { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.models || [];
      const entry = list.find((m) =>
        /bonfire|coiled|ash|pyre|sword/i.test(`${m.name || ""} ${m.file || ""} ${m.url || ""}`)
      );
      if (!entry) continue;
      const url = entry.url
        ? entry.url
        : new URL(entry.file, new URL(manifest, location.href)).href;
      return { url, credit: entry.credit || entry };
    } catch (e) {
      /* next manifest */
    }
  }
  for (const dir of DIRS) {
    for (const file of PROBES) {
      const url = dir + file;
      try {
        const res = await fetch(url, { method: "HEAD" });
        if (res.ok) return { url };
      } catch (e) {
        /* next candidate */
      }
    }
  }
  return null;
}

async function findKnightModel() {
  try {
    const res = await fetch(KNIGHT_MANIFEST, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.models || [];
      const entry = list.find((m) =>
        /knight|soldier|armou?r/i.test(`${m.name || ""} ${m.file || ""} ${m.url || ""}`)
      );
      if (entry) {
        const url = entry.url
          ? entry.url
          : new URL(entry.file, new URL(KNIGHT_MANIFEST, location.href)).href;
        return { url, credit: entry.credit || entry };
      }
    }
  } catch (e) {
    console.info("bonfire: knight manifest unavailable —", e.message);
  }
  try {
    const res = await fetch(KNIGHT_FALLBACK, { method: "HEAD" });
    if (res.ok) return { url: KNIGHT_FALLBACK };
  } catch (e) {
    /* no fallback */
  }
  return null;
}

function addCredit(credit) {
  if (!credit) return;
  const row = document.querySelector(".foot__credits");
  if (!row) return;
  const c = credit.credit || credit;
  const name = c.name || credit.name;
  if (!name) return;
  if (row.querySelector(`[data-model-credit="${CSS.escape(name)}"]`)) return;
  const span = document.createElement("span");
  span.dataset.modelCredit = name;
  span.textContent = [name, c.author, c.source, c.license].filter(Boolean).join(" · ");
  row.appendChild(span);
}

/* ============================================================ */
export function createBonfire() {
  const cv = document.getElementById("pyre");
  if (!cv) return null;

  const reduce = reduceQuery();
  const isTouch = matchMedia("(pointer: coarse)").matches;
  const showKnight = false; // the knight has been removed from the scene
  const debugGL = new URLSearchParams(location.search).has("debuggl");
  const shadows = !isTouch;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: debugGL,
      powerPreference: "high-performance"
    });
  } catch (e) {
    console.warn("pyre: no webgl", e);
    return null;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.5 : 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x050507, 0.055);

  // the fire and the knight move and scale together so both stay in frame
  const camp = new THREE.Group();
  scene.add(camp);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
  camera.position.set(0, 1.42, 4.8);
  camera.lookAt(0, 0.72, 0);

  /* ---------------- lights ---------------- */
  const fireLight = new THREE.PointLight(0xff7a2e, 7, 12 * BONFIRE_SCALE, 2);
  fireLight.position.set(0, 0.85, 0.05);
  if (shadows) {
    fireLight.castShadow = true;
    fireLight.shadow.mapSize.set(2048, 2048);
    fireLight.shadow.bias = -0.002;
    fireLight.shadow.radius = 4;
    fireLight.shadow.camera.near = 0.1;
    fireLight.shadow.camera.far = 12;
  }

  const bedLight = new THREE.PointLight(0xff3c10, 3.2, 6 * BONFIRE_SCALE, 2);
  bedLight.position.set(0, 0.12, 0.35);

  const rim = new THREE.PointLight(0x35507e, 6, 14, 2);
  rim.position.set(-2.4, 2.4, -2.2);
  scene.add(rim);

  // knight lighting: warm key from the fire side (wide falloff, flickers with
  // the flame), a faint cold shaping light on the camera side, a faint cold rim
  // from behind him, and a whisper of warm ambient. All keyed off when he unloads.
  const knightWarm = new THREE.PointLight(0xff8a3d, 0, 5.5, 2);
  knightWarm.position.set(0.55, 0.55, -0.3);
  camp.add(knightWarm);
  const knightCool = new THREE.PointLight(0x8ba3c7, 0, 6, 2);
  knightCool.position.set(2.0, 1.35, 0.55);
  camp.add(knightCool);
  const knightRim = new THREE.PointLight(0x4c6790, 0, 4.5, 2);
  knightRim.position.set(1.7, 1.0, -1.6);
  camp.add(knightRim);
  const knightFill = new THREE.AmbientLight(0xffa268, 0.07);
  scene.add(knightFill);

  const hemi = new THREE.HemisphereLight(0x0e0f16, 0x040405, 0.6);
  scene.add(hemi);

  /* ---------------- ground: dark ash fading at the edge ---------------- */
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9, 64),
    new THREE.MeshStandardMaterial({
      color: 0x0f0d0b,
      roughness: 1,
      metalness: 0,
      transparent: true,
      alphaMap: groundAlphaTexture(),
      depthWrite: false
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.005;
  ground.receiveShadow = shadows;
  scene.add(ground);

  /* ---------------- fallback pyre (used only while no .glb is found) ---------------- */
  const fallback = new THREE.Group();
  fallback.scale.setScalar(BONFIRE_SCALE);   // rocks, logs, bed, sword
  camp.add(fallback);

  const bedGeo = new THREE.IcosahedronGeometry(0.62, 3);
  const bp = bedGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const n = Math.sin(x * 9.1 + z * 7.7) * 0.5 + Math.sin(y * 11.3 + x * 5.1) * 0.5;
    const k = 1 + n * 0.14;
    bp.setXYZ(i, x * k, y * k, z * k);
  }
  bedGeo.computeVertexNormals();
  bedGeo.scale(1.0, 0.18, 1.0);

  const bed = new THREE.Mesh(
    bedGeo,
    new THREE.MeshStandardMaterial({
      color: 0x191419,
      roughness: 0.95,
      metalness: 0.05,
      emissive: new THREE.Color(0xff4a10),
      emissiveIntensity: 0.55
    })
  );
  bed.position.y = 0.03;
  bed.castShadow = shadows;
  bed.receiveShadow = shadows;
  fallback.add(bed);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x14141a, roughness: 0.92, metalness: 0.08, flatShading: true });
  const stoneMat2 = new THREE.MeshStandardMaterial({ color: 0x1d1c22, roughness: 0.85, metalness: 0.1, flatShading: true });

  const stones = new THREE.Group();
  const STONE_COUNT = isTouch ? 11 : 15;
  for (let i = 0; i < STONE_COUNT; i++) {
    const a = (i / STONE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
    const r = 0.76 + Math.random() * 0.16;
    const s = 0.13 + Math.random() * 0.13;
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), Math.random() > 0.5 ? stoneMat : stoneMat2);
    rock.position.set(Math.cos(a) * r, s * (0.45 + Math.random() * 0.2), Math.sin(a) * r);
    rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    rock.scale.set(1 + Math.random() * 0.5, 1 + Math.random() * 0.35, 1 + Math.random() * 0.5);
    rock.castShadow = shadows;
    rock.receiveShadow = shadows;
    stones.add(rock);
  }
  fallback.add(stones);

  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.24 + Math.random() * 0.22;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.3 + Math.random() * 0.22, 6), stoneMat);
    log.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
    log.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.7, Math.random() * 3, Math.random() * 3);
    log.castShadow = shadows;
    fallback.add(log);
  }

  const iron = new THREE.MeshStandardMaterial({ color: 0x3b3b45, metalness: 0.92, roughness: 0.38 });
  const ironDark = new THREE.MeshStandardMaterial({ color: 0x1d1d24, metalness: 0.85, roughness: 0.55 });
  const ironEdge = new THREE.MeshStandardMaterial({
    color: 0x6b6b78,
    metalness: 1,
    roughness: 0.22,
    emissive: new THREE.Color(0xff6a20),
    emissiveIntensity: 0.12
  });

  const sword = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.055, 1.32, 4, 1), iron);
  blade.scale.z = 0.34;
  blade.rotation.y = Math.PI / 4;
  blade.position.y = 0.66;
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.16, 0.006), ironEdge);
  fuller.position.y = 0.7;
  fuller.position.z = 0.019;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.18, 4), iron);
  tip.scale.z = 0.34;
  tip.rotation.y = Math.PI / 4;
  tip.position.y = 1.41;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.08), ironDark);
  guard.rotation.z = 0.02;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.32, 10), ironDark);
  grip.position.y = -0.18;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), iron);
  pommel.position.y = -0.35;
  sword.add(blade, fuller, tip, guard, grip, pommel);
  sword.position.set(-0.04, 0.36, -0.03);
  sword.rotation.set(-0.08, 0.35, 0.11);
  sword.traverse((o) => { if (o.isMesh) { o.castShadow = shadows; o.receiveShadow = shadows; } });
  fallback.add(sword);

  /* ---------------- fire group (moves to the model's tip if one loads) ---------------- */
  const fire = new THREE.Group();
  fire.position.y = 0.06 * BONFIRE_SCALE;
  fire.scale.setScalar(FIRE_SCALE);          // flames, tongues, sparks, glow, lights
  camp.add(fire);

  const flameUniforms = {
    uTime: { value: 0 },
    uBoost: { value: 1 },
    uCore: { value: new THREE.Color(0xfff0c4) },
    uMid: { value: new THREE.Color(0xff9a34) },
    uTip: { value: new THREE.Color(0xd93a0e) },
    uOpacity: { value: 0.42 }
  };

  const flameGroup = new THREE.Group();
  const PLANES = [
    { rot: 0.0, seed: 0.0, w: 0.92, h: 1.72, y: 0.86, op: 0.5 },
    { rot: Math.PI / 3, seed: 11.7, w: 0.8, h: 1.58, y: 0.79, op: 0.42 },
    { rot: -Math.PI / 3, seed: 23.4, w: 0.74, h: 1.48, y: 0.74, op: 0.36 }
  ];

  PLANES.forEach((p) => {
    const u = THREE.UniformsUtils.clone(flameUniforms);
    u.uSeed = { value: p.seed };
    u.uOpacity = { value: p.op };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), mat);
    mesh.position.y = p.y;
    mesh.rotation.y = p.rot;
    flameGroup.add(mesh);
    p.mesh = mesh;
  });
  fire.add(flameGroup);

  const tongueTex = softTexture("rgba(255,244,214,1)", "rgba(255,140,50,0.75)");
  const ashTex = softTexture("rgba(230,225,215,1)", "rgba(160,150,140,0.5)");
  const glowTex = softTexture("rgba(255,230,190,1)", "rgba(255,120,40,0.5)");

  const tongues = [];
  const TONGUE_COUNT = isTouch ? 10 : 18;
  for (let i = 0; i < TONGUE_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tongueTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: new THREE.Color().setHSL(0.06 + Math.random() * 0.035, 1, 0.55),
      opacity: 0
    });
    const sp = new THREE.Sprite(mat);
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.2;
    sp.userData = {
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      offset: Math.random(),
      speed: 0.7 + Math.random() * 0.8,
      size: 0.1 + Math.random() * 0.14
    };
    sp.position.set(sp.userData.x, 0.12, sp.userData.z);
    fire.add(sp);
    tongues.push(sp);
  }

  const bedGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tongueTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xff5a14,
      opacity: 0.55
    })
  );
  bedGlow.scale.set(1.5, 0.7, 1);
  bedGlow.position.set(0, 0.12, 0);
  fire.add(bedGlow);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tongueTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xff6a20,
      opacity: 0.2
    })
  );
  halo.scale.set(2.6, 2.2, 1);
  halo.position.set(0, 1.0, -0.6);
  fire.add(halo);

  const core = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tongueTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xfff2c8,
      opacity: 0.55
    })
  );
  core.scale.set(0.34, 0.95, 1);
  core.position.set(0, 0.4, 0.02);
  fire.add(core);

  fire.add(fireLight, bedLight);

  /* ---------------- sparks ---------------- */
  const sparkCount = isTouch ? 70 : 150;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVel = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPos[i * 3] = (Math.random() - 0.5) * 0.42;
    sparkPos[i * 3 + 1] = 0.12 + Math.random() * 1.7;
    sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
    sparkVel[i] = 0.004 + Math.random() * 0.012;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      map: glowTex,
      size: 0.05,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xffc27a,
      opacity: 0.9,
      sizeAttenuation: true
    })
  );
  fire.add(sparks);

  /* ---------------- ground ember ring ---------------- */
  const ringCount = isTouch ? 34 : 72;
  const ringPos = new Float32Array(ringCount * 3);
  for (let i = 0; i < ringCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.82 + Math.random() * 0.55;
    ringPos[i * 3] = Math.cos(a) * r;
    ringPos[i * 3 + 1] = 0.015 + Math.random() * 0.02;
    ringPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute("position", new THREE.BufferAttribute(ringPos, 3));
  const ring = new THREE.Points(
    ringGeo,
    new THREE.PointsMaterial({
      map: glowTex,
      size: 0.055,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xff6a20,
      opacity: 0.6,
      sizeAttenuation: true
    })
  );
  ring.scale.setScalar(BONFIRE_SCALE);
  camp.add(ring);

  /* ---------------- slow ash ---------------- */
  const ashCount = isTouch ? 18 : 34;
  const ashPos = new Float32Array(ashCount * 3);
  for (let i = 0; i < ashCount; i++) {
    ashPos[i * 3] = (Math.random() - 0.5) * 3.4;
    ashPos[i * 3 + 1] = Math.random() * 2.4;
    ashPos[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
  }
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute("position", new THREE.BufferAttribute(ashPos, 3));
  const ash = new THREE.Points(
    ashGeo,
    new THREE.PointsMaterial({
      map: ashTex,
      size: 0.026,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0x9a8f86,
      opacity: 0.28,
      sizeAttenuation: true
    })
  );
  scene.add(ash);

  /* ---------------- model loading ---------------- */
  const loader = new GLTFLoader();
  try {
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath("./vendor/jsm/libs/draco/"));
  } catch (e) {
    console.info("bonfire: draco unavailable");
  }
  try {
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch (e) {
    console.info("bonfire: meshopt unavailable");
  }

  const modelGroup = new THREE.Group();
  scene.add(modelGroup);
  let modelRoot = null;
  let mixer = null;
  let modelRequested = false;
  let noModel = false;
  let modelTop = 0;

  /* ---------------- knight (seated, right of the fire) ---------------- */
  const knightGroup = new THREE.Group();
  knightGroup.position.set(KNIGHT_POS.x, 0, KNIGHT_POS.z);
  knightGroup.rotation.y = KNIGHT_TURN;
  knightGroup.visible = false;
  camp.add(knightGroup);

  const knightEmberCount = isTouch ? 0 : 18;
  const knightEmberPos = new Float32Array(Math.max(1, knightEmberCount) * 3);
  for (let i = 0; i < knightEmberCount; i++) {
    knightEmberPos[i * 3] = (Math.random() - 0.5) * 1.5;
    knightEmberPos[i * 3 + 1] = 0.08 + Math.random() * 2.1;
    knightEmberPos[i * 3 + 2] = (Math.random() - 0.5) * 1.25;
  }
  const knightEmberGeo = new THREE.BufferGeometry();
  knightEmberGeo.setAttribute("position", new THREE.BufferAttribute(knightEmberPos, 3));
  const knightEmbers = new THREE.Points(
    knightEmberGeo,
    new THREE.PointsMaterial({
      map: glowTex,
      size: 0.038,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xff9a55,
      opacity: 0.55,
      sizeAttenuation: true
    })
  );
  knightEmbers.visible = false;
  knightGroup.add(knightEmbers);

  // soft contact shadow under his boots + warm spill on the ground toward the fire
  const knightContact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 1.05),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.92 })
  );
  knightContact.rotation.x = -Math.PI / 2;
  knightContact.position.y = 0.012;
  knightContact.renderOrder = 2;
  knightContact.visible = false;
  knightGroup.add(knightContact);

  const knightGroundGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.0),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xff7a32,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  knightGroundGlow.rotation.x = -Math.PI / 2;
  knightGroundGlow.position.set(KNIGHT_POS.x * 0.5, 0.016, KNIGHT_POS.z * 0.5);
  knightGroundGlow.renderOrder = 2;
  camp.add(knightGroundGlow);

  let knightEnvMap = null;
  function ensureKnightEnv() {
    if (knightEnvMap) return knightEnvMap;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const eq = knightEnvironment();
      knightEnvMap = pmrem.fromEquirectangular(eq).texture;
      pmrem.dispose();
      eq.dispose();
    } catch (e) {
      console.info("bonfire: knight env unavailable —", e.message);
    }
    return knightEnvMap;
  }

  let knightRoot = null;
  let knightLoading = false;
  let knightNear = false;
  let knightUnavailable = false;

  async function loadModel() {
    if (modelRequested || modelRoot || noModel) return;
    modelRequested = true;
    const found = await findBonfireModel();
    if (!found) {
      modelRequested = false;
      noModel = true;
      console.info("bonfire: no .glb model found — keeping the hand-built pyre");
      return;
    }
    try {
      const gltf = await loader.loadAsync(found.url);
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const s = 1.25 / Math.max(size.y, 0.0001);
      root.scale.setScalar(s);
      box.setFromObject(root);
      root.position.x -= (box.min.x + box.max.x) / 2;
      root.position.z -= (box.min.z + box.max.z) / 2;
      root.position.y -= box.min.y;

      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = shadows;
        o.receiveShadow = shadows;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m) m.envMapIntensity = 0.8; });
      });

      modelGroup.add(root);
      modelRoot = root;
      modelTop = box.max.y - box.min.y;
      fallback.visible = false;
      fire.scale.setScalar(0.8 * FIRE_SCALE);
      fire.position.y = Math.max(0.06, modelTop - 0.1);

      if (gltf.animations && gltf.animations.length) {
        mixer = new THREE.AnimationMixer(root);
        gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
      }
      addCredit(found.credit);
    } catch (err) {
      modelRequested = false;
      console.info("bonfire: model failed to load —", err.message);
    }
  }

  async function loadKnight() {
    if (!showKnight || knightLoading || knightRoot || knightUnavailable) return;
    knightLoading = true;
    const found = await findKnightModel();
    if (!found) {
      knightLoading = false;
      knightUnavailable = true;
      console.info("bonfire: no knight model found — nothing added");
      return;
    }
    try {
      const gltf = await loader.loadAsync(found.url);
      const rig = buildSeatedKnight(gltf.scene, { envMap: ensureKnightEnv(), shadows });
      knightGroup.add(rig.group);
      knightGroup.visible = true;
      knightRoot = rig;

      knightWarm.intensity = 6;
      knightCool.intensity = 2.2;
      knightRim.intensity = 1.5;
      knightEmbers.visible = knightEmberCount > 0;
      knightContact.visible = true;
      knightGroundGlow.material.opacity = 0.3;

      addCredit(found.credit);
      console.info(
        "bonfire: knight seated on a generated skeleton —",
        found.url,
        "bones:", rig.bones.length,
        "clips:", gltf.animations ? gltf.animations.length : 0
      );

      if (!knightNear) disposeKnight();
    } catch (err) {
      knightUnavailable = true;
      knightGroup.visible = false;
      console.error("bonfire: knight failed to load —", err);
    } finally {
      knightLoading = false;
    }
  }

  function disposeModel() {
    if (modelRoot) {
      modelGroup.remove(modelRoot);
      disposeTree(modelRoot);
      modelRoot = null;
    }
    if (mixer) {
      mixer.stopAllAction();
      mixer = null;
    }
    modelRequested = false;
    fallback.visible = true;
    fire.scale.setScalar(FIRE_SCALE);
    fire.position.y = 0.06 * BONFIRE_SCALE;
  }

  function disposeKnight() {
    if (knightRoot) {
      knightGroup.remove(knightRoot.group);
      knightRoot.dispose();
      knightRoot = null;
    }
    knightGroup.visible = false;
    knightEmbers.visible = false;
    knightContact.visible = false;
    knightGroundGlow.material.opacity = 0;
    knightWarm.intensity = 0;
    knightCool.intensity = 0;
    knightRim.intensity = 0;
  }

  /* ---------------- interaction ---------------- */
  const view = { x: 0, y: 0 };
  addEventListener(
    "pointermove",
    (e) => {
      view.x = (e.clientX / innerWidth) * 2 - 1;
      view.y = (e.clientY / innerHeight) * 2 - 1;
    },
    { passive: true }
  );

  /* ---------------- loop ---------------- */
  let boost = 1;
  let visible = true;
  let raf = 0;
  const t0 = performance.now();

  function layoutCamp() {
    // the fire alone, centred in the frame
    camp.scale.setScalar(1);
    camp.position.x = 0;
  }

  function resize() {
    const r = cv.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height);
    camera.updateProjectionMatrix();
    layoutCamp();
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;

    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, (now - (frame._last || now)) / 1000);
    frame._last = now;
    boost += (1 - boost) * 0.035;

    flameUniforms.uTime.value = t;
    flameUniforms.uBoost.value = boost;

    PLANES.forEach((p, i) => {
      const u = p.mesh.material.uniforms;
      u.uTime.value = t + i * 3.7;
      u.uBoost.value = boost;
      u.uOpacity.value = p.op * (0.9 + Math.sin(t * 5.3 + i) * 0.1);
      p.mesh.rotation.y = p.rot + Math.sin(t * 0.7 + i) * 0.06;
    });

    for (let i = 0; i < tongues.length; i++) {
      const s = tongues[i];
      const d = s.userData;
      const life = (t * d.speed + d.offset) % 1;
      s.position.x = d.x + Math.sin(t * 2.4 + d.offset * 9) * 0.05 * life;
      s.position.y = 0.1 + life * 0.85 * boost;
      s.position.z = d.z;
      const sc = d.size * (0.6 + Math.sin(life * Math.PI) * 0.8) * boost;
      s.scale.set(sc, sc * 1.9, 1);
      s.material.opacity = (1 - life) * 0.5 * Math.min(1, life * 6);
    }

    const pos = sparkGeo.attributes.position;
    for (let i = 0; i < sparkCount; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i) + sparkVel[i];
      let z = pos.getZ(i);
      x += Math.sin(t * 2.6 + i * 0.5) * 0.0016;
      if (y > 2.1) {
        y = 0.12;
        x = (Math.random() - 0.5) * 0.4;
        z = (Math.random() - 0.5) * 0.32;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;

    const ap = ashGeo.attributes.position;
    for (let i = 0; i < ashCount; i++) {
      let y = ap.getY(i) + dt * 0.06;
      if (y > 2.6) {
        y = -0.1;
        ap.setX(i, (Math.random() - 0.5) * 3.4);
        ap.setZ(i, (Math.random() - 0.5) * 2.4);
      }
      ap.setY(i, y);
    }
    ap.needsUpdate = true;

    const flick = reduce ? 1 : 1 + Math.sin(t * 8.1) * 0.08 + Math.sin(t * 19.3) * 0.05 + (Math.random() - 0.5) * 0.12;
    fireLight.intensity = (6.4 + Math.sin(t * 7.1) * 1.0 + Math.sin(t * 17.3) * 0.45) * boost * flick;
    bedLight.intensity = (2.6 + Math.sin(t * 5.4) * 0.6) * boost;
    bed.material.emissiveIntensity = 0.42 + Math.sin(t * 3.1) * 0.12 + (boost - 1) * 0.6;
    bedGlow.material.opacity = 0.36 + Math.sin(t * 4.2) * 0.08;
    halo.material.opacity = 0.14 + Math.sin(t * 1.6) * 0.03 + (boost - 1) * 0.1;
    core.material.opacity = 0.4 + Math.sin(t * 9.4) * 0.1;
    ring.material.opacity = 0.42 + Math.sin(t * 2.2) * 0.1;
    ash.material.opacity = 0.2 + Math.sin(t * 1.1) * 0.05;

    if (knightRoot) {
      const ep = knightEmberGeo.attributes.position;
      for (let i = 0; i < knightEmberCount; i++) {
        let y = ep.getY(i) + dt * 0.07;
        if (y > 2.25) {
          y = 0.04;
          ep.setX(i, (Math.random() - 0.5) * 1.5);
          ep.setZ(i, (Math.random() - 0.5) * 1.25);
        }
        ep.setY(i, y);
      }
      ep.needsUpdate = true;
      knightWarm.intensity = (6 + Math.sin(t * 8.1) * 0.9 + Math.sin(t * 16.7) * 0.45) * boost;
      knightGroundGlow.material.opacity = (0.3 + Math.sin(t * 3.7) * 0.04) * boost;
      knightRoot.breathe(t);
    }

    if (mixer) mixer.update(dt);

    const r = cv.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (innerHeight - r.top) / (innerHeight + r.height)));
    const targetZ = 4.8 - p * 0.9;
    camera.position.z += (targetZ - camera.position.z) * 0.045;
    camera.position.x += (view.x * 0.12 - camera.position.x) * 0.04;
    camera.position.y += ((1.42 - p * 0.12) - view.y * 0.12 - camera.position.y) * 0.04;
    camera.lookAt(view.x * 0.05, 0.72, 0);

    renderer.render(scene, camera);
    if (!reduce) raf = requestAnimationFrame(frame);
  }

  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    if (visible && !reduce && !raf) {
      frame._last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        if (visible && !reduce && !raf) {
          frame._last = performance.now();
          raf = requestAnimationFrame(frame);
        }
      },
      { threshold: 0 }
    ).observe(cv);

    new IntersectionObserver(
      (en) => {
        knightNear = en[0].isIntersecting;
        if (knightNear) {
          loadModel();
          loadKnight();
        } else {
          if (modelRoot) disposeModel();
          if (knightRoot) disposeKnight();
        }
      },
      { rootMargin: "500px" }
    ).observe(cv);
  }

  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());

  resize();
  frame(performance.now());

  return {
    boost() {
      boost = 1.65;
    }
  };
}
