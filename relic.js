/* ============================================================
   RELIC — the grandfather clock in the about column
   one model · ember key light · drag to turn
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Drop your own model at assets/models/relic/custom.glb and swap this line to use it.
const MODEL = "./assets/models/relic/bust_embedded.gltf";
const TARGET_HEIGHT = 2.15;

function glowTexture() {
  const s = document.createElement("canvas");
  s.width = s.height = 128;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,180,110,0.85)");
  g.addColorStop(0.45, "rgba(232,98,42,0.28)");
  g.addColorStop(1, "rgba(232,98,42,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(s);
}

export function createRelic() {
  const cv = document.getElementById("relic");
  if (!cv) return null;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const debugGL = new URLSearchParams(location.search).has("debuggl");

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
    console.warn("relic: no webgl", e);
    return null;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  scene.fog = new THREE.FogExp2(0x07070a, 0.045);

  /* ---------- lights: ember key, cold rim, low fill ---------- */
  scene.add(new THREE.HemisphereLight(0x3c2b1f, 0x05050a, 0.72));

  const key = new THREE.PointLight(0xffb27a, 22, 26, 2);
  key.position.set(2.8, 3.4, 3.0);

  const rim = new THREE.PointLight(0x6f8ce0, 18, 24, 2);
  rim.position.set(-3.2, 2.8, -2.6);

  const fill = new THREE.PointLight(0xffe9d6, 13, 14, 2);
  fill.position.set(-0.8, 2.1, 4.0);

  scene.add(key, rim, fill);

  const group = new THREE.Group();
  scene.add(group);

  let loaded = false;
  let height = 2.5;
  let width = 1.1;
  let dist = 6;

  function frame() {
    const w = Math.max(1, cv.clientWidth);
    const h = Math.max(1, cv.clientHeight);
    renderer.setSize(w, h, false);

    camera.aspect = w / h;

    const vFov = (camera.fov * Math.PI) / 180;
    const halfTan = Math.tan(vFov / 2);
    const distV = (height * 1.22) / (2 * halfTan);
    const hFov = 2 * Math.atan(halfTan * Math.max(0.2, camera.aspect));
    const distH = (width * 1.3) / (2 * Math.tan(hFov / 2));

    dist = Math.max(distV, distH, 2.4);
    camera.updateProjectionMatrix();

    camera.position.set(0, height * 0.52, dist);
    camera.lookAt(0, height * 0.47, 0);
  }

  new GLTFLoader().load(
    MODEL,
    (gltf) => {
      const model = gltf.scene;

      const box = new THREE.Box3().setFromObject(model);
      const raw = new THREE.Vector3();
      box.getSize(raw);

      const k = TARGET_HEIGHT / Math.max(0.0001, raw.y);
      model.scale.setScalar(k);

      box.setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      height = size.y;
      width = Math.max(size.x, size.z);

      model.position.x -= (box.min.x + box.max.x) / 2;
      model.position.z -= (box.min.z + box.max.z) / 2;
      model.position.y -= box.min.y;

      model.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.envMapIntensity = 0.85;
          if (o.material.map) o.material.map.anisotropy = 4;
          o.castShadow = false;
        }
      });

      group.add(model);
      loaded = true;
      frame();
      render();
      cv.classList.add("is-ready");
    },
    undefined,
    (err) => console.error("relic: model failed", err)
  );

  /* ---------- drag to turn ---------- */
  let dragging = false;
  let lastX = 0;
  let spin = 0;
  let target = 0;
  let vel = 0;

  cv.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    vel = 0;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (err) {}
  });

  cv.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    target = Math.max(-1.15, Math.min(1.15, target + dx * 0.008));
    vel = dx * 0.0016;
    if (reduce) {
      spin = target;
      group.rotation.y = spin;
      render();
    }
  });

  const stop = () => {
    dragging = false;
  };
  cv.addEventListener("pointerup", stop);
  cv.addEventListener("pointercancel", stop);
  cv.addEventListener("pointerleave", stop);

  /* ---------- loop ---------- */
  let raf = 0;
  let visible = true;
  let t = 0;
  const clock = new THREE.Clock();

  function render() {
    renderer.render(scene, camera);
  }

  function tick() {
    raf = 0;
    if (!visible || document.hidden) return;

    const dt = Math.min(0.05, clock.getDelta());
    t += dt;

    if (!dragging) {
      target *= 0.985;
      target += vel;
      vel *= 0.9;
      target = Math.max(-1.15, Math.min(1.15, target));
    }

    spin += (target - spin) * Math.min(1, dt * 4.5);
    group.rotation.y = spin + Math.sin(t * 0.34) * 0.16;
    group.position.y = Math.sin(t * 0.8) * 0.012;

    const flick = 0.88 + Math.sin(t * 6.1) * 0.05 + Math.sin(t * 11.7) * 0.03;
    key.intensity = 22 * flick;
    fill.intensity = 13 * flick;

    render();
    if (!reduce) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (!loaded) return;
    if (reduce) {
      render();
      return;
    }
    if (!raf) {
      clock.getDelta();
      raf = requestAnimationFrame(tick);
    }
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting;
        if (visible) start();
      },
      { threshold: 0 }
    ).observe(cv);
  } else {
    start();
  }

  if ("ResizeObserver" in window) {
    new ResizeObserver(() => {
      frame();
      if (reduce || !raf) render();
    }).observe(cv);
  } else {
    addEventListener("resize", () => {
      frame();
      if (reduce || !raf) render();
    });
  }

  frame();

  return { frame, start };
}
