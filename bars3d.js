// Page-wide 3D. The revenue chart (month x channel) is pinned to its spot in the hero and tips over into a flat
// "sheet" as you scroll away; spreadsheet cells float through the rest of the page.
// It starts with the sample file and rebuilds itself from the visitor's own file ("csvxl:data" from app.js).
// Hovering a bar shows its month, channel and revenue.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";


const COLORS = [0xc8f53a, 0x2ec4b6, 0xe6f4f1, 0xff9f6e];
const LOCALE = () => ({ pl: "pl-PL", en: "en-GB", uk: "uk-UA", ru: "ru-RU" }[document.documentElement.lang] || "pl-PL");

// frees GPU memory of a group being thrown away; shared geometries and materials are skipped
function disposeTree(root, keep = []) {
  root.traverse(o => {
    if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); return; } // sprites share one internal geometry
    if (o.geometry && !keep.includes(o.geometry)) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) if (!keep.includes(m)) { m.map?.dispose(); m.dispose(); }
  });
}

// rows -> last 12 months x top 4 channels
function toGrid(rows) {
  const ok = rows.filter(r => r.kind === "ok");
  const months = [...new Set(ok.map(r => r.month))].sort().slice(-12);
  const totals = new Map();
  for (const r of ok) totals.set(r.channel, (totals.get(r.channel) || 0) + r.total);
  const channels = [...totals.keys()].sort((a, b) => totals.get(b) - totals.get(a)).slice(0, COLORS.length);
  const grid = months.map(m => channels.map(c => ok.filter(r => r.month === m && r.channel === c).reduce((s, r) => s + r.total, 0)));
  return { months, channels, grid };
}

function start(host) {
  const canvas = document.createElement("canvas");
  canvas.className = "scene3d";
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    host.remove(); // no WebGL: the hero is text only
    return;
  }
  document.body.prepend(canvas);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = matchMedia("(max-width: 640px)").matches;
  const perf3d = window.perf3d;
  renderer.setPixelRatio(perf3d.dpr());
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog(0x041a1c, 13, 32);
  const FOV = 30, CAM_Z = 15;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = CAM_Z;
  const key = new THREE.DirectionalLight(0xf2ffe0, 1.6);
  key.position.set(4, 9, 8);
  scene.add(key, new THREE.AmbientLight(0x2ec4b6, 0.35));
  const worldPerPx = () => (2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / innerHeight;

  const mats = COLORS.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, metalness: 0.05, clearcoat: 1, emissive: c, emissiveIntensity: 0.12 }));
  const STEP = 1.25, BAR = 0.82, MAX_H = 4.4;
  const barGeo = new RoundedBoxGeometry(BAR, 1, BAR, 3, 0.07);
  barGeo.translate(0, 0.5, 0);
  const chart = new THREE.Group();
  scene.add(chart);
  let inner = null, bars = [], chartW = 10, data = null, labels = [];

  // build (or rebuild) the chart from a grid
  function build(d) {
    data = d;
    if (inner) { chart.remove(inner); disposeTree(inner, [barGeo, ...mats]); } // old slab, grid and labels
    inner = new THREE.Group();
    chart.add(inner);
    const { months, channels, grid } = d;
    const W = Math.max(months.length, 3) * STEP + 0.9, D = Math.max(channels.length, 1) * STEP + 0.9;
    chartW = Math.max(W * 1.25, 10);
    const slab = new THREE.Mesh(new RoundedBoxGeometry(W, 0.22, D, 4, 0.08), new THREE.MeshPhysicalMaterial({ color: 0x0a3034, roughness: 0.35, clearcoat: 1 }));
    slab.position.y = -0.11;
    const pts = [];
    for (let i = 0; i <= months.length; i++) { const x = (i - months.length / 2) * STEP; pts.push(x, 0.005, -D / 2 + 0.45, x, 0.005, D / 2 - 0.45); }
    for (let j = 0; j <= channels.length; j++) { const z = (j - channels.length / 2) * STEP; pts.push(-W / 2 + 0.45, 0.005, z, W / 2 - 0.45, 0.005, z); }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    inner.add(slab, new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x2b7a80, transparent: true, opacity: 0.7 })));
    const max = Math.max(...grid.flat(), 1);
    bars = [];
    grid.forEach((row, m) => row.forEach((v, c) => {
      const bar = new THREE.Mesh(barGeo, mats[c]);
      bar.position.set((m - (months.length - 1) / 2) * STEP, 0, (c - (channels.length - 1) / 2) * STEP);
      bar.userData = { h: Math.max(0.04, (v / max) * MAX_H), delay: m * 0.07 + c * 0.05, month: months[m], channel: channels[c], value: v };
      bar.scale.y = 0.001;
      inner.add(bar);
      bars.push(bar);
    }));
    inner.position.y = -1.4;
    labels = [];
    makeLabels();
    grown = 0;
  }

  function makeLabels() {
    if (!data) return;
    labels.forEach(l => { inner.remove(l); l.material.map.dispose(); l.material.dispose(); });
    const { months, channels } = data;
    const D = Math.max(channels.length, 1) * STEP + 0.9;
    labels = months.map((key, m) => {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 96;
      const g = c.getContext("2d");
      g.font = "600 54px Geist, system-ui, sans-serif";
      g.fillStyle = "#8fb6b0"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(new Intl.DateTimeFormat(LOCALE(), { month: "short" }).format(new Date(key + "-15T12:00:00")), 128, 48);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      s.scale.set(1.1, 0.41, 1);
      s.position.set((m - (months.length - 1) / 2) * STEP, 0.25, D / 2 + 0.25);
      inner.add(s);
      return s;
    });
    document.querySelector("[data-legend3d]").innerHTML = channels.map((ch, i) =>
      `<span><i style="background:#${COLORS[i].toString(16).padStart(6, "0")}"></i>${String(ch).replace(/[&<>]/g, "")}</span>`).join("");
  }
  new MutationObserver(makeLabels).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  let grown = 0, outgoing = null; // outgoing: bars sinking before a rebuild
  document.fonts.ready.then(() => build(toGrid(Core.clean(Core.parseCSV(Core.makeSample()).rows).kept)));
  addEventListener("csvxl:data", e => {
    const next = toGrid(e.detail);
    if (!next.months.length) return;
    // old bars sink into the sheet, then the visitor's data grows out of it (after the rows fly in, if they are flying)
    if (show) pendingGrid = next; else outgoing = { bars, t: 0, next };
  });

  // spreadsheet cells floating down the page
  const cells = [];
  const cellGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
  const COUNT = narrow ? 14 : 34;
  for (let i = 0; i < COUNT; i++) {
    const m = new THREE.Mesh(cellGeo, mats[i % 3]);
    m.scale.setScalar(0.25 + Math.random() ** 2 * 0.7);
    m.userData = { u: (i + Math.random()) / COUNT, x: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 8), z: -14 + Math.random() * 10, phase: Math.random() * 6, spin: 0.2 + Math.random() * 0.5, tumble: 0 };
    scene.add(m);
    cells.push(m);
  }

  // tooltip for hovered bars
  const tip = document.createElement("div");
  tip.className = "tip3d";
  tip.hidden = true;
  document.body.append(tip);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(9, 9);
  let hovered = null;
  addEventListener("pointermove", e => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    tip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
  }, { passive: true });

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();
  const thin = () => cells.forEach((m, i) => { if (i >= perf3d.count(COUNT)) m.removeFromParent(); }); // light mode keeps a share
  thin();
  perf3d.onLite(() => { renderer.setPixelRatio(1); thin(); resize(); });

  const pointer = new THREE.Vector2();
  addEventListener("pointermove", e => pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
  const ray = new THREE.Vector3();
  const onPlane = (x, y) => {
    ray.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    return camera.position.clone().addScaledVector(ray, -camera.position.z / ray.z);
  };

  // the visitor's file in 3D: its first lines burst out of the drop zone, bad ones turn red, get fixed (or fall out),
  // then they fly into the chart, which rebuilds from them
  const rowGeo = new THREE.PlaneGeometry(1, 1);
  const STYLE = {
    ok: ["rgba(9,48,52,.92)", "#2ec4b6", "#d8f3ef"], bad: ["rgba(110,22,24,.92)", "#ff6b6b", "#ffd6d6"],
    fixed: ["rgba(36,58,10,.94)", "#c8f53a", "#efffc2"], drop: ["rgba(60,14,16,.9)", "#ff6b6b", "#c99"],
  };
  function rowTex(text, kind) {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 74;
    const g = c.getContext("2d"), [bg, strip, ink] = STYLE[kind];
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, 1024, 74, 14); g.fill();
    g.fillStyle = strip; g.fillRect(0, 0, 10, 74);
    g.font = "600 30px ui-monospace, Consolas, 'Courier New', monospace"; g.fillStyle = ink; g.textBaseline = "middle";
    const s = (kind === "fixed" ? "✓ " : "") + text;
    g.fillText(s.length > 56 ? s.slice(0, 55) + "…" : s, 28, 39);
    if (kind === "drop") { g.strokeStyle = strip; g.lineWidth = 3; g.beginPath(); g.moveTo(24, 39); g.lineTo(Math.min(1000, 28 + g.measureText(s).width), 39); g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  let show = null, pendingGrid = null;
  function endShow() {
    if (!show) return;
    for (const R of show.rows) { R.m.removeFromParent(); R.mat.map.dispose(); R.mat.dispose(); }
    show = null;
    if (pendingGrid && !outgoing) { outgoing = { bars, t: 0, next: pendingGrid }; pendingGrid = null; }
  }
  function startShow(list) {
    endShow(); // a new file while the last one is still flying: clear it first (its rows stayed on screen)
    const r = host.getBoundingClientRect(), dz = document.querySelector("[data-drop]")?.getBoundingClientRect();
    if (!list.length || r.bottom < 80 || r.top > innerHeight * 0.8) return; // not on screen: the chart just rebuilds
    const k = worldPerPx(), wPx = Math.min(r.width * 0.95, 600, innerWidth - 32), gap = 10;
    const from = dz ? onPlane(dz.left + dz.width / 2, dz.top + dz.height / 2) : onPlane(r.left + r.width / 2, r.bottom);
    show = { t: 0, rows: list.map((row, i) => {
      const mat = new THREE.MeshBasicMaterial({ map: rowTex(row.raw, row.kind === "ok" ? "ok" : "bad"), transparent: true, toneMapped: false, depthTest: false, fog: false });
      const m = new THREE.Mesh(rowGeo, mat);
      m.renderOrder = 10;
      m.scale.set(wPx * k, (wPx / 13.8) * k, 1);
      const to = onPlane(r.left + r.width / 2, r.top + r.height * 0.1 + i * (wPx / 13.8 + gap));
      m.position.copy(from);
      scene.add(m);
      return { m, mat, row, from: from.clone(), to, base: m.scale.clone(), delay: i * 0.06, spin: (Math.random() - 0.5) * 0.9, at: 0.75 + i * 0.11, i };
    }) };
  }
  addEventListener("csvxl:rows", e => startShow(e.detail));
  const ease3 = x => 1 - (1 - x) ** 3, clamp01 = x => Math.min(1, Math.max(0, x));
  function playShow(dt) {
    const T = (show.t += dt);
    if (T > 1.85 && pendingGrid && !outgoing) { outgoing = { bars, t: 0, next: pendingGrid }; pendingGrid = null; }
    for (const R of show.rows) {
      const a = ease3(clamp01((T - R.delay) / 0.55));
      R.m.position.lerpVectors(R.from, R.to, a);
      R.m.position.y += Math.sin(a * Math.PI) * 0.5; // a little arc out of the drop zone
      R.m.rotation.z = R.spin * (1 - a);
      if (T > R.at && !R.swapped) { // the fix: flips over and comes back clean, or is struck through and falls out
        R.swapped = true;
        if (R.row.kind !== "ok") { R.mat.map.dispose(); R.mat.map = rowTex(R.row.kind === "fix" ? R.row.fixed : R.row.raw, R.row.kind === "fix" ? "fixed" : "drop"); }
      }
      if (R.row.kind === "fix" && R.swapped) R.m.rotation.x = Math.PI * 2 * ease3(clamp01((T - R.at) / 0.45));
      if (R.row.kind === "drop" && R.swapped) {
        const f = clamp01((T - R.at - 0.15) / 0.7);
        R.m.position.y -= f * f * 3.5; R.m.rotation.z = f * 0.6 * (R.i % 2 ? 1 : -1); R.mat.opacity = 1 - f;
      }
      if (R.row.kind !== "drop") { // into the chart
        const c = ease3(clamp01((T - 1.85 - R.i * 0.05) / 0.5));
        if (c > 0) { R.m.position.lerp(chart.position, c); R.m.scale.copy(R.base).multiplyScalar(1 - c * 0.92); R.mat.opacity = 1 - c * 0.6; }
      }
    }
    if (T > 2.9) endShow();
  }

  const pace = reduce ? 0.6 : 1; // calmer, not frozen, with reduced motion
  let t = 0, last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(0.05, (now - last) / 1000) * pace;
    last = now;
    t += dt;
    const s = window.scroll3d || { y: scrollY, velocity: 0 };
    const k = worldPerPx();
    camera.position.x += (pointer.x * 0.8 - camera.position.x) * 0.05;
    camera.position.y = -s.y * k - pointer.y * 0.4;
    camera.lookAt(camera.position.x * 0.4, camera.position.y, 0);
    camera.updateMatrixWorld();

    // pinned to the hero box; tips over and flattens as the hero leaves
    const r = host.getBoundingClientRect();
    const hp = THREE.MathUtils.clamp(s.y / (innerHeight * 0.9), 0, 1);
    const c = onPlane(r.left + r.width / 2, r.top + r.height * 0.45), l = onPlane(r.left, r.top + r.height * 0.45);
    chart.position.copy(c).setZ(-hp * 3);
    chart.scale.setScalar(((c.x - l.x) * 2) / chartW);
    chart.rotation.x += (0.42 + hp * 0.75 + pointer.y * 0.08 - chart.rotation.x) * 0.06;
    chart.rotation.y += (-0.55 + Math.sin(t * 0.25) * 0.14 + pointer.x * 0.4 - hp * 0.5 - chart.rotation.y) * 0.05;

    if (outgoing) {
      outgoing.t += dt / pace; // the swap itself runs at full speed
      const f = Math.max(0, 1 - outgoing.t / 0.45);
      for (const b of outgoing.bars) b.scale.y = Math.max(0.001, b.userData.h * f);
      if (f === 0) { build(outgoing.next); outgoing = null; }
    } else if (bars.length) {
      grown += dt;
      for (const b of bars) {
        const g = Math.min(1, Math.max(0, (grown - b.userData.delay) / 1.1));
        b.scale.y = Math.max(0.001, b.userData.h * (1 - (1 - g) ** 3) * (1 - hp * 0.65));
      }
    }

    if (show) playShow(dt / pace); // the show runs at full speed

    // hover: grow the bar under the pointer a little and say what it is
    let hit = null;
    if (hp < 0.4 && bars.length && !outgoing) {
      raycaster.setFromCamera(ndc, camera);
      hit = raycaster.intersectObjects(bars, false)[0]?.object || null;
    }
    if (hit !== hovered) {
      if (hovered) hovered.scale.x = hovered.scale.z = 1;
      hovered = hit;
      if (hit) {
        hit.scale.x = hit.scale.z = 1.14;
        const { month, channel, value } = hit.userData;
        const m = new Intl.DateTimeFormat(LOCALE(), { month: "long", year: "numeric" }).format(new Date(month + "-15T12:00:00"));
        tip.innerHTML = `<b>${new Intl.NumberFormat(LOCALE(), { style: "currency", currency: "PLN", maximumFractionDigits: 0 }).format(value)}</b><span>${m}</span><span>${String(channel).replace(/[&<>]/g, "")}</span>`;
      }
      tip.hidden = !hit;
    }

    const total = document.documentElement.scrollHeight * k;
    for (const m of cells) {
      const d = m.userData;
      d.tumble += dt * (d.spin + Math.min(3, Math.abs(s.velocity) * 0.03));
      m.position.set(d.x + Math.cos(t * 0.4 + d.phase) * 0.3, 2 - d.u * total + Math.sin(t * 0.5 + d.phase) * 0.4, d.z);
      m.rotation.set(d.tumble, d.tumble * 0.7, d.phase);
    }
    renderer.render(scene, camera);
  });
}

// started last: everything above (COLORS, helpers) must exist first
const host = document.querySelector("[data-bars3d]");
if (host && window.Core) start(host);
