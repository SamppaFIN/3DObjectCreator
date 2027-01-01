// Pinnat: kuviot lasketaan saumattomiksi laatoiksi, ja valokuvasta voi irrottaa kuvan tai kankaan palan tekstuuriksi.
// Kaikissa tekstuureissa rivi 0 on pinnan alareuna (flipY = false), jolloin sama data käy sellaisenaan glTF-tiedostoon.
import * as THREE from 'three';
import { walk } from './recipe.js';

const N = 512, { sin, cos, abs, floor, min, max, hypot, PI } = Math, TAU = PI * 2;
const mix = (a, b, t) => a + (b - a) * t, sat = v => min(1, max(0, v)), step = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rnd = (x, y, s) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(s + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n;
// Jaksollinen kohina: u ja v ovat 0..1, fx ja fy kertovat ruutujen määrän laatassa.
function noise(u, v, fx, fy, s) { const x = u * fx, y = v * fy, X = floor(x), Y = floor(y), f = t => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), g = (i, j) => rnd(wrap(X + i, fx), wrap(Y + j, fy), s); return mix(mix(g(0, 0), g(1, 0), a), mix(g(0, 1), g(1, 1), a), b) * 2 - 1; }
const fbm = (u, v, fx, fy, s, o = 4) => { let r = 0, a = 0.5; for (let i = 0; i < o; i++) { r += a * noise(u, v, fx << i, fy << i, s + i); a *= 0.5; } return r; };
function cells(u, v, f, s) { const x = u * f, y = v * f, X = floor(x), Y = floor(y); let d1 = 9, d2 = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = wrap(X + i, f), cy = wrap(Y + j, f), d = hypot(X + i + rnd(cx, cy, s) - x, Y + j + rnd(cx, cy, s + 1) - y); if (d < d1) { d2 = d1; d1 = d; id = rnd(cx, cy, s + 2); } else if (d < d2) d2 = d; } return [d1, d2, id]; }

// Jokainen kuvio palauttaa [värin osuus 0..1 kohti toista väriä, kirkkauden kerroin, korkeus].
// u kulkee kuvion poikki ja v syyn suuntaan.
const PAT = {
  speckle: (u, v) => { let t = 0; for (const [f, s, k, lim] of [[14, 5, 0.16, 0.42], [34, 9, 0.2, 0.3], [60, 13, 0.24, 0.22]]) { const [d, , id] = cells(u + 0.004 * noise(u, v, 90, 90, s), v + 0.004 * noise(u, v, 90, 90, s + 50), f, s); if (id < lim) t = max(t, step(k * (0.5 + id / lim), k * 0.5 * (0.5 + id / lim), d)); } return [t, 1 + 0.05 * fbm(u, v, 5, 5, 3), fbm(u, v, 20, 20, 7) * 0.25 - t * 0.2]; },
  clay: (u, v) => { const a = fbm(u, v, 8, 8, 2), g = fbm(u, v, 70, 70, 6, 2); return [sat(0.5 + a * 0.9 + g * 1.1), 1, g * 0.7 + a * 0.3]; },
  stone: (u, v) => { const a = fbm(u, v, 4, 4, 2, 6); return [sat(0.5 + a * 1.3), 1 + 0.12 * fbm(u, v, 60, 60, 4, 2), a * 0.9 + 0.3 * fbm(u, v, 40, 40, 8, 3)]; },
  marble: (u, v) => { const w = fbm(u, v, 3, 3, 1, 5), a = 1 - abs(fbm(u + w * 0.25, v + w * 0.15, 2, 3, 9, 5)) * 5; return [sat(a) ** 3 * 0.9 + 0.12 * sat(0.5 + w), 1, 0]; },
  terrazzo: (u, v) => { const [d, e, id] = cells(u, v, 13, 4), edge = step(0.06, 0.12, e - d) * (id > 0.25 ? 1 : 0); return [edge * (0.35 + 0.65 * rnd(floor(id * 1e4), 1, 1)), 1 + edge * (id - 0.5) * 0.35, 0]; },
  wood: (u, v) => { const b = noise(u, v, 3, 1, 5) * 0.55 + noise(u, v, 6, 2, 6) * 0.14, r = 0.5 + 0.5 * sin(TAU * (u * 7 + b * 3)), fib = noise(u, v, 128, 5, 8) * 0.5 + noise(u, v, 256, 9, 9) * 0.5, pore = step(0.5, 0.85, noise(u, v, 170, 14, 11)); return [sat(0.18 + 0.5 * r ** 2.2 + 0.2 * fib + 0.3 * pore), 1 + 0.07 * noise(u, v, 2, 1, 3), -r * 0.25 - pore * 0.5 + fib * 0.2]; },
  weave: (u, v) => thread(u, v, 16, (i, j) => (i + j) & 1),
  check: (u, v) => { const c = (u % 1 < 0.5 ? 1 : 0) + (v % 1 < 0.5 ? 1 : 0), w = thread(u, v, 32, (i, j) => (i + j) & 1); return [c / 2, w[1], w[2]]; },
  stripes: u => [step(0.245, 0.255, abs(wrap(u, 1) - 0.5)), 1, 0],
  knit: (u, v) => { const n = 8, x = wrap(u * n, 1), y = v * n * 1.25, s = x < 0.5 ? x * 2 : 2 - x * 2, k = wrap(y + s * 0.55, 1), h = sin(PI * k) ** 0.7 * sin(PI * sat(s * 0.9 + 0.08)) ** 0.5; return [0.55 * (1 - h) + 0.1 * noise(u, v, 130, 130, 3), 0.72 + 0.32 * h, h * 2.4]; },
  wicker: (u, v) => { const w = thread(u, v, 6, (i, j) => (i + j) & 1); return [sat(0.3 + 0.35 * noise(u, v, 48, 48, 3) + (1 - w[1]) * 1.2), w[1], w[2] * 2.2]; },
  rope: (u, v) => { const a = wrap(u * 14 + v * 9 + 0.1 * noise(u, v, 20, 20, 2), 1), h = sin(PI * a) ** 0.6, f = noise(u * 1 + v * 0.5, v, 96, 64, 5); return [sat(0.75 * (1 - h) + 0.22 * f + 0.15), 0.68 + 0.36 * h, h * 2 + f * 0.15]; },
  brushed: (u, v) => { const a = noise(u, v, 256, 3, 2) * 0.6 + noise(u, v, 128, 2, 5) * 0.4; return [sat(0.5 + a * 0.5), 1, a * 0.5]; },
  leather: (u, v) => { const [d, e] = cells(u, v, 34, 3), g = step(0.02, 0.28, e - d); return [0.6 * (1 - g) + 0.25 * sat(0.5 + fbm(u, v, 4, 4, 8)), 1, g * 1.1 + 0.2 * fbm(u, v, 60, 60, 2, 2)]; },
};
function thread(u, v, n, over) { const x = u * n, y = v * n, i = floor(x), j = floor(y), a = x - i - 0.5, b = y - j - 0.5, up = over(i, j), r = up ? a : b, l = up ? b : a, h = Math.sqrt(max(0, 1 - (r * 2.05) ** 2)) * (0.62 + 0.38 * cos(l * PI)), f = 0.08 * noise(u, v, n * 12, n * 12, 4); return [sat(0.5 * (1 - h) + f + (rnd(wrap(i, n), up ? 7 : wrap(j, n), 3) - 0.5) * 0.15), 0.7 + 0.34 * h, h * 1.5]; }

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function texture(c, color) { const t = new THREE.CanvasTexture(c); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; }

// Kuvion muoto lasketaan kerran ja väritetään tarvittaessa uudelleen.
const fields = new Map();
function field(type, dir) {
  const key = type + dir; if (fields.has(key)) return fields.get(key);
  const t = new Float32Array(N * N), l = new Float32Array(N * N), h = new Float32Array(N * N), f = PAT[type];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = (x + 0.5) / N, b = (y + 0.5) / N, r = dir === 'u' ? f(b, a) : f(a, b), i = y * N + x; t[i] = r[0]; l[i] = r[1]; h[i] = r[2]; }
  const o = { t, l, h }; fields.set(key, o); return o;
}
function patternMaps(m) {
  const { t, l, h } = field(m.pattern.type, m.pattern.dir), A = rgb(m.color), B = rgb(m.pattern.color2), k = m.pattern.strength, c = canvas(N, N), g = c.getContext('2d'), d = g.createImageData(N, N), out = {};
  const hard = m.pattern.type === 'stripes' || m.pattern.type === 'check' || m.pattern.type === 'terrazzo';
  for (let i = 0; i < N * N; i++) { const q = t[i] * (hard ? 1 : k), b = 1 + (l[i] - 1) * (hard ? 0.5 : min(1, k * 1.4)); for (let n = 0; n < 3; n++) d.data[i * 4 + n] = mix(A[n], B[n], q) * b; d.data[i * 4 + 3] = 255; }
  g.putImageData(d, 0, 0); out.map = texture(c, true);
  if (m.bump) {
    const n = canvas(N, N), ng = n.getContext('2d'), e = ng.createImageData(N, N), s = m.bump * 5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (h[y * N + wrap(x + 1, N)] - h[y * N + wrap(x - 1, N)]) * s, dy = (h[wrap(y + 1, N) * N + x] - h[wrap(y - 1, N) * N + x]) * s, L = hypot(dx, dy, 1), i = (y * N + x) * 4; e.data[i] = (-dx / L * 0.5 + 0.5) * 255; e.data[i + 1] = (dy / L * 0.5 + 0.5) * 255; e.data[i + 2] = (1 / L * 0.5 + 0.5) * 255; e.data[i + 3] = 255; }
    ng.putImageData(e, 0, 0); out.normalMap = texture(n);
  }
  return out;
}

/* ---------- Valokuvan pala ---------- */
// Homografia yksikköneliöstä kuvan nelikulmioon. quad: vasen ylä, oikea ylä, oikea ala, vasen ala.
function homography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D;
  return (u, v) => { const w = g * u + h * v + 1; return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w]; };
}
function photoMap(p, photo) {
  const W = photo.width, H = photo.height, Q = p.quad.map(([x, y]) => [x * (W - 1), y * (H - 1)]), d = (a, b) => hypot(Q[a][0] - Q[b][0], Q[a][1] - Q[b][1]), tile = p.mode === 'tile';
  const big = max(d(0, 1), d(3, 2)), tall = max(d(0, 3), d(1, 2)), k = min(1, (tile ? 384 : 1024) / max(big, tall, 1)), w = max(8, Math.round(big * k)), h = max(8, Math.round(tall * k));
  const src = photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, at = homography(Q), c = canvas(w, h), g = c.getContext('2d'), o = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [px, py] = at((x + 0.5) / w, 1 - (y + 0.5) / h), X = min(W - 2, max(0, floor(px))), Y = min(H - 2, max(0, floor(py))), a = sat(px - X), b = sat(py - Y), i = (Y * W + X) * 4, j = (y * w + x) * 4;
    for (let n = 0; n < 3; n++) o.data[j + n] = mix(mix(src[i + n], src[i + 4 + n], a), mix(src[i + W * 4 + n], src[i + W * 4 + 4 + n], a), b); o.data[j + 3] = 255;
  }
  g.putImageData(o, 0, 0); if (!tile) return texture(c, true);
  // Kankaan palasta poistetaan varjostus, ja peilaus tekee siitä saumattoman.
  const s = canvas(6, 6), sg = s.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, 6, 6); const big2 = canvas(w, h), bg = big2.getContext('2d'); bg.imageSmoothingQuality = 'high'; bg.drawImage(s, 0, 0, w, h);
  const low = bg.getImageData(0, 0, w, h).data, L = (a, i) => 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; let mean = 0; for (let i = 0; i < low.length; i += 4) mean += L(low, i); mean /= w * h;
  for (let i = 0; i < o.data.length; i += 4) { const f = mean / max(8, L(low, i)); for (let n = 0; n < 3; n++) o.data[i + n] *= f; } g.putImageData(o, 0, 0);
  const t = canvas(w * 2, h * 2), tg = t.getContext('2d'); for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { tg.setTransform(sx, 0, 0, sy, sx < 0 ? w * 2 : 0, sy < 0 ? h * 2 : 0); tg.drawImage(c, 0, 0); }
  return texture(t, true);
}
const FONT = { sans: '"Google Sans Flex", system-ui, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, Menlo, Consolas, monospace', script: '"Segoe Script", "Snell Roundhand", "Brush Script MT", cursive' };
function textMap(t, aspect) {
  const w = aspect > 1 ? 1024 : max(64, Math.round(1024 * aspect)), h = aspect > 1 ? max(64, Math.round(1024 / aspect)) : 1024, c = canvas(w, h), g = c.getContext('2d'), L = t.t.split('\n');
  g.setTransform(1, 0, 0, -1, 0, h); g.fillStyle = t.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${t.weight} 100px ${FONT[t.font]}`;
  const px = min(w * t.fill / max(1, ...L.map(l => g.measureText(l).width)), h * 0.92 / (L.length * 1.15) / 100) * 100; g.font = `${t.weight} ${px}px ${FONT[t.font]}`;
  L.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (L.length - 1) / 2) * px * 1.15)); return texture(c, true);
}

/* ---------- Materiaalit ---------- */
const tinted = m => { const [r, g, b] = rgb(m.color); return max(r, g, b) < 170 || max(r, g, b) - min(r, g, b) > 28; };
// Samat arvot kuin WebShopin Stage.ts:ssä, jotta malli näyttää täällä samalta kuin kaupassa.
const SHOP = {
  glass: () => new THREE.MeshPhysicalMaterial({ color: '#f2fbff', transparent: true, opacity: 0.22, roughness: 0.02, envMapIntensity: 2.4, side: THREE.DoubleSide, depthWrite: false }),
  water: () => new THREE.MeshPhysicalMaterial({ color: '#9fd3e6', transparent: true, opacity: 0.42, roughness: 0.02, envMapIntensity: 2.4, side: THREE.DoubleSide, depthWrite: false }),
  glow: () => new THREE.MeshStandardMaterial({ color: '#ffe2b8', emissive: '#ffa843', roughness: 0.8 }),
  paper: () => new THREE.MeshStandardMaterial({ color: '#fff4e2', emissive: '#ffcf96', roughness: 0.8 }),
};
function make(m, photos, aspect) {
  const warn = [];
  if (m.kind === 'glass' && tinted(m)) { const x = new THREE.MeshPhysicalMaterial({ color: m.color, transparent: true, opacity: 0.5, roughness: max(0.03, min(m.rough, 0.3)), side: THREE.DoubleSide, depthWrite: false }); x.name = 'tinted'; return { mat: x, warn }; }
  if (m.kind !== 'solid') { const x = SHOP[m.kind](); x.name = m.kind; return { mat: x, warn }; }
  const x = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.rough, metalness: m.metal, vertexColors: true }); x.name = 'solid';
  const photo = m.photo && photos[m.photo.image - 1];
  if (m.photo && !photo) warn.push('Valokuvaa, josta pinta otettiin, ei ole enää mukana. Pinnalla on yksivärinen tilalle valittu väri.');
  if (photo) { x.map = photoMap(m.photo, photo); x.color.set('#ffffff'); }
  else if (m.text) { x.map = textMap(m.text, aspect); x.color.set('#ffffff'); x.transparent = true; x.depthWrite = false; }
  else if (m.pattern) { Object.assign(x, patternMaps(m)); x.color.set('#ffffff'); if (x.normalMap) x.normalScale.set(1, -1); }
  return { mat: x, warn };
}
// 0 = kuva sovitetaan koko osan yli, muuten laatan koko senttimetreinä.
export const tileOf = m => (m?.photo?.mode === 'tile' ? m.photo.size * 2 : m?.photo || m?.text ? 0 : m?.pattern?.size || 10);

export class Surfaces {
  cache = new Map();
  // Palauttaa {nimi: THREE-materiaali}. Muuttumattomat materiaalit käytetään uudelleen.
  get(recipe, photos, photoKey) {
    const aspect = {}, out = {}, keep = new Map(), warnings = new Set(); walk(recipe.parts, p => { if (p.shape === 'patch') aspect[p.mat] ??= p.size[0] / p.size[1]; });
    for (const [name, m] of Object.entries(recipe.materials)) { const k = JSON.stringify([m, aspect[name], m.photo ? photoKey : 0]), e = keep.get(k) || this.cache.get(k) || make(m, photos, aspect[name] || 1); keep.set(k, e); out[name] = e.mat; e.warn.forEach(w => warnings.add(w)); }
    for (const [k, e] of this.cache) if (!keep.has(k)) { e.mat.map?.dispose(); e.mat.normalMap?.dispose(); e.mat.dispose(); }
    this.cache = keep; return { materials: out, warnings: [...warnings] };
  }
}

// Valokuvan päävärit tekstinä, jotta Claude saa värit mitattuina eikä arvaa niitä.
export function palette(photo) {
  const c = canvas(96, 96), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(photo, 0, 0, 96, 96); const d = g.getImageData(0, 0, 96, 96).data, P = []; for (let i = 0; i < d.length; i += 4) P.push([d[i], d[i + 1], d[i + 2], (i / 4 % 96) / 96, floor(i / 384) / 96]);
  let K = [P[0].slice(0, 3)]; const D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; while (K.length < 8) { let far = P[0], fd = -1; for (let i = 0; i < P.length; i += 3) { const m = min(...K.map(k => D(P[i], k))); if (m > fd) { fd = m; far = P[i]; } } K.push(far.slice(0, 3)); }
  let S; for (let r = 0; r < 8; r++) { S = K.map(() => [0, 0, 0, 0, 0, 0]); for (const p of P) { let b = 0, bd = 1e9; K.forEach((k, i) => { const q = D(p, k); if (q < bd) { bd = q; b = i; } }); p.forEach((v, i) => { S[b][i] += v; }); S[b][5]++; } K = S.map((s, i) => (s[5] ? s.slice(0, 3).map(v => v / s[5]) : K[i])); }
  return S.filter(s => s[5] > 60).sort((a, b) => b[5] - a[5]).map(s => `#${s.slice(0, 3).map(v => Math.round(v / s[5]).toString(16).padStart(2, '0')).join('')} ${Math.round(s[5] / P.length * 100)}% around (${(s[3] / s[5]).toFixed(2)}, ${(s[4] / s[5]).toFixed(2)})`).join('; ');
}
