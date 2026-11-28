/* ============================================================
   cards.js — tiny idle embers on the project cards.
   The hover fire was removed: the cards stay quiet.
   ============================================================ */

import { createTinyEmbers } from "./fire.js";

export function initCardFire() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  document.querySelectorAll(".project .project__fire").forEach((canvas) => {
    createTinyEmbers(canvas, { count: 10 });
  });
}
