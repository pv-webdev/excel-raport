// Gentle 3D tilt for elements with [data-tilt] under the mouse (off on touch screens and with reduced motion).
// data-tilt="8" sets the maximum angle in degrees.
(() => {
  if (!matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
  let current = null;
  const reset = el => { el.style.transform = ""; };
  document.addEventListener("pointermove", e => {
    const el = e.target.closest ? e.target.closest("[data-tilt]") : null;
    if (current && current !== el) reset(current);
    current = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    const max = Number(el.dataset.tilt) || 6;
    el.style.transform = `perspective(1000px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateZ(0)`;
  }, { passive: true });
  document.addEventListener("pointerleave", () => current && reset(current));
})();
