// Small "wow" layer shared by all four sites:
// 1) a soft light that follows the cursor across cards, 2) buttons that lean toward the cursor,
// 3) section headings whose letters fly in from depth when they scroll into view.
(() => {
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const css = document.createElement("style");
  css.textContent = `
    .fx-spot::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;
      background: radial-gradient(420px circle at var(--fx-x, 50%) var(--fx-y, 50%), rgb(255 255 255 / .09), transparent 45%);
      opacity: 0; transition: opacity .35s; }
    .fx-spot:hover::after { opacity: 1; }
    .btn { transition-property: transform, translate, background-color, border-color, box-shadow, filter, color; }
    .fx-h { perspective: 900px; }
    .fx-w { display: inline-block; white-space: nowrap; }
    .fx-l { display: inline-block; opacity: 0; transform: translate3d(0, .35em, -260px) rotateX(-75deg); transform-origin: 50% 100%;
      transition: opacity .7s cubic-bezier(.16, 1, .3, 1), transform 1s cubic-bezier(.16, 1, .3, 1); transition-delay: calc(var(--i) * 28ms); }
    .fx-h.fx-on .fx-l { opacity: 1; transform: none; }`;
  document.head.append(css);

  // 1. cursor light on cards
  if (fine) {
    const cards = ".card, .kpi, .pane, .glass, .cell, .pizza, .steps li, .drop, .story, .lunch-band, .offer, .proj, .sheet";
    document.addEventListener("pointermove", e => {
      const el = e.target.closest ? e.target.closest(cards) : null;
      if (!el) return;
      if (!el.classList.contains("fx-spot") && getComputedStyle(el, "::after").content === "none") {
        if (getComputedStyle(el).position === "static") el.style.position = "relative"; // never override sticky/absolute cards
        el.classList.add("fx-spot");
      }
      const r = el.getBoundingClientRect();
      el.style.setProperty("--fx-x", `${e.clientX - r.left}px`);
      el.style.setProperty("--fx-y", `${e.clientY - r.top}px`);
    }, { passive: true });
  }

  // 2. magnetic buttons (uses `translate`, so hover transforms in the page CSS keep working)
  if (fine) {
    let held = null;
    document.addEventListener("pointermove", e => {
      const btn = e.target.closest ? e.target.closest(".btn") : null;
      if (held && held !== btn) { held.style.translate = ""; held = null; }
      if (!btn) return;
      held = btn;
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      btn.style.translate = `${(dx * 10).toFixed(1)}px ${(dy * 8).toFixed(1)}px`;
    }, { passive: true });
  }

  // 3. kinetic headings: split into letters (screen readers get the whole text via aria-label)
  const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add("fx-on"); }), { threshold: 0.4 });
  const split = h => {
    if ([...h.children].some(c => !c.classList.contains("fx-w"))) return; // headings with markup inside (links, accents) stay as they are
    const text = h.textContent.trim();
    if (!text || h.dataset.fxText === text) return;
    h.dataset.fxText = text;
    h.setAttribute("aria-label", text);
    let i = 0;
    h.innerHTML = text.split(/(\s+)/).map(w => /^\s+$/.test(w) ? " " :
      `<span class="fx-w" aria-hidden="true">${[...w].map(ch => `<span class="fx-l" style="--i:${i++}">${ch.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</span>`).join("")}</span>`).join("");
    h.classList.add("fx-h");
    const r = h.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) requestAnimationFrame(() => requestAnimationFrame(() => h.classList.add("fx-on"))); // already on screen: play now
    else h.classList.remove("fx-on");
  };
  const heads = [...document.querySelectorAll("main h2")];
  heads.forEach(h => { split(h); seen.observe(h); });
  // a language switch rewrites the text: split again (and play again)
  const mo = new MutationObserver(list => {
    for (const m of list) {
      const h = m.target.closest ? m.target.closest("h2") : m.target.parentElement?.closest("h2");
      // our own split also triggers this; act only when the text really changed
      if (h && heads.includes(h) && h.dataset.fxText !== h.textContent.trim()) { h.classList.remove("fx-on"); split(h); }
    }
  });
  heads.forEach(h => mo.observe(h, { childList: true, characterData: true, subtree: true }));
})();
