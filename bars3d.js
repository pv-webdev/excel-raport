// Hero 3D chart: revenue of the sample file by month (x) and sales channel (z), grown out of a spreadsheet grid.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const host = document.querySelector("[data-bars3d]");
if (host && window.Core) start(host);

function data() {
  const res = Core.clean(Core.parseCSV(Core.makeSample()).rows);
  const ok = res.kept.filter(r => r.kind === "ok");
  const months = [...new Set(ok.map(r => r.month))].sort();
  const totals = new Map();
  for (const r of ok) totals.set(r.channel, (totals.get(r.channel) || 0) + r.total);
  const channels = [...totals.keys()].sort((a, b) => totals.get(b) - totals.get(a));
  const grid = months.map(m => channels.map(c => ok.filter(r => r.month === m && r.channel === c).reduce((s, r) => s + r.total, 0)));
  return { months, channels, grid };
}

function start(host) {
  const canvas = document.createElement("canvas");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    host.remove(); // no WebGL: the hero is text only
    return;
  }
  host.prepend(canvas);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the lime and teal saturated (ACES washed them out)

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(10, 8.5, 12.5);
  camera.lookAt(0, 1.2, 0);
  const key = new THREE.DirectionalLight(0xf2ffe0, 1.6);
  key.position.set(4, 9, 6);
  scene.add(key, new THREE.AmbientLight(0x2ec4b6, 0.35));

  const { months, channels, grid } = data();
  const COLORS = [0xc8f53a, 0x2ec4b6, 0xe6f4f1];
  const STEP_X = 1.25, STEP_Z = 1.25, BAR = 0.82, MAX_H = 4.4;
  const max = Math.max(...grid.flat(), 1);
  const world = new THREE.Group();
  scene.add(world);

  // the "sheet": a slab with cell lines
  const W = months.length * STEP_X + 0.9, D = channels.length * STEP_Z + 0.9;
  const slab = new THREE.Mesh(new RoundedBoxGeometry(W, 0.22, D, 4, 0.08),
    new THREE.MeshPhysicalMaterial({ color: 0x0a3034, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 }));
  slab.position.y = -0.11;
  const pts = [];
  for (let i = 0; i <= months.length; i++) { const x = (i - months.length / 2) * STEP_X; pts.push(x, 0.005, -D / 2 + 0.45, x, 0.005, D / 2 - 0.45); }
  for (let j = 0; j <= channels.length; j++) { const z = (j - channels.length / 2) * STEP_Z; pts.push(-W / 2 + 0.45, 0.005, z, W / 2 - 0.45, 0.005, z); }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  world.add(slab, new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x2b7a80, transparent: true, opacity: 0.7 })));

  const barGeo = new RoundedBoxGeometry(BAR, 1, BAR, 3, 0.07);
  barGeo.translate(0, 0.5, 0); // grow from the floor
  const mats = COLORS.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, metalness: 0.05, clearcoat: 1, emissive: c, emissiveIntensity: 0.12 }));
  const bars = [];
  grid.forEach((row, m) => row.forEach((v, c) => {
    const bar = new THREE.Mesh(barGeo, mats[c % mats.length]);
    bar.position.set((m - (months.length - 1) / 2) * STEP_X, 0, (c - (channels.length - 1) / 2) * STEP_Z);
    bar.userData = { h: Math.max(0.04, (v / max) * MAX_H), delay: m * 0.09 + c * 0.05 };
    bar.scale.y = reduce ? bar.userData.h : 0.001;
    world.add(bar);
    bars.push(bar);
  }));

  // month labels in front of each column, in the page language
  let labels = [];
  const makeLabels = () => {
    labels.forEach(l => { world.remove(l); l.material.map.dispose(); l.material.dispose(); });
    const locale = { pl: "pl-PL", en: "en-GB", uk: "uk-UA", ru: "ru-RU" }[document.documentElement.lang] || "pl-PL";
    labels = months.map((key, m) => {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 96;
      const g = c.getContext("2d");
      g.font = "600 54px Geist, system-ui, sans-serif";
      g.fillStyle = "#8fb6b0"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(new Intl.DateTimeFormat(locale, { month: "short" }).format(new Date(key + "-15T12:00:00")), 128, 48);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      s.scale.set(1.1, 0.41, 1);
      s.position.set((m - (months.length - 1) / 2) * STEP_X, 0.25, D / 2 + 0.25);
      world.add(s);
      return s;
    });
    document.querySelector("[data-legend3d]").innerHTML = channels.map((ch, i) =>
      `<span><i style="background:#${COLORS[i % COLORS.length].toString(16).padStart(6, "0")}"></i>${ch}</span>`).join("");
  };
  document.fonts.ready.then(makeLabels);
  new MutationObserver(makeLabels).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host);
  resize();

  const pointer = new THREE.Vector2();
  if (!reduce) addEventListener("pointermove", e => pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });

  let grownAt = null;
  const frame = now => {
    const t = now / 1000;
    if (grownAt === null) grownAt = t;
    for (const b of bars) {
      const k = Math.min(1, Math.max(0, (t - grownAt - b.userData.delay) / 1.1));
      b.scale.y = Math.max(0.001, b.userData.h * (1 - (1 - k) ** 3));
    }
    world.rotation.y += (-0.15 + Math.sin(t * 0.25) * 0.16 + pointer.x * 0.4 - world.rotation.y) * 0.05;
    world.rotation.x += (pointer.y * 0.08 - world.rotation.x) * 0.05;
    renderer.render(scene, camera);
  };
  if (reduce) {
    world.rotation.y = -0.15;
    document.fonts.ready.then(() => renderer.render(scene, camera));
    new MutationObserver(() => requestAnimationFrame(() => renderer.render(scene, camera))).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    return;
  }
  new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? frame : null)).observe(host);
}
