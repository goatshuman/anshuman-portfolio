/* ============================================================
   hero.js — layered hero depth
   Layers: background + glow (0) · headline (1) · statue (2) · copy (3)
   Everything is transform/opacity only, driven by one rAF loop.
   ============================================================ */

/* Tuning: every number the hero uses lives here. */
export const HERO = {
  /* parallax travel in px, opposite the cursor. Deliberately small: the head
     only ever takes ~35% of H/U, so a few px of drift cannot break 40%. */
  statue: 2.5,
  statueCoarse: 1,
  headline: 0.8,
  headlineCoarse: 0.3,
  glow: 24,
  copy: 0,
  /* easing: fraction of the remaining distance per frame (0–1) */
  lerp: 0.08,
  /* idle float on the statue */
  floatAmp: 4,
  floatCoarse: 2,
  floatMs: 8000,
  /* glow pulse (6% opacity swing) */
  flickerAmp: 0.06,
  flickerMs: 4000,
  /* touch fallback: px of travel per px scrolled */
  scrollStatue: 0.14,
  scrollHeadline: -0.06,
  scrollGlow: 0.2
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function initHeroDepth() {
  const hero = document.querySelector("#hero");
  if (!hero) return;

  const img = hero.querySelector(".hero__statue");
  const title = hero.querySelector(".title");
  const glow = hero.querySelector(".hero__glow");
  /* the letters are already span-split; expose one accessible label */
  if (title) {
    title.setAttribute("aria-label", title.textContent.replace(/\s+/g, "").trim());
    title.querySelectorAll("span").forEach((s) => s.setAttribute("aria-hidden", "true"));
  }

  /* The statue is centred by the layout (50vw). The headline is shifted so its
     measured H/U gap lands on that same axis. */
  let baseTitleX = 0;
  function alignStatue() {
    if (!title) return;
    const spans = title.querySelectorAll("span");
    if (spans.length < 5) return;
    const h = spans[3];
    const u = spans[4];
    if (!h.offsetWidth || !u.offsetWidth) return;
    const localGap = (h.offsetLeft + h.offsetWidth + u.offsetLeft) / 2;
    const applied = parseFloat(title.style.left) || 0;
    const tr = title.getBoundingClientRect();
    /* the body's content box, not innerWidth: it excludes the classic scrollbar */
    const vw = (document.body && document.body.clientWidth) || innerWidth;
    baseTitleX = vw / 2 - (tr.left - applied + localGap);
    title.style.left = baseTitleX.toFixed(2) + "px";
    if (img) {
      const sr = img.getBoundingClientRect();
      console.debug(
        "[hero] statue centre x=" + (sr.left + sr.width / 2).toFixed(1) +
        " viewport centre x=" + (vw / 2).toFixed(1)
      );
    }
  }
  alignStatue();
  addEventListener("resize", alignStatue);
  addEventListener("orientationchange", alignStatue);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(alignStatue).catch(() => {});
  setTimeout(alignStatue, 600);
  if ("ResizeObserver" in window && title) new ResizeObserver(alignStatue).observe(title);

  /* reduced motion: static layering, no parallax / float / flicker */
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const fine = matchMedia("(pointer: fine)").matches;
  /* compact layouts get the tiny amplitudes regardless of pointer type: there
     the head already takes most of the room the 40% rule allows */
  const compact = matchMedia("(max-width: 900px)").matches;
  const wide = fine && !compact;
  const ampS = wide ? HERO.statue : HERO.statueCoarse;
  const ampH = wide ? HERO.headline : HERO.headlineCoarse;
  const floatAmp = wide ? HERO.floatAmp : HERO.floatCoarse;
  const target = { x: 0, y: 0 };
  const cur = { sx: 0, sy: 0, hx: 0, hy: 0, gx: 0, gy: 0 };
  let gyroLive = false;
  let visible = true;

  /* --- input --- */
  if (fine) {
    addEventListener(
      "pointermove",
      (e) => {
        const nx = (e.clientX / Math.max(1, innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, innerHeight)) * 2 - 1;
        target.x = -clamp(nx, -1, 1) * ampS;
        target.y = -clamp(ny, -1, 1) * ampS;
      },
      { passive: true }
    );
  } else {
    const onOrient = (e) => {
      if (e.gamma == null && e.beta == null) return;
      gyroLive = true;
      const gx = clamp((e.gamma || 0) / 28, -1, 1);
      const gy = clamp(((e.beta || 0) - 45) / 28, -1, 1);
      target.x = -gx * ampS;
      target.y = -gy * ampS;
    };
    const DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === "function") {
      // iOS needs a gesture before it will hand over orientation
      addEventListener(
        "pointerdown",
        () => {
          DOE.requestPermission()
            .then((r) => {
              if (r === "granted") addEventListener("deviceorientation", onOrient, { passive: true });
            })
            .catch(() => {});
        },
        { once: true }
      );
    } else if (DOE) {
      addEventListener("deviceorientation", onOrient, { passive: true });
    }
  }

  /* --- one loop, transform + opacity only ---
     Nothing moves until the CSS entrance sequence has finished (MOTION_AT).
     The amplitudes then ease in over MOTION_RAMP so the hand-off never jumps. */
  const MOTION_AT = 4000;
  const MOTION_RAMP = 700;
  let raf = 0;
  let running = false;
  let motionAt = 0;
  let seqDone = false;

  function frame(now) {
    raf = 0;
    if (!motionAt) motionAt = now;
    const t = now - motionAt;
    if (t < MOTION_AT) {
      if (running) raf = requestAnimationFrame(frame);
      return;
    }
    if (!seqDone) {
      seqDone = true;
      document.body.classList.add("is-seq-done");
    }
    const ramp = clamp((t - MOTION_AT) / MOTION_RAMP, 0, 1);
    const ease = ramp * ramp * (3 - 2 * ramp);

    const scrollLinked = !fine && !gyroLive;
    const sc = scrollLinked ? Math.min(scrollY || 0, innerHeight * 1.4) : 0;

    const baseX = scrollLinked ? 0 : target.x;
    const baseY = scrollLinked ? 0 : target.y;

    const lerp = HERO.lerp;
    cur.sx += (baseX - cur.sx) * lerp;
    cur.sy += (baseY - cur.sy) * lerp;
    cur.hx += (baseX * (ampH / ampS) - cur.hx) * lerp;
    cur.hy += (baseY * (ampH / ampS) - cur.hy) * lerp;
    cur.gx += (baseX * (HERO.glow / ampS) - cur.gx) * lerp;
    cur.gy += (baseY * (HERO.glow / ampS) - cur.gy) * lerp;

    const float = Math.sin((now / HERO.floatMs) * TAU) * floatAmp;
    const flick = 1 - HERO.flickerAmp * (0.5 + 0.5 * Math.sin((now / HERO.flickerMs) * TAU));

    /* the 3D canvas owns the statue's motion; keep one transform if an image
       fallback is in play */
    if (img) {
      img.style.transform =
        "translate3d(" + (cur.sx * ease).toFixed(2) + "px, " +
        ((cur.sy + float + sc * HERO.scrollStatue) * ease).toFixed(2) + "px, 0)";
    }

    if (title) {
      title.style.transform =
        "translate3d(" + (cur.hx * ease).toFixed(2) + "px, " +
        ((cur.hy + sc * HERO.scrollHeadline) * ease).toFixed(2) + "px, 0)";
    }

    if (glow) {
      glow.style.transform =
        "translate3d(" + (cur.gx * ease).toFixed(2) + "px, " +
        ((cur.gy + sc * HERO.scrollGlow) * ease).toFixed(2) + "px, 0)";
      glow.style.opacity = (1 - (1 - flick) * ease).toFixed(3);
    }

    if (running) raf = requestAnimationFrame(frame);
  }

  function start() {
    // the hero must sit still while the page is opening; motion starts at is-ready
    if (!document.body.classList.contains("is-ready")) return;
    if (!motionAt) motionAt = performance.now();
    if (raf || !visible || document.hidden) return;
    running = true;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      },
      { threshold: 0 }
    ).observe(hero);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  if (document.body.classList.contains("is-ready")) start();
  else {
    const mo = new MutationObserver(() => {
      if (!document.body.classList.contains("is-ready")) return;
      mo.disconnect();
      start();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
}
