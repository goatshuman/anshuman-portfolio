/* ============================================================
   scroll.js — Lenis smooth scroll + GSAP ScrollTrigger
   drives the stage, the horizontal project rail, the masked
   headlines and the parallax type. Everything degrades to plain
   scrolling when reduced motion is asked for.
   ============================================================ */

import { createStage } from "./stage.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobile = matchMedia("(pointer: coarse)").matches || innerWidth < 820;

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
const Lenis = window.Lenis;

if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

/* ---------------- smooth scroll ---------------- */
let lenis = null;
if (Lenis && gsap && !reduce) {
  lenis = new Lenis({
    duration: 1.15,
    smoothWheel: true,
    touchMultiplier: 1.3,
    anchors: true
  });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  document.documentElement.classList.add("lenis-on");
  // handy handle: lets anchor jumps and debugging drive the same instance
  window.__lenis = lenis;
}

const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------------- masked, letter-spaced reveals ---------------- */
function maskReveal(el) {
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) {
        walk(child);
        continue;
      }
      if (child.nodeType !== 3 || !child.textContent.trim()) continue;
      const frag = document.createDocumentFragment();
      child.textContent.split(/(\s+)/).forEach((part) => {
        if (/^\s+$/.test(part) || part === "") {
          frag.appendChild(document.createTextNode(part));
          return;
        }
        const outer = document.createElement("span");
        outer.className = "mw";
        const inner = document.createElement("span");
        inner.className = "mi";
        inner.textContent = part;
        outer.appendChild(inner);
        frag.appendChild(outer);
      });
      node.replaceChild(frag, child);
    }
  };
  walk(el);
  return el;
}

if (gsap && ScrollTrigger) {
  $$("[data-mask]").forEach((el) => {
    maskReveal(el);
    const words = el.querySelectorAll(".mi");
    if (!words.length) return;
    if (reduce) {
      gsap.set(words, { yPercent: 0, opacity: 1 });
      return;
    }
    gsap.from(words, {
      yPercent: 118,
      opacity: 0,
      duration: 1.05,
      ease: "expo.out",
      stagger: 0.045,
      scrollTrigger: { trigger: el, start: "top 82%", once: true }
    });
  });

  /* parallax on the type inside every scene */
  if (!reduce) {
    $$(".scene__inner, .scene__side").forEach((el) => {
      // the interlude keeps its title pinned clear of the nav
      if (el.matches("#interlude .scene__inner")) return;
      gsap.to(el, {
        yPercent: -12,
        ease: "none",
        scrollTrigger: { trigger: el.parentElement, start: "top bottom", end: "bottom top", scrub: 0.7 }
      });
    });
  }

  /* ---------------- horizontal project rail ---------------- */
  const rail = document.querySelector(".work__rail");
  const sticky = document.querySelector(".work__sticky");
  if (rail && sticky) {
    const distance = () => Math.max(0, rail.scrollWidth - innerWidth + 40);
    if (!reduce && !mobile) {
      gsap
        .timeline({
          scrollTrigger: {
            trigger: sticky,
            start: "top top",
            end: () => "+=" + Math.max(distance(), innerWidth * 0.9),
            pin: true,
            scrub: 0.55,
            anticipatePin: 1,
            invalidateOnRefresh: true
          }
        })
        .to(rail, { x: () => -distance(), ease: "none" }, 0);
    }
  }
}

/* ---------------- the stage ---------------- */
const stageCanvas = document.getElementById("stage");
let stage = null;
if (stageCanvas) {
  try {
    stage = createStage(stageCanvas, { mobile, reduce });
  } catch (err) {
    console.warn("stage disabled:", err);
  }
}

const scenes = $$("[data-scene]");

if (stage && scenes.length) {
  addEventListener(
    "pointermove",
    (e) => stage.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1),
    { passive: true }
  );

  let lastZone = null;
  const tick = () => {
    const vh = innerHeight;
    let best = null;
    let bestArea = 0;
    for (const el of scenes) {
      const r = el.getBoundingClientRect();
      const area = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (area > bestArea) {
        bestArea = area;
        best = { el, r };
      }
    }

    if (best && bestArea > vh * 0.05) {
      const { el, r } = best;
      // 0 as the section enters, 1 as it leaves
      const p = (vh - r.top) / (vh + r.height);
      document.documentElement.classList.add("stage-on");
      stage.update({ zone: el.dataset.scene, p, visible: true });
      lastZone = el.dataset.scene;
    } else {
      document.documentElement.classList.remove("stage-on");
      if (lastZone) stage.update({ zone: lastZone, p: 0, visible: false });
    }
  };

  if (gsap) gsap.ticker.add(tick);
  else {
    const loop = () => { tick(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  // also react to plain scroll events, so the stage still tracks when the
  // frame loop is throttled (background tab) or a jump lands instantly
  addEventListener("scroll", tick, { passive: true });
  addEventListener("resize", tick, { passive: true });
}

/* ---------------- refresh once fonts and images settle ---------------- */
if (ScrollTrigger) {
  addEventListener("load", () => ScrollTrigger.refresh());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
}
