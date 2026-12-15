// Smooth scrolling (Lenis) + scroll-linked 3D for sections marked [data-depth]. Shared by all four sites.
// Exposes window.scroll3d = { y, progress, velocity } for the WebGL scenes.
(() => {
  const state = (window.scroll3d = { y: 0, progress: 0, velocity: 0 });

  // the modal cart scrolls on its own; other boxes are handled by allowNestedScroll below.
  // (Marking horizontal-only boxes like code blocks as "prevent" made the wheel skip Lenis there and the page jerked.)
  for (const el of document.querySelectorAll("dialog")) el.setAttribute("data-lenis-prevent", "");
  // boxes that only scroll sideways: overflow-x:auto silently makes overflow-y auto too, and Lenis then hands them
  // the vertical wheel, so the page stops over them. Pin their vertical overflow.
  const css = document.createElement("style");
  // main clips sideways: a section tilting in 3D would otherwise stick out on phones (clip, unlike hidden, keeps sticky cards working)
  css.textContent = "pre, .raw, .tabs, [style*='overflow-x'] { overflow-y: hidden; } main { overflow-x: clip; }";
  document.head.append(css);

  let lenis = null;
  if (window.Lenis) {
    // smooth even when the OS asks for reduced motion: it only ever follows the user's own scrolling.
    // allowNestedScroll: a box under the pointer gets the wheel only if it can still scroll that way (e.g. the Excel sheet).
    lenis = window.lenis = new Lenis({ autoRaf: true, lerp: 0.085, anchors: { offset: -84 }, respectReducedMotion: false, allowNestedScroll: true });
    document.documentElement.style.scrollBehavior = "auto"; // CSS smooth scrolling would fight Lenis
  }

  // sections rise out of the depth as they come in and lean back as they leave
  const depth = [...document.querySelectorAll("[data-depth]")];
  for (const el of depth) {
    el.style.transformOrigin = "50% 0%";
    el.style.willChange = "transform, opacity";
    // their own fade-in would double the effect: show inner reveal items at once
    el.querySelectorAll(".reveal, [data-reveal]").forEach(r => r.classList.add("in"));
  }

  let lastY = scrollY;
  const clamp = v => Math.min(1, Math.max(0, v));
  const tick = () => {
    const y = lenis ? lenis.animatedScroll : scrollY;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    state.velocity += (y - lastY - state.velocity) * 0.18;
    lastY = y;
    state.y = y;
    state.progress = clamp(y / max);

    const vh = innerHeight;
    for (const el of depth) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom < -vh * 0.5 || r.top > vh * 1.5) continue;
      const enter = clamp((vh - r.top) / (vh * 0.6));
      // leaving starts only when the section's bottom passes mid-screen, so tall sections stay flat while being read
      const leave = clamp((vh * 0.45 - r.bottom) / (vh * 0.45));
      const e = 1 - (1 - enter) ** 3;
      const rx = (1 - e) * 24 - leave * 9;
      const z = -(1 - e) * 260 - leave * 160;
      const ty = (1 - e) * 80;
      el.style.transform = `perspective(1400px) translate3d(0, ${ty.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg)`;
      el.style.opacity = ((0.2 + 0.8 * e) * (1 - leave * 0.55)).toFixed(3);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
