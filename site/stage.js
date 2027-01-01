// 3D-näkymä. Valot, sävykartoitus ja jalusta ovat samat kuin WebShopin Stage.ts:ssä, jotta malli näyttää täällä samalta kuin kaupassa.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { mergeGeometries } from './geometry.js';

const FOV = 26, rad = THREE.MathUtils.degToRad;
// Kaupan esineet ovat noin 1,1–1,7 yksikköä kokoisia, pohja tasolla y = 0.
export function shopScale(size) { const w = Math.max(size.x, size.z); return Math.min(1.72 / w, 1.45 / size.y, 1.76 / Math.hypot(w, size.y)); }

function studio(renderer) {
  const room = new THREE.Scene(); room.background = new THREE.Color(0.42, 0.43, 0.46);
  for (const [x, y, z, w, h, k] of [[-5, 4, 3, 4, 5, 7], [6, 2, 2, 2, 6, 3], [0, 7, 0, 8, 8, 2.2], [0, -5, 0, 12, 12, 0.6]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); }
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(room, 0.03).texture; g.dispose(); return t;
}

export class Stage {
  scene = new THREE.Scene(); model = new THREE.Group(); camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60); night = 0; aura = '#b3c8fb'; picked = null; meshes = []; size = new THREE.Vector3(1, 1, 1); center = new THREE.Vector3(0, 0.5, 0); queued = 0;
  constructor(canvas, onPick) {
    this.canvas = canvas; const r = this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; this.scene.environment = studio(r);
    const s = this.sun = new THREE.DirectionalLight(); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.radius = 5; s.shadow.bias = -0.001; s.shadow.normalBias = 0.02; Object.assign(s.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 30 });
    this.sky = new THREE.HemisphereLight(); this.lamp = new THREE.PointLight('#ffb366', 0, 9, 1.6);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ depthWrite: false })); this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.ground.renderOrder = -1; this.ground.position.y = -0.18;
    const pg = new THREE.CylinderGeometry(1.1, 1.1, 0.18, 160); pg.translate(0, -0.09, 0); this.plinth = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.5 })); this.plinth.castShadow = this.plinth.receiveShadow = true;
    this.mark = new THREE.Group(); this.scene.add(s, s.target, this.sky, this.lamp, this.ground, this.plinth, this.model, this.mark);
    this.controls = new OrbitControls(this.camera, canvas); Object.assign(this.controls, { enablePan: false, minDistance: 1.6, maxDistance: 12, maxPolarAngle: Math.PI * 0.62, enableDamping: false }); this.controls.addEventListener('change', () => this.draw());
    let down = null; canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }); canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) onPick(this.hit(e)); down = null; });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement); this.look(24, 16); this.light(); this.resize();
  }
  resize() { const { clientWidth: w, clientHeight: h } = this.canvas.parentElement; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.setViewOffset(w, h, 0, Math.min(56, h * 0.08), w, h); this.frame(); }
  draw() { if (!this.queued) this.queued = requestAnimationFrame(() => { this.queued = 0; this.renderer.render(this.scene, this.camera); }); }
  light(night = this.night, aura = this.aura) {
    this.night = night; this.aura = aura; const day = 1 - night, az = night ? 1.1 * Math.sin(2 * Math.PI * 5.5 / 24) : 1.1 * Math.sin(2 * Math.PI * -3.5 / 24), el = night ? 0 : 1, h = 0.3 + el * 0.42;
    this.sun.position.set(Math.sin(az) * 12 * Math.cos(h), Math.sin(h) * 12 + 1, Math.cos(az) * 7 + 2); this.sun.color.set('#fff6ea').lerp(new THREE.Color('#8fa8ff'), night); this.sun.intensity = 3.6 * day + 0.8 * night;
    this.sky.color.set('#ffffff').lerp(new THREE.Color('#5566c8'), night); this.sky.groundColor.set(aura).lerp(new THREE.Color('#0b1030'), night); this.sky.intensity = 0.55 * day + 0.8 * night; this.scene.environmentIntensity = 0.6 * day + 0.3 * night;
    this.ground.material.color.set('#2a1a2e').lerp(new THREE.Color('#02030c'), night); this.ground.material.opacity = 0.3 * day + 0.42 * night; this.plinth.material.color.set(aura);
    const lit = 0.12 + 0.88 * night; let at = null; for (const m of this.meshes) if (m.material.emissive && /glow|paper/.test(m.material.name)) { m.material.emissiveIntensity = lit * (m.material.name === 'paper' ? 1.15 : 3.2); at = m; }
    this.lamp.intensity = at ? 7 * Math.max(0, lit - 0.12) : 0; if (at) { at.geometry.computeBoundingSphere(); this.lamp.position.copy(at.geometry.boundingSphere.center).applyMatrix4(this.model.matrixWorld); this.lamp.position.z += 0.1; }
    this.draw();
  }
  // parts: geometry.js:n build()-osat, size ja box: measure()
  set(parts, materials, { box, size }) {
    const keep = new Set(parts.map(p => p.geometry)); this.meshes.forEach(m => keep.has(m.geometry) || m.geometry.dispose()); this.model.clear();
    this.meshes = parts.map(p => { const m = new THREE.Mesh(p.geometry, materials[p.mat]), k = m.material.name; m.castShadow = !/glass|water|glow/.test(k) && !(k === 'solid' && m.material.transparent); m.receiveShadow = k === 'solid'; m.userData = p; if (m.material.transparent) m.renderOrder = k === 'solid' ? 1 : 2; this.model.add(m); return m; });
    const s = shopScale(size); this.size.copy(size).multiplyScalar(s); this.model.scale.setScalar(s); this.model.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s); this.model.updateMatrixWorld(true);
    const wide = Math.max(0.86, Math.max(this.size.x, this.size.z) / 2 * 1.12); this.plinth.scale.set(wide / 1.1, 1, wide / 1.1); this.center.set(0, this.size.y / 2, 0); this.pick(this.picked); this.light(); this.frame();
  }
  hit(e) { const b = this.canvas.getBoundingClientRect(), r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.camera); return r.intersectObjects(this.meshes.filter(m => m.visible))[0]?.object.userData.top ?? null; }
  pick(id) { this.picked = id; this.mark.clear(); for (const m of this.meshes) if (id && m.userData.top === id && m.visible) { const o = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ color: '#2f6bff', transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); o.renderOrder = 5; o.matrixAutoUpdate = false; o.matrix.copy(m.matrixWorld); this.mark.add(o); } this.draw(); }
  // Kamera suuntaan yaw (oikealle) ja pitch (ylös) asteina, niin kaukana että malli mahtuu kuvaan.
  place(cam, yaw, pitch, margin = 1.12) {
    const y = rad(yaw), p = rad(pitch), dir = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)), t = Math.tan(rad(cam.fov / 2)), right = new THREE.Vector3(Math.cos(y), 0, -Math.sin(y)), up = new THREE.Vector3().crossVectors(dir, right); let d = 0;
    for (let i = 0; i < 8; i++) { const c = new THREE.Vector3((i & 1 ? 0.5 : -0.5) * this.size.x, (i & 2 ? 0.5 : -0.5) * this.size.y, (i & 4 ? 0.5 : -0.5) * this.size.z), z = c.dot(dir); d = Math.max(d, z + Math.abs(c.dot(up)) * margin / t, z + Math.abs(c.dot(right)) * margin / (t * cam.aspect)); }
    cam.position.copy(this.center).addScaledVector(dir, d); cam.up.set(0, 1, 0); if (Math.abs(pitch) > 88) cam.up.set(-Math.sin(y), 0, -Math.cos(y)); cam.lookAt(this.center); cam.updateProjectionMatrix();
  }
  look(yaw, pitch) { this.dir = [yaw, pitch]; this.place(this.camera, yaw, Math.min(pitch, 87), 1.45); this.controls.target.copy(this.center); this.controls.update(); this.draw(); }
  frame() { const o = this.camera.position.clone().sub(this.controls.target), yaw = THREE.MathUtils.radToDeg(Math.atan2(o.x, o.z)), pitch = THREE.MathUtils.radToDeg(Math.asin(o.y / o.length())); this.look(yaw, pitch); }
  get angle() { const o = this.camera.position.clone().sub(this.controls.target); return [THREE.MathUtils.radToDeg(Math.atan2(o.x, o.z)), THREE.MathUtils.radToDeg(Math.asin(o.y / o.length()))]; }
  // Kuva mallista ilman jalustaa. bg = taustaväri tai null, jolloin tausta on läpinäkyvä.
  shot(w, h, yaw, pitch, { bg = null, fov = 30, margin = 1.08, night = 0 } = {}) {
    const r = this.renderer, pr = r.getPixelRatio(), was = this.night, cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 60), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), hide = [this.plinth, this.ground, this.mark];
    hide.forEach(o => { o.visible = false; }); this.light(night);
    // Pehmeä studiovalo: vertailussa ja tuotekuvassa pinnan oma väri näkyy ilman taivaan sävyä
    if (!night) { this.sun.intensity = 1.5; this.sun.color.set('#ffffff'); this.sky.groundColor.set('#d8d8d8'); this.sky.intensity = 0.3; this.scene.environmentIntensity = 0.9; } this.place(cam, yaw, pitch, margin); r.setPixelRatio(1); r.setSize(w, h, false); r.render(this.scene, cam); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.drawImage(r.domElement, 0, 0);
    hide.forEach(o => { o.visible = true; }); r.setPixelRatio(pr); const p = this.canvas.parentElement; r.setSize(p.clientWidth || 300, p.clientHeight || 300, false); this.light(was); r.render(this.scene, this.camera); return c;
  }
}

// Vientiä varten samaa materiaalia käyttävät osat yhdistetään yhdeksi verkoksi. scale: kaupan mitta tai metrit.
export function merged(parts, { box }, scale) {
  const by = new Map(); for (const p of parts) by.set(p.mat, [...(by.get(p.mat) || []), p.geometry]);
  const m = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
  return [...by].map(([mat, gs]) => ({ mat, geometry: (gs.length > 1 ? mergeGeometries(gs) : gs[0].clone()).applyMatrix4(m) }));
}
