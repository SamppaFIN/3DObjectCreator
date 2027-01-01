import { test } from 'node:test';
import assert from 'node:assert/strict';
const { build, measure } = await import('../site/geometry.js');
const { clean, patch, partial, slug, resize } = await import('../site/recipe.js');

// Suljetun kappaleen tilavuus kolmioista: etumerkki kertoo myös, että pinnat osoittavat ulos.
const volume = g => { const p = g.attributes.position, I = g.index.array; let v = 0; const P = i => [p.getX(i), p.getY(i), p.getZ(i)]; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [P(I[i]), P(I[i + 1]), P(I[i + 2])]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
// Normaalien pitää osoittaa samaan suuntaan kuin kolmioiden.
const agree = g => { const p = g.attributes.position, n = g.attributes.normal, I = g.index.array; let bad = 0; const V = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)]; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [V(p, I[i]), V(p, I[i + 1]), V(p, I[i + 2])], u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...f); if (l < 1e-9) continue; for (const k of [0, 1, 2]) { const m = V(n, I[i + k]); if (m.some(x => !Number.isFinite(x)) || m.reduce((s, x, d) => s + x * f[d] / l, 0) < 0.2) bad++; } } return bad / I.length; };
const one = part => { const { recipe, warnings } = clean({ size_cm: { w: 10, h: 10, d: 10 }, materials: { a: {} }, parts: [{ id: 'p', mat: 'a', ...part }] }); assert.deepEqual(warnings, []); const { parts, errors } = build(recipe, () => 4); assert.deepEqual(errors, []); return parts[0].geometry; };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= Math.abs(b) * tol, `${a} ≈ ${b}`);

const solids = {
  'lathe sylinteri': [{ shape: 'lathe', smooth: false, round: 0, profile: [[0, 0], [3, 0], [3, 10], [0, 10]] }, Math.PI * 90],
  'lathe akselin ulkopuolelta alkava': [{ shape: 'lathe', smooth: false, round: 0, profile: [[3, 0], [3, 10]] }, null],
  'lathe muki, seinä sisällä': [{ shape: 'lathe', round: 0.1, profile: [[0, 0, 0], [4, 0, 0.3], [4, 9, 0.1], [3.7, 9, 0.1], [3.7, 0.5, 0.3], [0, 0.5, 0]] }, Math.PI * (16 * 9 - 3.7 ** 2 * 8.5)],
  'lathe väärinpäin': [{ shape: 'lathe', smooth: false, round: 0, profile: [[0, 10], [3, 10], [3, 0], [0, 0]] }, Math.PI * 90],
  'lathe rengas': [{ shape: 'lathe', smooth: false, round: 0, profile: [[3, 0], [4, 0], [4, 1], [3, 1]] }, Math.PI * 7],
  'lathe uurrettu': [{ shape: 'lathe', smooth: false, round: 0.1, flute: [24, 0.2], profile: [[0, 0], [3, 0], [3, 10], [0, 10]] }, Math.PI * 90 * 0.93],
  box: [{ shape: 'box', size: [4, 2, 3], round: 0.2 }, 24], 'box terävä': [{ shape: 'box', size: [4, 2, 3], round: 0 }, 24],
  'box vääntynyt': [{ shape: 'box', size: [4, 9, 3], round: 0.2, twist: 40 }, 108],
  ellipsoid: [{ shape: 'ellipsoid', size: [4, 6, 2] }, 4 / 3 * Math.PI * 6], 'ellipsoid neliömäinen': [{ shape: 'ellipsoid', size: [4, 4, 4], sq: 6 }, 57],
  'extrude L': [{ shape: 'extrude', points: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 5], [0, 5]], depth: 2, bevel: 0.05 }, 16],
  'extrude reikä': [{ shape: 'extrude', rect: [10, 10], round: 1, depth: 1, bevel: 0.1, holes: [{ circle: [0, 0, 2] }] }, 100 - Math.PI * 4 - 0.86],
  'extrude myötäpäivään': [{ shape: 'extrude', points: [[0, 5], [4, 5], [4, 0], [0, 0]], depth: 2, bevel: 0 }, 40],
  'extrude ympyrä': [{ shape: 'extrude', circle: 5, depth: 2, bevel: 0.2 }, Math.PI * 50],
  'tube suora': [{ shape: 'tube', path: [[0, 0, 0], [0, 10, 0]], r: 1, cap: 'flat' }, Math.PI * 10],
  'tube kaari': [{ shape: 'tube', path: [[0, 8, 0], [5, 8, 0], [6, 4, 0], [0, 2, 0]], r: [0.6, 0.5, 0.5, 0.7] }, null],
  'tube suljettu': [{ shape: 'tube', closed: true, path: [[5, 0, 0], [0, 0, 5], [-5, 0, 0], [0, 0, -5]], r: 0.5 }, 2 * Math.PI ** 2 * 5 * 0.25, 0.08],
  'tube nauha': [{ shape: 'tube', path: [[0, 0, 0], [0, 10, 0]], section: [2, 0.4], sq: 20, cap: 'flat' }, 8],
  loft: [{ shape: 'loft', sections: [{ y: 0, w: 10, d: 6, sq: 20 }, { y: 5, w: 10, d: 6, sq: 20 }] }, 300],
  'loft ontto': [{ shape: 'loft', wall: 0.5, floor: 0.5, sections: [{ y: 0, w: 10, d: 10, sq: 2 }, { y: 10, w: 10, d: 10, sq: 2 }] }, Math.PI * (25 * 10 - 4.5 ** 2 * 9.5)],
  'loft ontto terävä': [{ shape: 'loft', wall: 0.5, round: 0, smooth: false, sections: [{ y: 0, w: 10, d: 10, sq: 2 }, { y: 10, w: 10, d: 10, sq: 2 }] }, Math.PI * (25 * 10 - 4.5 ** 2 * 9.5)],
  cushion: [{ shape: 'cushion', size: [40, 40, 12] }, null],
  'kahva peilattuna': [{ shape: 'tube', path: [[3, 2, 0], [6, 4, 0], [3, 6, 0]], r: 0.4, mirror: 'x' }, null],
};
for (const [name, [part, v, tol = 0.05]] of Object.entries(solids)) test(name, () => { const g = one(part), got = volume(g); assert.ok(got > 0, 'pinnat osoittavat ulos: ' + got); if (v) near(got, v, tol); assert.ok(agree(g) < 0.02, 'normaalit: ' + agree(g)); });

test('toisto ja paikka', () => {
  const g = one({ shape: 'box', size: [1, 1, 1], round: 0, at: [5, 0.5, 0], repeat: { n: 4 } }); g.computeBoundingBox();
  near(g.boundingBox.max.x, 5.5, 0.01); near(g.boundingBox.min.z, -5.5, 0.01); near(volume(g), 4, 0.01);
});
test('leijuva osa huomataan', () => {
  const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'a', mat: 'a', shape: 'box', size: [4, 4, 4], at: [0, 2, 0] }, { id: 'b', name: 'Nuppi', mat: 'a', shape: 'box', size: [1, 1, 1], at: [0, 9, 0] }] });
  assert.deepEqual(measure(build(recipe, () => 0).parts).floating, ['Nuppi']);
});
test('rikkinäinen ohje ei kaada', () => {
  const { recipe, warnings } = clean({ parts: [null, { shape: 'kuutio' }, { shape: 'lathe', profile: [['a', 2]] }, { shape: 'box', size: 'x', mat: 'puuttuu' }] });
  assert.equal(recipe.parts.length, 1); assert.ok(warnings.length >= 3); assert.equal(build(recipe, () => 0).errors.length, 0);
});
test('muutos korvaa, lisää ja poistaa', () => {
  const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'g', shape: 'group', parts: [{ id: 'x', mat: 'a', shape: 'box', size: [1, 1, 1] }, { id: 'y', mat: 'a', shape: 'box', size: [1, 1, 1] }] }] });
  const r = patch(recipe, { remove: ['y'], materials: { b: { color: '#ff0000' } }, parts: [{ id: 'x', mat: 'b', shape: 'box', size: [2, 2, 2] }, { id: 'z', mat: 'a', shape: 'box', size: [1, 1, 1] }] }).recipe;
  assert.deepEqual(r.parts[0].parts.map(p => p.id), ['x']); assert.equal(r.parts[0].parts[0].size[0], 2); assert.equal(r.parts[1].id, 'z'); assert.equal(recipe.parts[0].parts.length, 2);
});
test('keskeneräinen JSON', () => {
  const t = '```json\n{"name":"A","materials":{"m":{"color":"#fff"}},"parts":[{"id":"a","shape":"box","size":[1,2,3]},{"id":"b","sha';
  assert.equal(partial(t).parts.length, 1); assert.equal(partial('{"name":"'), null);
});
test('tunnus', () => assert.equal(slug('Yö-lyhty, 2 kpl'), 'yo-lyhty-2-kpl'));
test('koon muutos', () => {
  for (const [name, [part]] of Object.entries(solids)) { const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'p', mat: 'a', at: [1, 2, 3], ...part }] }), h = r => measure(build(r, () => 4).parts).size; const a = h(recipe), b = h(resize(recipe, 2)); for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(b[k] / a[k] - 2) < 0.03, `${name} ${k} ${b[k] / a[k]}`); }
});

test('verkko tihenee koon mukaan, eikä pieni osa tai hieno punos räjäytä kolmiomäärää', () => {
  const knob = { id: 'n', mat: 'a', shape: 'lathe', smooth: false, round: 0.05, profile: [[0, 0], [1, 0], [1, 1], [0, 1]] }, coil = [[0, 0]]; for (let i = 0; i < 20; i++) coil.push([15, i * 1.5 + 0.1, 0.05], [15.5, i * 1.5 + 0.8]); coil.push([14.5, 30.1, 0.05], [14.5, 1], [0, 1]);
  const tris = (parts, s) => measure(build(clean({ size_cm: { w: s, h: s, d: s }, materials: { a: {} }, parts }).recipe, () => 4).parts).tris;
  const near = tris([knob], 2), far = tris([knob], 40), basket = tris([{ id: 'k', mat: 'a', shape: 'lathe', profile: coil }], 31); assert.ok(far < near / 2, `${near} → ${far}`); assert.ok(basket < 25000, 'kori ' + basket);
  const heavy = tris([{ id: 'k', mat: 'a', shape: 'lathe', profile: coil, flute: [96, 0.1] }, { id: 'l', mat: 'a', shape: 'lathe', at: [40, 0, 0], profile: coil, flute: [96, 0.1] }], 31); assert.ok(heavy < 60000, 'raskas ' + heavy);
});
