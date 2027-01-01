// Rakennusohje: tarkistus, korjaukset ja osittaisen JSONin luku. Ei riipu selaimesta, joten testattavissa Nodella.
// Mitat ovat senttimetrejä. Y osoittaa ylös, +Z on esineen etupuoli ja +X oikea, kun esinettä katsotaan edestä.

export const KINDS = ['solid', 'glass', 'water', 'glow', 'paper'];
export const PATTERNS = ['speckle', 'clay', 'stone', 'marble', 'terrazzo', 'wood', 'weave', 'knit', 'wicker', 'rope', 'stripes', 'check', 'brushed', 'leather'];
export const SHAPES = ['lathe', 'box', 'ellipsoid', 'extrude', 'tube', 'loft', 'cushion', 'patch', 'group'];
export const CATEGORIES = { keittio: 'Keittiö', valaistus: 'Valaistus', koti: 'Koti', tyopiste: 'Työpiste', sauna: 'Sauna ja kylpy' };
const MAX_PARTS = 160;

export const num = (v, d = 0, lo = -1e4, hi = 1e4) => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const str = (v, max = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const arr = v => (Array.isArray(v) ? v : []);
const hex = (v, d = '#bbbbbb') => { const s = str(v); if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase(); const m = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i); return m ? '#' + [1, 2, 3].map(i => m[i] + m[i]).join('').toLowerCase() : d; };
const vec = (v, d, n = 3) => Array.from({ length: n }, (_, i) => num(arr(v)[i], d[i] ?? d[0] ?? 0));
const pts = (v, n, min) => arr(v).filter(p => Array.isArray(p) && p.length >= n && p.slice(0, n).every(x => Number.isFinite(+x))).slice(0, 400).map(p => p.slice(0, n + 1).map(x => num(x))).filter((_, i, a) => a.length >= min);

function material(m) {
  const o = { kind: KINDS.includes(m?.kind) ? m.kind : 'solid', color: hex(m?.color), rough: num(m?.rough, 0.6, 0.02, 1), metal: num(m?.metal, 0, 0, 1) };
  if (m?.pattern && PATTERNS.includes(m.pattern.type)) o.pattern = { type: m.pattern.type, color2: hex(m.pattern.color2, '#555555'), size: num(m.pattern.size, 4, 0.1, 200), strength: num(m.pattern.strength, 0.5, 0, 1), dir: m.pattern.dir === 'u' ? 'u' : 'v' };
  if (m?.bump) o.bump = num(m.bump, 0, 0, 1);
  const q = arr(m?.photo?.quad).filter(p => Array.isArray(p) && p.length >= 2).map(p => [num(p[0], 0, 0, 1), num(p[1], 0, 0, 1)]);
  if (q.length === 4) o.photo = { image: Math.round(num(m.photo.image, 1, 1, 20)), quad: q, mode: m.photo.mode === 'tile' ? 'tile' : 'fit', size: num(m.photo.size, 10, 0.2, 300) };
  if (str(m?.text?.t)) o.text = { t: str(m.text.t, 200), font: ['serif', 'sans', 'mono', 'script'].includes(m.text.font) ? m.text.font : 'sans', weight: num(m.text.weight, 600, 100, 900), ink: hex(m.text.ink, '#222222'), fill: num(m.text.fill, 0.8, 0.1, 1) };
  return o;
}

const common = (p, id) => {
  const o = { id, name: str(p.name, 60) || id, shape: p.shape, mat: str(p.mat, 60) };
  if (p.at) o.at = vec(p.at, [0]);
  if (p.rot) o.rot = vec(p.rot, [0]);
  if (p.scale != null) o.scale = Array.isArray(p.scale) ? vec(p.scale, [1]) : [num(p.scale, 1), num(p.scale, 1), num(p.scale, 1)];
  if (p.mirror === 'x' || p.mirror === 'z') o.mirror = p.mirror;
  const n = Math.round(num(p.repeat?.n, 0, 0, 96));
  if (n > 1) o.repeat = p.repeat.step ? { n, step: vec(p.repeat.step, [0]) } : { n, arc: num(p.repeat.arc, 360, -360, 360) };
  if (p.wobble) o.wobble = [num(arr(p.wobble)[0], 0, 0, 20), num(arr(p.wobble)[1], 5, 0.1, 200)];
  if (p.twist) o.twist = num(p.twist, 0, -1440, 1440);
  return o;
};
const hole = h => (h?.circle ? { circle: [num(h.circle[0]), num(h.circle[1]), num(h.circle[2], 1, 0.01)] } : { points: pts(h?.points ?? h, 2, 3), smooth: !!h?.smooth, round: num(h?.round, 0, 0) });

function part(p, ctx, depth) {
  if (!p || typeof p !== 'object' || !SHAPES.includes(p.shape)) { ctx.warn.push(`Osa ohitettiin: tuntematon muoto "${str(p?.shape, 30)}"`); return null; }
  if (ctx.n++ >= MAX_PARTS) { if (ctx.n === MAX_PARTS + 2) ctx.warn.push(`Osia on yli ${MAX_PARTS}, loput ohitettiin`); return null; }
  let id = str(p.id, 60) || 'osa' + ctx.n; while (ctx.ids.has(id)) id += '_'; ctx.ids.add(id);
  const o = common(p, id), bad = why => { ctx.warn.push(`${o.name}: ${why}`); return null; };
  switch (p.shape) {
    case 'group': if (depth > 4) return bad('liian monta sisäkkäistä ryhmää'); o.parts = arr(p.parts).map(c => part(c, ctx, depth + 1)).filter(Boolean); return o.parts.length ? o : null;
    case 'lathe': o.profile = pts(p.profile, 2, 2).map(q => [Math.max(0, q[0]), ...q.slice(1)]); if (!o.profile.length) return bad('profiili puuttuu');
      o.smooth = p.smooth !== false; o.round = num(p.round, 0.08, 0); if (p.arc) o.arc = vec(p.arc, [0, 360], 2); if (p.flute) o.flute = [Math.round(num(arr(p.flute)[0], 0, 0, 120)), num(arr(p.flute)[1], 0, -20, 20), arr(p.flute)[2] === 'sharp' ? 'sharp' : 'soft']; break;
    case 'box': o.size = vec(p.size, [1]).map(v => Math.max(0.01, Math.abs(v))); o.round = num(p.round, 0.1, 0); break;
    case 'ellipsoid': o.size = vec(p.size, [1]).map(v => Math.max(0.01, Math.abs(v))); o.sq = num(p.sq, 2, 1, 20); break;
    case 'extrude':
      if (Array.isArray(p.rect)) o.rect = [num(p.rect[0], 1, 0.01), num(p.rect[1], 1, 0.01)]; else if (p.circle) o.circle = num(Array.isArray(p.circle) ? p.circle[2] ?? p.circle[0] : p.circle, 1, 0.01); else { o.points = pts(p.points, 2, 3); if (!o.points.length) return bad('ääriviiva puuttuu'); }
      o.smooth = !!p.smooth; o.round = num(p.round, 0, 0); o.depth = num(p.depth, 1, 0.01); o.bevel = num(p.bevel, 0.08, 0); o.holes = arr(p.holes).map(hole).filter(h => h.circle || h.points.length); break;
    case 'tube': o.path = pts(p.path, 3, 2); if (!o.path.length) return bad('reitti puuttuu');
      o.smooth = p.smooth !== false; o.closed = !!p.closed; o.r = Array.isArray(p.r) ? p.r.map(v => num(v, 0.5, 0.005)) : num(p.r, 0.5, 0.005);
      if (Array.isArray(p.section)) { o.section = [num(p.section[0], 1, 0.01), num(p.section[1], 1, 0.01)]; o.sq = num(p.sq, 5, 2, 20); } o.cap = p.cap === 'flat' ? 'flat' : 'round'; break;
    case 'loft': o.sections = arr(p.sections).filter(s => s && Number.isFinite(+s.y)).slice(0, 80).map(s => ({ y: num(s.y), w: num(s.w, 1, 0), d: num(s.d ?? s.w, 1, 0), sq: num(s.sq, 4, 2, 40), x: num(s.x), z: num(s.z), turn: num(s.turn) })).sort((a, b) => a.y - b.y); if (o.sections.length < 2) return bad('leikkauksia on alle kaksi');
      o.smooth = p.smooth !== false; o.round = num(p.round, 0.15, 0); if (num(p.wall)) { o.wall = num(p.wall, 0.3, 0.02); o.floor = num(p.floor, o.wall, 0.02); } break;
    case 'cushion': o.size = vec(p.size, [40, 40, 12]).map(v => Math.max(0.1, Math.abs(v))); o.pinch = num(p.pinch, 0.08, 0, 0.4); break;
    case 'patch': o.size = vec(p.size, [5, 5], 2).map(v => Math.max(0.05, Math.abs(v))); if (p.curve) { const c = Array.isArray(p.curve) ? p.curve : [p.curve, p.curve]; o.curve = [num(c[0], 1, 0.05), num(c[1] ?? c[0], 1, 0.05)]; } break;
  }
  return o;
}

const product = (p = {}) => ({ description: str(p.description, 900), category: CATEGORIES[p.category] ? p.category : 'koti', tags: arr(p.tags).map(t => str(t, 40).toLowerCase()).filter(Boolean).slice(0, 14), specs: Object.fromEntries(Object.entries(p.specs && typeof p.specs === 'object' && !Array.isArray(p.specs) ? p.specs : {}).slice(0, 10).map(([k, v]) => [str(k, 40), str(v, 120)]).filter(([k, v]) => k && v)), price: p.price == null || p.price === '' ? null : num(p.price, 0, 0), stock: p.stock == null || p.stock === '' ? null : Math.round(num(p.stock, 0, 0)), id: str(p.id, 60) });

export function clean(raw) {
  const ctx = { ids: new Set(), n: 0, warn: [] }, r = raw && typeof raw === 'object' ? raw : {};
  const materials = Object.fromEntries(Object.entries(r.materials && typeof r.materials === 'object' ? r.materials : {}).slice(0, 40).map(([k, v]) => [str(k, 60), material(v)]));
  const s = r.size_cm || {};
  const out = {
    name: str(r.name, 40) || 'Nimetön', kind: str(r.kind, 60) || 'tuote', aura: hex(r.aura, '#b3c8fb'),
    size_cm: { w: num(s.w, 0, 0), h: num(s.h, 0, 0), d: num(s.d, 0, 0) },
    views: arr(r.views).map(v => ({ image: Math.round(num(v?.image, 1, 1, 20)), yaw: num(v?.yaw, 0, -360, 360), pitch: num(v?.pitch, 15, -89, 89) })).slice(0, 20),
    materials, parts: arr(r.parts).map(p => part(p, ctx, 0)).filter(Boolean),
    product: product(r.product), assumptions: arr(r.assumptions).map(a => str(a, 240)).filter(Boolean).slice(0, 8),
  };
  const miss = new Set(); walk(out.parts, p => { if (p.shape !== 'group' && !materials[p.mat]) { miss.add(p.mat || '?'); } });
  for (const m of miss) { ctx.warn.push(`Materiaali "${m}" puuttuu, tilalla on harmaa`); materials[m] = material({}); }
  if (miss.has('?')) walk(out.parts, p => { if (p.shape !== 'group' && !p.mat) p.mat = '?'; });
  return { recipe: out, warnings: ctx.warn };
}

export function walk(parts, fn, parent = null) { for (const p of parts) { fn(p, parent); if (p.parts) walk(p.parts, fn, p); } }

// Muutos sisältää vain muuttuneet osat. Osa korvataan tunnuksen perusteella, uusi lisätään loppuun.
export function patch(recipe, d) {
  const r = structuredClone(recipe), x = d && typeof d === 'object' ? d : {};
  for (const k of ['name', 'kind', 'aura', 'size_cm', 'views', 'assumptions']) if (x[k] != null) r[k] = x[k];
  if (x.product && typeof x.product === 'object') r.product = { ...r.product, ...x.product };
  if (x.materials && typeof x.materials === 'object') for (const [k, v] of Object.entries(x.materials)) r.materials[k] = v;
  const drop = new Set(arr(x.remove).map(String));
  const prune = l => l.filter(p => !drop.has(p.id)).map(p => (p.parts ? { ...p, parts: prune(p.parts) } : p)).filter(p => p.shape !== 'group' || p.parts.length);
  r.parts = prune(r.parts);
  for (const p of arr(x.parts)) {
    const swap = l => l.some((q, i) => (q.id === p?.id ? ((l[i] = p), true) : q.parts ? swap(q.parts) : false));
    if (p && !swap(r.parts)) r.parts.push(p);
  }
  return clean(r);
}

// Lukee vielä kesken olevasta vastauksesta valmiit osat ja materiaalit, jotta malli näkyy sitä mukaa kun se syntyy.
export function partial(text) {
  const body = text.slice(Math.max(0, text.indexOf('{'))), stack = []; let inStr = false, esc = false, good = 0, goodStack = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); if (stack.length <= 2) { good = i + 1; goodStack = stack.slice().reverse().join(''); } }
  }
  if (!good) return null;
  try { return JSON.parse(body.slice(0, good) + goodStack); } catch { return null; }
}

export const slug = s => s.toLowerCase().replace(/[äå]/g, 'a').replace(/ö/g, 'o').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'tuote';

// Muuttaa koko mallin kokoa kertoimella k.
export function resize(recipe, k) {
  const r = structuredClone(recipe), s = v => (typeof v === 'number' ? v * k : v.map(s));
  walk(r.parts, p => {
    for (const f of ['at', 'profile', 'round', 'rect', 'circle', 'points', 'depth', 'bevel', 'path', 'r', 'section', 'wall', 'floor', 'curve', 'wobble']) if (p[f] != null) p[f] = s(p[f]);
    if (p.size) p.size = s(p.size); if (p.flute) p.flute[1] *= k; if (p.repeat?.step) p.repeat.step = s(p.repeat.step);
    for (const h of p.holes || []) { if (h.circle) h.circle = s(h.circle); else { h.points = s(h.points); h.round *= k; } }
    for (const c of p.sections || []) for (const f of ['y', 'w', 'd', 'x', 'z']) c[f] *= k;
  });
  for (const m of Object.values(r.materials)) { if (m.pattern) m.pattern.size *= k; if (m.photo) m.photo.size *= k; }
  for (const f of ['w', 'h', 'd']) r.size_cm[f] = +(r.size_cm[f] * k).toFixed(1); return r;
}
