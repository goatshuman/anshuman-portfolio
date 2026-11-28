/* ============================================================
   stage.js — one shared cinematic stage for the scroll scenes
   • single WebGLRenderer, ACES tone mapping, capped pixel ratio
   • models come from assets/models/models.json and are loaded
     only while their section is near, then fully disposed
   • embers, ash, volumetric-ish fog, god rays, bloom, grain,
     vignette, dissolve reveal, mouse parallax, warm key +
     cold rim light that flicker with the scroll
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/* ---------- shaders ---------- */
const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.28, l), 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
  void main(){
    vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
    s += texture2D(tDiffuse, vUv + uDir * 1.3846).rgb * 0.316216;
    s += texture2D(tDiffuse, vUv - uDir * 1.3846).rgb * 0.316216;
    s += texture2D(tDiffuse, vUv + uDir * 3.2307).rgb * 0.070270;
    s += texture2D(tDiffuse, vUv - uDir * 3.2307).rgb * 0.070270;
    gl_FragColor = vec4(s, 1.0);
  }
`;

const SILHOUETTE_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SILHOUETTE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vN; varying vec3 vV;
  void main(){
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
    vec3 col = uColor * (0.03 + rim * 1.8);
    gl_FragColor = vec4(col, uOpacity * (0.35 + rim * 0.9));
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene; uniform sampler2D tBloom;
  uniform vec2 uLight; uniform float uTime, uGrain, uVig, uGod, uBloom;
  varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main(){
    vec3 c = texture2D(tScene, vUv).rgb;
    c += texture2D(tBloom, vUv).rgb * uBloom;

    // god rays: march the bright pass toward the key light
    if (uGod > 0.001) {
      vec2 dir = (uLight - vUv) * (0.6 / 18.0);
      vec2 uv = vUv;
      float acc = 0.0;
      for (int i = 0; i < 18; i++) {
        uv += dir;
        acc += texture2D(tBloom, clamp(uv, 0.001, 0.999)).r * (1.0 - float(i) / 18.0);
      }
      c += vec3(1.0, 0.52, 0.22) * acc * uGod * 0.11;
    }

    float d = length(vUv - vec2(0.5));
    c *= 1.0 - smoothstep(0.30, 0.92, d * 1.18) * uVig;
    c += (hash(vUv * (uTime * 60.0)) - 0.5) * uGrain;
    c = pow(max(c, 0.0), vec3(1.0 / 2.2));
    gl_FragColor = vec4(c, 1.0);
  }
`;

/* ---------- the section scripts ---------- */
const ZONES = [
  {
    id: "interlude",
    model: 1,                 // the same gothic statue, as a dark silhouette
    silhouette: true,
    height: 4.2,
    spin: 0.05,
    cam: [0.25, 2.1, 7.6],
    camTo: [-0.15, 2.0, 6.6],
    look: [0, 2.0, 0],
    fog: 0.05,
    warm: 0xff7a38,
    cool: 0x24406e,
    god: 0.2,
    bloom: 0.7
  },
  {
    id: "finale",
    model: null,
    height: 1,
    spin: 0,
    cam: [0, 1.7, 5],
    camTo: [0, 1.5, 4.2],
    look: [0, 1.2, 0],
    fog: 0.1,
    warm: 0xff6a2a,
    cool: 0x1e3050,
    god: 0.0,
    bloom: 0.8
  }
];

/* ---------- helpers ---------- */
function disposeTree(root) {
  root.traverse((o) => {
    if (o.isMesh) {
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
    }
  });
}

/* fade-from-darkness reveal: keeps the model's own materials untouched and
   cannot break their shaders, which matters because they are shared/disposed */
function setModelOpacity(root, value) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      const silhouette = !!(m.uniforms && m.uniforms.uOpacity);
      m.transparent = silhouette || value < 1;
      m.opacity = value;
      m.depthWrite = !silhouette && value > 0.35;
      if (silhouette) m.uniforms.uOpacity.value = 0.55 * value;
    });
  });
}

/* ---------- particles ---------- */
let particleTex = null;
function particleTexture() {
  if (particleTex) return particleTex;
  const s = document.createElement("canvas");
  s.width = s.height = 64;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,244,224,1)");
  g.addColorStop(0.35, "rgba(255,168,96,0.82)");
  g.addColorStop(1, "rgba(255,90,20,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  particleTex = new THREE.CanvasTexture(s);
  particleTex.colorSpace = THREE.SRGBColorSpace;
  return particleTex;
}

function makeParticles(count, color, size, rise, spread) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = Math.random() * 8;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread * 0.8;
    seed[i] = Math.random();
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));

  const mat = new THREE.PointsMaterial({
    color,
    map: particleTexture(),
    alphaTest: 0.01,
    size,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  points.userData = { count, rise, spread, pos, seed };
  return points;
}

/* ---------- main ---------- */
export function createStage(canvas, { mobile = false, reduce = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x050406, 1);
  renderer.autoClear = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0709, 0.08);

  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 160);
  camera.position.set(0, 1.6, 5);

  /* lights */
  const ambient = new THREE.AmbientLight(0x2a2028, 1.15);
  const key = new THREE.PointLight(0xff7a38, 26, 30, 2);
  key.position.set(1.6, 2.4, 2.2);
  const rim = new THREE.DirectionalLight(0x4f7bd6, 1.5);
  rim.position.set(-4, 3, -5);
  const fill = new THREE.HemisphereLight(0x2a3550, 0x140a06, 0.5);
  scene.add(ambient, key, rim, fill);

  /* embers + ash ride with the camera so they always surround it */
  const embers = makeParticles(mobile ? 220 : 760, 0xff8a45, mobile ? 0.045 : 0.032, 0.55, 16);
  const ash = makeParticles(mobile ? 90 : 240, 0x9a8f86, mobile ? 0.03 : 0.02, 0.16, 20);
  ash.material.opacity = 0.35;
  scene.add(embers, ash);

  /* post targets */
  const rtScene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const rtA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const rtB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
  postScene.add(quad);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rtScene.texture }, uThreshold: { value: 0.62 } },
    vertexShader: QUAD_VERT,
    fragmentShader: BRIGHT_FRAG,
    depthTest: false,
    depthWrite: false
  });
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: QUAD_VERT,
    fragmentShader: BLUR_FRAG,
    depthTest: false,
    depthWrite: false
  });
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: rtScene.texture },
      tBloom: { value: rtA.texture },
      uLight: { value: new THREE.Vector2(0.62, 0.62) },
      uTime: { value: 0 },
      uGrain: { value: 0 },
      uVig: { value: 0.85 },
      uGod: { value: 0 },
      uBloom: { value: 1 }
    },
    vertexShader: QUAD_VERT,
    fragmentShader: COMPOSITE_FRAG,
    depthTest: false,
    depthWrite: false
  });

  function blit(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target || null);
    renderer.clear();
    renderer.render(postScene, postCam);
  }

  /* models */
  const loader = new GLTFLoader();
  // compressed models are supported when present; both decoders load lazily and
  // a failure here never blocks the plain .gltf/.glb path
  (async () => {
    try {
      const { DRACOLoader } = await import("three/addons/loaders/DRACOLoader.js");
      loader.setDRACOLoader(new DRACOLoader().setDecoderPath("./vendor/jsm/libs/draco/"));
    } catch (err) {
      console.info("stage: draco decoder unavailable");
    }
    try {
      const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
      loader.setMeshoptDecoder(MeshoptDecoder);
    } catch (err) {
      console.info("stage: meshopt decoder unavailable");
    }
  })();
  const pods = ZONES.map((z, i) => {
    const group = new THREE.Group();
    group.position.set(0, 0, -i * 22);
    group.visible = false;
    scene.add(group);
    return {
      zone: z,
      group,
      state: "idle",   // idle | loading | ready | failed
      mixer: null,
      reveal: { value: 0 },
      spin: 0,
      height: 0
    };
  });

  let manifest = null;
  async function loadModel(pod) {
    if (pod.state !== "idle") return;
    const idx = pod.zone.model;
    if (idx == null) return;
    pod.state = "loading";
    try {
      if (!manifest) {
        const res = await fetch("./assets/models/models.json", { cache: "no-store" });
        if (!res.ok) throw new Error("manifest " + res.status);
        manifest = (await res.json()).models || [];
      }
      const entry = manifest[idx];
      if (!entry) throw new Error("no model #" + idx);

      const gltf = await loader.loadAsync(entry.url);
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const s = pod.zone.height / Math.max(size.y, 0.0001);
      root.scale.setScalar(s);

      const box2 = new THREE.Box3().setFromObject(root);
      const center = new THREE.Vector3();
      box2.getCenter(center);
      root.position.x -= center.x;
      root.position.z -= center.z;
      root.position.y -= box2.min.y;

      root.traverse((o) => {
        if (o.isMesh && o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { m.envMapIntensity = 0.7; });
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });

      // STILL: replace the PBR materials with an unlit fresnel rim so the
      // statue reads as a dark silhouette with a thin warm edge, not a muddy
      // lit model. The text sits above it; the stage stays behind everything.
      if (pod.zone.silhouette) {
        const old = new Set();
        root.traverse((o) => {
          if (!o.isMesh || !o.material) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => old.add(m));
          o.material = new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: new THREE.Color(0xff8a45) },
              uOpacity: { value: 0.55 }
            },
            vertexShader: SILHOUETTE_VERT,
            fragmentShader: SILHOUETTE_FRAG,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
          });
        });
        old.forEach((m) => {
          for (const k in m) {
            const v = m[k];
            if (v && v.isTexture) v.dispose();
          }
          m.dispose();
        });
      }
      setModelOpacity(root, 0.001);

      pod.group.add(root);
      pod.group.visible = true;
      pod.root = root;
      pod.mixer = gltf.animations && gltf.animations.length
        ? new THREE.AnimationMixer(root)
        : null;
      if (pod.mixer) gltf.animations.forEach((clip) => pod.mixer.clipAction(clip).play());
      pod.state = "ready";
      pod.reveal.value = 0.001;
      pod.revealAt = performance.now();
    } catch (err) {
      pod.state = "failed";
      // no substitute geometry — the section keeps its fog, embers and type
      console.info("stage: skipping model for", pod.zone.id, "—", err.message);
    }
  }

  function unloadModel(pod) {
    if (pod.root) {
      pod.group.remove(pod.root);
      disposeTree(pod.root);
      pod.root = null;
    }
    if (pod.mixer) {
      pod.mixer.stopAllAction();
      pod.mixer = null;
    }
    pod.state = "idle";
    pod.group.visible = false;
    pod.reveal.value = 0;
    pod.opaque = false;
  }

  /* state coming from the scroll system */
  const state = { zone: null, p: 0, visible: false, mouse: { x: 0, y: 0 } };

  function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = renderer.getPixelRatio();
    rtScene.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
    const bw = Math.max(1, Math.floor(w * dpr * 0.25));
    const bh = Math.max(1, Math.floor(h * dpr * 0.25));
    rtA.setSize(bw, bh);
    rtB.setSize(bw, bh);
    blurMat.uniforms.uDir.value.set(1 / bw, 0);
  }
  resize();
  addEventListener("resize", resize);

  let visible = true;
  document.addEventListener("visibilitychange", () => { visible = !document.hidden; });

  const t0 = performance.now();
  let last = t0;
  const tmp = new THREE.Vector3();

  function animateParticles(dt, t) {
    [embers, ash].forEach((pts, k) => {
      const d = pts.userData;
      const arr = pts.geometry.attributes.position.array;
      for (let i = 0; i < d.count; i++) {
        let y = arr[i * 3 + 1] + d.rise * dt * (0.4 + d.seed[i]);
        arr[i * 3] += Math.sin(t * 0.5 + d.seed[i] * 12) * 0.0016;
        if (y > 8) {
          y = -0.4;
          arr[i * 3] = (Math.random() - 0.5) * d.spread;
          arr[i * 3 + 2] = (Math.random() - 0.5) * d.spread * 0.8;
        }
        arr[i * 3 + 1] = y;
      }
      pts.geometry.attributes.position.needsUpdate = true;
      pts.material.opacity = (k === 0 ? 0.85 : 0.32) * (0.75 + Math.sin(t * 3.1 + k) * 0.25);
    });
  }

  function renderFrame(dt, t) {
    const zone = state.zone ? pods.find((p) => p.zone.id === state.zone) : null;

    if (zone) {
      const z = zone.zone;
      const p = smooth(clamp(state.p, 0, 1));
      const camPos = new THREE.Vector3(
        lerp(z.cam[0], z.camTo[0], p),
        lerp(z.cam[1], z.camTo[1], p),
        lerp(z.cam[2], z.camTo[2], p)
      );
      const baseZ = zone.group.position.z;
      camera.position.set(
        camPos.x + state.mouse.x * 0.42,
        camPos.y + state.mouse.y * -0.28,
        baseZ + camPos.z
      );
      camera.lookAt(state.mouse.x * 0.1, lerp(z.look[1], z.look[1] + 0.18, p), baseZ + z.look[2]);

      scene.fog.density = z.fog * lerp(1.25, 0.85, p);
      scene.fog.color.setHex(0x0a0709);

      // warm key flickers, cold rim breathes
      const flicker = reduce ? 1 : 1 + Math.sin(t * 7.3) * 0.07 + Math.sin(t * 19.1) * 0.04;
      key.color.setHex(z.warm);
      key.intensity = 26 * flicker * lerp(0.8, 1.15, p);
      key.position.set(
        Math.sin(t * 0.5) * 1.4 + 1.2,
        2.2 + Math.cos(t * 0.7) * 0.2,
        baseZ + 2.0
      );
      rim.color.setHex(z.cool);
      rim.intensity = lerp(1.0, 1.9, p);
      rim.position.set(-4, 3.4, baseZ - 5);

      compMat.uniforms.uGod.value = mobile ? 0 : z.god;
      compMat.uniforms.uBloom.value = mobile ? 0.5 : z.bloom;

      if (zone.state === "ready") {
        // time-based, so a throttled frame loop still finishes the fade
        const k = clamp((performance.now() - (zone.revealAt || 0)) / 1400, 0, 1);
        zone.reveal.value = k;
        if (zone.root && k < 1) setModelOpacity(zone.root, Math.max(0.001, smooth(k)));
        else if (zone.root && zone.opaque !== true) {
          setModelOpacity(zone.root, 1);
          zone.opaque = true;
        }
        zone.spin += dt * z.spin * (reduce ? 0 : 1);
        zone.group.rotation.y = zone.spin + state.mouse.x * 0.12;
        zone.group.position.y = 0;
        if (zone.mixer) zone.mixer.update(dt);
      }

      const proj = tmp.set(1.3, 2.6, baseZ + 1);
      proj.project(camera);
      compMat.uniforms.uLight.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
    }

    // particles follow the camera
    embers.position.set(camera.position.x, camera.position.y - 3.2, camera.position.z - 5);
    ash.position.set(camera.position.x, camera.position.y - 3.4, camera.position.z - 6);
    if (!reduce) animateParticles(dt, t);

    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);

    blit(brightMat, rtA);
    blurMat.uniforms.tDiffuse.value = rtA.texture;
    blurMat.uniforms.uDir.value.set(1 / rtA.width, 0);
    blit(blurMat, rtB);
    blurMat.uniforms.tDiffuse.value = rtB.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / rtA.height);
    blit(blurMat, rtA);

    compMat.uniforms.uTime.value = t;
    blit(compMat, null);
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!visible || !state.visible) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    renderFrame(dt, (now - t0) / 1000);
  }
  requestAnimationFrame(frame);

  return {
    zones: pods,
    /** the scroll system tells the stage which section owns the screen */
    update({ zone, p, visible: vis }) {
      state.zone = zone;
      state.p = p;
      state.visible = !!vis;
      if (zone) {
        const pod = pods.find((x) => x.zone.id === zone);
        if (!pod) return;
        if (vis && pod.state === "idle") loadModel(pod);
        if (!vis && pod.state === "ready") unloadModel(pod);
      }
    },
    setPointer(nx, ny) {
      state.mouse.x = nx;
      state.mouse.y = ny;
    },
    dispose(pod) {
      unloadModel(pod);
    }
  };
}
