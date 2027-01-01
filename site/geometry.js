// Geometriamoottori: muuttaa rakennusohjeen osat kolmioverkoiksi. Kaikki pinnat syntyvät ruudukosta (grid) tai kolmioidusta ääriviivasta.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from './vendor/BufferGeometryUtils.js';

const TAU = Math.PI * 2, { sin, cos, abs, max, min, hypot, round, floor, ceil, PI } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
// Sallittu poikkeama oikeasta kaaresta (cm). Määräytyy koko esineen koosta, jotta pienet osat eivät saa turhaan tiheää verkkoa.
let tol = 0.005, coarse = 1;
const BUDGET = 60000;
const arcs = (r, turn, lo, hi) => min(hi, max(lo, ceil(turn / (2 * Math.acos(max(0.5, 1 - tol / max(r, 1e-6)))))));
const spow = (v, e) => Math.sign(v) * abs(v) ** e;

/* ---------- Käyrät ---------- */
function catmull(P, closed, per) {
  const n = P.length, out = [], at = i => (closed ? P[(i + n) % n] : P[i]), dim = P[0].length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p1 = at(i), p2 = at(i + 1), refl = (a, b) => a.map((v, k) => 2 * v - b[k]);
    const p0 = closed || i > 0 ? at(i - 1) : refl(p1, p2), p3 = closed || i < n - 2 ? at(i + 2) : refl(p2, p1);
    const d = (a, b) => max(1e-4, Math.sqrt(hypot(...a.map((v, k) => v - b[k])))), t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const steps = typeof per === 'function' ? per(p1, p2) : per;
    for (let s = 0; s < steps; s++) {
      const t = lerp(t1, t2, s / steps), q = [];
      for (let k = 0; k < dim; k++) {
        const a1 = (t1 - t) / t1 * p0[k] + t / t1 * p1[k], a2 = (t2 - t) / (t2 - t1) * p1[k] + (t - t1) / (t2 - t1) * p2[k], a3 = (t3 - t) / (t3 - t2) * p2[k] + (t - t2) / (t3 - t2) * p3[k];
        const b1 = (t2 - t) / t2 * a1 + t / t2 * a2, b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3;
        q.push((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2);
      }
      out.push(q);
    }
  }
  if (!closed) out.push(P[n - 1].slice());
  return out;
}
const len = l => l.reduce((s, p, i) => (i ? s + hypot(...p.map((v, k) => v - l[i - 1][k])) : 0), 0);
// Poistaa käyrältä pisteet, joita ilman muoto ei näkyvästi muutu (Douglas–Peucker).
function thin(l, eps) {
  const keep = new Uint8Array(l.length); keep[0] = keep[l.length - 1] = 1;
  for (const q = [[0, l.length - 1]]; q.length;) {
    const [a, b] = q.pop(), A = l[a], d = l[b].map((v, k) => v - A[k]), L = d.reduce((s, v) => s + v * v, 0); let far = eps, at = -1;
    for (let i = a + 1; i < b; i++) { const w = l[i].map((v, k) => v - A[k]), t = L ? min(1, max(0, w.reduce((s, v, k) => s + v * d[k], 0) / L)) : 0, e = hypot(...w.map((v, k) => v - d[k] * t)); if (e > far) { far = e; at = i; } }
    if (at > 0) { keep[at] = 1; q.push([a, at], [at, b]); }
  }
  return l.filter((_, i) => keep[i]);
}
function trim(l, d) { // leikkaa matkan d käyrän alusta
  for (let i = 1; i < l.length; i++) { const s = hypot(...l[i].map((v, k) => v - l[i - 1][k])); if (s > d) return [l[i].map((v, k) => lerp(l[i - 1][k], v, d / s)), ...l.slice(i)]; d -= s; }
  return l.slice(-1);
}
// Pisteet [..., kulman säde]. Pehmeässä käyrässä piste ilman sädettä on käyrän piste ja säteellinen piste on kulma.
// Suorassa murtoviivassa jokainen piste on kulma. Palauttaa pisteet; sharp kertoo kohdat, joissa pinta taittuu terävästi.
export function curve(points, dim, { smooth, closed, round: R = 0, per = 7 }) {
  let P = points.filter((p, i) => !i || hypot(...p.slice(0, dim).map((v, k) => v - points[i - 1][k])) > 1e-5);
  if (closed && P.length > 2 && hypot(...P[0].slice(0, dim).map((v, k) => v - P.at(-1)[k])) < 1e-5) P = P.slice(0, -1);
  const isC = p => !smooth || p.length > dim, rad = p => (p.length > dim ? p[dim] : R), xy = p => p.slice(0, dim);
  const first = P.findIndex(isC);
  if (closed && first < 0) { const q = catmull(P.map(xy), true, per), c = thin([...q, q[0]], tol * (dim > 2 ? 0.25 : 1.2)).slice(0, -1); return { pts: c, sharp: new Set(), closed: true }; }
  if (closed) P = [...P.slice(first), ...P.slice(0, first + 1)];
  const runs = [], corners = []; let run = [xy(P[0])];
  for (let i = 1; i < P.length; i++) { run.push(xy(P[i])); if (i === P.length - 1 || isC(P[i])) { runs.push(run.length > 2 ? thin(catmull(run, false, per), tol * (dim > 2 ? 0.25 : 1.2)) : run); corners.push(rad(P[i])); run = [xy(P[i])]; } }
  const L = runs.map(len), n = runs.length, cut = i => min(corners[i], 0.45 * L[i], 0.45 * L[(i + 1) % n]);
  const out = [], sharp = new Set();
  const body = runs.map((r, i) => { let q = r; const a = i || closed ? cut((i - 1 + n) % n) : 0, b = i < n - 1 || closed ? cut(i) : 0; if (a > 1e-4) q = trim(q, a); if (b > 1e-4) q = trim(q.slice().reverse(), b).reverse(); return q; });
  for (let i = 0; i < n; i++) {
    out.push(...body[i]);
    if (i === n - 1 && !closed) break;
    const c = runs[i].at(-1), a = body[i].at(-1), b = body[(i + 1) % n][0];
    if (cut(i) > 1e-4) for (let m = arcs(cut(i), PI / 2, 1, 9), j = 1; j < m; j++) { const t = j / m; out.push(a.map((v, k) => (1 - t) ** 2 * v + 2 * t * (1 - t) * c[k] + t * t * b[k])); }
    else sharp.add(out.length - 1);
  }
  return { pts: out, sharp, closed: !!closed };
}

/* ---------- Ruudukko ---------- */
// rows: [{p:[[x,y,z]...], v, split}] ; rivit kulkevat alhaalta ylös ja sarakkeet vastapäivään ylhäältä katsottuna, jolloin normaali osoittaa ulos.
function grid(rows, us, wrapU, wrapV = false, tile = 0) {
  if (tile) rows = level(rows, tile);
  const R = rows.length, C = us.length, pos = [], nor = [], uv = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3();
  const same = (i, k) => hypot(...rows[i].p[0].map((v, d) => v - rows[k].p[0][d])) < 1e-6 && hypot(...rows[i].p[C >> 1].map((v, d) => v - rows[k].p[C >> 1][d])) < 1e-6;
  const join = i => rows[i].seam || !(rows[i].split || same(i, i + 1)); // saako riviltä i jatkaa pehmeästi riville i+1
  const tiny = i => hypot(...rows[i].p[0].map((v, d) => v - rows[i].p[C >> 1][d])) < 1e-6 && hypot(...rows[i].p[0].map((v, d) => v - rows[i].p[C >> 2][d])) < 1e-6;
  const pole = rows.map((_, i) => tiny(i));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const p = rows[i].p[j]; pos.push(...p); uv.push(...(rows[i].flat ? [p[0] / tile, -p[2] / tile] : [us[j], rows[i].v]));
    const lo = i > 0 ? (join(i - 1) ? i - (rows[i - 1].seam ? 2 : 1) : i) : wrapV ? R - 2 : i, hi = i < R - 1 ? (join(i) ? i + (rows[i].seam ? 2 : 1) : i) : wrapV ? 1 : i;
    a.fromArray(rows[hi].p[j]).sub(t.fromArray(rows[lo].p[j]));
    const q = pole[i] ? (i < R - 1 && !pole[i + 1] && hi > i ? i + 1 : max(0, i - 1)) : i;
    const jl = j > 0 ? j - 1 : wrapU ? C - 2 : 0, jh = j < C - 1 ? j + 1 : wrapU ? 1 : C - 1;
    b.fromArray(rows[q].p[jh]).sub(t.fromArray(rows[q].p[jl]));
    b.cross(a).normalize(); if (!b.lengthSq()) b.set(0, 1, 0); nor.push(b.x, b.y, b.z);
  }
  for (let i = 0; i < R - 1; i++) { if (same(i, i + 1)) continue; for (let j = 0; j < C - 1; j++) {
    const k = i * C + j, A = [k, k + 1, k + C + 1], B = [k, k + C + 1, k + C];
    if (!pole[i]) idx.push(...A); if (!pole[i + 1]) idx.push(...B);
  } }
  return geo(pos, nor, uv, idx);
}
// Lähes vaakasuorat kohdat (pohja, kannen päällys) kuvioidaan ylhäältä päin, jotta kuvio ei kutistu viivoiksi keskelle.
function level(rows, tile) {
  const C = rows[0].p.length >> 1, wide = r => hypot(r.p[0][0] - r.p[C][0], r.p[0][2] - r.p[C][2]) / 2, W = rows.map(wide), big = max(...W), n = rows.length;
  const lie = rows.map((r, i) => i < n - 1 && abs(W[i + 1] - W[i]) > 1e-6 && abs(rows[i + 1].p[0][1] - r.p[0][1]) < 0.3 * abs(W[i + 1] - W[i])), out = [];
  for (let i = 0; i < n - 1; i++) { if (!lie[i]) continue; let j = i; while (j < n - 1 && (lie[j] || W[j + 1] === W[j])) j++; const ok = abs(W[j] - W[i]) > big * 0.25; for (let k = i; k < j; k++) lie[k] = ok; i = j; }
  rows.forEach((r, i) => { const a = i > 0 && lie[i - 1], b = lie[i]; if (i && i < n - 1 && a !== b && !r.split && !(rows[i - 1].split)) out.push({ ...r, flat: a, seam: true }, { ...r, flat: b }); else out.push({ ...r, flat: i < n - 1 && !(r.split && a) ? b : a }); });
  return out;
}
function geo(pos, nor, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// Terävässä kulmassa sama piste on kahdesti peräkkäin, jotta kummallakin puolella on oma normaalinsa.
const spread = c => { const o = c.pts.map((p, i) => ({ p, split: c.sharp.has(i) })); if (c.closed) o.push({ p: c.pts[0] }); return o; };
// Pitkään suoraan seinään lisätään rivejä, jotta varjostus näkyy siinä pehmeänä.
const fine = o => { const L = o.reduce((s, q, i) => (i ? s + hypot(...q.p.map((v, k) => v - o[i - 1].p[k])) : 0), 0) / 12; return o.flatMap((q, i) => { const b = o[i + 1]; if (!b) return [q]; const m = min(5, floor(hypot(...q.p.map((v, k) => v - b.p[k])) / L)); return [q, ...Array.from({ length: m }, (_, k) => ({ p: q.p.map((v, d) => lerp(v, b.p[d], (k + 1) / (m + 1))) }))]; }); };
const segs = (r, lo = 12, hi = 80) => 2 * ceil(arcs(r, TAU, lo, hi) / 2);
// uv: fit = 0..1 koko osan yli, muuten senttimetrit / kuvion koko
// Palauttaa u-koordinaatin funktiona. Jos kuvio ei mahdu ympäri kokonaisena, se peilataan, jolloin se ei veny eikä saumaa näy.
const wrapU = (girth, tile) => { if (!tile) return u => u; const k = girth / tile; return k >= 2 ? u => u * round(k) : u => (0.5 - abs(u - 0.5)) * k; };

/* ---------- Muodot ---------- */
const make = {
  lathe(p, tile) {
    let P = p.profile.slice(), e = 1e-3; const onAxis = q => q[0] < e;
    if (!onAxis(P[0]) && onAxis(P.at(-1))) P = [[0, P[0][1]], ...P.map((q, i) => (i ? q : [q[0], q[1], q[2] ?? p.round]))];
    else if (onAxis(P[0]) && !onAxis(P.at(-1))) P = [...P.map((q, i) => (i < P.length - 1 ? q : [q[0], q[1], q[2] ?? p.round])), [0, P.at(-1)[1]]];
    const closed = !onAxis(P[0]); // rengasmainen poikkileikkaus
    if (closed && P.length < 3) { const [a, b] = P; P = [a, b, [max(0, b[0] - 0.2), b[1], 0.05], [max(0, a[0] - 0.2), a[1], 0.05]].map(q => [q[0], q[1], 0.05]); }
    let area = 0; P.forEach((q, i) => { const r = P[(i + 1) % P.length]; area += q[0] * r[1] - r[0] * q[1]; }); if (area < 0) P.reverse();
    const c = curve(P, 2, { smooth: p.smooth, closed, round: p.round, per: (a, b) => min(9, max(3, ceil(hypot(a[0] - b[0], a[1] - b[1]) * 1.2))) });
    const rows = fine(spread(c)), rMax = max(...P.map(q => q[0])), [fl, fd, ft] = p.flute && !(coarse > 1 && p.flute[0] > 60) ? p.flute : [0, 0], N = fl ? max(segs(rMax), fl * (fl > 60 ? 3 : arcs(rMax / fl, PI / 2, 2, 3) * 2)) : segs(rMax);
    const arc = p.arc ? [p.arc[0] * PI / 180, p.arc[1] * PI / 180] : [PI, TAU], us = Array.from({ length: N + 1 }, (_, j) => j / N), full = abs(abs(arc[1]) - TAU) < 1e-3;
    const k = wrapU(rMax * abs(arc[1]), tile), y0 = min(...P.map(q => q[1])), y1 = max(...P.map(q => q[1])); let s = 0, last = rows[0].p;
    return grid(rows.map(q => { s += hypot(q.p[0] - last[0], q.p[1] - last[1]); last = q.p; const [r, y] = q.p;
      return { split: q.split, v: tile ? s / tile : (y - y0) / (y1 - y0 || 1), p: us.map(u => { const a = arc[0] + u * arc[1], f = fl && r > e ? fd * (ft === 'sharp' ? 1 - abs(sin(a * fl / 2)) : 0.5 - 0.5 * cos(a * fl)) * min(1, r / (rMax * 0.25)) : 0, R = max(0, r - f); return [R * sin(a), y, R * cos(a)]; }) }; }), us.map(k), full, closed && !c.sharp.has(c.pts.length - 1), tile);
  },
  box(p, tile) {
    const h = p.size.map(v => v / 2), r = min(p.round, ...h.map(v => v * 0.999)), K = r > 1e-3 ? arcs(r, PI / 4, 1, 6) : 0, fine = p.wobble || p.twist ? 14 : 1, out = [];
    const line = H => { const a = []; for (let i = 0; i <= K; i++) a.push(-H + r * (K ? 1 - Math.tan((1 - i / K) * PI / 4) : 0)); for (let i = 1; i < fine; i++) a.push(lerp(-H + r, H - r, i / fine)); for (let i = K; i >= 0; i--) a.push(H - r * (K ? 1 - Math.tan((1 - i / K) * PI / 4) : 0)); return a.filter((v, i) => !i || v - a[i - 1] > 1e-6); };
    for (const [ax, sg, ui, us, vi] of [[2, 1, 0, 1, 1], [2, -1, 0, -1, 1], [0, 1, 2, -1, 1], [0, -1, 2, 1, 1], [1, 1, 0, 1, 2], [1, -1, 0, 1, 2]]) {
      const U = line(h[ui]), V = line(h[vi]), vs = ax === 1 ? -sg : 1, pos = [], nor = [], uv = [], idx = [], C = U.length;
      for (const v of V) for (const u of U) {
        const q = [0, 0, 0]; q[ax] = sg * h[ax]; q[ui] = us * u; q[vi] = vs * v;
        const c = q.map((x, i) => max(-h[i] + r, min(h[i] - r, x))), d = q.map((x, i) => x - c[i]), l = hypot(...d), n = l > 1e-9 ? d.map(x => x / l) : [0, 1, 2].map(i => (i === ax ? sg : 0));
        pos.push(...(l > 1e-9 ? c.map((x, i) => x + n[i] * r) : q)); nor.push(...n); uv.push(tile ? (u + h[ui]) / tile : (u + h[ui]) / p.size[ui], tile ? (v + h[vi]) / tile : (v + h[vi]) / p.size[vi]);
      }
      for (let i = 0; i < V.length - 1; i++) for (let j = 0; j < C - 1; j++) { const k = i * C + j; idx.push(k, k + 1, k + C + 1, k, k + C + 1, k + C); }
      out.push(geo(pos, nor, uv, idx));
    }
    return mergeGeometries(out);
  },
  ellipsoid(p, tile) {
    const [w, h, d] = p.size.map(v => v / 2), e = 2 / p.sq, N = segs(max(w, d), 12, 64), M = round(N / 2), us = Array.from({ length: N + 1 }, (_, j) => j / N), k = wrapU(PI * (w + d), tile);
    return grid(Array.from({ length: M + 1 }, (_, i) => { const t = -PI / 2 + PI * i / M, c = i && i < M ? spow(cos(t), e) : 0; return { v: tile ? (i / M) * (h * 3) / tile : i / M, p: us.map(u => { const a = u * TAU + PI; return [w * c * spow(sin(a), e), h * spow(sin(t), e), d * c * spow(cos(a), e)]; }) }; }), us.map(k), true);
  },
  extrude(p, tile) {
    const circ = (x, y, r) => Array.from({ length: segs(r, 12, 80) }, (_, i, a) => [x + r * cos(i / segs(r, 12, 80) * TAU), y + r * sin(i / segs(r, 12, 80) * TAU)]);
    const loop = (o, ccw) => {
      let c = o.circle != null ? { pts: Array.isArray(o.circle) ? circ(...o.circle) : circ(0, 0, o.circle), sharp: new Set(), closed: true } : curve(o.rect ? [[-o.rect[0] / 2, -o.rect[1] / 2], [o.rect[0] / 2, -o.rect[1] / 2], [o.rect[0] / 2, o.rect[1] / 2], [-o.rect[0] / 2, o.rect[1] / 2]] : o.points, 2, { smooth: o.smooth, closed: true, round: o.round, per: 7 });
      let q = c.pts.filter((a, i) => { const b = c.pts[(i + 1) % c.pts.length]; return hypot(a[0] - b[0], a[1] - b[1]) > 1e-5; });
      const A = q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0); return A > 0 === ccw ? q : q.reverse();
    };
    const outer = loop(p, true), holes = p.holes.map(h => loop(h, false)), b = min(p.bevel, p.depth / 2 * 0.98), H = p.depth / 2, K = b > 1e-3 ? arcs(b, PI / 2, 1, 4) : 0;
    const xs = outer.map(q => q[0]), ys = outer.map(q => q[1]), x0 = min(...xs), y0 = min(...ys), W = max(...xs) - x0 || 1, Y = max(...ys) - y0 || 1;
    const map = (x, y, back) => (tile ? [(back ? -x : x) / tile, y / tile] : [back ? 1 - (x - x0) / W : (x - x0) / W, (y - y0) / Y]);
    // Sisäänpäin siirto kulmanpuolittajaa pitkin
    const inset = (l, d) => l.map((q, i) => { const a = l[(i - 1 + l.length) % l.length], c = l[(i + 1) % l.length], e1 = [q[0] - a[0], q[1] - a[1]], e2 = [c[0] - q[0], c[1] - q[1]], l1 = hypot(...e1), l2 = hypot(...e2), n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2], m = [n1[0] + n2[0], n1[1] + n2[1]], s = 2 / max(0.35, m[0] ** 2 + m[1] ** 2); return [q[0] + m[0] * s * d, q[1] + m[1] * s * d]; });
    const out = [], lay = []; for (let i = 0; i <= K; i++) { const t = K ? i / K * PI / 2 : 0; lay.push([b * (1 - sin(t)), -H + b * (1 - cos(t))]); } if (!K) lay[0] = [0, -H]; lay.push(...lay.map(([d, z]) => [d, -z]).reverse());
    for (const l of [outer, ...holes]) {
      const rings = lay.map(([d, z]) => ({ z, q: d > 1e-6 ? inset(l, d) : l })), n = l.length, cum = [0]; l.forEach((q, i) => cum.push(cum[i] + hypot(q[0] - l[(i + 1) % n][0], q[1] - l[(i + 1) % n][1])));
      const k = tile ? max(1, round(cum[n] / tile)) / cum[n] : 0, pos = [], nor = [], uv = [], idx = [];
      // Jyrkkä kulma (yli 35°) jaetaan kahdeksi sarakkeeksi
      const cols = []; for (let i = 0; i <= n; i++) { const a = l[(i - 1 + n) % n], q = l[i % n], c = l[(i + 1) % n], A = Math.atan2(q[1] - a[1], q[0] - a[0]), C = Math.atan2(c[1] - q[1], c[0] - q[0]); let d = C - A; while (d > PI) d -= TAU; while (d < -PI) d += TAU; if (abs(d) > 0.6) { if (i) cols.push([i, A]); if (i < n) cols.push([i, C]); } else cols.push([i, A + d / 2]); }
      const g = rings.map((r, ri) => { const tilt = K ? (ri <= K ? -cos(ri / K * PI / 2) : cos((rings.length - 1 - ri) / K * PI / 2)) : 0, s = Math.sqrt(1 - tilt * tilt); for (const [i, an] of cols) { const q = r.q[i % n]; pos.push(q[0], q[1], r.z); nor.push(sin(an) * s, -cos(an) * s, tilt); uv.push(...(tile ? [cum[i] * k, r.z / tile] : map(q[0], q[1], r.z < 0))); } return cols.length; })[0];
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < g - 1; j++) { if (cols[j][0] === cols[j + 1][0]) continue; const a = i * g + j; idx.push(a, a + 1, a + g + 1, a, a + g + 1, a + g); }
      out.push(geo(pos, nor, uv, idx));
    }
    const V = l => l.map(q => new THREE.Vector2(...q)), co = b > 1e-3 ? inset(outer, b) : outer, ch = holes.map(h => (b > 1e-3 ? inset(h, b) : h)), flat = [co, ...ch].flat(), tri = THREE.ShapeUtils.triangulateShape(V(co), ch.map(V));
    for (const s of [1, -1]) out.push(geo(flat.flatMap(q => [q[0], q[1], s * H]), flat.flatMap(() => [0, 0, s]), flat.flatMap(q => map(q[0], q[1], s < 0)), tri.flatMap(t => (s > 0 ? t : [t[0], t[2], t[1]]))));
    return mergeGeometries(out);
  },
  tube(p, tile) {
    const src = p.path.map((q, i) => [q[0], q[1], q[2], ...(q.length > 3 ? [q[3]] : [])]), rad = Array.isArray(p.r) ? p.r : [p.r];
    const c = curve(src, 3, { smooth: p.smooth, closed: p.closed, round: max(...rad) * 2, per: (a, b) => min(14, max(4, ceil(hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / max(0.2, max(...rad)) * 1.5))) });
    let P = c.pts.filter((q, i) => !i || hypot(...q.map((v, k) => v - c.pts[i - 1][k])) > 1e-5); if (p.closed) P = [...P, P[0]];
    if ((p.twist || p.wobble || rad.length > 2) && P.length < 12) P = P.flatMap((q, i) => (i < P.length - 1 ? [0, 1, 2, 3, 4, 5].map(k => q.map((v, d) => lerp(v, P[i + 1][d], k / 6))) : [q]));
    P = fine(P.map(p => ({ p }))).map(q => q.p);
    const n = P.length, v3 = q => new THREE.Vector3(...q), T = P.map((q, i) => v3(P[i < n - 1 ? i + 1 : p.closed ? 1 : i]).sub(v3(P[i ? i - 1 : p.closed ? n - 2 : 0])).normalize());
    // Tason normaali pitää litteän nauhan leveyden oikeassa suunnassa
    const pn = new THREE.Vector3(); for (let i = 0; i < n; i++) pn.add(v3(P[i]).sub(v3(P[0])).cross(v3(P[(i + 1) % n]).sub(v3(P[0])))); const total = len(P); if (pn.length() < 1e-3 * total * total) { pn.set(0, 0, 1); if (abs(T[0].z) > 0.9) pn.set(1, 0, 0); } pn.normalize();
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + v3(P[i]).distanceTo(v3(P[i - 1])));
    // Säteet on annettu reitin pisteille: paikka haetaan lähimmän pisteen mukaan
    let marks = null; if (rad.length > 1) { let from = 0; marks = src.map(q => { let bi = from, bd = 1e9; for (let i = from; i < n; i++) { const d = hypot(P[i][0] - q[0], P[i][1] - q[1], P[i][2] - q[2]); if (d < bd - 1e-9) { bd = d; bi = i; } } from = bi; return cum[bi]; }); if (rad.length !== marks.length) marks = rad.map((_, i) => total * i / (rad.length - 1)); }
    const rAt = s => { if (!marks) return rad[0]; let i = 0; while (i < marks.length - 2 && s > marks[i + 1]) i++; const t = max(0, min(1, (s - marks[i]) / (marks[i + 1] - marks[i] || 1))); return lerp(rad[i], rad[i + 1], t * t * (3 - 2 * t)); };
    const R = max(...rad), N = p.section ? 36 : segs(R, 8, 28), us = Array.from({ length: N + 1 }, (_, j) => j / N), rows = []; let N0 = null;
    const frames = T.map((t, i) => { let b = p.section ? pn.clone() : N0 ? N0.clone() : pn.clone(); b.addScaledVector(t, -b.dot(t)); if (b.lengthSq() < 1e-6) b.set(t.y, t.z, t.x).cross(t); b.normalize(); N0 = b; return [b, b.clone().cross(t).normalize()]; });
    if (p.closed && !p.section) { const d = Math.atan2(frames[0][0].dot(frames[n - 1][1]), frames[0][0].dot(frames[n - 1][0])); frames.forEach(([a, b], i) => { const w = d * cum[i] / total, x = a.clone().multiplyScalar(cos(w)).addScaledVector(b, sin(w)); frames[i] = [x, x.clone().cross(T[i]).normalize()]; }); }
    const ring = (i, k, off) => { const [a, b] = frames[i], s = rAt(cum[i]), e = 2 / (p.sq || 2), A = (p.section ? p.section[0] / 2 * s / (rad[0] || 1) : s) * k, B = (p.section ? p.section[1] / 2 * s / (rad[0] || 1) : s) * k; return us.map(u => { const t = -u * TAU, x = A * spow(cos(t), e), y = B * spow(sin(t), e); return [0, 1, 2].map(d => P[i][d] + a.getComponent(d) * x + b.getComponent(d) * y + T[i].getComponent(d) * off); }); };
    const k = wrapU(TAU * (p.section ? (p.section[0] + p.section[1]) / 4 : R), tile), vv = s => (tile ? s / tile : s / total), capR = i => (p.section ? min(...p.section) / 2 : rAt(cum[i]));
    if (!p.closed) { if (p.cap === 'round') for (let q = 0; q < 5; q++) { const t = q / 5 * PI / 2; rows.push({ p: ring(0, sin(t), -capR(0) * cos(t)), v: vv(-capR(0) * cos(t)) }); } else rows.push({ p: ring(0, 0, 0), v: 0 }, { p: ring(0, 1, 0), v: 0, split: true }); }
    for (let i = 0; i < n; i++) rows.push({ p: ring(i, 1, 0), v: vv(cum[i]) });
    if (!p.closed) { if (p.cap === 'round') for (let q = 1; q <= 5; q++) { const t = q / 5 * PI / 2; rows.push({ p: ring(n - 1, q === 5 ? 0 : cos(t), capR(n - 1) * sin(t)), v: vv(total + capR(n - 1) * sin(t)) }); } else rows.push({ p: ring(n - 1, 1, 0), v: vv(total) }, { p: ring(n - 1, 0, 0), v: vv(total) }); if (p.cap !== 'round') rows[rows.length - 3].split = true; }
    return grid(rows, us.map(k), true, p.closed);
  },
  loft(p, tile) {
    const keys = ['y', 'w', 'd', 'sq', 'x', 'z', 'turn'], S = p.sections.map(s => keys.map(k => s[k]));
    let C = p.smooth && S.length > 2 ? catmull(S, false, 7) : S.length && (p.twist || p.wobble || S.some(s => s[6] !== S[0][6])) ? S.flatMap((s, i) => (i < S.length - 1 ? Array.from({ length: 8 }, (_, k) => s.map((v, d) => lerp(v, S[i + 1][d], k / 8))) : [s])) : S;
    C = C.map(c => c.map((v, i) => (i === 1 || i === 2 ? max(0.001, v) : i === 3 ? max(2, v) : v)));
    const hard = !p.smooth && C === S, at = y => { let i = 0; while (i < C.length - 2 && y > C[i + 1][0]) i++; const t = max(0, min(1, (y - C[i][0]) / (C[i + 1][0] - C[i][0] || 1))); return C[i].map((v, k) => lerp(v, C[i + 1][k], t)); };
    const wMax = max(...C.map(c => c[1])), dMax = max(...C.map(c => c[2])), N = min(96, max(40, segs(max(wMax, dMax) / 2, 40, 96))), us = Array.from({ length: N + 1 }, (_, j) => j / N), y0 = C[0][0], y1 = C.at(-1)[0], Hh = y1 - y0;
    // Kulmiin enemmän pisteitä, jotta suorakulmainen muoto pysyy terävänä
    const ring = (y, ins, k = 1) => { const c = at(y), w = max(0, c[1] / 2 - ins) * k, d = max(0, c[2] / 2 - ins) * k, e = 2 / c[3], tr = c[6] * PI / 180; return us.map(u => { const a = u * TAU + PI, x = w * spow(sin(a), e), z = d * spow(cos(a), e); return [c[4] + x * cos(tr) + z * sin(tr), y, c[5] - x * sin(tr) + z * cos(tr)]; }); };
    const r = min(p.round, Hh * 0.45, p.wall ? p.wall * 0.49 : 1e9, min(C[0][1], C[0][2]) * 0.45 || 1e9), rows = [], K = r > 1e-3 ? 4 : 0; let s = 0, lastP = null;
    const add = (y, ins, k, split) => { const q = ring(y, ins, k); if (lastP) s += hypot(...q[0].map((v, i) => v - lastP[i])); lastP = q[0]; rows.push({ p: q, v: tile ? s / tile : (y - y0) / (Hh || 1), split }); };
    add(y0, 0, 0); if (!K) add(y0, 0, 1, true);
    for (let i = 0; i <= K; i++) { const t = i / (K || 1) * PI / 2; if (K) add(y0 + r * (1 - cos(t)), r * (1 - sin(t)), 1); }
    if (!K) add(y0, 0, 1);
    for (const c of C) if (c[0] > y0 + r + 1e-4 && c[0] < y1 - r - 1e-4) { add(c[0], 0, 1, hard); if (hard) add(c[0], 0, 1); }
    if (!K) add(y1, 0, 1, true);
    for (let i = K; i >= 0; i--) { const t = i / (K || 1) * PI / 2; if (K) add(y1 - r * (1 - cos(t)), r * (1 - sin(t)), 1); }
    if (p.wall) {
      const W = p.wall, fy = min(y1 - 0.1, y0 + p.floor), fr = min(max(W, r * 2), (y1 - fy) * 0.4);
      if (!K) add(y1, 0, 1); for (let i = 0; i <= K; i++) { const t = i / (K || 1) * PI / 2; add(y1 - r * (1 - cos(t)), W - r * (1 - sin(t)), 1, !K); } if (!K) add(y1, W, 1);
      for (const c of C.slice().reverse()) if (c[0] < y1 - r - 1e-4 && c[0] > fy + fr + 1e-4) add(c[0], W, 1);
      for (let i = 0; i <= 4; i++) { const t = i / 4 * PI / 2; add(fy + fr * (1 - sin(t)), W + fr * (1 - cos(t)), 1); } add(fy, W + fr, 0);
    } else { if (!K) add(y1, 0, 1); add(y1, 0, 0); }
    return grid(rows, us.map(wrapU(2 * (wMax + dMax), tile)), true, false, tile);
  },
  cushion(p, tile) {
    const [w, h, d] = p.size, N = 28, out = [], us = Array.from({ length: N + 1 }, (_, j) => -cos(j / N * PI));
    for (const s of [1, -1]) out.push(grid(us.map(v => ({ v: tile ? v * h / 2 / tile : (v + 1) / 2, p: us.map(u => { const x = s * u, e = ((1 - x * x) * (1 - v * v)); return [w / 2 * x * (1 - p.pinch * (1 - v * v) * x * x), h / 2 * v * (1 - p.pinch * (1 - x * x) * v * v), s * d / 2 * e ** 0.42]; }) })), us.map(u => (tile ? u * w / 2 / tile : (u + 1) / 2)), false));
    return smoothWeld(mergeGeometries(out));
  },
  patch(p, tile) {
    const [w, h] = p.size, N = p.curve ? 24 : 1, us = Array.from({ length: N + 1 }, (_, j) => j / N);
    return grid([0, 1].map(v => ({ v: tile ? v * h / tile : v, p: us.map(u => { const x = (u - 0.5) * w; if (!p.curve) return [x, (v - 0.5) * h, 0]; const R = lerp(p.curve[0], p.curve[1], v), a = x / p.curve[0]; return [R * sin(a), (v - 0.5) * h, R * cos(a)]; }) })), us.map(u => (tile ? u * w / tile : u)), false);
  },
};

// Laskee normaalit uudelleen niin, että samassa pisteessä olevat kärjet saavat yhteisen normaalin.
function smoothWeld(g, keep) {
  const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); const tag = [];
  if (keep) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) tag.push(round(n.getX(i) * 1.4), round(n.getY(i) * 1.4), round(n.getZ(i) * 1.4)); q.setAttribute('tag', new THREE.Float32BufferAttribute(tag, 3)); }
  const key = i => { const p = g.attributes.position; return [p.getX(i), p.getY(i), p.getZ(i)].map(v => round(v * 2e3)).join() + (keep ? '|' + tag.slice(i * 3, i * 3 + 3) : ''); };
  q.computeVertexNormals(); const n = q.attributes.normal, ids = new Map(), sum = [], p = g.attributes.position, I = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), of = [];
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!ids.has(k)) { ids.set(k, sum.length); sum.push(new THREE.Vector3()); } of.push(ids.get(k)); }
  for (let i = 0; i < I.length; i += 3) { a.fromBufferAttribute(p, I[i]); b.fromBufferAttribute(p, I[i + 1]).sub(a); c.fromBufferAttribute(p, I[i + 2]).sub(a); b.cross(c); for (let k = 0; k < 3; k++) sum[of[I[i + k]]].add(b); }
  sum.forEach(v => v.normalize()); for (let i = 0; i < p.count; i++) n.setXYZ(i, sum[of[i]].x, sum[of[i]].y, sum[of[i]].z);
  g.setAttribute('normal', n); return g;
}
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise3 = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z); let s = 0; for (let i = 0; i < 8; i++) s += hash(X + (i & 1), Y + (i >> 1 & 1), Z + (i >> 2)) * (i & 1 ? u : 1 - u) * (i >> 1 & 1 ? v : 1 - v) * (i >> 2 ? w : 1 - w); return s * 2 - 1; };
function deform(g, p) {
  const P = g.attributes.position, N = g.attributes.normal; g.computeBoundingBox(); const { min: lo, max: hi } = g.boundingBox;
  if (p.twist) for (let i = 0; i < P.count; i++) { const a = (P.getY(i) - lo.y) / (hi.y - lo.y || 1) * p.twist * PI / 180, x = P.getX(i), z = P.getZ(i); P.setX(i, x * cos(a) + z * sin(a)); P.setZ(i, -x * sin(a) + z * cos(a)); }
  if (p.wobble) { const [A, s] = p.wobble; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), d = (k) => A * (noise3(x / s + k, y / s + k * 2, z / s - k) + 0.4 * noise3(x / s * 2.3 - k, y / s * 2.3, z / s * 2.3 + k)); P.setXYZ(i, x + d(11), y + d(23), z + d(37)); } }
  return smoothWeld(g, true);
}

// uvTile: kuvion koko senttimetreinä tai 0, kun kuva sovitetaan koko osan yli.
export function shape(p, uvTile) {
  let g = make[p.shape](p, uvTile);
  if (p.wobble || p.twist) g = deform(g, p);
  return g;
}

const M = (at = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot.map(v => v * PI / 180), 'YXZ')), new THREE.Vector3(...sc.map(v => v || 1e-4)));
function place(g, m) { g = g.clone().applyMatrix4(m); if (m.determinant() < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } } return g; }
// Osan kaikki kopiot: oma paikka, toisto ja peilaus.
function copies(p) {
  const own = M(p.at, p.rot, p.scale), out = [], r = p.repeat;
  for (let i = 0; i < (r?.n || 1); i++) { const t = !r ? new THREE.Matrix4() : r.step ? new THREE.Matrix4().makeTranslation(...r.step.map(v => v * i)) : new THREE.Matrix4().makeRotationY(r.arc * PI / 180 * i / (abs(r.arc) >= 360 ? r.n : r.n - 1)); out.push(t.multiply(own)); }
  return p.mirror ? [...out, ...out.map(m => new THREE.Matrix4().makeScale(p.mirror === 'x' ? -1 : 1, 1, p.mirror === 'z' ? -1 : 1).multiply(m))] : out;
}

// Palauttaa osat verkkoina: [{id, top, name, mat, geometry}]. top on ylimmän tason osa, johon verkko kuuluu.
// Jos kolmioita tulisi liikaa verkkokauppaan, malli rakennetaan uudelleen karkeammin ja hienot uurteet jätetään pois.
export function build(recipe, tileOf) {
  coarse = 1; const first = assemble(recipe, tileOf); if (first.parts.reduce((s, p) => s + p.geometry.index.count / 3, 0) <= BUDGET) return first;
  coarse = 2.5; try { return assemble(recipe, tileOf); } finally { coarse = 1; }
}
function assemble(recipe, tileOf) {
  const out = [], errors = [];
  const c = recipe.size_cm || {}, whole = max(c.w || 0, c.h || 0, c.d || 0) || 20;
  const go = (p, mats, top) => {
    const here = mats.flatMap(m => copies(p).map(c => m.clone().multiply(c)));
    if (p.shape === 'group') return p.parts.forEach(c => go(c, here, top));
    try { tol = coarse * whole * 5e-4 / (here[0].getMaxScaleOnAxis() || 1); const base = shape(p, tileOf(p.mat)), a = base.attributes.position.array; if (!base.index.count || a.some(v => !Number.isFinite(v))) throw new Error('tyhjä verkko'); const geometry = here.length === 1 ? place(base, here[0]) : mergeGeometries(here.map(m => place(base, m))); geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(geometry.attributes.position.count * 3).fill(255), 3, true)); out.push({ id: p.id, top, name: p.name, mat: p.mat, geometry }); }
    catch (e) { errors.push(`${p.name}: osaa ei voitu rakentaa (${e.message})`); }
  };
  recipe.parts.forEach(p => go(p, [new THREE.Matrix4()], p.id));
  return { parts: out, errors };
}

// Mittaa mallin: koko, kolmiot ja irrallaan leijuvat osat.
export function measure(parts) {
  const box = new THREE.Box3(), B = parts.map(p => { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); return p.geometry.boundingBox; }), size = box.getSize(new THREE.Vector3());
  const tris = parts.reduce((s, p) => s + p.geometry.index.count / 3, 0), gap = max(0.05, size.length() * 0.004), seen = new Set(), floating = [];
  const near = (a, b) => a.clone().expandByScalar(gap).intersectsBox(b), q = B.map((b, i) => i).filter(i => B[i].min.y <= box.min.y + gap); q.forEach(i => seen.add(i));
  while (q.length) { const i = q.pop(); B.forEach((b, j) => { if (!seen.has(j) && near(B[i], b)) { seen.add(j); q.push(j); } }); }
  parts.forEach((p, i) => { if (!seen.has(i)) floating.push(p.name); });
  return { box, size, tris, floating };
}
export { mergeGeometries, mergeVertices };
