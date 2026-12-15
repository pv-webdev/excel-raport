// Page-wide 3D. The revenue chart of the sample file (month x channel) is pinned to its spot in the hero and
// tips over into a flat "sheet" as you scroll away; spreadsheet cells float through the rest of the page.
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog(0x041a1c, 13, 32);
  const FOV = 30, CAM_Z = 15;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = CAM_Z;
  const key = new THREE.DirectionalLight(0xf2ffe0, 1.6);
  key.position.set(4, 9, 8);
  scene.add(key, new THREE.AmbientLight(0x2ec4b6, 0.35));
  const worldPerPx = () => (2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / innerHeight;

  // the chart
  const { months, channels, grid } = data();
  const COLORS = [0xc8f53a, 0x2ec4b6, 0xe6f4f1];
  const STEP = 1.25, BAR = 0.82, MAX_H = 4.4;
  const max = Math.max(...grid.flat(), 1);
  const chart = new THREE.Group();
  const chartInner = new THREE.Group(); // centred, so it tips around its middle
  chart.add(chartInner);
  scene.add(chart);
  const W = months.length * STEP + 0.9, D = channels.length * STEP + 0.9, CHART_W = W * 1.25;
  const slab = new THREE.Mesh(new RoundedBoxGeometry(W, 0.22, D, 4, 0.08), new THREE.MeshPhysicalMaterial({ color: 0x0a3034, roughness: 0.35, clearcoat: 1 }));
  slab.position.y = -0.11;
  const pts = [];
  for (let i = 0; i <= months.length; i++) { const x = (i - months.length / 2) * STEP; pts.push(x, 0.005, -D / 2 + 0.45, x, 0.005, D / 2 - 0.45); }
  for (let j = 0; j <= channels.length; j++) { const z = (j - channels.length / 2) * STEP; pts.push(-W / 2 + 0.45, 0.005, z, W / 2 - 0.45, 0.005, z); }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  chartInner.add(slab, new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x2b7a80, transparent: true, opacity: 0.7 })));
  const barGeo = new RoundedBoxGeometry(BAR, 1, BAR, 3, 0.07);
  barGeo.translate(0, 0.5, 0);
  const mats = COLORS.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, metalness: 0.05, clearcoat: 1, emissive: c, emissiveIntensity: 0.12 }));
  const bars = [];
  grid.forEach((row, m) => row.forEach((v, c) => {
    const bar = new THREE.Mesh(barGeo, mats[c % mats.length]);
    bar.position.set((m - (months.length - 1) / 2) * STEP, 0, (c - (channels.length - 1) / 2) * STEP);
    bar.userData = { h: Math.max(0.04, (v / max) * MAX_H), delay: m * 0.09 + c * 0.05 };
    bar.scale.y = 0.001;
    chartInner.add(bar);
    bars.push(bar);
  }));
  chartInner.position.y = -1.4;

  // month labels in the page language
  let labels = [];
  const makeLabels = () => {
    labels.forEach(l => { chartInner.remove(l); l.material.map.dispose(); l.material.dispose(); });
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
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      s.scale.set(1.1, 0.41, 1);
      s.position.set((m - (months.length - 1) / 2) * STEP, 0.25, D / 2 + 0.25);
      chartInner.add(s);
      return s;
    });
    document.querySelector("[data-legend3d]").innerHTML = channels.map((ch, i) =>
      `<span><i style="background:#${COLORS[i % COLORS.length].toString(16).padStart(6, "0")}"></i>${ch}</span>`).join("");
  };
  document.fonts.ready.then(makeLabels);
  new MutationObserver(makeLabels).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  // spreadsheet cells floating down the page
  const cells = [];
  const cellGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
  const COUNT = narrow ? 14 : 34;
  for (let i = 0; i < COUNT; i++) {
    const m = new THREE.Mesh(cellGeo, mats[i % mats.length]);
    m.scale.setScalar(0.25 + Math.random() ** 2 * 0.7);
    m.userData = { u: (i + Math.random()) / COUNT, x: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 8), z: -14 + Math.random() * 10, phase: Math.random() * 6, spin: 0.2 + Math.random() * 0.5, tumble: 0 };
    scene.add(m);
    cells.push(m);
  }

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();

  const pointer = new THREE.Vector2();
  addEventListener("pointermove", e => pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
  const ray = new THREE.Vector3();
  const onPlane = (x, y) => {
    ray.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    return camera.position.clone().addScaledVector(ray, -camera.position.z / ray.z);
  };

  const pace = reduce ? 0.6 : 1; // calmer, not frozen, with reduced motion
  let t = 0, last = performance.now(), grown = 0;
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

    // chart pinned to the hero box; grows in, then tips over and flattens as the hero leaves
    const r = host.getBoundingClientRect();
    const hp = THREE.MathUtils.clamp(s.y / (innerHeight * 0.9), 0, 1);
    const c = onPlane(r.left + r.width / 2, r.top + r.height * 0.45), l = onPlane(r.left, r.top + r.height * 0.45);
    chart.position.copy(c).setZ(-hp * 3);
    chart.scale.setScalar(((c.x - l.x) * 2) / CHART_W);
    chart.rotation.x += (0.42 + hp * 0.75 + pointer.y * 0.08 - chart.rotation.x) * 0.06;
    chart.rotation.y += (-0.55 + Math.sin(t * 0.25) * 0.14 + pointer.x * 0.4 - hp * 0.5 - chart.rotation.y) * 0.05;
    grown += dt;
    for (const b of bars) {
      const g = Math.min(1, Math.max(0, (grown - b.userData.delay) / 1.1));
      b.scale.y = Math.max(0.001, b.userData.h * (1 - (1 - g) ** 3) * (1 - hp * 0.65));
    }

    // cells along the page height; fast scrolling makes them tumble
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
