// Vienti: GLB kaupan mitoissa, tuotekuva ja tuotetiedot yhdessä ZIP-paketissa, joka puretaan WebShop-repon juureen.
import * as THREE from 'three';
import { GLTFExporter } from './vendor/GLTFExporter.js';
import { STLExporter } from './vendor/STLExporter.js';
import { merged, shopScale } from './stage.js';

const webp = (() => { try { return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch { return false; } })();
export const blob = (c, type = 'image/webp', q = 0.86) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('kuva ei tallentunut'))), type === 'image/webp' && !webp ? 'image/png' : type, q));

// Sijainnit 16 bitillä ja normaalit 8 bitillä: silmälle sama, mutta tiedosto on selvästi pienempi.
function pack(g) {
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), h = Math.max(...b.getSize(new THREE.Vector3()).toArray()) / 2 || 1, P = g.attributes.position, n = g.attributes.normal, p16 = new Int16Array(P.count * 3), n8 = new Int8Array(P.count * 3);
  for (let i = 0; i < P.count; i++) [[P.getX(i), c.x], [P.getY(i), c.y], [P.getZ(i), c.z]].forEach(([v, o], k) => { p16[i * 3 + k] = Math.round((v - o) / h * 32767); });
  for (let i = 0; i < n.array.length; i++) n8[i] = Math.round(n.array[i] * 127);
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(p16, 3, true)); o.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true)); o.setAttribute('uv', g.attributes.uv); o.setAttribute('color', g.attributes.color); o.setIndex(P.count < 65536 ? new THREE.BufferAttribute(new Uint16Array(g.index.array), 1) : g.index); return { g: o, c, h };
}
export async function glb(parts, materials, m, meters = false) {
  const scene = new THREE.Scene(), seen = new Map();
  // Samannimiset valomateriaalit yhdeksi, koska kauppa lisää hehkun jokaiselle verkolle erikseen
  const list = []; for (const x of merged(parts, m, meters ? 0.01 : shopScale(m.size))) { const k = materials[x.mat], same = list.find(y => y.k === k || (k.name !== 'solid' && y.k.name === k.name && k.name !== 'tinted')); if (same) same.gs.push(x.geometry); else list.push({ k, gs: [x.geometry] }); }
  const { mergeGeometries } = await import('./geometry.js');
  for (const { k, gs } of list) {
    let mat = seen.get(k); if (!mat) { mat = k.clone(); mat.name = k.name; for (const t of ['map', 'normalMap']) if (mat[t]) { mat[t] = mat[t].clone(); mat[t].userData = { mimeType: webp ? 'image/webp' : t === 'map' && mat.transparent ? 'image/png' : 'image/jpeg' }; } if (mat.normalMap) mat.normalScale.set(1, 1); if (mat.emissive) mat.emissiveIntensity = 1; seen.set(k, mat); }
    const { g, c, h } = pack(gs.length > 1 ? mergeGeometries(gs) : gs[0]); if (!mat.map && !mat.normalMap) g.deleteAttribute('uv'); if (!mat.vertexColors) g.deleteAttribute('color');
    const mesh = new THREE.Mesh(g, mat); mesh.name = mat.name; mesh.position.copy(c); mesh.scale.setScalar(h); scene.add(mesh);
  }
  return new Blob([await new GLTFExporter().parseAsync(scene, { binary: true })], { type: 'model/gltf-binary' });
}
export function stl(parts, m) { const g = new THREE.Group(); for (const x of merged(parts, m, 10)) { x.geometry.rotateX(Math.PI / 2); g.add(new THREE.Mesh(x.geometry)); } g.updateMatrixWorld(true); return new Blob([new STLExporter().parse(g, { binary: true })]); }

const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
// files: {polku: Blob | merkkijono}
export async function zip(files, when = new Date()) {
  const E = new TextEncoder(), out = [], dir = []; let at = 0; const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, date = (when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
  const head = (sig, f, extra) => { const d = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 2 : 0; d.setUint32(0, sig, true); if (extra) d.setUint16(4, 20, true); d.setUint16(4 + o, 20, true); d.setUint16(6 + o, 0x800, true); d.setUint16(10 + o, time, true); d.setUint16(12 + o, date, true); d.setUint32(14 + o, f.crc, true); d.setUint32(18 + o, f.data.length, true); d.setUint32(22 + o, f.data.length, true); d.setUint16(26 + o, f.name.length, true); if (extra) d.setUint32(42, f.at, true); return new Uint8Array(d.buffer); };
  for (const [n, v] of Object.entries(files)) { const data = typeof v === 'string' ? E.encode(v) : new Uint8Array(await v.arrayBuffer()), f = { name: E.encode(n), data, crc: crc(data), at }; out.push(head(0x04034b50, f), f.name, data); dir.push(f); at += 30 + f.name.length + data.length; }
  let len = 0; for (const f of dir) { out.push(head(0x02014b50, f, true), f.name); len += 46 + f.name.length; }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, dir.length, true); e.setUint16(10, dir.length, true); e.setUint32(12, len, true); e.setUint32(16, at, true); return new Blob([...out, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

// Rivi WebShopin tiedostoon src/data/products.ts
export function seed(r, id, added) {
  const q = s => JSON.stringify(s), p = r.product, key = k => (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(k) ? k : q(k));
  return `  {
    id: ${q(id)},
    name: ${q(r.name)},
    kind: ${q(r.kind)},
    aura: ${q(r.aura)},
    description:
      ${q(p.description)},
    price: ${p.price ?? '0, // TÄYTÄ HINTA'}${p.price == null ? '' : ','}
    category: ${q(p.category)},
    inventoryCount: ${p.stock ?? '0, // TÄYTÄ VARASTOSALDO'}${p.stock == null ? '' : ','}
    tags: [${p.tags.map(q).join(', ')}],
    specs: { ${Object.entries(p.specs).map(([k, v]) => `${key(k)}: ${q(v)}`).join(', ')} },
    added: ${q(added)},
  },
`;
}
