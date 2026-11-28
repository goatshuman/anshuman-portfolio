/* ============================================================
   cards.js — project cards: tiny idle embers + edge fire on hover
   Only one card burns at a time. Touch gets a short pulse.
   ============================================================ */

import { createEdgeFire, createTinyEmbers } from "./fire.js";

const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = () => matchMedia("(pointer: coarse)").matches;

export function initCardFire() {
  const cards = Array.from(document.querySelectorAll(".project"));
  if (!cards.length) return;

  if (reduce()) {
    cards.forEach((c) => c.classList.add("reduce-fire"));
    return;
  }

  const burns = [];
  const solo = (api) => {
    burns.forEach((o) => {
      if (o !== api) {
        o.fire.setHover(false);
        o.card.classList.remove("is-burning");
      }
    });
  };

  cards.forEach((card) => {
    // hover fire surface: card + 60 px on top/left/right, transparent inside
    const flame = document.createElement("canvas");
    flame.className = "project__flame";
    flame.setAttribute("aria-hidden", "true");
    card.insertBefore(flame, card.firstChild);

    const emberCanvas = card.querySelector(".project__fire");
    const embers = emberCanvas ? createTinyEmbers(emberCanvas, { count: 10 }) : null;
    const fire = createEdgeFire(flame, { host: card, sparks: 6 });
    if (!fire) {
      card.classList.add("reduce-fire");
      return;
    }

    const api = { card, fire, embers };
    burns.push(api);

    card.addEventListener("pointerenter", (e) => {
      solo(api);
      fire.igniteAt(e.clientX, e.clientY);
      fire.setHover(true);
      card.classList.add("is-burning");
    });

    card.addEventListener("pointerleave", () => {
      fire.setHover(false);
      card.classList.remove("is-burning");
    });

    // touch: no hover, so pulse the fire briefly on tap
    card.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      solo(api);
      fire.igniteAt(e.clientX, e.clientY);
      fire.setHover(true);
      card.classList.add("is-burning");
      clearTimeout(card._fireT);
      card._fireT = setTimeout(() => {
        fire.setHover(false);
        card.classList.remove("is-burning");
      }, 1400);
    });
  });

  // touch: a card that scrolls into view gets a short burn
  if (coarse() && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const api = burns.find((o) => o.card === en.target);
          if (!api || en.target.classList.contains("is-burning")) return;
          solo(api);
          api.fire.setHover(true);
          en.target.classList.add("is-burning");
          setTimeout(() => {
            if (!api.card.matches(":hover")) {
              api.fire.setHover(false);
              api.card.classList.remove("is-burning");
            }
          }, 1600);
          io.unobserve(en.target);
        });
      },
      { threshold: 0.55 }
    );
    cards.forEach((c) => io.observe(c));
  }
}
