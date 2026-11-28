/* ============================================================
   Anshuman — portfolio
   hero statue · ember particles · project card fire
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createBonfire } from "./bonfire.js";
import { createRelic } from "./relic.js";
import { initAudio } from "./audio.js";
import { initCardFire } from "./cards.js";
import { initSoundFire } from "./sound-fire.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTouch = matchMedia("(pointer: coarse)").matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

const pointer = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, seen: false };

addEventListener(
  "pointermove",
  (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.nx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ny = (e.clientY / innerHeight) * 2 - 1;
    if (!pointer.seen) pointer.seen = true;
  },
  { passive: true }
);

/* ---------------- film grain ----------------
   a real 1 px random-noise tile; no repeating gradient or moving scanlines */
(function filmGrain() {
  const el = $(".grain");
  if (!el) return;
  const size = 160;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = (Math.random() * 255) | 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  el.style.backgroundImage = `url(${c.toDataURL()})`;
  el.style.backgroundSize = `${size}px ${size}px`;
})();

/* ---------------- boot ---------------- */
(function boot() {
  const ready = () => document.documentElement.classList.add("ready");
  if (document.readyState === "complete") setTimeout(ready, 600);
  else addEventListener("load", () => setTimeout(ready, 600));
  setTimeout(ready, 3200);
  addEventListener("keydown", ready, { once: true });
  addEventListener("pointerdown", ready, { once: true });
})();

/* ---------------- cursor ----------------
   the ember dot melts into an outline around the hovered box; the geometry
   is interpolated every frame so the change curves instead of snapping */
try {
  const dot = $("#cursor");
  const frame = $("#cursorFrame");
  if (dot && frame && !isTouch) {
    const hot = "a,button,input,textarea,select,.project,#relic";
    const PAD = 6;
    const K_IN = 0.2;
    const K_OUT = 0.26;

    let target = null;
    let radius = 8;

    const wake = () => document.body.classList.add("cur-on");
    if (pointer.seen) wake();
    addEventListener("pointermove", wake, { once: true, passive: true });

    const setTarget = (el) => {
      target = el;
      if (el) radius = (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) + PAD;
    };

    addEventListener("pointerover", (e) => {
      const t = e.target;
      const el = t && t.closest ? t.closest(hot) : null;
      if (el && el !== target) setTarget(el);
    });

    addEventListener("pointerout", (e) => {
      const t = e.target;
      if (!target || !t || !t.closest || t.closest(hot) !== target) return;
      const to = e.relatedTarget;
      if (to && to.closest && to.closest(hot) === target) return;
      setTarget(null);
    });

    // currently drawn state: x, y, width, height, corner radius, opacity
    const cur = { x: pointer.x - 5, y: pointer.y - 5, w: 10, h: 10, r: 5, o: 0 };

    (function follow() {
      dot.style.transform = `translate3d(${pointer.x}px,${pointer.y}px,0)`;

      let tx, ty, tw, th, tr, to, k;
      if (target) {
        const r = target.getBoundingClientRect();
        tx = r.left - PAD;
        ty = r.top - PAD;
        tw = r.width + PAD * 2;
        th = r.height + PAD * 2;
        tr = radius;
        to = 1;
        k = K_IN;
      } else {
        tx = pointer.x - 5;
        ty = pointer.y - 5;
        tw = 10;
        th = 10;
        tr = 5;
        to = 0;
        k = K_OUT;
      }

      cur.x += (tx - cur.x) * k;
      cur.y += (ty - cur.y) * k;
      cur.w += (tw - cur.w) * k;
      cur.h += (th - cur.h) * k;
      cur.r += (tr - cur.r) * k;
      cur.o += (to - cur.o) * k;

      frame.style.width = `${cur.w.toFixed(1)}px`;
      frame.style.height = `${cur.h.toFixed(1)}px`;
      frame.style.left = `${cur.x.toFixed(1)}px`;
      frame.style.top = `${cur.y.toFixed(1)}px`;
      frame.style.borderRadius = `${cur.r.toFixed(1)}px`;
      frame.style.opacity = cur.o.toFixed(3);
      dot.style.opacity = (1 - cur.o).toFixed(3);

      requestAnimationFrame(follow);
    })();
  }
} catch (e) {
  console.warn("cursor", e);
}

/* ---------------- scroll chrome ---------------- */
try {
  const bar = $("#bar");
  const vig = $("#vig");
  let queued = false;
  const paint = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
    if (bar) bar.style.transform = `scaleX(${p.toFixed(4)})`;
    if (vig) vig.style.opacity = (0.42 + p * 0.32).toFixed(3);
  };
  addEventListener("scroll", () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(paint);
    }
  }, { passive: true });
  addEventListener("resize", paint);
  paint();
} catch (e) {
  console.warn("scroll", e);
}

/* ---------------- reveals ---------------- */
try {
  const els = $$(".reveal");
  if ("IntersectionObserver" in window && !reduce) {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            io.unobserve(en.target);
          }
        }),
      { threshold: 0.14, rootMargin: "0px 0px -6% 0px" }
    );
    els.forEach((el) => io.observe(el));
  } else {
    els.forEach((el) => el.classList.add("in"));
  }
} catch (e) {
  console.warn("reveals", e);
}

/* ---------------- flash ---------------- */
const flashEl = $("#flash");
function flash() {
  if (!flashEl || reduce) return;
  flashEl.classList.remove("on");
  void flashEl.offsetWidth;
  flashEl.classList.add("on");
}

/* ---------------- ember particles ---------------- */
function emberSprite() {
  const s = document.createElement("canvas");
  s.width = s.height = 48;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(24, 24, 0, 24, 24, 24);
  g.addColorStop(0, "rgba(255,236,205,1)");
  g.addColorStop(0.3, "rgba(255,158,84,0.82)");
  g.addColorStop(0.66, "rgba(226,80,24,0.28)");
  g.addColorStop(1, "rgba(180,40,10,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 48, 48);
  return s;
}

const SPRITE = emberSprite();

function emberField(canvas, opts = {}) {
  if (!canvas) return { burst() {}, touch() {} };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { burst() {}, touch() {} };

  const cfg = Object.assign(
    { count: 60, speed: 0.5, size: 1, origin: "bottom", opacity: 1, perimeter: false, fade: 1 },
    opts
  );

  let W = 1, H = 1, dpr = 1, raf = 0, visible = true;
  const parts = [];

  function spawn(p, initial) {
    if (cfg.perimeter) {
      const edge = Math.random();
      if (edge < 0.55) {
        p.x = Math.random() * W;
        p.y = H - Math.random() * 8;
      } else if (edge < 0.76) {
        p.x = Math.random() * 10;
        p.y = H - Math.random() * H * 0.6;
      } else if (edge < 0.97) {
        p.x = W - Math.random() * 10;
        p.y = H - Math.random() * H * 0.6;
      } else {
        p.x = Math.random() * W;
        p.y = Math.random() * 8;
      }
    } else if (cfg.origin === "bonfire") {
      p.x = W * 0.5 + (Math.random() - 0.5) * Math.min(W * 0.46, 560);
      p.y = initial ? Math.random() * H : H + 20;
    } else {
      p.x = Math.random() * W;
      p.y = initial ? Math.random() * H : H + 20;
    }

    p.r = (0.8 + Math.random() * 2.3) * cfg.size;
    p.vy = (0.2 + Math.random() * 0.75) * cfg.speed;
    p.vx = (Math.random() - 0.5) * 0.26;
    p.sway = Math.random() * Math.PI * 2;
    p.swaySpeed = 0.006 + Math.random() * 0.015;
    p.life = 1;
    p.fade = (0.0024 + Math.random() * 0.0045) * cfg.fade;
    p.max = 0.2 + Math.random() * 0.48;
    return p;
  }

  for (let i = 0; i < cfg.count; i++) parts.push(spawn({}, true));

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.round(r.width);
    H = Math.round(r.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduce) frame();
  }

  function frame() {
    raf = 0;
    if (!visible) return;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.sway += p.swaySpeed;
      p.x += p.vx + Math.sin(p.sway) * 0.38;
      p.y -= p.vy;
      p.life -= p.fade;
      if (p.life <= 0 || p.y < -24) {
        spawn(p, false);
        continue;
      }
      const a = clamp(p.life, 0, 1) * p.max * cfg.opacity;
      const r = p.r * (0.55 + p.life * 0.8);
      ctx.globalAlpha = a;
      ctx.drawImage(SPRITE, p.x - r * 3, p.y - r * 3, r * 6, r * 6);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (!reduce) raf = requestAnimationFrame(frame);
  }

  function burst(n = 40) {
    for (let i = 0; i < n; i++) {
      const p = spawn({}, false);
      p.vy *= 1.7 + Math.random();
      p.r *= 1.2;
      parts.push(p);
    }
    if (parts.length > cfg.count * 3) parts.splice(0, parts.length - cfg.count * 3);
    touch();
  }

  function touch() {
    if (!raf && visible && !reduce) raf = requestAnimationFrame(frame);
  }

  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    touch();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        touch();
      },
      { threshold: 0 }
    ).observe(canvas);
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);

  resize();
  touch();
  return { burst, touch };
}

const ambientEmbers = emberField($("#embers"), {
  count: isTouch ? 32 : 60,
  speed: 0.42,
  size: 0.82,
  opacity: 0.68
});

const bonfireEmbers = emberField($("#fire"), {
  count: isTouch ? 44 : 90,
  speed: 0.8,
  size: 1.1,
  origin: "bonfire"
});

/* project-card fire (tiny idle embers + hover shader) lives in cards.js */

/* ---------------- fire interaction ---------------- */
let pyre = null;
try {
  const btn = $("#kindle");
  const countEl = $("#kindleCount");
  const toastEl = $("#toast");
  let sparks = 0;
  const lines = [
    "A spark catches.",
    "Warmer now.",
    "The fire holds.",
    "That's enough — it burns on its own."
  ];

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("on"), 3400);
  }

  if (btn) {
    btn.addEventListener("click", () => {
      sparks++;
      flash();
      bonfireEmbers.burst(46);
      ambientEmbers.burst(16);
      if (pyre) pyre.boost();
      if (countEl) countEl.textContent = "sparks · " + sparks;
      showToast(lines[Math.min(sparks - 1, lines.length - 1)]);
      if (sparks >= 4) {
        sparks = 0;
        if (countEl) countEl.textContent = "sparks · 0";
      }
    });
  }
} catch (e) {
  console.warn("fire", e);
}

/* ---------------- clock ---------------- */
try {
  const el = $("#clock");
  if (el) {
    const tick = () => {
      const d = new Date();
      const p = (v) => (v < 10 ? "0" + v : String(v));
      el.textContent = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} local`;
    };
    tick();
    setInterval(tick, 1000);
  }
} catch (e) {}

/* ============================================================
   three.js helpers
   ============================================================ */
function fitModel(object, targetSize, axis = "y") {
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  box.getSize(size);
  const s = targetSize / Math.max(0.0001, size[axis]);
  object.scale.setScalar(s);
  box.setFromObject(object);
  object.position.x -= (box.min.x + box.max.x) / 2;
  object.position.z -= (box.min.z + box.max.z) / 2;
  if (axis === "y") object.position.y -= box.min.y;
  else object.position.y -= (box.min.y + box.max.y) / 2;
  return box;
}

function fitCamera(camera, size, margin = 1.35) {
  const vFov = (camera.fov * Math.PI) / 180;
  const halfTan = Math.tan(vFov / 2);
  const distV = (size.y * margin) / (2 * halfTan);
  const hFov = 2 * Math.atan(halfTan * Math.max(0.2, camera.aspect));
  const distH = (size.x * margin) / (2 * Math.tan(hFov / 2));
  return Math.max(distV, distH, 2);
}

function glowTexture() {
  const s = document.createElement("canvas");
  s.width = s.height = 128;
  const c = s.getContext("2d");
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,190,120,0.9)");
  g.addColorStop(0.4, "rgba(232,98,42,0.35)");
  g.addColorStop(1, "rgba(232,98,42,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(s);
}

/* ============================================================
   HERO — gothic statue in fog
   ============================================================ */
function heroScene() {
  const cv = $("#scene");
  if (!cv) return;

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
    console.warn("hero: no webgl", e);
    return;
  }

  // Transparent clear: the canvas sits ON TOP of the headline, so only the
  // statue's own pixels may occlude it. An opaque clear would hide the title.
  renderer.setClearColor(0x000000, 0);

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;

  const scene = new THREE.Scene();
  scene.background = null;
  scene.fog = new THREE.FogExp2(0x07070a, 0.075);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 1.45, 5.3);

  const key = new THREE.PointLight(0xff6a26, 26, 18, 2);
  key.position.set(1.9, 2.3, 2.1);
  const rim = new THREE.PointLight(0x4460a0, 16, 16, 2);
  rim.position.set(-2.6, 1.9, -1.9);
  const under = new THREE.PointLight(0xff8a3a, 6, 6, 2);
  under.position.set(0, 0.25, 0.8);
  scene.add(key, rim, under, new THREE.HemisphereLight(0x1a2233, 0x050507, 0.5));

  // Firelight pool at the statue's feet — unchanged from the original scene.
  const glow = glowTexture();
  const patch = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({
      map: glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.55,
      color: 0xff8a3a
    })
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.015;
  scene.add(patch);

  // The floating dust motes stay out of this canvas on purpose: it now renders
  // above the headline, and they would sparkle over the letters. The page-wide
  // #embers field covers that job behind the text.

  /* ------------------------------------------------------------
     Screen-space fade pass.
     The old .hero__scrim used to sit ON TOP of this canvas, so pulling the
     canvas above the headline took the statue's dark fade away with it. This
     reproduces that fade *inside* the canvas, but multiplicatively: it scales
     the statue's RGB and leaves alpha exactly as the geometry wrote it.
     Result: the statue keeps its moody dissolve into the dark, while the
     silhouette that cuts the headline stays hard and alpha-perfect.
     ------------------------------------------------------------ */
  const FADE_VERT = `
    varying vec2 vUv;
    void main(){
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  const FADE_FRAG = `
    precision highp float;
    varying vec2 vUv;
    void main(){
      // vUv: (0,0) bottom-left → (1,1) top-right
      float top    = smoothstep(0.88, 1.00, vUv.y) * 0.90;
      float bottom = smoothstep(0.38, 0.00, vUv.y);
      float lin    = max(top, bottom);

      vec2 d = (vUv - vec2(0.5, 0.48)) / vec2(0.6, 0.55);
      float r = length(d);
      float radial = r < 0.55 ? (r / 0.55) * 0.40
                              : 0.40 + ((r - 0.55) / 0.45) * 0.54;

      float a = 1.0 - (1.0 - lin) * (1.0 - clamp(radial, 0.0, 0.94));
      gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(a, 0.0, 0.95));
    }
  `;

  const fadeScene = new THREE.Scene();
  const fadeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  fadeScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: FADE_VERT,
        fragmentShader: FADE_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.ZeroFactor,          // rgb  = 0 * src + dst * (1 - srcA)
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendEquationAlpha: THREE.AddEquation,
        blendSrcAlpha: THREE.ZeroFactor,     // alpha = dst alpha, unchanged
        blendDstAlpha: THREE.OneFactor
      })
    )
  );

  let statue = null;
  const modelSize = new THREE.Vector3(1.6, 2.75, 1.6);
  let heroZ = 5.3;

  new GLTFLoader().load(
    "./assets/models/statue/gothic_statue_1k.gltf",
    (gltf) => {
      statue = gltf.scene;
      fitModel(statue, 2.75, "y").getSize(modelSize);
      statue.traverse((o) => {
        if (o.isMesh && o.material) o.material.envMapIntensity = 0.8;
      });
      scene.add(statue);
      document.body.classList.add("statue-ready");
      resize();
      // paint once as soon as the model lands, so reduced-motion users (and any
      // paused/offscreen frame) still get the statue instead of an empty canvas
      paint();
    },
    undefined,
    (err) => console.error("statue failed to load", err)
  );

  // No drag any more: the statue auto-rotates and leans after the pointer.
  let spinY = 0;

  function paint() {
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.render(fadeScene, fadeCamera);
    renderer.autoClear = true;
  }

  let visible = true;
  let raf = 0;
  const t0 = performance.now();

  function resize() {
    const r = cv.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height);
    camera.updateProjectionMatrix();
    heroZ = fitCamera(camera, modelSize, 1.3);
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;
    const t = (now - t0) / 1000;
    const rect = cv.getBoundingClientRect();
    const p = clamp(-rect.top / Math.max(1, rect.height), 0, 1);

    if (!reduce) spinY += 0.0011;

    if (statue) {
      // auto-rotation, plus a small tilt that follows the cursor (no dragging)
      const tiltY = clamp(pointer.nx * 0.16, -0.22, 0.22);
      const tiltX = clamp(pointer.ny * 0.06, -0.09, 0.09);
      statue.rotation.y = spinY + p * 0.3 + Math.sin(t * 0.12) * 0.03 + tiltY;
      statue.rotation.x = tiltX;
    }

    camera.position.x = lerp(camera.position.x, pointer.nx * 0.42, 0.04);
    camera.position.y = lerp(camera.position.y, 1.45 - pointer.ny * 0.16 + p * 0.35, 0.04);
    camera.position.z = heroZ - p * 0.7;
    // aimed a little higher than the model's centre so the crown clears the top
    // edge instead of being cut by it
    camera.lookAt(0, 1.16 + p * 0.15, 0);

    key.intensity = 24 + Math.sin(t * 9.3) * 1.7 + Math.sin(t * 23.7) * 0.9 + (reduce ? 0 : Math.random() * 1.4);
    under.intensity = 5 + Math.sin(t * 6.1) * 1.4;
    patch.material.opacity = 0.45 + Math.sin(t * 3.4) * 0.06;

    paint();
    if (!reduce) raf = requestAnimationFrame(frame);
  }

  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    if (visible && !reduce && !raf) raf = requestAnimationFrame(frame);
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        if (visible && !reduce && !raf) raf = requestAnimationFrame(frame);
      },
      { threshold: 0 }
    ).observe(cv);
  }
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());

  resize();
  frame(performance.now());
  if (!reduce) raf = requestAnimationFrame(frame);
}

/* ============================================================
   TITLE SPLIT
   The front copy of the name is clipped from the LEFT edge of the "U"
   to the right edge: ANSH sits behind the statue, UMAN in front.
   Measured from the real span, never guessed, and re-measured whenever
   the layout or the fonts change.
   ============================================================ */
function initTitleSplit() {
  const stack = $(".title-stack");
  if (!stack) return;

  const front = $(".title--front", stack);
  const u = front && $('[data-letter="u"]', front);
  if (!front || !u) return;

  let last = -1;

  function apply() {
    const ur = u.getBoundingClientRect();
    const tr = front.getBoundingClientRect();
    if (!tr.width || !ur.width) return;
    // cut in the gap just before the U: 2px of slack so no sliver of the H
    // shows in the front copy and no sliver of the U is clipped
    const split = Math.max(0, Math.round(ur.left - tr.left) - 2);
    if (split === last) return;
    last = split;
    stack.style.setProperty("--split", split + "px");
  }

  apply();
  addEventListener("resize", apply);
  addEventListener("orientationchange", apply);
  // belt and braces: catches viewport emulation and any reflow that does not
  // fire a window resize
  if ("ResizeObserver" in window) new ResizeObserver(apply).observe(stack);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply).catch(() => {});
  // re-measure once the entrance animation has settled (subpixel reflow)
  setTimeout(apply, 3200);
}

/* ---------------- launch ---------------- */
try { heroScene(); } catch (e) { console.error("hero scene", e); }
try { initTitleSplit(); } catch (e) { console.error("title split", e); }
try { pyre = createBonfire(); } catch (e) { console.error("bonfire", e); }
try { createRelic(); } catch (e) { console.error("relic", e); }
try { initAudio(); } catch (e) { console.error("audio", e); }
try { initCardFire(); } catch (e) { console.error("card fire", e); }
try { initSoundFire(); } catch (e) { console.error("sound fire", e); }
