// Ympäristövarjostus: syvennykset, liitoskohdat ja astian sisäpuoli tummuvat kuten oikeassa esineessä.
// Malli täytetään vokseleihin, ja jokaisesta kärjestä katsotaan, kuinka suuri osa taivaasta näkyy.
const N = 72, RAYS = 40, { floor, max, min, sqrt, hypot, ceil } = Math;
const DIR = Array.from({ length: RAYS }, (_, i) => { const y = 1 - 2 * (i + 0.5) / RAYS, r = sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a), y, r * Math.sin(a)]; });

export function shade(parts, { box, size }, isSolid, strength = 0.78) {
  const solid = parts.filter(p => isSolid(p.mat)), cell = max(size.x, size.y, size.z) / (N - 6), o = [box.min.x - cell * 3, box.min.y - cell * 3, box.min.z - cell * 3], D = [size.x, size.y, size.z].map(v => ceil(v / cell) + 6), V = new Uint8Array(D[0] * D[1] * D[2]);
  const mark = (x, y, z) => { V[floor((x - o[0]) / cell) + D[0] * (floor((y - o[1]) / cell) + D[1] * floor((z - o[2]) / cell))] = 1; };
  for (const { geometry: g } of solid) { const p = g.attributes.position.array, I = g.index.array; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, n = ceil(max(hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]), hypot(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]), hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2])) / cell * 1.6) || 1; for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const s = u / n, t = v / n, r = 1 - s - t; mark(p[a] * r + p[b] * s + p[c] * t, p[a + 1] * r + p[b + 1] * s + p[c + 1] * t, p[a + 2] * r + p[b + 2] * s + p[c + 2] * t); } } }
  const reach = (N - 6) * 0.95, seen = new Map();
  const open = (x, y, z, nx, ny, nz) => { // 1 = taivas näkyy kokonaan, -1 = piste on toisen osan sisällä
    const X = (x - o[0]) / cell + nx * 1.9, Y = (y - o[1]) / cell + ny * 1.9, Z = (z - o[2]) / cell + nz * 1.9; let hit = 0, sum = 0, free = 0;
    for (const [dx, dy, dz] of DIR) { const c = dx * nx + dy * ny + dz * nz; if (c < 0.12) continue; sum += c; let blocked = false; for (let t = 0.6; t < reach; t += 0.9) { const i = floor(X + dx * t), j = floor(Y + dy * t), k = floor(Z + dz * t); if (i < 0 || j < 0 || k < 0 || i >= D[0] || j >= D[1] || k >= D[2]) break; if (V[i + D[0] * (j + D[1] * k)]) { hit += c * (1 - 0.7 * t / reach); blocked = true; break; } } if (!blocked) free++; } return !free ? -1 : 1 - hit / sum;
  };
  const look = (x, y, z, nx, ny, nz) => { const k = [x, y, z].map(v => Math.round(v / cell * 4)).concat([nx, ny, nz].map(v => Math.round(v * 6))).join(); let v = seen.get(k); if (v == null) seen.set(k, v = open(x, y, z, nx, ny, nz)); return v; };
  for (const { geometry: g } of solid) {
    const P = g.attributes.position.array, n = g.attributes.normal, I = g.index.array, count = n.count, far = max(size.x, size.y, size.z) * 0.12, at = i => look(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], n.getX(i), n.getY(i), n.getZ(i));
    const d = (i, j) => hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]), same = (i, j) => n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > 0.99998;
    const root = Int32Array.from({ length: count }, (_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, big = new Uint8Array(count), sum = new Float64Array(count), wgt = new Float64Array(count);
    // Kärjen arvo on sen ympärillä olevan pinnan keskiarvo. Isosta kolmiosta otetaan näytteitä myös sisältä, koska reunat ovat usein varjossa vaikka keskusta ei ole.
    // Toisen osan sisään jäävät näytteet jätetään pois, jottei piilossa oleva pää tummenna näkyvää pintaa.
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]], [a, b, c] = v, e = [d(a, b), d(b, c), d(a, c)], long = max(...e), h = (e[0] + e[1] + e[2]) / 2, area = sqrt(max(0, h * (h - e[0]) * (h - e[1]) * (h - e[2])));
      if (area < 1e-12) continue;
      if (long < cell * 3) v.forEach(i => { const o = at(i); if (o >= 0) { sum[i] += o * area; wgt[i] += area; } });
      else { const m = min(16, ceil(long / cell / 2)), w = area * 3 / (m * m); for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) for (const q of j < m - i - 1 ? [1 / 3, 2 / 3] : [1 / 3]) { const r = [(i + q) / m, (j + q) / m]; r.push(1 - r[0] - r[1]); const mix = (A, k) => A[a * 3 + k] * r[0] + A[b * 3 + k] * r[1] + A[c * 3 + k] * r[2], nx = n.getX(a) * r[0] + n.getX(b) * r[1] + n.getX(c) * r[2], ny = n.getY(a) * r[0] + n.getY(b) * r[1] + n.getY(c) * r[2], nz = n.getZ(a) * r[0] + n.getZ(b) * r[1] + n.getZ(c) * r[2], l = hypot(nx, ny, nz) || 1, o = look(mix(P, 0), mix(P, 1), mix(P, 2), nx / l, ny / l, nz / l); if (o >= 0) v.forEach((k, x) => { sum[k] += o * w * r[x]; wgt[k] += w * r[x]; }); } }
      if (same(a, b) && same(b, c)) { const f = max(big[find(a)], big[find(b)], big[find(c)], long > far ? 1 : 0); root[find(a)] = find(b); root[find(b)] = find(c); big[find(c)] = f; }
    }
    // Yhtenäinen iso taso saa yhden arvon: kärkiä on vain reunoilla, joten muuten pintaan tulisi säteittäisiä läikkiä
    const S = new Map(); for (let i = 0; i < count; i++) { const r = find(i); if (big[r]) { const s = S.get(r) || [0, 0]; s[0] += sum[i]; s[1] += wgt[i]; S.set(r, s); } }
    const A = Float32Array.from({ length: count }, (_, i) => { const s = S.get(find(i)) || [sum[i], wgt[i]]; return s[1] ? s[0] / s[1] : -1; });
    for (let round = 0; round < 3; round++) { const s = new Float32Array(count), k = new Uint16Array(count); let left = false; for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; if (A[a] < 0 && A[b] >= 0) { s[a] += A[b]; k[a]++; } if (A[b] < 0 && A[a] >= 0) { s[b] += A[a]; k[b]++; } } for (let i = 0; i < count; i++) if (A[i] < 0) { if (k[i]) A[i] = s[i] / k[i]; else left = true; } if (!left) break; }
    const c = g.attributes.color.array; for (let i = 0; i < count; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = Math.round(255 * (1 - strength * (1 - min(1, (A[i] < 0 ? 0.4 : A[i]) * 1.06)))); g.attributes.color.needsUpdate = true;
  }
}
