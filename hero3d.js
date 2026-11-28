/* ============================================================
   HERO 3D — the real gothic statue
   One transparent canvas at z 2: above the headline, below the copy.
   Model, materials and lights are the earlier scene, with the turntable
   and cursor lean restored.
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/* buffer embedded as a data URI: browser download managers hijack .bin fetches
   (HTTP 204/aborted), which is exactly how the flat fallback kept appearing */
const MODEL = "./assets/models/statue/gothic_statue_1k_opt.gltf";
const HEIGHT = 2.75;          /* world height the model is normalised to */
const FOV = 33;
const BOTTOM = 24;            /* px of clearance under the base */
const SWAY = 0.34;            /* radians either side of centre (never a full turn) */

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

export function initHero3D() {
  const cv = document.getElementById("scene");
  const hero = document.getElementById("hero");
  if (!cv || !hero) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const model = window.__heroModel || (window.__heroModel = {});
  model.started = true;
  model.total = model.total || 0;
  model.loaded = model.loaded || 0;
  model.done = false;
  model.firstFrame = false;
  model.failed = false;

  const fallback = () => {
    const wrap = hero.querySelector(".hero__statue-wrap");
    if (!wrap) return;
    cv.style.display = "none";
    const img = document.createElement("img");
    img.className = "hero__statue-fallback";
    img.src = "./assets/hero-statue.webp";
    img.alt = "";
    img.decoding = "async";
    wrap.appendChild(img);
    model.done = true;
    model.failed = true;
    model.firstFrame = true;
  };

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch (e) {
    console.warn("hero: WebGL unavailable, showing the static render", e);
    fallback();
    return;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  /* phones pay for every fragment: cap DPR at 1.5 there, 2 on desktop */
  const touch = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
  const startRatio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 2);
  let pixelRatio = startRatio;
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  scene.background = null;
  scene.fog = new THREE.FogExp2(0x07070a, 0.045);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);

  /* the earlier lights: warm key from the lower front, cool dim rim behind,
     a little fire under the feet, low ambient */
  const key = new THREE.PointLight(0xff6a26, 26, 18, 2);
  key.position.set(1.9, 2.3, 2.1);
  const rim = new THREE.PointLight(0x4460a0, 16, 16, 2);
  rim.position.set(-2.6, 1.9, -1.9);
  const under = new THREE.PointLight(0xff8a3a, 6, 6, 2);
  under.position.set(0, 0.25, 0.8);
  scene.add(key, rim, under, new THREE.HemisphereLight(0x1a2233, 0x050507, 0.5));

  const patch = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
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

  const pivot = new THREE.Group();
  scene.add(pivot);
  const turn = new THREE.Group();
  turn.position.y = HEIGHT / 2;
  pivot.add(turn);

  let ready = false;
  let disposed = false;
  let visible = true;
  let raf = 0;
  let landingAt = 0;
  let sway = 0;                  /* phase of the left-right turn */
  let rotY = 0;
  let rotX = 0;
  /* no pointer input: the statue is autonomous, it only turns on its own */
  let modelRadius = 0.62;   /* conservative bbox radius around the Y axis */
  let modelHalfX = 0.5;
  let crownLocalY = HEIGHT / 2;  /* in turn space, where the model is centred */
  let crownR = 0;                /* crown's distance from the spin axis */
  let crownRestZ = 0;            /* crown vertex z at the rest pose (no spin) */

  const measureCanvas = document.createElement("canvas");
  function titleMetrics(el) {
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize) || 100;
    const lh = parseFloat(cs.lineHeight) || fs * 0.94;
    const ctx = measureCanvas.getContext("2d");
    if (!ctx) return { cap: fs * 0.72, baseline: fs * 0.8 };
    ctx.font = cs.fontStyle + " " + cs.fontWeight + " " + fs + "px " + cs.fontFamily;
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText("H");
    const cap = m.actualBoundingBoxAscent || fs * 0.72;
    /* the real baseline: a zero-size inline-block sits exactly on it */
    const marker = document.createElement("span");
    marker.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline;pointer-events:none";
    const top = el.getBoundingClientRect().top;
    el.appendChild(marker);
    const baseline = marker.getBoundingClientRect().top - top;
    marker.remove();
    return { cap, baseline: Number.isFinite(baseline) && baseline > 0 ? baseline : lh * 0.85 };
  }

  const cssPct = (name, fallback) => {
    const v = parseFloat(getComputedStyle(hero).getPropertyValue(name));
    return Number.isFinite(v) ? v / 100 : fallback;
  };

  /* One layout pass: fit the statue inside the hero's usable height, put the
     name on the projected crown (only --head-overlap of the cap height may be
     hidden), then honour the label's hard floor under the nav by shrinking the
     statue in small steps. Everything is written back as CSS custom properties. */
  function layout() {
    const hr = hero.getBoundingClientRect();
    const h = Math.max(320, Math.round(hr.height));   /* hero is 100svh */
    const w = Math.max(320, Math.round(hr.width));
    const nav = document.querySelector(".nav");
    const navB = nav ? Math.min(h * 0.3, Math.max(0, nav.getBoundingClientRect().bottom)) : 0;
    const title = hero.querySelector(".title");
    const titleH = title ? Math.max(24, title.getBoundingClientRect().height) : h * 0.11;
    const label = hero.querySelector(".eyebrow");
    const labelSpace = label
      ? Math.max(0, label.offsetHeight + (parseFloat(getComputedStyle(label).marginBottom) || 0))
      : 31;
    const overlap = Math.min(0.8, Math.max(0, cssPct("--head-overlap", 0.15)));

    /* real glyph metrics: cap height and the baseline's offset inside the
       title's line box (the box bottom includes half-leading, the baseline
       does not) */
    const metrics = title ? titleMetrics(title) : null;
    const cap = metrics ? metrics.cap : titleH * 0.72;
    const baselineInBox = metrics ? metrics.baseline : titleH * 0.85;

    const base = h - BOTTOM;                         /* 32px above the bottom */
    const F = h / 2 / Math.tan((FOV * Math.PI) / 360);
    const zNear = modelRadius;   /* the plinth's nearest edge: lowest on screen */
    const crownTop = crownLocalY + HEIGHT / 2;
    const crownZ = crownRestZ;

    /* largest statue that still fits H = 100svh - nav - 32 and keeps the label
       at least 32px under the nav with the baseline placed on the crown */
    const usable = Math.max(140, base - navB);
    const floor = navB + 20;   /* label may sit low, but never onto the nav */
    /* start at the largest statue H allows, then walk the span back until the
       label's hard floor holds (the crown/projection is exact, not estimated) */
    const fitAt = (span) => {
      const camZ = ((base - h / 2) * zNear + crownTop * F) / span;
      const camY = ((base - h / 2) * (camZ - zNear)) / F;
      /* the model's rest pose, not the live spin: no jitter in the name */
      const crownY = h / 2 + ((camY - crownTop) * F) / Math.max(1, camZ - crownZ);
      const baselineY = crownY + overlap * cap;   /* crown sits inside the glyphs */
      const titleTop = baselineY - baselineInBox;
      return { span, camZ, camY, crownY, titleTop, labelTop: titleTop - labelSpace };
    };
    /* largest span whose label still clears nav + 32: monotonic, so bisect */
    let lo = 160;
    let hi = usable;
    let fit = fitAt(lo);
    for (let i = 0; i < 8; i += 1) {
      const mid = (lo + hi) / 2;
      const f = fitAt(mid);
      if (f.labelTop >= floor) { lo = mid; fit = f; } else hi = mid;
    }
    if (fit.labelTop < floor) {
      const d = floor - fit.labelTop;
      fit.titleTop += d;
      fit.labelTop += d;
    }
    const crownY = fit.crownY;
    const titleTop = fit.titleTop;
    const labelTop = fit.labelTop;
    const baselineY = titleTop + baselineInBox;

    console.log(
      "[hero] crownTopY=" + crownY.toFixed(1) +
      " headlineBaselineY=" + baselineY.toFixed(1) +
      " overlapPx=" + (baselineY - crownY).toFixed(1) +
      " capHeightPx=" + cap.toFixed(1) +
      " labelTop=" + labelTop.toFixed(1) +
      " navBottom=" + navB.toFixed(1) +
      " span=" + fit.span.toFixed(1)
    );
    window.__heroLayout = { crownTopY: crownY, baselineY, overlapPx: baselineY - crownY, cap, labelTop, navB, span: fit.span };

    camera.aspect = w / h;
    camera.position.set(0, fit.camY, fit.camZ);
    camera.lookAt(0, fit.camY, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    hero.style.setProperty("--title-top", fit.titleTop.toFixed(1) + "px");
    hero.style.setProperty("--label-space", labelSpace.toFixed(1) + "px");
    hero.style.setProperty("--statue-h", fit.span.toFixed(1) + "px");
    hero.style.setProperty("--crown-y", fit.crownY.toFixed(1) + "px");

    /* keep the copy clear of the statue's silhouette, and never clip it */
    const copy = hero.querySelector(".hero__copy");
    const pad = copy ? parseFloat(getComputedStyle(copy).paddingLeft) || 0 : 0;
    const half = (modelHalfX * F) / Math.max(0.5, fit.camZ - zNear);
    const want = Math.max(260, w * 0.26);
    const avail = w / 2 - half - 32 - pad;
    const narrow = w > 900 && avail < 260;
    hero.style.setProperty("--statue-half", half.toFixed(1) + "px");
    hero.style.setProperty("--tag-max", Math.max(220, Math.min(want, narrow ? w * 0.5 : avail)).toFixed(1) + "px");
    hero.style.setProperty("--copy-top", (fit.titleTop + titleH + 40).toFixed(1) + "px");
    hero.classList.toggle("is-narrow-copy", narrow);
  }

  const loader = new GLTFLoader();
  loader.load(
    MODEL,
    (gltf) => {
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const k = HEIGHT / Math.max(0.0001, size.y);
      root.scale.setScalar(k);
      box.setFromObject(root);
      const c = new THREE.Vector3();
      box.getCenter(c);
      root.position.x -= c.x;
      root.position.z -= c.z;
      root.position.y -= c.y;
      root.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.envMapIntensity = 0.8;
          if (o.material.map) o.material.map.anisotropy = 4;
        }
      });
      turn.add(root);

      /* real footprint of the normalised model, for the fit and the copy gap */
      box.setFromObject(root);
      modelHalfX = Math.max(-box.min.x, box.max.x);
      modelRadius = Math.hypot(modelHalfX, Math.max(-box.min.z, box.max.z));

      /* the actual topmost vertex: the crown is not on the spin axis, so its
         projected height depends on the turn */
      turn.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(turn.matrixWorld).invert();
      const world = new THREE.Matrix4();
      const v = new THREE.Vector3();
      let best = -Infinity;
      let bx = 0;
      let bz = 0;
      root.traverse((o) => {
        const pos = o.isMesh && o.geometry && o.geometry.attributes.position;
        if (!pos) return;
        world.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(world);
          if (v.y > best) { best = v.y; bx = v.x; bz = v.z; }
        }
      });
      if (Number.isFinite(best)) {
        crownLocalY = best;
        crownR = Math.hypot(bx, bz);
        crownRestZ = bz;
      }

      model.done = true;
      model.loaded = model.total || model.loaded;
      ready = true;
      layout();
      /* compile every program while the loader is still up, so the first
         animated frame doesn't stall the entrance */
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      model.firstFrame = true;
      if (!reduce) start();
    },
    (xhr) => {
      if (xhr && xhr.total) {
        model.total = xhr.total;
        model.loaded = xhr.loaded;
      }
    },
    (err) => {
      console.error("hero: statue failed to load", err);
      fallback();
    }
  );

  function start() {
    if (!raf && visible && !document.hidden && !reduce && !disposed) {
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  let last = 0;
  let perfTime = 0;
  let perfFrames = 0;
  function frame(now) {
    raf = 0;
    if (disposed || !visible) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;

    /* adaptive safety net: only ever steps the ratio down, in 0.25 steps */
    perfTime += dt;
    perfFrames += 1;
    if (perfTime >= 2) {
      if (perfFrames / perfTime < 50 && pixelRatio > 1) {
        pixelRatio = Math.max(1, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
      }
      perfTime = 0;
      perfFrames = 0;
    }

    const isReady = document.body.classList.contains("is-ready");
    if (isReady && !landingAt) landingAt = now;
    const u = landingAt ? Math.min(1, (now - landingAt) / 1200) : 0;
    const e = 1 - Math.pow(1 - u, 3);
    pivot.scale.setScalar(0.94 + 0.06 * e);
    pivot.position.y = -0.08 * (1 - e);

    if (u >= 1) {
      /* a slow left-right turn, never a full revolution */
      sway += dt;
      rotY += (Math.sin(sway * 0.42) * SWAY - rotY) * 0.06;
      rotX += (0 - rotX) * 0.06;
      turn.rotation.y = rotY;
      turn.rotation.x = rotX;
    }

    renderer.render(scene, camera);
    start();
  }

  let ro = null;
  let io = null;
  if ("ResizeObserver" in window) {
    ro = new ResizeObserver(layout);
    ro.observe(hero);
  }
  addEventListener("resize", layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layout(); }).catch(() => {});
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        if (visible) start();
        else stop();
      },
      { threshold: 0 }
    );
    io.observe(hero);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());

  const dispose = () => {
    disposed = true;
    stop();
    if (ro) ro.disconnect();
    if (io) io.disconnect();
    scene.traverse((o) => {
      if (o.isMesh) {
        o.geometry && o.geometry.dispose();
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
    renderer.dispose();
    cv.width = cv.height = 1;
  };
  addEventListener("pagehide", dispose, { once: true });

    layout();
  if (!reduce) start();
}
