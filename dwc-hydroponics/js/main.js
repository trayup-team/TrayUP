import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildSystem, RESERVOIR_STYLES } from './system.js';
import { buildEnvironmentMap, buildLights, fitSun, buildGreenhouse } from './environment.js';
import { texSettings } from './textures.js';
import { CROPS } from './plants.js';

/* ------------------------------------------------------------ Renderer */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
texSettings.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const envMap = buildEnvironmentMap(renderer);
scene.environment = envMap;
scene.background = envMap;
scene.backgroundBlurriness = 0.06;
scene.environmentIntensity = 0.85;
scene.fog = new THREE.Fog(0xdde2e4, 9, 40);

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 120);
camera.position.set(1.4, 1.6, 1.8);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.screenSpacePanning = true;
controls.zoomToCursor = true;
controls.minDistance = 0.08;
controls.maxDistance = 14;
controls.minPolarAngle = 0;          // full vertical freedom: top...
controls.maxPolarAngle = Math.PI;    // ...to directly underneath
controls.rotateSpeed = 0.8;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

const lights = buildLights(scene);
buildGreenhouse(scene);

const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels') });

/* ----------------------------------------------------- Post-processing */
let composer, gtao;
function buildComposer(samples) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.9;
  gtao.updateGtaoMaterial({ radius: 0.12, distanceExponent: 1.2, thickness: 0.6, scale: 1.0, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
}

const QUALITY = {
  high: { pr: 2, shadow: 4096, ao: true, samples: 4 },
  balanced: { pr: 1.5, shadow: 2048, ao: true, samples: 4 },
  performance: { pr: 1, shadow: 2048, ao: false, samples: 2 },
};
let quality = 'balanced';
function applyQuality(q) {
  quality = q;
  const Q = QUALITY[q];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr));
  lights.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  if (lights.sun.shadow.map) { lights.sun.shadow.map.dispose(); lights.sun.shadow.map = null; }
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  resize();
  buildComposer(Q.samples);
  resize();
  gtao.enabled = Q.ao;
  requestRender();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  if (composer) {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  }
  requestRender();
}
window.addEventListener('resize', resize);

/* --------------------------------------------------------------- State */
const ui = {
  crop: document.getElementById('crop'),
  count: document.getElementById('count'),
  countRange: document.getElementById('count-range'),
  maturity: document.getElementById('maturity'),
  maturityVal: document.getElementById('maturity-val'),
  reservoir: document.getElementById('reservoir'),
  potcolor: document.getElementById('potcolor'),
  cutaway: document.getElementById('cutaway'),
  reset: document.getElementById('reset-cam'),
  reseed: document.getElementById('reseed'),
  quality: document.getElementById('quality'),
  specs: document.getElementById('specs'),
  loading: document.getElementById('loading'),
  card: document.getElementById('focus-card'),
  cardTitle: document.getElementById('focus-title'),
  cardBody: document.getElementById('focus-body'),
};
const params = { count: 10, crop: 'butterhead', maturity: 0.9, style: 'black', potColor: 'black', seed: 1337 };
let system = null;
let needsRender = true;
const requestRender = () => { needsRender = true; };
controls.addEventListener('change', requestRender);

/* ----------------------------------------------------------- Generation */
let genTimer = null, lastCount = null;
function generate(delay = 0) {
  clearTimeout(genTimer);
  ui.loading.classList.remove('hidden');
  genTimer = setTimeout(() => {
    requestAnimationFrame(() => setTimeout(doGenerate, 0));
  }, delay);
}

function doGenerate() {
  if (system) { scene.remove(system.group); system.dispose(); }
  system = buildSystem(params);
  scene.add(system.group);
  const extent = Math.max(2.2, Math.max(system.bounds.hw, system.bounds.hd) * 0.75 + 1.2);
  fitSun(lights.sun, system.center.clone().setY(0.9), extent);
  system.setCutaway(ui.cutaway.checked);
  updateSpecs();
  hideCard();
  if (lastCount !== params.count) resetCamera(lastCount === null);
  lastCount = params.count;
  ui.loading.classList.add('hidden');
  requestRender();
}

/* --------------------------------------------------------------- Camera */
let tween = null;
function homeView() {
  const dir = new THREE.Vector3(0.5, 0.52, 0.92).normalize();
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const fit = system.radius / Math.sin(fov / 2) / Math.min(1, camera.aspect * 0.9);
  const dist = THREE.MathUtils.clamp(fit * 0.82, 0.6, 9);
  const target = system.center.clone();
  return { pos: target.clone().addScaledVector(dir, dist), target };
}
function flyTo(pos, target, instant = false, dur = 0.9) {
  if (instant) {
    camera.position.copy(pos); controls.target.copy(target); controls.update(); tween = null; requestRender(); return;
  }
  tween = { t: 0, dur, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target };
}
function resetCamera(instant = false) { const h = homeView(); flyTo(h.pos, h.target, instant); }

function focusBox(box) {
  const size = box.getSize(new THREE.Vector3()).length();
  const c = box.getCenter(new THREE.Vector3());
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const dist = THREE.MathUtils.clamp((size * 0.5) / Math.sin(fov / 2) * 1.25, 0.12, 6);
  const dir = camera.position.clone().sub(controls.target).normalize();
  flyTo(c.clone().addScaledVector(dir, dist), c);
}

/* ----------------------------------------------------- Picking / focus */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const isVisible = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };

canvas.addEventListener('dblclick', (e) => {
  if (!system) return;
  const rect = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(system.pick, false).filter((h) => isVisible(h.object));
  if (!hits.length) return;
  const hit = hits.find((h) => h.object.userData.component?.type !== 'water') || hits[0];
  const comp = hit.object.userData.component || {};
  let box;
  if (hit.object.isInstancedMesh && hit.instanceId !== undefined) {
    const m = new THREE.Matrix4();
    hit.object.getMatrixAt(hit.instanceId, m);
    hit.object.geometry.computeBoundingBox();
    box = hit.object.geometry.boundingBox.clone().applyMatrix4(m).applyMatrix4(hit.object.matrixWorld);
    comp.index = hit.instanceId;
  } else if (comp.type === 'pump' || comp.type === 'checkvalve' || comp.type === 'manifold') {
    box = new THREE.Box3().setFromObject(comp.type === 'manifold' ? hit.object : hit.object.parent);
  } else {
    box = new THREE.Box3().setFromObject(hit.object);
  }
  if (comp.type === 'reservoir' || comp.type === 'lid' || comp.type === 'bench' || comp.type === 'water') {
    // large components: frame around the hit point instead of the whole object
    const s = box.getSize(new THREE.Vector3());
    if (s.length() > 0.9) box = new THREE.Box3().setFromCenterAndSize(hit.point, new THREE.Vector3(0.35, 0.3, 0.35));
  }
  focusBox(box);
  showCard(describe(comp));
});

const fmt = (v, d = 1) => Number(v).toFixed(d);
function describe(c) {
  const m = system.meta;
  const plant = (i) => m.plants[i] || m.plants[0];
  switch (c.type) {
    case 'plant': {
      const p = plant(c.index);
      return [`Plant #${c.index + 1} · ${m.crop}`, [
        ['Leaves', p.leafCount], ['Canopy Ø', `${fmt(p.canopy * 100)} cm`], ['Height', `${fmt(p.height * 100)} cm`],
        ['Root length', p.rootLen ? `${fmt(p.rootLen * 100)} cm` : 'open cutaway to inspect'], ['Cycle', m.days],
      ]];
    }
    case 'roots': {
      const p = plant(c.index);
      return [`Root system · plant #${c.index + 1}`, [
        ['Longest root', `${fmt(p.rootLen * 100)} cm`], ['Medium', 'Nutrient solution (DWC)'],
        ['Air gap', m.airGap > 0 ? `${fmt(m.airGap * 100)} cm` : 'pot base submerged'], ['Healthy colour', 'White / cream'],
      ]];
    }
    case 'netpot': return [`Net pot #${(c.index ?? 0) + 1}`, [['Size', '3" (76 mm) slotted'], ['Material', `${m.potColor === 'white' ? 'White' : 'Black'} polypropylene`], ['Media', 'LECA clay pebbles 8–16 mm'], ['Plant', m.crop]]];
    case 'reservoir': return ['Reservoir', [['Type', m.reservoirName], ['Outer L × W × H', `${fmt(m.outer.L * 100, 0)} × ${fmt(m.outer.W * 100, 0)} × ${fmt(m.outer.H * 100, 0)} cm`], ['Capacity', `${fmt(m.capacityL)} L`], ['Wall', '4.5 mm, light-proof']]];
    case 'lid': return ['Reservoir lid', [['Net-pot holes', `${m.count} × Ø 77 mm`], ['Air-line grommets', m.stones], ['Grid', `${m.rows} × ${m.cols} @ ${fmt(m.spacing * 100, 0)} cm`]]];
    case 'water': return ['Nutrient solution', [['Volume', `${fmt(m.solutionL)} L`], ['Level', `${fmt(m.level * 100)} cm`], ['Target EC', m.ec], ['Target pH', m.ph], ['Dissolved O₂', '> 6 mg/L (aerated)']]];
    case 'airstone': return [`Air stone #${(c.index ?? 0) + 1}`, [['Type', 'Cylindrical mineral diffuser'], ['Size', 'Ø 25 × 50 mm'], ['Count', m.stones], ['Flow each', `≈ ${fmt(m.rating / m.stones, 2)} L/min`]]];
    case 'airline': return ['Airline tubing', [['Size', 'Ø 6 / 4 mm vinyl'], ['Runs', `${m.stones} to air stones + ${m.outlets} from pump`], ['Routing', 'Manifold → lid grommet → floor']]];
    case 'manifold': return ['Air manifold', [['Pipe', 'Ø 20 mm PVC'], ['Valves', `${m.stones} brass needle valves`], ['Inlets', m.outlets]]];
    case 'checkvalve': return ['Check valve', [['Function', 'Prevents back-siphon into pump'], ['Fit', '4 mm barbs']]];
    case 'pump': return ['Diaphragm air pump', [['Rated output', `${m.rating} L/min`], ['Outlets', m.outlets], ['Sizing', `≈ ${fmt(m.rating / Math.max(m.solutionL, 1) * 60, 1)} L/h per L solution`]]];
    case 'bench': return ['Greenhouse bench', [['Frame', 'Hot-dip galvanized steel'], ['Top', 'Cedar slats'], ['Height', '78 cm']]];
    default: return ['Component', []];
  }
}
function showCard([title, rows]) {
  ui.cardTitle.textContent = title;
  ui.cardBody.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  ui.card.hidden = false;
}
function hideCard() { ui.card.hidden = true; }
document.getElementById('focus-close').addEventListener('click', hideCard);

/* ---------------------------------------------------------------- Specs */
function updateSpecs() {
  const m = system.meta;
  const avgCanopy = m.plants.reduce((a, p) => a + p.canopy, 0) / m.plants.length;
  const rows = [
    ['Plants', `${m.count} × ${m.crop}`],
    ['Layout', `${m.rows} × ${m.cols} @ ${fmt(m.spacing * 100, 0)} cm`],
    ['Reservoir (outer)', `${fmt(m.outer.L * 100, 0)} × ${fmt(m.outer.W * 100, 0)} × ${fmt(m.outer.H * 100, 0)} cm`],
    ['Capacity', `${fmt(m.capacityL)} L`],
    ['Solution', `${fmt(m.solutionL)} L @ ${fmt(m.level * 100)} cm`],
    ['Air gap', m.airGap > 0 ? `${fmt(m.airGap * 100)} cm` : 'pot base submerged'],
    ['Aeration', `${m.stones} stone${m.stones > 1 ? 's' : ''} · ${m.rating} L/min`],
    ['Avg. canopy', `${fmt(avgCanopy * 100)} cm`],
    ['EC / pH', `${m.ec} · ${m.ph}`],
  ];
  ui.specs.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

/* ------------------------------------------------------------------- UI */
function setCount(n) {
  n = THREE.MathUtils.clamp(Math.round(Number(n) || 1), 1, 80);
  ui.count.value = n; ui.countRange.value = n;
  document.querySelectorAll('.presets button').forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === n));
  if (n !== params.count) { params.count = n; generate(120); }
}
ui.countRange.addEventListener('input', () => { ui.count.value = ui.countRange.value; });
ui.countRange.addEventListener('change', () => setCount(ui.countRange.value));
ui.count.addEventListener('change', () => setCount(ui.count.value));
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => setCount(b.dataset.count)));

const stageName = (v) => (v < 0.4 ? 'Seedling' : v < 0.6 ? 'Vegetative' : v < 0.85 ? 'Near harvest' : 'Harvest-ready');
ui.maturity.addEventListener('input', () => { ui.maturityVal.textContent = stageName(Number(ui.maturity.value)); });
ui.maturity.addEventListener('change', () => { params.maturity = Number(ui.maturity.value); generate(); });
ui.crop.addEventListener('change', () => { params.crop = ui.crop.value; generate(); });
ui.reservoir.addEventListener('change', () => { params.style = ui.reservoir.value; generate(); });
ui.potcolor.addEventListener('change', () => { params.potColor = ui.potcolor.value; generate(); });
ui.reseed.addEventListener('click', () => { params.seed = (Math.random() * 1e9) | 0; generate(); });
ui.reset.addEventListener('click', () => resetCamera(false));
ui.quality.addEventListener('change', () => applyQuality(ui.quality.value));
ui.cutaway.addEventListener('change', () => {
  if (!system) return;
  if (ui.cutaway.checked) {
    ui.loading.classList.remove('hidden');
    requestAnimationFrame(() => setTimeout(() => { system.setCutaway(true); ui.loading.classList.add('hidden'); requestRender(); }, 0));
  } else { system.setCutaway(false); requestRender(); }
});
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'r' || e.key === 'R') resetCamera(false);
  if (e.key === 'Escape') hideCard();
  if (e.key === 'c' || e.key === 'C') { ui.cutaway.checked = !ui.cutaway.checked; ui.cutaway.dispatchEvent(new Event('change')); }
});
ui.maturityVal.textContent = stageName(params.maturity);
document.querySelectorAll('.presets button').forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === params.count));

/* ----------------------------------------------------------------- Loop */
const clock = new THREE.Clock();
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (tween) {
    tween.t += dt / tween.dur;
    const k = ease(Math.min(tween.t, 1));
    camera.position.lerpVectors(tween.p0, tween.p1, k);
    controls.target.lerpVectors(tween.t0, tween.t1, k);
    if (tween.t >= 1) tween = null;
    needsRender = true;
  }
  if (controls.update()) needsRender = true;
  if (system && ui.cutaway.checked) { system.animate(dt); needsRender = true; }
  if (!needsRender) return;
  needsRender = false;
  composer.render(dt);
  labelRenderer.render(scene, camera);
}

applyQuality(quality);
doGenerate();
loop();
