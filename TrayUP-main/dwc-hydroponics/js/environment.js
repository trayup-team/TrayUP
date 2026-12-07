// Greenhouse surroundings + physically based daylight (sun, sky IBL).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();

// HDR sky captured into a PMREM environment map: bright overcast-to-clear greenhouse daylight.
export function buildEnvironmentMap(renderer) {
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 64, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { sunDir: { value: SUN_DIR } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = vDir.y;
          vec3 zenith = vec3(0.42, 0.58, 0.86) * 1.6;
          vec3 horizon = vec3(1.05, 1.04, 1.0) * 1.7;
          vec3 ground = vec3(0.30, 0.28, 0.25) * 0.9;
          vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.55)) : mix(horizon * 0.55, ground, pow(-h, 0.4));
          float s = max(dot(vDir, sunDir), 0.0);
          col += vec3(1.0, 0.95, 0.85) * (pow(s, 900.0) * 60.0 + pow(s, 12.0) * 0.7);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  env.add(sky);
  // Greenhouse glazing bars & distant tree line give reflections some structure
  const dark = new THREE.MeshBasicMaterial({ color: 0x3a3d40 });
  const trees = new THREE.MeshBasicMaterial({ color: 0x24321f });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.25, 30, 0.25), dark);
    bar.position.set(Math.cos(a) * 30, 6, Math.sin(a) * 30);
    env.add(bar);
  }
  for (let i = 0; i < 9; i++) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(60, 0.3, 0.3), dark);
    rafter.position.set(0, 18, -24 + i * 6);
    env.add(rafter);
  }
  const treeRing = new THREE.Mesh(new THREE.CylinderGeometry(45, 45, 5, 64, 1, true), trees);
  treeRing.material.side = THREE.BackSide;
  treeRing.position.y = 1.5;
  env.add(treeRing);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0, 0.1, 100);
  pmrem.dispose();
  return rt.texture;
}

export function buildLights(scene) {
  const sun = new THREE.DirectionalLight(0xfff3e2, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x6b6458, 0.35);
  scene.add(hemi);
  return { sun, hemi };
}

export function fitSun(sun, center, extent) {
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(SUN_DIR, 12);
  const cam = sun.shadow.camera;
  cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
  cam.near = 2; cam.far = 22;
  cam.updateProjectionMatrix();
  sun.target.updateMatrixWorld();
}

export function buildGreenhouse(scene) {
  const g = new THREE.Group();
  g.name = 'greenhouse';
  // Concrete floor
  const ct = TX.concreteTextures();
  for (const t of [ct.map, ct.normalMap, ct.roughnessMap]) t.repeat.set(24, 24);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughnessMap: ct.roughnessMap, roughness: 1, normalScale: new THREE.Vector2(0.6, 0.6) }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);

  // Venlo-style greenhouse structure (aluminium + glass)
  const W = 9.6, L = 16, eave = 2.9, ridge = 4.25, knee = 0.6;
  const alu = new THREE.MeshStandardMaterial({ color: 0xc4c8cb, metalness: 0.9, roughness: 0.38 });
  const parts = [];
  const box = (sx, sy, sz, x, y, z, rx = 0, rz = 0) => {
    const b = new THREE.BoxGeometry(sx, sy, sz);
    if (rx) b.rotateX(rx);
    if (rz) b.rotateZ(rz);
    b.translate(x, y, z); parts.push(b);
  };
  const slope = Math.atan2(ridge - eave, W / 2), rafterLen = Math.hypot(W / 2, ridge - eave);
  for (let z = -L / 2; z <= L / 2 + 1e-6; z += 3.2) {
    for (const sx of [-1, 1]) box(0.07, eave, 0.07, sx * W / 2, eave / 2, z);
    for (const sx of [-1, 1]) box(rafterLen, 0.09, 0.05, sx * W / 4, (eave + ridge) / 2, z, 0, -sx * slope);
    box(W, 0.06, 0.05, 0, eave - 0.05, z); // truss tie
  }
  for (let z = -L / 2; z <= L / 2 + 1e-6; z += 0.8) {
    for (const sx of [-1, 1]) box(0.03, eave - knee, 0.04, sx * W / 2, knee + (eave - knee) / 2, z);
    for (const sx of [-1, 1]) box(rafterLen, 0.035, 0.03, sx * W / 4, (eave + ridge) / 2 + 0.05, z, 0, -sx * slope);
  }
  for (let x = -W / 2; x <= W / 2 + 1e-6; x += 0.8) for (const sz of [-1, 1]) box(0.04, eave - knee, 0.03, x, knee + (eave - knee) / 2, sz * L / 2);
  box(0.08, 0.1, L, 0, ridge, 0);
  for (const sx of [-1, 1]) box(0.16, 0.1, L, sx * W / 2, eave, 0); // gutters
  for (const sx of [-1, 1]) box(0.05, 0.05, L, sx * W / 2, knee + 0.03, 0);
  const frame = new THREE.Mesh(mergeGeometries(parts), alu);
  frame.castShadow = true; frame.receiveShadow = true;
  g.add(frame);

  // knee wall
  const wallMat = new THREE.MeshStandardMaterial({ map: ct.map.clone(), roughness: 0.9, color: 0xd8d6d0 });
  wallMat.map.repeat.set(3, 0.3); wallMat.map.needsUpdate = true;
  const kw = [];
  for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(0.15, knee, L); b.translate(sx * W / 2, knee / 2, 0); kw.push(b); }
  for (const sz of [-1, 1]) { const b = new THREE.BoxGeometry(W, knee, 0.15); b.translate(0, knee / 2, sz * L / 2); kw.push(b); }
  const knees = new THREE.Mesh(mergeGeometries(kw), wallMat);
  knees.receiveShadow = true; knees.castShadow = true;
  g.add(knees);

  // glazing (thin, slightly reflective, no shadow)
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 });
  const gp = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.PlaneGeometry(L, eave - knee); p.rotateY(Math.PI / 2); p.translate(sx * W / 2, knee + (eave - knee) / 2, 0); gp.push(p);
    const r = new THREE.PlaneGeometry(rafterLen, L); r.rotateX(-Math.PI / 2); r.rotateZ(-sx * slope); r.translate(sx * W / 4, (eave + ridge) / 2 + 0.07, 0); gp.push(r);
  }
  for (const sz of [-1, 1]) {
    const p = new THREE.PlaneGeometry(W, eave - knee); p.translate(0, knee + (eave - knee) / 2, sz * L / 2); gp.push(p);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-W / 2, eave, sz * L / 2, W / 2, eave, sz * L / 2, 0, ridge, sz * L / 2], 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    tri.setIndex([0, 1, 2]);
    gp.push(tri);
  }
  const glazing = new THREE.Mesh(mergeGeometries(gp.map((x) => (x.index ? x : x))), glass);
  glazing.renderOrder = 10;
  g.add(glazing);

  // background benches with empty propagation trays (context, kept simple)
  const galv = new THREE.MeshStandardMaterial({ color: 0xb9bdc0, metalness: 0.85, roughness: 0.45 });
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.7 });
  const bp = [], tp = [];
  for (const [bx, bz] of [[-3.2, -3.5], [3.2, -3.5], [-3.2, 3.2], [3.2, 3.2]]) {
    const bw = 1.6, bd = 3.2, bh = 0.8;
    const top = new THREE.BoxGeometry(bw, 0.03, bd); top.translate(bx, bh, bz); bp.push(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.BoxGeometry(0.04, bh, 0.04); l.translate(bx + sx * (bw / 2 - 0.05), bh / 2, bz + sz * (bd / 2 - 0.05)); bp.push(l); }
    for (let k = 0; k < 5; k++) { const t = new THREE.BoxGeometry(0.54, 0.05, 0.28); t.translate(bx + ((k % 2) - 0.5) * 0.6, bh + 0.04, bz - 1.2 + k * 0.6); tp.push(t); }
  }
  const bm = new THREE.Mesh(mergeGeometries(bp), galv); bm.castShadow = true; bm.receiveShadow = true;
  const tm = new THREE.Mesh(mergeGeometries(tp), trayMat); tm.castShadow = true; tm.receiveShadow = true;
  g.add(bm, tm);

  scene.add(g);
  return g;
}
