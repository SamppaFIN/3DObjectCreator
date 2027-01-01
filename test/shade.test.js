import { test } from 'node:test'; import assert from 'node:assert/strict';
import { build, measure } from '../site/geometry.js'; import { clean } from '../site/recipe.js'; import { shade } from '../site/shade.js';
test('astian sisäpohja on tummempi kuin ulkopinta', () => {
  const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'k', mat: 'a', shape: 'lathe', round: 0.1, profile: [[0, 0, 0], [4, 0, 0.3], [4, 9, 0.1], [3.7, 9, 0.1], [3.7, 0.5, 0.3], [0, 0.5, 0]] }] }), { parts } = build(recipe, () => 4), t = performance.now(); shade(parts, measure(parts), () => true);
  const g = parts[0].geometry, p = g.attributes.position, c = g.attributes.color, avg = f => { let s = 0, n = 0; for (let i = 0; i < p.count; i++) if (f(Math.hypot(p.getX(i), p.getZ(i)), p.getY(i))) { s += c.getX(i); n++; } return s / n; };
  const inside = avg((r, y) => r < 2 && y > 0.4), outside = avg((r, y) => r > 3.95 && y > 3); assert.ok(inside < 0.65 && outside > 0.93, `sisällä ${inside.toFixed(2)}, ulkona ${outside.toFixed(2)}`); assert.ok(performance.now() - t < 1500);
});
test('kuvio ei veny pohjan keskellä', () => {
  const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'k', mat: 'a', shape: 'lathe', smooth: false, profile: [[0, 0], [4, 0], [4, 9], [0, 9]] }] }), g = build(recipe, () => 5).parts[0].geometry, p = g.attributes.position, u = g.attributes.uv, I = g.index.array; let worst = 1;
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]].map(e => e.map(k => I[i + k]))) { const d = Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b)), q = Math.hypot(u.getX(a) - u.getX(b), u.getY(a) - u.getY(b)) * 5; if (d > 0.05) worst = Math.max(worst, q / d, d / Math.max(q, 1e-6)); } assert.ok(worst < 1.6, 'suurin venymä ' + worst);
});
test('toisen osan sisään jäävä pää ei tummenna vartta', () => {
  const { recipe } = clean({ materials: { a: {} }, parts: [{ id: 'j', mat: 'a', shape: 'box', size: [6, 6, 6], at: [0, 3, 0] }, { id: 'v', mat: 'a', shape: 'tube', r: 0.5, path: [[0, 4, 0], [0, 30, 0]] }, { id: 'b', mat: 'a', shape: 'box', size: [2, 26, 2], at: [2, 18, 2] }] }), { parts } = build(recipe, () => 4); shade(parts, measure(parts), () => true);
  const mid = g => { const p = g.attributes.position, c = g.attributes.color; let s = 0, n = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 15 && p.getY(i) < 26) { s += c.getX(i); n++; } return n ? s / n : null; }; assert.ok(mid(parts[1].geometry) > 0.8, String(mid(parts[1].geometry)));
  const c = parts[2].geometry.attributes.color; let m = 0; for (let i = 0; i < c.count; i++) m += c.getX(i); assert.ok(m / c.count > 0.72, String(m / c.count));
});
test('reunuksen varjo ei tummenna eikä läikitä laajaa taulua', () => {
  const ring = { id: 'r', mat: 'a', shape: 'lathe', at: [0, 15, 0], rot: [90, 0, 0], profile: [[13.7, -2.2], [15, -2.2], [15, 2.2], [13.7, 2.2], [13.7, -2.2]] }, mark = { id: 'm', mat: 'a', shape: 'box', size: [0.4, 1.3, 0.2], at: [0, 26, 0.7], repeat: null };
  for (const dial of [{ id: 't', mat: 'a', shape: 'extrude', circle: 13.85, depth: 0.3, bevel: 0.03, at: [0, 15, 0.45] }, { id: 't', mat: 'a', shape: 'lathe', smooth: false, round: 0.03, at: [0, 15, 0], rot: [90, 0, 0], profile: [[0, 0.3], [13.97, 0.3], [13.97, 0.6], [0, 0.6]] }]) {
    const { recipe } = clean({ materials: { a: {} }, parts: [ring, dial, mark] }), { parts } = build(recipe, () => 4); shade(parts, measure(parts), () => true);
    // Näkyvä etupinta säteen mukaan: keskusta pysyy vaaleana, ja reunaa kohti saa tummua vain tasaisesti joka suuntaan
    const g = parts[1].geometry, p = g.attributes.position, c = g.attributes.color, I = g.index.array, by = {}; for (let t = 0; t < I.length; t += 3) { const k = [I[t], I[t + 1], I[t + 2]], [a, b, d] = k, s = (p.getX(b) - p.getX(a)) * (p.getY(d) - p.getY(a)) - (p.getX(d) - p.getX(a)) * (p.getY(b) - p.getY(a)); if (s > 0.5) for (const i of k) (by[Math.hypot(p.getX(i), p.getY(i) - 15).toFixed(1)] ||= []).push(c.getX(i)); }
    assert.ok(Object.keys(by).length); for (const [r, v] of Object.entries(by)) { if (r > 13.6 && dial.shape === 'lathe') continue; // kehyksen alla piilossa
      const lo = Math.min(...v), hi = Math.max(...v), m = `${dial.shape} r ${r}: ${lo.toFixed(2)}–${hi.toFixed(2)}`; assert.ok(hi - lo < 0.1, m); if (r < 11.5 || dial.shape === 'extrude') assert.ok(lo > 0.85, m); }
  }
});
