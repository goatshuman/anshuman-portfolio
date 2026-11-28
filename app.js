/* ============================================================
   Anshuman — portfolio
   hero statue · ember particles · project card fire
   ============================================================ */

import { initHeroDepth } from "./hero.js";
import { initHero3D } from "./hero3d.js";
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

/* ---------------- loader progress & embers ----------------
   Cosmetic only: the collapse → line → open flow below is untouched. */
(function bootProgress() {
  const L = $("#loader");
  if (!L) return;
  const pctEl = $("#bootPct");
  const dust = L.querySelector(".boot__dust");

  if (dust && !reduce) {
    const count = isTouch ? 10 : 14;   /* phones: 10 embers is plenty */
    for (let i = 0; i < count; i++) {
      const s = document.createElement("i");
      s.style.left = (Math.random() * 100).toFixed(2) + "%";
      s.style.width = s.style.height = (1 + Math.random() * 2).toFixed(2) + "px";
      s.style.setProperty("--dx", (Math.random() * 40 - 20).toFixed(1) + "px");
      s.style.setProperty("--o", (0.35 + Math.random() * 0.45).toFixed(2));
      s.style.animationDuration = (6 + Math.random() * 6).toFixed(2) + "s";
      s.style.animationDelay = (-Math.random() * 12).toFixed(2) + "s";
      dust.appendChild(s);
    }
  }

  const imgs = Array.from(document.images);
  const scripts = Array.from(document.querySelectorAll("script[src]"));
  /* the 3D hero (when present) publishes its bytes and first frame here */
  const model = window.__heroModel || (window.__heroModel = {});
  /* the 3D hero always counts as a task, so the loader waits for its first frame */
  const total = Math.max(1, imgs.length + scripts.length + 2); // + fonts + model
  setTimeout(() => { if (!model.started) model.failed = true; }, 15000);
  let fontDone = !(document.fonts && document.fonts.ready);
  if (!fontDone) document.fonts.ready.then(() => { fontDone = true; }).catch(() => { fontDone = true; });
  let loadDone = document.readyState === "complete";
  if (!loadDone) addEventListener("load", () => { loadDone = true; }, { once: true });

  const started = performance.now();
  const MIN = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--loader-min")) || 800;
  let shown = 0;
  let snapped = false;

  /* real work only: loaded images, scripts and fonts; never past 90% until
     the window load event and the loader minimum are both done */
  const modelRendered = () => !model || model.failed || (model.done && model.firstFrame);

  const target = () => {
    const seen = performance.getEntriesByType("resource").map((e) => e.name);
    let done = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
    done += scripts.filter((s) => seen.indexOf(s.src) !== -1).length;
    if (fontDone) done += 1;
    done += model.failed || model.done ? 1 : (model.total > 0 ? Math.min(1, (model.loaded || 0) / model.total) : 0);
    /* 99% until the page, the model's first frame and the minimum are all done */
    const ready = loadDone && performance.now() - started >= MIN && modelRendered();
    return Math.min(done / total, ready ? 1 : 0.99);
  };

  const paint = () => {
    L.style.setProperty("--p", shown.toFixed(4));
    if (pctEl) pctEl.textContent = Math.round(shown * 100) + "%";
  };

  /* the reveal waits on this: 250ms at exactly 100%, then Phase 1 */
  let gateResolve;
  window.__bootGate = new Promise((r) => (gateResolve = r));

  const tick = () => {
    if (!L.isConnected) return;
    if (!snapped) {
      const t = target();
      if (t > shown) shown = Math.max(shown, shown + (t - shown) * 0.1);
      paint();
      if (shown > 0.995) {
        shown = 1;
        paint();
        snapped = true;
        setTimeout(() => gateResolve(), 250);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();

/* ---------------- loader → page reveal ----------------
   ported from the reference: the panel collapses to a 2px line, then the page
   opens out of that line in both axes. Timings/easing come from :root. */
(function reveal() {
  const L = $("#loader");
  const S = $("#site");
  const N = $("#line");
  const body = document.body;

  if (!L || !S) {
    body.classList.remove("is-loading");
    body.classList.add("is-ready");
    return;
  }

  const MIN = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--loader-min")) || 800;
  const loaded = document.readyState === "complete"
    ? Promise.resolve()
    : new Promise((r) => addEventListener("load", r, { once: true }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const done = (el, prop, fallback) => new Promise((resolve) => {
    const f = setTimeout(resolve, fallback);
    el.addEventListener("transitionend", function h(e) {
      if (e.target === el && e.propertyName === prop) {
        clearTimeout(f);
        el.removeEventListener("transitionend", h);
        resolve();
      }
    });
  });

  const finish = () => {
    L.dataset.done = "1";
    L.remove();
    if (N) N.remove();
    S.style.clipPath = "none";      // never leave the page clipped
    S.style.transition = "none";
    body.classList.remove("is-loading");
    body.classList.add("is-ready"); // hero motion starts only now
    /* fail-safe hand-off: nav/label/copy must never be left at opacity 0 if
       the hero's rAF loop stalls or reduced motion skips it */
    setTimeout(() => {
      if (!document.body.classList.contains("is-seq-done")) document.body.classList.add("is-seq-done");
    }, 4200);
    if (window.__lenis) window.__lenis.start();
  };

  (async () => {
    await Promise.all([loaded, wait(MIN)]);
    if (window.__bootGate) await window.__bootGate;

    if (reduce) {
      S.style.visibility = "visible";
      S.style.clipPath = "none";
      L.classList.add("is-fading");
      await wait(200);
      return finish();
    }

    // phase 1 — the panel closes from all four sides onto the centred line
    const p1 = done(L, "clip-path", 1200);
    L.classList.add("is-collapsing");
    if (N) N.classList.add("is-on");
    await p1;

    // phase 2 — the page opens out of that line, visible inside the window
    const p2 = done(S, "clip-path", 1400);
    L.style.visibility = "hidden";
    if (N) N.classList.add("is-off");
    S.classList.add("is-opening");
    await p2;

    finish();
  })();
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

/* ---------------- launch ---------------- */
try { initHeroDepth(); } catch (e) { console.error("hero", e); }
try { initHero3D(); } catch (e) { console.error("hero3d", e); }
try { pyre = createBonfire(); } catch (e) { console.error("bonfire", e); }
try { createRelic(); } catch (e) { console.error("relic", e); }
try { initAudio(); } catch (e) { console.error("audio", e); }
try { initCardFire(); } catch (e) { console.error("card fire", e); }
try { initSoundFire(); } catch (e) { console.error("sound fire", e); }
