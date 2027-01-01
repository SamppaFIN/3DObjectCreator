import { clean, patch, partial, slug, resize, walk, CATEGORIES } from './recipe.js';
import { build, measure } from './geometry.js';
import { Surfaces, tileOf, palette } from './surfaces.js';
import { Stage } from './stage.js';
import { shade } from './shade.js';
import { glb, stl, zip, seed, blob } from './export.js';
import { createPrompt, editPrompt, comparePrompt } from './prompt.js';

const $ = id => document.getElementById(id), use = n => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
// Kaikki teksti menee sivulle tekstinä, ei koskaan HTML:nä.
const el = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const k in a) k.startsWith('on') ? e[k] = a[k] : a[k] != null && e.setAttribute(k, a[k]); e.append(...kids); return e; };
const fi = (n, d = 1) => n.toLocaleString('fi-FI', { maximumFractionDigits: d }), cap = s => s.charAt(0).toUpperCase() + s.slice(1), dec = v => parseFloat(String(v).replace(',', '.'));
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, '0')).join('-'); };
// Claude.ai:n ulkopuolella (esim. GitHub Pages) tiedostot ladataan selaimen omalla tavalla, eikä Claudea ole.
const outside = !window.claude?.use, offer = async ({ filename, data }) => { const a = document.createElement('a'), b = data instanceof Blob ? data : new Blob([data]); a.href = URL.createObjectURL(b); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const samp = use('sample'), loads = outside ? Promise.resolve({ save: offer }) : use('downloads'), depot = use('assets');
const ONLY = 'Claude ei ole käytettävissä tässä näkymässä. Avaa sivu claude.ai:ssa kirjautuneena.';
if (outside) { $('file').disabled = true; $('pick').classList.add('off'); $('drophint').textContent = 'Omista kuvista voi tehdä malleja vain claude.ai:ssa. Tämä on esittelyversio.'; }
if (outside) $('usage').textContent = 'Tämä on esittelyversio: voit katsella ja muokata esimerkkiä. Uuden mallin luominen toimii vain claude.ai:ssa, koska se käyttää Claude-tilausta.';
const store = (async () => { const [db, user] = await Promise.all([use('db'), use('user')]), uid = await user?.id(); return db && uid ? db.collection('data/users/' + uid) : null; })().catch(() => null);
const WHY = { not_granted: 'Sivulla ei ole lupaa käyttää Claudea. Lataa sivu uudelleen ja salli käyttö.', sampling_disabled: 'Claude ei ole käytettävissä tällä tilillä.', rate_limited: 'Käyttöraja tuli vastaan. Odota hetki ja yritä uudelleen.', session_expired: 'Kirjaudu Claudeen uudelleen.', refused: 'Claude ei käsitellyt näitä kuvia tai pyyntöä. Muuta pyyntöä ja yritä uudelleen.', invalid_json: 'Vastaus jäi kesken. Yritä uudelleen.', image_rejected: 'Jokin kuvista ei kelpaa. Kokeile toista kuvaa.', images_unavailable: 'Kuvia ei voi lähettää Claudelle tässä näkymässä. Avaa sivu claude.ai:ssa.', cancelled: 'Keskeytetty.' };
const why = e => e?.say || WHY[e?.code] || 'Yhteys katkesi. Yritä uudelleen.';

/* ---------- Tila ---------- */
const S = { id: null, example: false, recipe: null, warnings: [], past: [], future: [], photos: [], ask: '', quality: 1, made: 0 }; // photos: [{canvas, url, asset}]
let parts = [], materials = {}, size = null, busy = null, items = [], saving = Promise.resolve(), stage = null;
const surfaces = new Surfaces();
try { stage = new Stage($('view'), id => { if (!busy) pick(id); }); } catch { $('facts').textContent = 'Selain ei pysty näyttämään 3D:tä. Kokeile toista selainta tai laitetta.'; }
const keyOf = l => l.map(p => p.url).join('|');

// draft = malli on vielä kesken, joten varjostusta ei lasketa. Pelkkä värin muutos ei rakenna muotoja uudelleen.
let built = { key: '' };
function render(recipe, warnings = [], draft = false) {
  const mats = recipe.materials, key = JSON.stringify([recipe.parts, Object.entries(mats).map(([k, m]) => [k, tileOf(m), m.kind]), draft]), b = key === built.key ? built : { ...build(recipe, n => tileOf(mats[n])), key }; if (!b.parts.length) return false;
  if (b !== built) { b.size = measure(b.parts); if (!draft) shade(b.parts, b.size, n => mats[n].kind === 'solid' && !mats[n].text); built = b; }
  const s = surfaces.get(recipe, S.photos.map(p => p.canvas), keyOf(S.photos)); parts = b.parts; materials = s.materials; size = b.size; S.warnings = [...warnings, ...b.errors, ...s.warnings];
  stage.aura = recipe.aura; stage.set(parts, materials, size); document.documentElement.style.setProperty('--aura', recipe.aura);
  $('bigname').textContent = recipe.name; $('bigname').style.setProperty('--n', Math.max(4, recipe.name.length)); const z = size.size; $('facts').textContent = `${cap(recipe.kind)}, ${fi(z.x)} × ${fi(z.y)} × ${fi(z.z)} cm`; return true;
}
// Ottaa mallin käyttöön. keep = entinen malli jää kumottavaksi.
function adopt({ recipe, warnings = [] }, keep = true) {
  if (!render(recipe, warnings)) throw { say: 'Claude ei saanut mallia rakennettua. Kuvaile tuotetta tarkemmin ja yritä uudelleen.' };
  if (keep && S.recipe) { S.past.push(S.recipe); if (S.past.length > 60) S.past.shift(); S.future = []; } S.recipe = recipe; panels();
}
const facts = () => { const z = size.size, t = S.recipe.size_cm; return `size ${z.x.toFixed(1)} × ${z.y.toFixed(1)} × ${z.z.toFixed(1)} cm (w × h × d)${t.h ? `, intended ${t.w} × ${t.h} × ${t.d}` : ''}; ${Math.round(size.tris)} triangles.${size.floating.length ? ` These parts touch nothing and float: ${size.floating.join(', ')}.` : ''}${S.warnings.length ? ' Problems: ' + S.warnings.join('; ') : ''}`; };

/* ---------- Kuvat ---------- */
// Kuvien enimmäismäärä tarkentuu, kun Claude-yhteys on auki. Kuvan avaaminen ei odota sitä.
let room = 6; samp.then(s => s?.limits()).then(l => { if (l?.images?.maxCount) room = Math.max(1, l.images.maxCount - 2); }).catch(() => {});
const isHeic = d => /^ftyp(hei[cxms]|hev[cxms]|mif1|msf1)/.test(String.fromCharCode(...new Uint8Array(d, 0, Math.min(12, d.byteLength))).slice(4));
// Avaa kuvan ensin img-elementillä, joka toimii laajimmin puhelimissa (myös HEIC Safarissa) ja kääntää kuvan oikein päin.
async function decode(data, type) {
  const file = new Blob([data], { type: type || 'image/jpeg' }), url = URL.createObjectURL(file);
  const draw = (src, w, h) => { if (!w || !h) throw new Error('tyhjä kuva'); const k = Math.min(1, 1568 / Math.max(w, h)), c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); return { canvas: c, url: c.toDataURL('image/jpeg', 0.88) }; };
  try { const i = new Image(); await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = url; }); return draw(i, i.naturalWidth, i.naturalHeight); }
  catch { const b = await createImageBitmap(file); try { return draw(b, b.width, b.height); } finally { b.close(); } }
  finally { URL.revokeObjectURL(url); }
}
async function addPhotos(files) {
  if (outside || !files.length) return;
  const say = (m, bad) => tell('picst', m, bad), bad = [], reads = files.map(f => f.arrayBuffer().catch(() => null)); // luetaan heti, ennen kuin valinta tyhjennetään
  say(files.length > 1 ? 'Avataan kuvia…' : 'Avataan kuvaa…');
  for (const [i, f] of files.entries()) {
    if (S.photos.filter(p => !p.ex).length >= room) { bad.push(`Kuvia voi olla enintään ${room}.`); break; }
    const data = await reads[i], name = f.name ? `Kuvaa ${f.name}` : 'Kuvaa';
    if (!data?.byteLength) { bad.push(`${name} ei voitu lukea. Jos se on pilvessä, lataa se ensin puhelimeen.`); continue; }
    try { const p = await decode(data, f.type); if (S.example) fresh(); S.photos.push(p); thumbs(); }
    catch { bad.push(isHeic(data) ? `${name} ei voitu avata, koska selain ei tue HEIC-kuvia. Ota kuvasta kuvakaappaus ja valitse se.` : `${name} ei voitu avata. Kokeile JPG- tai PNG-kuvaa.`); }
  }
  thumbs(); say(bad.join(' '), true);
}
const loadPhoto = async (src, asset) => { const i = new Image(); i.src = src; await i.decode(); const c = el('canvas', { width: i.naturalWidth, height: i.naturalHeight }); c.getContext('2d').drawImage(i, 0, 0); return { canvas: c, url: c.toDataURL('image/jpeg', 0.88), asset }; };
function thumbs() {
  const own = S.example ? [] : S.photos; $('thumbs').replaceChildren(...own.map((p, i) => el('div', {}, el('img', { src: p.url, alt: `Kuva ${i + 1}` }), el('button', { type: 'button', 'aria-label': `Poista kuva ${i + 1}`, onclick: () => { S.photos.splice(i, 1); thumbs(); } }, 'Poista'))));
  $('pick').textContent = own.length ? 'Lisää kuvia' : 'Valitse kuvat'; $('cmp').hidden = !S.photos.length || !S.recipe; $('fix').textContent = S.photos.length ? 'Vertaa kuviin ja korjaa' : 'Tarkista ja korjaa'; if (!S.photos.length) compare(false);
}
// Uusi työ alkaa tyhjästä: edellinen malli jää Omiin malleihin.
function fresh() { S.id = null; S.example = false; S.photos = []; S.past = []; S.future = []; S.recipe = null; S.ask = ''; blank(); pick(null); panels(); }

const sheetBg = '#e9e7e3';
const label = (g, t, x, y) => { g.font = '600 22px system-ui, sans-serif'; const w = g.measureText(t).width; g.fillStyle = '#fff'; g.fillRect(x, y, w + 20, 34); g.fillStyle = '#111'; g.fillText(t, x + 10, y + 24); };
async function four() { const n = 560, c = el('canvas', { width: n * 2, height: n * 2 }), g = c.getContext('2d'); [['FRONT', 0, 8], ['RIGHT SIDE', 90, 8], ['BACK', 180, 8], ['TOP', 0, 89]].forEach(([t, y, p], i) => { const x = i % 2 * n, z = (i >> 1) * n; g.drawImage(stage.shot(n, n, y, p, { bg: sheetBg }), x, z); label(g, t, x + 10, z + 10); }); return blob(c, 'image/jpeg', 0.88); }
async function beside() {
  const v = S.recipe.views.find(v => v.image === 1) || { yaw: 20, pitch: 15 }, p = S.photos[0].canvas, h = 760, w = Math.round(Math.min(900, Math.max(430, h * p.width / p.height))), c = el('canvas', { width: w * 2, height: h }), g = c.getContext('2d'), k = Math.min(w / p.width, h / p.height);
  g.fillStyle = sheetBg; g.fillRect(0, 0, w * 2, h); g.drawImage(p, (w - p.width * k) / 2, (h - p.height * k) / 2, p.width * k, p.height * k); g.drawImage(stage.shot(w, h, v.yaw, v.pitch, { bg: sheetBg, margin: 1.15 }), w, 0); label(g, 'PHOTO 1', 10, 10); label(g, 'MODEL', w + 10, 10); return blob(c, 'image/jpeg', 0.9);
}

/* ---------- Claude ---------- */
// Puhelimella näkymä ja lomake ovat allekkain: virhe tuodaan näkyviin, ja työn alkaessa palataan mallin luo.
const narrow = matchMedia('(max-width:860px)');
const tell = (id, m, bad) => { $(id).textContent = m; $(id).className = bad ? 'err' : ''; if (m && bad && narrow.matches) $(id).scrollIntoView({ block: 'center' }); };
function begin(title) {
  if (narrow.matches) { document.activeElement?.blur(); scrollTo({ top: 0, behavior: 'smooth' }); }
  const ctl = new AbortController(), t0 = Date.now(); busy = { ctl, title, sub: 'Claude tutkii kuvia' };
  const tick = () => { const s = Math.round((Date.now() - t0) / 1000); $('workt').textContent = busy.title; $('works').textContent = `${busy.sub}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }; tick(); busy.timer = setInterval(tick, 500); $('work').hidden = false;
  for (const i of ['run', 'editgo', 'fix', 'undo', 'redo']) $(i).disabled = true; $('stop').hidden = $('stop2').hidden = false; return ctl;
}
function end() { clearInterval(busy?.timer); busy = null; $('work').hidden = true; for (const i of ['run', 'editgo', 'fix']) $(i).disabled = false; $('stop').hidden = $('stop2').hidden = true; panels(); }
const step = (title, sub) => { busy.title = title; busy.sub = sub; };
async function ready() { const s = await samp; if (!s) throw { say: ONLY }; if (S.photos.length && !(await s.limits().catch(() => null))?.images) throw { code: 'images_unavailable' }; return s; }
const jpegs = () => Promise.all(S.photos.map(p => blob(p.canvas, 'image/jpeg', 0.9)));
const tier = () => (S.quality ? 'complex' : 'default');

async function create() {
  const text = $('ask').value.trim(), height = dec($('high').value) || 0;
  if (outside) return tell('stat', ONLY, true);
  if (S.example) { if (!text) return tell('stat', 'Lisää ensin kuva tai kirjoita, mitä mallinnetaan.', true); fresh(); }
  if (!S.photos.length && !text) return tell('stat', 'Lisää ensin kuva tai kirjoita, mitä mallinnetaan.', true);
  if (!stage) return tell('stat', 'Selain ei pysty näyttämään 3D:tä, joten mallia ei voi tehdä tällä laitteella.', true);
  const ctl = begin('Mallinnetaan'), old = S.recipe; tell('stat', ''); pick(null); let made = false;
  try {
    const sample = await ready(), images = await jpegs(), pal = S.photos.map(p => palette(p.canvas)); let last = 0, count = 0, raw;
    const onText = ({ text: t }) => { if (Date.now() - last < 600) return; last = Date.now(); const p = partial(t), n = p?.parts?.length || 0; busy.sub = n ? `Osia valmiina ${n}` : 'Claude suunnittelee mallia'; if (n > count) { count = n; try { render(clean(p).recipe, [], true); } catch { /* seuraava osa korjaa */ } } };
    try { raw = await sample.json(createPrompt({ text, photos: images.length, palettes: pal, height }), { images: images.length ? images : undefined, modelTier: tier(), signal: ctl.signal, cache: false, onText }); }
    catch (e) { raw = e?.code === 'invalid_json' ? partial(e.text || '') : null; if (!raw?.parts?.length) throw e; tell('stat', 'Vastaus katkesi, joten mallista voi puuttua osia. Korjaa se Muokkaa-kohdassa.', true); }
    const r = clean(raw), h = measure(build(r.recipe, () => 0).parts).size.y; if (height && h && Math.abs(h / height - 1) > 0.005) r.recipe = resize(r.recipe, height / h);
    S.ask = text; S.id = 'm' + Date.now().toString(36); S.made = Date.now(); adopt(r, !!old); made = true; save(); $('log').replaceChildren();
    for (let i = 1; i <= S.quality; i++) if (await correct(sample, ctl, i, S.quality)) break;
    save(); open('muokkaa'); tell('stat2', 'Malli on valmis. Voit muuttaa sitä sanomalla tai viedä sen kauppaan.');
  } catch (e) { const m = why(e); if (made) { save(); open('muokkaa'); tell('stat2', e?.code === 'cancelled' ? 'Korjaus keskeytettiin. Malli on tallessa.' : 'Malli on tehty, mutta vertailu kuviin ei onnistunut. ' + m, e?.code !== 'cancelled'); } else { tell('stat', m, e?.code !== 'cancelled'); if (old) { S.recipe = old; render(old); } else if (!S.recipe) blank(); } }
  finally { end(); }
}
// Yksi vertailukierros. Palauttaa true, kun korjattavaa ei enää ole.
async function correct(sample, ctl, round, of) {
  step(of > 1 ? `Verrataan kuviin ${round}/${of}` : S.photos.length ? 'Verrataan kuviin' : 'Tarkistetaan', 'Claude etsii eroja');
  const images = [...await jpegs(), ...(S.photos.length ? [await beside()] : []), await four()];
  const d = await sample.json(comparePrompt(S.recipe, { text: S.ask, photos: S.photos.length, facts: facts(), round }), { images, modelTier: tier(), signal: ctl.signal, cache: false });
  const any = d?.parts?.length || d?.remove?.length || Object.keys(d?.materials || {}).length || d?.views || d?.size_cm; if (any) adopt(patch(S.recipe, d)); log(any ? d.summary : ['Korjattavaa ei löytynyt.']); return !!d?.done || !any;
}
const log = l => $('log').replaceChildren(...(Array.isArray(l) ? l : []).slice(0, 12).map(t => el('li', {}, String(t))));
async function change(fix) {
  const text = $('edit').value.trim(); if (!S.recipe) return tell('stat2', 'Tee ensin malli.', true); if (!fix && !text) return tell('stat2', 'Kirjoita ensin, mitä muutetaan.', true);
  const ctl = begin(fix ? 'Verrataan kuviin' : 'Muutetaan mallia'); busy.sub = 'Claude miettii'; tell('stat2', '');
  try {
    const sample = await ready(); own();
    if (fix) { await correct(sample, ctl, 1, 1); }
    else {
      const ph = (await jpegs()).slice(0, 3), sel = S.recipe.parts.find(p => p.id === stage.picked), d = await sample.json(editPrompt(S.recipe, { text, photos: ph.length, part: sel && `${sel.id} (${sel.name})`, facts: facts() }), { images: (await sample.limits().catch(() => null))?.images ? [...ph, await four()] : undefined, modelTier: tier(), signal: ctl.signal, cache: false });
      const old = size.size.y; adopt(patch(S.recipe, d)); log(d.summary); $('edit').value = ''; if (Math.abs(size.size.y / old - 1) > 0.3) S.recipe.size_cm = { w: +size.size.x.toFixed(1), h: +size.size.y.toFixed(1), d: +size.size.z.toFixed(1) };
    }
    save(); tell('stat2', 'Valmis. Kumoa-painike palauttaa edellisen mallin.');
  } catch (e) { tell('stat2', why(e), e?.code !== 'cancelled'); } finally { end(); }
}
// Esimerkistä tulee oma malli, kun sitä muuttaa.
function own() { if (!S.example) return; S.example = false; S.id = 'm' + Date.now().toString(36); S.made = Date.now(); thumbs(); }

/* ---------- Muokkaus käsin ---------- */
function pick(id) { stage?.pick(id); const p = S.recipe?.parts.find(p => p.id === id); $('chip').hidden = !p; $('chipt').textContent = p ? 'Valittu: ' + p.name : ''; for (const b of $('parts').querySelectorAll('[data-id]')) b.setAttribute('aria-pressed', b.dataset.id === id); }
let lastKey = '', lastAt = 0, saveTimer = 0;
// Peräkkäiset säädöt samaan kohtaan ovat yksi kumottava muutos.
function tweak(key, fn) { if (!S.recipe || busy) return; own(); const r = structuredClone(S.recipe); fn(r); const same = key === lastKey && Date.now() - lastAt < 1500; lastKey = key; lastAt = Date.now(); if (!same) { S.past.push(S.recipe); S.future = []; } S.recipe = r; render(r); buttons(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 1200); }
function jump(from, to) { if (!from.length || busy) return; to.push(S.recipe); S.recipe = from.pop(); lastKey = ''; render(S.recipe); if (!S.recipe.parts.some(p => p.id === stage.picked)) pick(null); panels(); save(); }
const buttons = () => { $('undo').disabled = !S.past.length || !!busy; $('redo').disabled = !S.future.length || !!busy; };
function panels() {
  buttons(); thumbs(); const r = S.recipe; for (const i of ['editgo', 'fix', 'pack', 'copyseed', 'real', 'stl', 'pic', 'tallgo']) $(i).disabled = !r || !!busy; if (!r) { $('parts').replaceChildren(); $('mats').replaceChildren(); $('guess').hidden = true; return; }
  $('parts').replaceChildren(...r.parts.map(p => el('div', { class: 'it' }, el('button', { type: 'button', 'data-id': p.id, 'aria-pressed': String(stage?.picked === p.id), onclick: () => pick(stage.picked === p.id ? null : p.id) }, p.name), el('button', { type: 'button', 'aria-label': 'Poista ' + p.name, onclick: () => { if (r.parts.length < 2) return tell('stat2', 'Viimeistä osaa ei voi poistaa.', true); tweak('del' + p.id, q => { q.parts = q.parts.filter(x => x.id !== p.id); }); pick(null); panels(); } }, 'Poista'))));
  const used = new Set(); walk(r.parts, p => used.add(p.mat));
  $('mats').replaceChildren(...Object.entries(r.materials).filter(([k]) => used.has(k)).map(([k, m]) => {
    const fixed = m.kind !== 'solid' && m.kind !== 'glass', name = cap(k.replace(/[_-]+/g, ' ')), set = (f, v) => tweak(k + f, q => { const x = q.materials[k]; if (f === 'color2') x.pattern.color2 = v; else { x[f] = v; if (f === 'color' && x.photo) delete x.photo; } });
    return el('div', { class: 'mat' }, el('input', { type: 'color', value: m.color, 'aria-label': `${name}, väri`, disabled: fixed ? '' : null, oninput: e => set('color', e.target.value) }), m.pattern ? el('input', { type: 'color', value: m.pattern.color2, 'aria-label': `${name}, kuvion väri`, oninput: e => set('color2', e.target.value) }) : el('i'), el('span', {}, name), fixed ? el('i') : el('label', {}, 'Kiilto', el('input', { type: 'range', min: 0, max: 1, step: 0.02, value: 1 - m.rough, 'aria-label': `${name}, kiilto`, oninput: e => set('rough', Math.max(0.02, 1 - e.target.value)) })));
  }));
  $('tall').value = fi(size.size.y); const g = [...r.assumptions, ...S.warnings, ...size.floating.map(n => `Osa ${n} ei kosketa muita osia.`)]; $('guess').hidden = !g.length; $('guesses').replaceChildren(...g.map(t => el('li', {}, t)));
  const p = r.product; for (const [i, v] of [['k-name', r.name], ['k-kind', r.kind], ['k-price', p.price ?? ''], ['k-stock', p.stock ?? ''], ['k-cat', p.category], ['k-aura', r.aura], ['k-id', p.id || autoId(r)], ['k-desc', p.description], ['k-tags', p.tags.join(', ')], ['k-specs', Object.entries(p.specs).map(e => e.join(': ')).join('\n')]]) if (document.activeElement !== $(i)) $(i).value = i === 'k-price' ? (Number.isInteger(v) || v === '' ? String(v) : Number(v).toFixed(2).replace('.', ',')) : v;
}
const autoId = r => slug(`${r.name}-${r.kind}`);

/* ---------- Kauppaan ---------- */
const FIELD = { 'k-name': (r, v) => { r.name = v.trim() || 'Nimetön'; }, 'k-kind': (r, v) => { r.kind = v.trim() || 'tuote'; }, 'k-price': (r, v) => { const n = dec(v); r.product.price = n >= 0 ? n : null; }, 'k-stock': (r, v) => { const n = parseInt(v, 10); r.product.stock = n >= 0 ? n : null; }, 'k-cat': (r, v) => { r.product.category = v; }, 'k-aura': (r, v) => { r.aura = v; }, 'k-id': (r, v) => { r.product.id = v.trim() ? slug(v) : ''; }, 'k-desc': (r, v) => { r.product.description = v.trim(); }, 'k-tags': (r, v) => { r.product.tags = v.split(',').map(t => t.trim().toLowerCase()).filter(Boolean); }, 'k-specs': (r, v) => { r.product.specs = Object.fromEntries(v.split('\n').map(l => l.match(/^\s*([^:]+?)\s*:\s*(.+?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]])); } };
const pid = () => S.recipe.product.id || autoId(S.recipe), lacking = () => { const p = S.recipe.product, l = [p.price == null && 'hinta', p.stock == null && 'varastosaldo'].filter(Boolean).join(' ja '); return l ? ` Täytä vielä ${l}.` : ''; };
const picture = () => { const v = S.recipe.views[0]; return blob(stage.shot(640, 640, v ? Math.max(-45, Math.min(45, v.yaw)) : 24, v ? Math.max(8, Math.min(35, v.pitch)) : 18), 'image/webp', 0.9); };
async function give(filename, make, done) {
  tell('stat3', 'Kootaan tiedostoa…');
  try { const d = await loads; if (!d) throw { say: 'Tiedostoja ei voi tallentaa tässä näkymässä. Avaa sivu claude.ai:ssa.' }; const data = await make(); await d.save({ filename, data }); tell('stat3', done(data)); }
  catch (e) { tell('stat3', e?.code === 'declined' ? 'Tallennus peruttiin.' : e?.say || (e?.code === 'rate_limited' ? 'Edellinen tallennus on vielä auki. Yritä hetken päästä uudelleen.' : 'Tallennus ei onnistunut. Yritä uudelleen.'), e?.code !== 'declined'); }
}
const kb = b => (b.size > 1e6 ? fi(b.size / 1e6) + ' Mt' : fi(b.size / 1e3, 0) + ' kt');
const readme = id => `Tuote: ${id}\n\n1. Pura paketti WebShop-repon juureen. Malli ja kuva menevät kansioihin public/models ja public/products.\n2. Kopioi tiedoston tuotetiedot-${id}.txt sisältö tiedostoon src/data/products.ts, taulukon seeds loppuun.\n3. Tarkista hinta ja varastosaldo.\n`;
async function pack() { const id = pid(); let model; await give(`${id}-webshop.zip`, async () => { model = await glb(parts, materials, size); const pic = await picture(); return zip({ [`public/models/${id}.glb`]: model, [`public/products/${id}.${pic.type === 'image/webp' ? 'webp' : 'png'}`]: pic, [`tuotetiedot-${id}.txt`]: seed(S.recipe, id, today()), [`lue-minut-${id}.txt`]: readme(id) }); }, () => `Paketti on tallennettu. Mallin koko on ${kb(model)} ja siinä on ${fi(size.tris, 0)} kolmiota.${lacking()}`); }
async function copySeed() { try { await navigator.clipboard.writeText(seed(S.recipe, pid(), today())); tell('stat3', 'Tuotetiedot on kopioitu.' + lacking()); } catch { tell('stat3', 'Kopiointi estettiin. Tuotetiedot ovat myös kauppapaketissa.', true); } }

/* ---------- Tallennus ---------- */
function save() {
  if (!S.recipe || S.example || !S.id) return; const snap = { id: S.id, created: S.made, updated: Date.now(), name: S.recipe.name, kind: S.recipe.kind, aura: S.recipe.aura, ask: S.ask, recipe: JSON.stringify(S.recipe) }, photos = S.photos, c = stage.shot(220, 220, 24, 16, { margin: 1.15 }); snap.thumb = c.toDataURL('image/webp', 0.8);
  saving = saving.then(async () => { const s = await store; if (!s) return note('Malleja ei voi tallentaa tässä näkymässä. Malli säilyy vain, kunnes suljet sivun.'); let lost = false; try { const a = await depot; for (const p of photos) if (!p.asset) { if (a) p.asset = (await a.upload(await blob(p.canvas, 'image/jpeg', 0.88))).id; else lost = true; } } catch { lost = true; }
    try { await s.doc(snap.id).set({ ...snap, photos: photos.map(p => p.asset).filter(Boolean) }); if (lost) note('Malli on tallessa, mutta sen kuvia ei voitu tallentaa.'); } catch { note('Tallennus epäonnistui. Malli säilyy vain, kunnes suljet sivun.'); } });
}
const note = m => { $('libnote').textContent = m; $('libnote').hidden = !m; };
async function library() {
  const s = await store; if (!s) return note('Malleja ei voi tallentaa tässä näkymässä.'); const slow = () => note('Tallennettuja malleja ei tavoiteta juuri nyt.'), t = setTimeout(slow, 10000);
  s.onSnapshot(q => { if (!q.metadata.fromCache) clearTimeout(t); items = q.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.updated - a.updated); note(items.length ? '' : 'Tekemäsi mallit tallentuvat tähän.'); cards(); }, () => { clearTimeout(t); slow(); });
}
function cards() {
  const safe = h => (/^#[0-9a-f]{6}$/i.test(h) ? h : '#b3c8fb'), day = t => new Date(t).toLocaleDateString('fi-FI');
  $('lib').replaceChildren(...items.map(it => { const pic = el('span', { class: 'pic' }); pic.style.background = `color-mix(in oklab, ${safe(it.aura)} 72%, #fff)`; if (/^data:image\/(webp|png);base64,/.test(it.thumb)) pic.append(el('img', { src: it.thumb, alt: '' }));
    const del = el('button', { class: 'del', type: 'button', 'aria-label': 'Poista ' + it.name }, 'Poista'); del.onclick = () => { if (del.dataset.y) return drop(it); del.dataset.y = 1; del.textContent = 'Vahvista poisto'; setTimeout(() => { delete del.dataset.y; del.textContent = 'Poista'; }, 4000); };
    return el('div', { class: 'card' }, el('button', { class: 'open', type: 'button', onclick: () => openItem(it) }, pic, String(it.name), el('small', {}, `${cap(String(it.kind || ''))}, ${day(it.updated)}`)), del); }));
}
async function openItem(it) {
  if (busy) return note('Odota, että Claude saa työn valmiiksi, tai keskeytä se.'); note('Avataan mallia…');
  try { const photos = (await Promise.all((it.photos || []).map(id => loadPhoto('/_blob/' + id, id).catch(() => null)))); const r = clean(JSON.parse(it.recipe)); fresh(); S.photos = photos.filter(Boolean); S.id = it.id; S.made = it.created; S.ask = it.ask || ''; adopt(r, false); $('ask').value = S.ask; $('log').replaceChildren(); tell('stat2', ''); note(''); open('muokkaa'); stage.look(24, 16); } catch { note('Mallia ei voitu avata.'); }
}
async function drop(it) { try { await (await store).doc(it.id).delete(); const a = await depot; for (const p of it.photos || []) await a?.delete(p).catch(() => {}); if (S.id === it.id) { S.id = 'm' + Date.now().toString(36); S.photos.forEach(p => { delete p.asset; }); } } catch { note('Poistaminen epäonnistui.'); } }

/* ---------- Näkymä ---------- */
const tabs = [...document.querySelectorAll('[role=tab]')];
function open(name) { for (const t of tabs) { const on = t.id === 't-' + name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('p-' + t.id.slice(2)).hidden = !on; } document.querySelector('aside').scrollTop = 0; }
function compare(on) { $('cmp').setAttribute('aria-pressed', on); $('photo').hidden = !on; if (!on) return; const v = S.recipe.views.find(v => v.image === 1); $('photoimg').src = S.photos[0].url; $('photocap').textContent = S.example ? 'WebShopin tuotekuva' : 'Valokuva'; if (v) stage.look(v.yaw, v.pitch); }
function blank() { $('bigname').textContent = ''; $('facts').textContent = 'Malli ilmestyy tähän osa kerrallaan.'; stage?.meshes.forEach(m => { m.visible = false; }); stage?.draw(); }
const QUALITY = ['Claude tekee mallin kerralla. Sopii ensimmäiseen kokeiluun.', 'Claude tekee mallin, vertaa sitä kuviin ja korjaa erot.', 'Claude vertaa mallia kuviin ja korjaa sitä kaksi kertaa. Kuluttaa eniten käyttörajaa.'];
function quality(q) { S.quality = q; for (const b of $('quality').children) b.setAttribute('aria-pressed', +b.dataset.q === q); $('qnote').textContent = QUALITY[q]; try { localStorage.setItem('tarkkuus', q); } catch { /* muisti ei ole käytössä */ } }

for (const t of tabs) { t.onclick = () => open(t.id.slice(2)); t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = tabs[(tabs.indexOf(t) + d + tabs.length) % tabs.length]; open(n.id.slice(2)); n.focus(); } }; }
$('k-cat').append(...Object.entries(CATEGORIES).map(([v, t]) => el('option', { value: v }, t)));
$('p-luo').onsubmit = e => { e.preventDefault(); if (!busy) create(); }; $('editf').onsubmit = e => { e.preventDefault(); if (!busy) change(false); }; $('fix').onclick = () => change(true); $('stop').onclick = $('stop2').onclick = () => busy?.ctl.abort();
$('file').onchange = e => { addPhotos([...e.target.files]); e.target.value = ''; }; const dz = $('drop'); for (const t of ['dragover', 'dragleave', 'drop']) dz.addEventListener(t, e => { e.preventDefault(); dz.classList.toggle('over', t === 'dragover'); if (t === 'drop') addPhotos([...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))); });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (f.length && !busy) { e.preventDefault(); open('luo'); addPhotos(f); } });
$('undo').onclick = () => jump(S.past, S.future); $('redo').onclick = () => jump(S.future, S.past); $('unpick').onclick = () => pick(null);
$('tallgo').onclick = () => { const h = dec($('tall').value); if (!(h > 0)) return tell('stat2', 'Kirjoita korkeus senttimetreinä.', true); tweak('koko', r => Object.assign(r, resize(r, h / size.size.y))); panels(); };
for (const b of document.querySelectorAll('[data-v]')) b.onclick = () => stage?.look(...b.dataset.v.split(',').map(Number)); for (const b of $('quality').children) b.onclick = () => quality(+b.dataset.q);
$('night').onclick = () => { const on = $('night').getAttribute('aria-pressed') !== 'true'; $('night').setAttribute('aria-pressed', on); $('stage').classList.toggle('dark', on); stage?.light(on ? 1 : 0); }; $('cmp').onclick = () => compare($('cmp').getAttribute('aria-pressed') !== 'true');
for (const [i, fn] of Object.entries(FIELD)) $(i).oninput = e => tweak(i, r => fn(r, e.target.value)); $('k-id').onblur = () => S.recipe && panels();
$('pack').onclick = pack; $('copyseed').onclick = copySeed; $('pic').onclick = () => give(`${pid()}.webp`, picture, b => `Tuotekuva on tallennettu, ${kb(b)}.`); $('stl').onclick = () => give(`${pid()}.stl`, async () => stl(parts, size), b => `STL on tallennettu, ${kb(b)}.`);
$('real').onclick = () => give(`${pid()}-oikea-koko.zip`, async () => zip({ [`${pid()}.glb`]: await glb(parts, materials, size, true) }), () => 'Malli on tallennettu ZIP-pakettiin. Sen mitat ovat metreinä.');

async function example() { const [r, p] = await Promise.all([fetch('example.json').then(r => r.json()), loadPhoto('example.jpg')]); if (S.recipe || S.photos.length || busy) return; S.example = true; S.photos = [p]; adopt(clean(r), false); stage.look(24, 16); $('facts').textContent = 'Esimerkki, tehty WebShopin tuotekuvasta. ' + $('facts').textContent; }
// Kesken jäänyt työ säilyy, kun sivusta julkaistaan uusi versio.
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ v: Object.fromEntries(['ask', 'high', 'edit'].map(i => [i, $(i).value])), id: S.example ? null : S.id, made: S.made, recipe: S.example ? null : S.recipe, sent: S.ask, assets: S.photos.map(p => p.asset).filter(Boolean), tab: tabs.find(t => t.getAttribute('aria-selected') === 'true')?.id.slice(2) }));
async function boot(d) {
  let q = 1; try { q = +(localStorage.getItem('tarkkuus') ?? 1); } catch { /* muisti ei ole käytössä */ } quality([0, 1, 2].includes(q) ? q : 1); for (const i in d?.v || {}) $(i).value = d.v[i]; panels(); library(); if (!stage) return;
  if (d?.recipe) { S.photos = (await Promise.all((d.assets || []).map(a => loadPhoto('/_blob/' + a, a).catch(() => null)))).filter(Boolean); S.id = d.id; S.made = d.made; S.ask = d.sent || ''; adopt(clean(d.recipe), false); open(d.tab || 'luo'); stage.look(24, 16); } else example().catch(() => {});
}
hot?.ready ? hot.ready(boot) : boot(hot?.data);
