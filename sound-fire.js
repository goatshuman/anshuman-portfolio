/* ============================================================
   sound-fire.js — the music button's small flame
   idle: CSS ember glow + border pulse + a spark (see styles.css)
   hover: shader fire on top/left/right
   music on: steady lower burn; hover makes it stronger
   ============================================================ */

import { createEdgeFire } from "./fire.js";

export function initSoundFire() {
  const btn = document.getElementById("sound");
  if (!btn) return;

  // reduced motion gets the static orange border glow from CSS
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.createElement("canvas");
  canvas.className = "sound__fire";
  canvas.setAttribute("aria-hidden", "true");
  btn.prepend(canvas);

  const fire = createEdgeFire(canvas, { host: btn, sparks: 3 });
  if (!fire) return;

  const sync = () => {
    const on = document.body.classList.contains("sound-on");
    fire.setBase(on ? 0.42 : 0);
    fire.setHover(btn.matches(":hover"));
  };

  btn.addEventListener("pointerenter", (e) => {
    fire.igniteAt(e.clientX, e.clientY);
    sync();
  });
  btn.addEventListener("pointerleave", sync);
  btn.addEventListener("click", () => setTimeout(sync, 0));

  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"]
  });

  sync();
}
