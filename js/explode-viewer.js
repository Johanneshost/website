// Interactive exploded view: orbit/zoom, explode button, part labels with leader lines.
import * as THREE from 'three';
import { GLTFLoader } from './three/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from './three/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from './three/jsm/environments/RoomEnvironment.js';

const GROUPS = [
  // label, name regex, explode offset (model units, x = tool axis, chuck at -x; y up; z sides)
  ['Housing, left', /^Gehaeuse_Motor_L$/, [0, 0, 0.13]],
  ['Housing, right', /^Gehaeuse_Motor_R$/, [0, 0, -0.13]],
  ['18 V battery pack', /^(Akku|Zell|Nickel|BMS|Kabel_Akku)/, [0, -0.10, 0]],
  ['Bit', /^Bit_/, [-0.17, 0, 0]],
  ['Chuck', /^(Futter|Spannbacken|Spindel|Abtriebsspindel)/, [-0.12, 0, 0]],
  ['Torque ring', /^Drehmoment/, [-0.075, 0, 0]],
  ['Clutch', /^(Kupplung|Kugellager|Getriebe_Zierring)/, [-0.045, 0.03, 0]],
  ['Planetary gearbox', /^(Getriebe|Hohlrad|Planet|Sonnenrad|Ritzel)/, [-0.015, 0.06, 0]],
  ['Motor & fan', /^(Motor|Luefter|Kabel_Motor)/, [0.07, 0.04, 0]],
  ['Control electronics', /^(Steuerplatine|Platine|Kuehlkoerper|Kondensator|Kabel_LED)/, [0.05, -0.07, 0]],
  ['Trigger switch', /^(Schalter|Abzug|Drehrichtung)/, [-0.06, -0.04, 0]],
  ['Gear selector', /^Gangwahl/, [0.01, 0.07, 0]],
  ['LED work light', /^LED/, [-0.05, -0.07, 0]],
];

export function mount(el) {
  const src = el.dataset.src;
  const canvasWrap = el.querySelector('.ev-stage');
  const btn = el.querySelector('.ev-btn');
  const labelLayer = el.querySelector('.ev-labels');
  const svg = el.querySelector('.ev-lines');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.005, 20);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.addEventListener('start', () => { controls.autoRotate = false; });

  const parts = []; // {label, obj, base, off, el, line}
  let t = 0, target = 0;

  new GLTFLoader().load(src, (gltf) => {
    const root = gltf.scene;
    const bg = root.getObjectByName('Hohlkehle');
    if (bg) bg.parent.remove(bg);
    const top = root.getObjectByName('Akkuschrauber_Root') || root;
    const buckets = GROUPS.map(([label, re, off]) => ({ label, re, off: new THREE.Vector3(...off), objs: [] }));
    for (const child of [...top.children]) {
      const b = buckets.find((g) => g.re.test(child.name));
      if (b) b.objs.push(child);
    }
    for (const b of buckets) {
      if (!b.objs.length) continue;
      const g = new THREE.Group();
      top.add(g);
      b.objs.forEach((o) => g.attach(o));
      const lab = document.createElement('div');
      lab.className = 'ev-label';
      lab.textContent = b.label;
      labelLayer.appendChild(lab);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      svg.appendChild(line);
      parts.push({ label: b.label, obj: g, off: b.off, el: lab, line });
    }
    scene.add(root);
    // frame the exploded state so nothing leaves the view
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()).length() + 0.35;
    const center = box.getCenter(new THREE.Vector3());
    controls.target.copy(center);
    camera.position.copy(center).add(new THREE.Vector3(-0.35, 0.18, 0.55).normalize().multiplyScalar(size * 1.3));
    controls.minDistance = size * 0.3;
    controls.maxDistance = size * 4;
    el.classList.add('ready');
  });

  btn.addEventListener('click', () => {
    target = target ? 0 : 1;
    btn.textContent = target ? 'Assemble' : 'Explode';
    el.classList.toggle('exploded', !!target);
  });

  function resize() {
    const w = canvasWrap.clientWidth, h = canvasWrap.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  new ResizeObserver(resize).observe(canvasWrap);
  resize();

  const v = new THREE.Vector3(), c = new THREE.Vector3(), bb = new THREE.Box3();
  let running = false;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    t += (target - t) * 0.08;
    const e = t < 0.001 ? 0 : t;
    for (const p of parts) p.obj.position.copy(p.off).multiplyScalar(e);
    controls.update();
    renderer.render(scene, camera);
    // labels
    const w = canvasWrap.clientWidth, h = canvasWrap.clientHeight;
    const mid = controls.target.clone().project(camera);
    const mx = (mid.x + 1) / 2 * w, my = (1 - mid.y) / 2 * h;
    const pos = [];
    for (const p of parts) {
      bb.setFromObject(p.obj); bb.getCenter(c);
      v.copy(c).project(camera);
      const ax = (v.x + 1) / 2 * w, ay = (1 - v.y) / 2 * h;
      let dx = ax - mx, dy = ay - my; const len = Math.hypot(dx, dy) || 1;
      pos.push({ p, ax, ay, left: dx < 0, lx: ax + dx / len * 60, ly: ay + dy / len * 60 });
    }
    // keep labels on each side at least 20px apart vertically
    for (const side of [true, false]) {
      const col = pos.filter((q) => q.left === side).sort((a, b) => a.ly - b.ly);
      for (let i = 1; i < col.length; i++) if (col[i].ly - col[i - 1].ly < 20) col[i].ly = col[i - 1].ly + 20;
    }
    for (const q of pos) {
      q.p.el.style.transform = `translate(${q.lx}px, ${q.ly}px) translate(${q.left ? '-100%' : '0'}, -50%)`;
      q.p.line.setAttribute('x1', q.ax); q.p.line.setAttribute('y1', q.ay);
      q.p.line.setAttribute('x2', q.lx); q.p.line.setAttribute('y2', q.ly);
    }
    el.style.setProperty('--ev-t', e.toFixed(3));
  }
  new IntersectionObserver((ents) => {
    const vis = ents[0].isIntersecting;
    if (vis && !running) { running = true; frame(); } else if (!vis) running = false;
  }).observe(el);
}

document.querySelectorAll('.explode-viewer').forEach(mount);
