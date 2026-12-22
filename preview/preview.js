// The DM's Perspective — Lore, a PREVIEW of a new look. It reads your world from this device and never writes it back:
// what you set here (Part of links, pins, folded groups) is kept only in this preview, in this browser.
import * as M from '../js/model.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = M.esc;
const nat = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' }); // "NPC 2" before "NPC 10"
const PV_KEY = 'lore-preview-v1';
const pv = (() => { try { return { parents: {}, pins: [], fold: {}, side: {}, view: 'list', ...JSON.parse(localStorage.getItem(PV_KEY) || '{}') }; } catch { return { parents: {}, pins: [], fold: {}, side: {}, view: 'list' }; } })();
const keep = () => { try { localStorage.setItem(PV_KEY, JSON.stringify(pv)); } catch { /* it just won't be remembered */ } };

// Read the world this device keeps (the real Lore app's copy). Read only: nothing is ever put back.
const readWorld = () => new Promise(res => {
  try {
    const r = indexedDB.open('dmp-lore', 1);
    r.onupgradeneeded = () => { r.transaction.abort(); res(null); }; // no Lore on this device yet: don't create anything
    r.onerror = () => res(null);
    r.onsuccess = () => {
      const db = r.result; if (!db.objectStoreNames.contains('kv')) { db.close(); return res(null); }
      const q = db.transaction('kv').objectStore('kv').get('world');
      q.onsuccess = () => { db.close(); res(q.result || null); }; q.onerror = () => { db.close(); res(null); };
    };
  } catch { res(null); }
});

let W = null, byId = new Map(), byTitle = new Map(), kidsOf = new Map();
// Each section gets its own color, so Places, People and Powers look different at a glance
const COLORS = ['#7fb7c9', '#d39a6a', '#c9a86a', '#9fc48a', '#b79bd8', '#d98aa0', '#8ab4d9', '#c9c06a', '#7fc9b0'];
const secColor = s => COLORS[Math.max(0, (W.sections || []).indexOf(s)) % COLORS.length];
const typeName = id => M.typeOf(W, id)?.name || 'Entry';
const sectionOfE = e => M.sectionOf(W, e);
const icon = e => M.iconOf(W, e);
const lock = e => (e.revealed ? '' : ' <span class="lock" title="Hidden from players">🔒</span>');

/* ---------- Part of: set here, or guessed from a fact like a town's Region ---------- */
const PLACE_FACTS = /^(region|location|place|homeland|base|found in|plane|realm|part of|located in|home)$/i;
function guessParent(e) {
  for (const f of e.facts || []) {
    if (!PLACE_FACTS.test(String(f.k || '').trim())) continue;
    const v = String(f.v || '');
    for (const t of M.linksIn(v)) { const p = byTitle.get(t); if (p && p.id !== e.id) return { p, why: f.k }; }
    const p = byTitle.get(v.trim().toLowerCase()); if (p && p.id !== e.id) return { p, why: f.k };
  }
  return null;
}
function parentInfo(e) {
  if (Object.prototype.hasOwnProperty.call(pv.parents, e.id)) {
    const p = byId.get(pv.parents[e.id]); return p ? { p, set: true } : null; // '' means "not part of anything"
  }
  const g = guessParent(e); return g ? { ...g, guessed: true } : null;
}
const parentOf = e => parentInfo(e)?.p || null;
function ancestors(e) {
  const out = [], seen = new Set([e.id]);
  for (let p = parentOf(e); p && !seen.has(p.id); p = parentOf(p)) { out.unshift(p); seen.add(p.id); }
  return out;
}
function rebuild() {
  byId = new Map(W.entries.map(e => [e.id, e]));
  byTitle = new Map(W.entries.map(e => [String(e.title || '').toLowerCase(), e]));
  kidsOf = new Map();
  for (const e of W.entries) {
    const p = parentOf(e);
    if (p && !ancestors(p).some(a => a.id === e.id) && p.id !== e.id) { if (!kidsOf.has(p.id)) kidsOf.set(p.id, []); kidsOf.get(p.id).push(e); }
  }
  for (const l of kidsOf.values()) l.sort((a, b) => nat(typeName(a.type), typeName(b.type)) || nat(a.title, b.title));
}
// In the sidebar, things nest only within their own section: a character living in a town is listed under People
// (and the town's page lists them under "In Brightwater")
const sameSec = (a, b) => sectionOfE(a)?.id === sectionOfE(b)?.id;
const sideKids = e => (kidsOf.get(e.id) || []).filter(k => sameSec(k, e));
const isRoot = e => { const p = parentOf(e); return !p || !kidsOf.get(p.id)?.includes(e) || !sameSec(e, p); };

/* ---------- links in writing ---------- */
const linker = (title, label) => { const e = byTitle.get(title.toLowerCase()); return e ? `<a class="lk" href="#/e/${e.id}">${label}</a>` : `<span class="lk miss" title="Not written yet">${label}</span>`; };
// titles linked to that have no entry yet: the to-do list for building the world
function missing() {
  const m = new Map();
  for (const e of W.entries) for (const t of new Set([e.body, ...(e.facts || []).map(f => f.v)].flatMap(x => M.linksIn(x)))) {
    if (byTitle.has(t)) continue;
    if (!m.has(t)) m.set(t, { title: t, from: [] });
    m.get(t).from.push(e);
  }
  // keep the way it was written for the name shown
  for (const x of m.values()) { const src = x.from[0]; const raw = [src.body, ...(src.facts || []).map(f => f.v)].join('\n').match(new RegExp(`\\[\\[\\s*(${x.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*(\\||\\]\\])`, 'i')); if (raw) x.show = raw[1]; }
  return [...m.values()].sort((a, b) => b.from.length - a.from.length || nat(a.title, b.title));
}
const unwritten = e => !String(e.body || '').trim();

/* ---------- pieces ---------- */
const li = e => `<a class="li" href="#/e/${e.id}"><span class="ic">${esc(icon(e))}</span><span class="nm">${esc(e.title || 'Untitled')}</span>${lock(e)}<span class="ty">${esc(typeName(e.type))}</span><span class="sm">${esc(e.summary || '')}</span></a>`;
const card = e => `<a class="ecard" href="#/e/${e.id}"><span class="pic" ${e.img?.id ? `style="background-image:url('${M.imgUrl(e.img, 400)}')"` : ''}>${e.img?.id ? '' : esc(icon(e))}</span><span class="tx"><b>${esc(e.title)}</b>${lock(e)}<span class="mu small">${esc(typeName(e.type))}</span><span class="sm">${esc(e.summary || '')}</span></span></a>`;
const listOf = (es, view = 'list') => (view === 'cards' ? `<div class="cards">${es.map(card).join('')}</div>` : `<div class="list">${es.map(li).join('')}</div>`);
const crumbs = parts => `<div class="crumbs">${parts.map(([t, h]) => (h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`)).join('<span class="sep">›</span>')}</div>`;

/* ---------- the sidebar ---------- */
function sideNode(e, cur, open) {
  const kids = sideKids(e);
  const a = `<a href="#/e/${e.id}" class="${cur === e.id ? 'on' : ''}">${esc(icon(e))} ${esc(e.title)}${e.revealed ? '' : ' 🔒'}</a>`;
  if (!kids.length) return a;
  const isOpen = open.has(e.id) || pv.side[e.id];
  return `<details class="ent" data-k="${e.id}" ${isOpen ? 'open' : ''}><summary>${a}<span class="n">${kids.length}</span></summary><div class="kids">${kids.map(k => sideNode(k, cur, open)).join('')}</div></details>`;
}
function renderSide(cur) {
  const ce = cur ? byId.get(cur) : null;
  const open = new Set(ce ? ancestors(ce).map(a => a.id) : []);
  const curSec = ce ? sectionOfE(ce) : null;
  let curRoot = ce; while (curRoot && !isRoot(curRoot)) curRoot = parentOf(curRoot);
  $('#side').innerHTML = W.sections.map(s => {
    const types = (s.types || []).map(t => ({ t, es: W.entries.filter(e => e.type === t.id) })).filter(x => x.es.length);
    const n = types.reduce((a, x) => a + x.es.length, 0);
    const secOpen = pv.side[`s:${s.id}`] ?? (curSec?.id === s.id);
    return `<details class="sec" data-k="s:${s.id}" style="--sc:${secColor(s)}" ${secOpen ? 'open' : ''}><summary>${esc(s.icon || '✨')} ${esc(s.name)}<span class="n">${n}</span></summary>
      ${types.map(({ t, es }) => {
        const roots = es.filter(isRoot).sort((a, b) => nat(a.title, b.title));
        const tOpen = pv.side[`t:${t.id}`] ?? (curRoot && curRoot.type === t.id);
        return roots.length ? `<details class="typ" data-k="t:${t.id}" ${tOpen ? 'open' : ''}><summary>${esc(t.name)}<span class="n">${roots.length}</span></summary>${roots.map(e => sideNode(e, cur, open)).join('')}</details>` : '';
      }).join('')}
      <a href="#/s/${s.id}" class="mu small">See all ${esc(s.name)} →</a></details>`;
  }).join('') + `<p class="mu small" style="padding:10px 6px">Things show under what they're <b>part of</b>. A town sits under its region, a layer under its plane.</p>`;
  $('#side').querySelectorAll('details[data-k]').forEach(d => d.addEventListener('toggle', () => { pv.side[d.dataset.k] = d.open; keep(); }));
}

/* ---------- pages ---------- */
function homePage() {
  const pins = pv.pins.map(id => byId.get(id)).filter(Boolean);
  const todo = missing(), recent = [...W.entries].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 6);
  const blank = W.entries.filter(unwritten).length;
  return `<h2>${esc(W.name || 'Lore')}</h2><p class="mu" style="margin:0 0 14px">${W.entries.length} entries · ${W.entries.filter(e => !e.revealed).length} hidden from players</p>
    <div class="tiles">${W.sections.map(s => { const ids = new Set((s.types || []).map(t => t.id)), n = W.entries.filter(e => ids.has(e.type)).length;
      return `<a class="tile" href="#/s/${s.id}" style="--sc:${secColor(s)}"><span class="ic">${esc(s.icon || '✨')}</span><b>${esc(s.name)}</b><span class="mu small">${n} entr${n === 1 ? 'y' : 'ies'}</span></a>`; }).join('')}</div>
    <div class="cols2">
      <div class="card"><h3>📌 Pinned</h3>${pins.length ? listOf(pins) : '<p class="mu small">Tap the 📌 on any entry to keep it here: the ones you use all the time.</p>'}</div>
      <div class="card"><h3>✍️ Still to write <span class="mu small">${todo.length}</span></h3>
        ${todo.length ? `<div class="list">${todo.slice(0, 8).map(x => `<a class="li miss" href="#/todo"><span class="ic">✍️</span><span class="nm">${esc(x.show || x.title)}</span><span class="ty">mentioned ${x.from.length}×</span></a>`).join('')}</div>${todo.length > 8 ? `<a class="small" href="#/todo">See all ${todo.length} →</a>` : ''}` : '<p class="mu small">Every link has an entry. Nice.</p>'}
        ${blank ? `<p class="small" style="margin:8px 0 0"><a href="#/q/?blank=1">${blank} entr${blank === 1 ? 'y has' : 'ies have'} nothing written yet →</a></p>` : ''}</div>
    </div>
    <div class="card"><h3>🕒 Recently changed</h3>${listOf(recent)}</div>`;
}
function sectionPage(sid) {
  const s = W.sections.find(x => x.id === sid); if (!s) return homePage();
  const view = pv.view === 'cards' ? 'cards' : 'list';
  const groups = (s.types || []).map(t => ({ t, es: W.entries.filter(e => e.type === t.id).sort((a, b) => nat(a.title, b.title)) }));
  const body = groups.map(({ t, es }) => {
    const k = `${s.id}:${t.id}`, open = pv.fold[k] !== false;
    let inner;
    if (view === 'list' && es.length > 20) {
      const letters = [...new Set(es.map(e => (e.title[0] || '#').toUpperCase()))];
      const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
      inner = `<div class="az">${all.map(L => (letters.includes(L) ? `<a href="javascript:void 0" data-jump="L-${t.id}-${L}">${L}</a>` : `<span>${L}</span>`)).join('')}</div>`
        + letters.map(L => `<div class="letter" id="L-${t.id}-${L}">${L}</div>${listOf(es.filter(e => (e.title[0] || '#').toUpperCase() === L))}`).join('');
    } else inner = es.length ? listOf(es, view) : '<p class="mu small" style="padding:0 8px">Nothing here yet.</p>';
    return `<details class="grp" data-fold="${k}" ${open ? 'open' : ''}><summary>${esc(t.icon || '')} ${esc(t.name)} <span class="n">${es.length}</span></summary><div class="in">${inner}</div></details>`;
  }).join('');
  return `${crumbs([['Home', '#/'], [s.name]])}<div class="sechead" style="--sc:${secColor(s)}"><h2>${esc(s.icon || '')} ${esc(s.name)}</h2>
    <div class="seg" role="group" aria-label="Show as"><button data-view="list" aria-pressed="${view === 'list'}">☰ List</button><button data-view="cards" aria-pressed="${view === 'cards'}">▦ Cards</button></div>
    <button data-allfold="1">Fold all</button><button data-allfold="0">Open all</button></div>${body}`;
}
function entryPage(id) {
  const e = byId.get(id); if (!e) return homePage();
  const s = sectionOfE(e), anc = ancestors(e), pi = parentInfo(e);
  const facts = (e.facts || []).filter(f => String(f.v || '').trim());
  const kids = kidsOf.get(e.id) || [];
  const backs = W.entries.filter(x => x.id !== e.id && [x.body, ...(x.facts || []).map(f => f.v)].some(t => M.linksIn(t).includes(e.title.toLowerCase())));
  const pinned = pv.pins.includes(e.id);
  const kidTypes = [...new Set(kids.map(k => k.type))];
  return `${crumbs([['Home', '#/'], ...(s ? [[s.name, `#/s/${s.id}`]] : []), ...anc.map(a => [a.title, `#/e/${a.id}`]), [e.title]])}
  <article class="card" style="border-top:4px solid ${s ? secColor(s) : 'var(--bd)'}">
    ${e.img?.id ? `<div class="hero"><img src="${M.imgUrl(e.img, 1200)}" alt="" onerror="this.onerror=null;this.src='${M.imgUrl2(e.img)}'"></div>` : ''}
    <div class="etitle"><div class="grow"><h2>${esc(e.title)}</h2><span class="etype">${esc(icon(e))} ${esc(typeName(e.type))}${s ? ` · ${esc(s.name)}` : ''}</span>${e.revealed ? '' : ' <span class="lock">🔒 Hidden from players</span>'}</div>
      <button class="pin" data-pin="${e.id}" aria-pressed="${pinned}" title="${pinned ? 'Unpin' : 'Pin to the home page'}">📌</button></div>
    <div class="partof">Part of: ${pi ? `<a class="lk" href="#/e/${pi.p.id}">${esc(pi.p.title)}</a>${pi.guessed ? ` <span class="guess">(guessed from its ${esc(pi.why)})</span>` : ''}` : '<span class="mu">nothing</span>'}
      <button class="link" data-partof="${e.id}">Change</button></div>
    ${e.summary ? `<p class="lead">${esc(e.summary)}</p>` : ''}
    ${facts.length ? `<dl class="facts">${facts.map(f => `<div><dt>${esc(f.k)}${f.hidden ? ' 🔒' : ''}</dt><dd>${M.render(f.v, linker)}</dd></div>`).join('')}</dl>` : ''}
    <div class="body">${M.render(e.body, linker) || '<p class="mu">Nothing written yet.</p>'}</div>
  </article>
  ${kids.length ? `<div class="card"><h3>In ${esc(e.title)} <span class="mu small">${kids.length}</span></h3>${kidTypes.map(t => `<p class="mu small" style="margin:6px 0 2px">${esc(typeName(t))}</p>${listOf(kids.filter(k => k.type === t))}`).join('')}</div>` : ''}
  ${backs.length ? `<div class="card"><h3>Mentioned in</h3><div class="chips">${backs.map(x => `<a class="chip" href="#/e/${x.id}">${esc(icon(x))} ${esc(x.title)}</a>`).join('')}</div></div>` : ''}`;
}
function searchPage(q, opt) {
  const ty = opt.get('type') || '', sh = opt.get('shown') || '', blank = opt.get('blank') === '1';
  let es = q ? M.search(W.entries, q) : [...W.entries].sort((a, b) => nat(a.title, b.title));
  if (ty) es = es.filter(e => e.type === ty);
  if (sh === 'shown') es = es.filter(e => e.revealed); if (sh === 'hidden') es = es.filter(e => !e.revealed);
  if (blank) es = es.filter(unwritten);
  return `${crumbs([['Home', '#/'], ['Search']])}<h2>${q ? `“${esc(q)}”` : 'Everything'}</h2>
    <div class="filters"><select data-f="type"><option value="">Every type</option>${W.sections.map(s => `<optgroup label="${esc(s.name)}">${(s.types || []).map(t => `<option value="${t.id}" ${ty === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      <select data-f="shown"><option value="">Shown or hidden</option><option value="shown" ${sh === 'shown' ? 'selected' : ''}>Players can see</option><option value="hidden" ${sh === 'hidden' ? 'selected' : ''}>Hidden from players</option></select>
      <label class="small"><input type="checkbox" data-f="blank" ${blank ? 'checked' : ''}> Nothing written yet</label>
      <span class="mu small">${es.length} found</span></div>
    <div class="card">${es.length ? listOf(es) : '<p class="mu">Nothing matches.</p>'}</div>`;
}
function todoPage() {
  const todo = missing();
  return `${crumbs([['Home', '#/'], ['Still to write']])}<h2>✍️ Still to write</h2><p class="mu">Names you've linked to that don't have an entry yet, most mentioned first. Write them in the Lore app.</p>
    <div class="card">${todo.map(x => `<div class="li miss"><span class="ic">✍️</span><span class="nm">${esc(x.show || x.title)}</span><span class="sm">in ${x.from.slice(0, 4).map(f => `<a class="lk" href="#/e/${f.id}">${esc(f.title)}</a>`).join(', ')}${x.from.length > 4 ? ` and ${x.from.length - 4} more` : ''}</span></div>`).join('') || '<p class="mu">Every link has an entry.</p>'}</div>`;
}

/* ---------- Part of picker ---------- */
function pickParent(id) {
  const e = byId.get(id); if (!e) return;
  const below = new Set(); const walk = x => { for (const k of kidsOf.get(x.id) || []) if (!below.has(k.id)) { below.add(k.id); walk(k); } }; walk(e);
  const m = $('#modal'); m.hidden = false;
  const draw = q => {
    const es = (q ? M.search(W.entries, q) : [...W.entries].sort((a, b) => nat(a.title, b.title))).filter(x => x.id !== id && !below.has(x.id)).slice(0, 60);
    m.querySelector('.list').innerHTML = es.map(x => `<a class="li" href="javascript:void 0" data-to="${x.id}"><span class="ic">${esc(icon(x))}</span><span class="nm">${esc(x.title)}</span><span class="ty">${esc(typeName(x.type))}</span></a>`).join('') || '<p class="mu">Nothing matches.</p>';
  };
  m.innerHTML = `<div class="box" role="dialog" aria-label="Part of"><h3>What is ${esc(e.title)} part of?</h3>
    <input type="search" placeholder="Search…" autocomplete="off"><div class="list"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button data-to="">Not part of anything</button>${guessParent(e) ? '<button data-to="guess">Use the guess</button>' : ''}<button data-close style="margin-left:auto">Cancel</button></div></div>`;
  const inp = m.querySelector('input'); inp.oninput = () => draw(inp.value.trim()); draw(''); inp.focus();
  m.onclick = ev => {
    const b = ev.target.closest('[data-to],[data-close]');
    if (!b && ev.target !== m) return;
    if (b?.dataset.to !== undefined) {
      if (b.dataset.to === 'guess') delete pv.parents[id]; else pv.parents[id] = b.dataset.to;
      keep(); rebuild();
    }
    m.hidden = true; m.innerHTML = ''; route();
  };
}

/* ---------- moving around ---------- */
function route() {
  const h = location.hash.replace(/^#\/?/, ''), [kind, rest = ''] = h.split(/\/(.*)/s);
  let html, cur = '';
  if (kind === 'e') { cur = rest; html = entryPage(rest); }
  else if (kind === 's') html = sectionPage(rest);
  else if (kind === 'q') { const [q, o = ''] = rest.split('?'); html = searchPage(decodeURIComponent(q || ''), new URLSearchParams(o)); if (document.activeElement !== $('#q')) $('#q').value = decodeURIComponent(q || ''); }
  else if (kind === 'todo') html = todoPage();
  else html = homePage();
  $('#app').innerHTML = html;
  renderSide(cur);
  document.body.classList.remove('drawer'); $('#scrim').hidden = true; $('#menu').setAttribute('aria-expanded', 'false');
  if (kind !== 'q') window.scrollTo(0, 0);
}
function bind() {
  window.addEventListener('hashchange', route);
  $('#q').addEventListener('input', () => {
    const v = $('#q').value.trim(), cur = location.hash.startsWith('#/q/') ? location.hash.split('?')[1] || '' : '';
    const h = `#/q/${encodeURIComponent(v)}${cur ? `?${cur}` : ''}`;
    if (location.hash.startsWith('#/q/')) { history.replaceState(null, '', h); route(); } else location.hash = h;
  });
  $('#app').addEventListener('click', ev => {
    const t = ev.target;
    const v = t.closest('[data-view]'); if (v) { pv.view = v.dataset.view; keep(); route(); return; }
    const af = t.closest('[data-allfold]'); if (af) { $('#app').querySelectorAll('details.grp').forEach(d => { d.open = af.dataset.allfold === '0'; pv.fold[d.dataset.fold] = d.open; }); keep(); return; }
    const j = t.closest('[data-jump]'); if (j) { ev.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const p = t.closest('[data-pin]'); if (p) { const id = p.dataset.pin; pv.pins = pv.pins.includes(id) ? pv.pins.filter(x => x !== id) : [id, ...pv.pins]; keep(); route(); return; }
    const po = t.closest('[data-partof]'); if (po) { pickParent(po.dataset.partof); }
  });
  $('#app').addEventListener('toggle', ev => { const d = ev.target; if (d.matches?.('details.grp')) { pv.fold[d.dataset.fold] = d.open; keep(); } }, true);
  $('#app').addEventListener('change', ev => {
    const f = ev.target.closest('[data-f]'); if (!f) return;
    const [q, o = ''] = (location.hash.split('#/q/')[1] || '').split('?'), opt = new URLSearchParams(o);
    const val = f.type === 'checkbox' ? (f.checked ? '1' : '') : f.value;
    if (val) opt.set(f.dataset.f, val); else opt.delete(f.dataset.f);
    location.hash = `#/q/${q || ''}${opt.toString() ? `?${opt}` : ''}`;
  });
  $('#menu').onclick = () => { const on = !document.body.classList.contains('drawer'); document.body.classList.toggle('drawer', on); $('#scrim').hidden = !on; $('#menu').setAttribute('aria-expanded', String(on)); };
  $('#scrim').onclick = () => { document.body.classList.remove('drawer'); $('#scrim').hidden = true; };
  if (pv.banner === false) $('#banner').hidden = true;
  $('#bannerX').onclick = () => { $('#banner').hidden = true; pv.banner = false; keep(); };
}

async function start() {
  W = await readWorld();
  if (!W || !(W.entries || []).length) {
    $('#side').innerHTML = '';
    $('#app').innerHTML = `<div class="card"><h2>Open Lore first</h2><p>This preview uses the lore kept on this device. Open the <a class="lk" href="../index.html">Lore app</a> on this device (signed in, so your world comes down from your Drive), then come back here.</p></div>`;
    return;
  }
  W.sections = W.sections?.length ? W.sections : M.defaultSections();
  $('#wname').textContent = W.name || '';
  document.title = `${W.name || 'Lore'}: Preview`;
  rebuild(); bind(); route();
}
start();
