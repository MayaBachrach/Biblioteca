'use strict';
/* Biblioteca — EPUB reader with tap-to-translate and offline language packs. No build step. */

const readJSON = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch { return fb; } };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- icons ---------- */
/* iOS home-screen apps can report a viewport shorter than the screen, leaving a dead band at the bottom. Use the full height. */
function fitViewport() {
  let h = innerHeight;
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone) {
    const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
    const full = innerWidth < innerHeight ? long : short;
    if (full > h && full - h < 160) h = full;
  }
  document.documentElement.style.setProperty('--h', h + 'px');
}
fitViewport(); ['resize', 'orientationchange', 'pageshow'].forEach((ev) => addEventListener(ev, fitViewport));
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>', list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  aa: '<path d="M3 19l5-13 5 13M5 14h6"/><path d="M14 19l3.2-8 3.3 8M15.2 16h4.6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M6 12h12M12 6v12"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>',
  book: '<path d="M4 5.5A1.500 1.500 0 0 1 5.500 4H11v15H5.500A1.500 1.500 0 0 0 4 20.500zM20 5.500A1.500 1.500 0 0 0 18.500 4H13v15h5.500a1.500 1.500 0 0 1 1.500 1.500z"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.5" cy="12" r="1.8"/></g>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
function paintIcons(root = document) { $$('[data-ico]', root).forEach((e) => { const hz = e.querySelector(':scope > .hz'); e.innerHTML = ico(e.dataset.ico); if (hz) e.appendChild(hz); }); }
$('#btn-packs').innerHTML = ico('globe');
$('#library').addEventListener('scroll', (e) => $('#lib-nav').classList.toggle('scrolled', e.target.scrollTop > 34), { passive: true });
const syncPromo = () => {};

/* ---------- tiny IndexedDB wrapper ---------- */
const db = (() => {
  let p;
  const open = () => (p ||= new Promise((res, rej) => {
    const r = indexedDB.open('biblioteca', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('packs', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; r.onblocked = () => { p = null; rej(new Error('Storage is blocked')); };
  }));
  const tx = async (store, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => { const t = d.transaction(store, mode); const out = fn(t.objectStore(store)); t.oncomplete = () => res(out.result); t.onerror = () => rej(t.error); });
  };
  return {
    get: (s, k) => tx(s, 'readonly', (o) => o.get(k)), all: (s) => tx(s, 'readonly', (o) => o.getAll()),
    put: (s, v) => tx(s, 'readwrite', (o) => o.put(v)), del: (s, k) => tx(s, 'readwrite', (o) => o.delete(k)),
  };
})();

/* ---------- settings ---------- */
const DEFAULTS = { theme: 'auto', font: 'serif', fs: 19, lh: 1.55, mg: 1, layout: 'pages', align: 'justify' };
const _lock = (s) => { s.font = 'serif'; s.layout = 'pages'; s.align = 'justify'; if (s.theme === 'paper' || s.theme === 'night') s.theme = 'auto'; };
const settings = Object.assign({}, DEFAULTS, (() => { const s = readJSON('biblioteca.settings', {}); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; })());
if (!(settings.fs >= 13 && settings.fs <= 34)) settings.fs = DEFAULTS.fs;
if ('justify' in settings) { settings.align = settings.justify === false ? 'left' : 'justify'; delete settings.justify; }
if (!settings.themeV) { settings.theme = 'auto'; settings.themeV = 1; }
settings.lh = DEFAULTS.lh; settings.mg = DEFAULTS.mg;
_lock(settings);
const saveSettings = () => localStorage.setItem('biblioteca.settings', JSON.stringify(settings));
const FONTS = { serif: 'ui-serif,"New York","Iowan Old Style",Georgia,"Times New Roman",serif', sans: 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif', mono: 'ui-monospace,Menlo,Consolas,monospace' };
const MARGINS = [10, 26, 46, 72];

// Dark only:  the book itself uses the theme picked in its Appearance menu.
const activeTheme = () => 'crimson';
function applyTheme() {
  const t = activeTheme();
  document.documentElement.dataset.theme = t;
  $('#library').dataset.lib = 'crimson';
  $('meta[name=theme-color]').content = { night: '#000', crimson: '#0b0b0c', paper: '#f4eee2', leopard: '#f2f2f7' }[t] || '#000';
}
applyTheme();

/* ---------- in-app confirm dialog (native confirm() is blocked in sandboxed frames) ---------- */
function ask(title, msg, okLabel = 'OK') {
  return new Promise((res) => {
    const d = $('#dlg'); $('#dlg-title').textContent = title; $('#dlg-msg').textContent = msg; $('#dlg-ok').textContent = okLabel; $('#dlg-ok').classList.toggle('danger', /remove|delete/i.test(okLabel)); d.hidden = false;
    const done = (v) => { d.hidden = true; $('#dlg-ok').onclick = $('#dlg-cancel').onclick = d.onclick = null; res(v); };
    $('#dlg-ok').onclick = () => done(true); $('#dlg-cancel').onclick = () => done(false);
    d.onclick = (e) => { if (e.target === d) done(false); };
  });
}

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 2400) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}

/* =====================================================================
   EPUB parsing
   ===================================================================== */
const dirname = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
function resolvePath(base, rel) {
  if (/^[a-z]+:/i.test(rel)) return null;
  const u = new URL(rel, 'http://x/' + base);
  try { return decodeURIComponent(u.pathname.slice(1)); } catch { return u.pathname.slice(1); }
}
const byName = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];
const textOf = (doc, name) => (byName(doc, name)[0]?.textContent || '').trim();

class Epub {
  constructor(zip) { this.zip = zip; this.blobUrls = new Map(); }
  static async open(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const e = new Epub(zip);
    const container = await e.readXml('META-INF/container.xml');
    const root = byName(container, 'rootfile')[0]?.getAttribute('full-path');
    if (!root) throw new Error('Not a valid EPUB (no package file)');
    e.opfPath = root; e.base = dirname(root);
    const opf = await e.readXml(root);
    e.title = textOf(opf, 'title') || 'Untitled';
    e.author = byName(opf, 'creator').map((c) => c.textContent.trim()).filter(Boolean).join(', ');
    e.lang = (textOf(opf, 'language') || '').toLowerCase().split(/[-_]/)[0];
    e.manifest = {};
    byName(opf, 'item').forEach((i) => { e.manifest[i.getAttribute('id')] = { href: i.getAttribute('href'), type: i.getAttribute('media-type'), props: i.getAttribute('properties') || '' }; });
    e.spine = byName(opf, 'itemref').map((r) => e.manifest[r.getAttribute('idref')]).filter(Boolean).map((m) => resolvePath(e.base, m.href));
    if (!e.spine.length) throw new Error('This EPUB has no readable chapters');
    // cover
    let cov = Object.values(e.manifest).find((m) => m.props.split(/\s+/).includes('cover-image'));
    if (!cov) {
      const meta = byName(opf, 'meta').find((m) => m.getAttribute('name') === 'cover');
      if (meta) cov = e.manifest[meta.getAttribute('content')];
    }
    e.coverPath = cov ? resolvePath(e.base, cov.href) : null;
    // toc
    const nav = Object.values(e.manifest).find((m) => m.props.split(/\s+/).includes('nav'));
    const ncx = Object.values(e.manifest).find((m) => m.type === 'application/x-dtbncx+xml');
    e.toc = [];
    try {
      if (nav) e.toc = await e.parseNav(resolvePath(e.base, nav.href));
      if (!e.toc.length && ncx) e.toc = await e.parseNcx(resolvePath(e.base, ncx.href));
    } catch (err) { console.warn('toc', err); }
    if (!e.toc.length) e.toc = e.spine.map((p, i) => ({ label: 'Section ' + (i + 1), spine: i, frag: '', depth: 0 }));
    return e;
  }
  async readText(path) {
    const f = this.zip.file(path) || this.zip.file(decodeURI(path)) || this.zip.file(path.replace(/%20/g, ' '));
    if (!f) throw new Error('Missing file ' + path);
    return f.async('string');
  }
  async readXml(path) {
    const txt = (await this.readText(path)).replace(/^\uFEFF/, '');
    return new DOMParser().parseFromString(txt, 'application/xml');
  }
  spineIndex(path) { return this.spine.indexOf(path); }
  tocEntry(href, from, label, depth) {
    const [p, frag = ''] = href.split('#');
    const full = p ? resolvePath(dirname(from), p) : from;
    const i = this.spineIndex(full);
    return i < 0 ? null : { label: label.replace(/\s+/g, ' ').trim() || 'Untitled', spine: i, frag: decodeURIComponent(frag), depth };
  }
  async parseNav(path) {
    const doc = new DOMParser().parseFromString(await this.readText(path), 'text/html');
    const nav = [...doc.querySelectorAll('nav')].find((n) => (n.getAttribute('epub:type') || n.getAttribute('type') || '').includes('toc')) || doc.querySelector('nav');
    const out = [];
    const walk = (ol, depth) => {
      for (const li of ol.children) {
        const a = li.querySelector(':scope > a, :scope > span');
        if (a && a.getAttribute('href')) { const t = this.tocEntry(a.getAttribute('href'), path, a.textContent, depth); if (t) out.push(t); }
        const sub = li.querySelector(':scope > ol'); if (sub) walk(sub, depth + 1);
      }
    };
    const ol = nav?.querySelector('ol'); if (ol) walk(ol, 0);
    return out;
  }
  async parseNcx(path) {
    const doc = await this.readXml(path); const out = [];
    const walk = (parent, depth) => {
      for (const np of [...parent.children].filter((c) => c.localName === 'navPoint')) {
        const label = np.getElementsByTagNameNS('*', 'text')[0]?.textContent || '';
        const src = np.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src');
        if (src) { const t = this.tocEntry(src, path, label, depth); if (t) out.push(t); }
        walk(np, depth + 1);
      }
    };
    const map = byName(doc, 'navMap')[0]; if (map) walk(map, 0);
    return out;
  }
  async blobUrl(path) {
    if (this.blobUrls.has(path)) return this.blobUrls.get(path);
    const f = this.zip.file(path) || this.zip.file(decodeURI(path));
    if (!f) return null;
    const ext = path.split('.').pop().toLowerCase();
    const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' }[ext] || 'application/octet-stream';
    const url = URL.createObjectURL(new Blob([await f.async('arraybuffer')], { type }));
    this.blobUrls.set(path, url); return url;
  }
  async coverBlob() {
    if (!this.coverPath) {   // no declared cover: use the first image on the first page (common in Calibre-made books)
      try {
        const html = await this.readText(this.spine[0]);
        const m = html.match(/<img[^>]+src=["']([^"']+)["']/i) || html.match(/<image[^>]+href=["']([^"']+)["']/i);
        const p = m && resolvePath(dirname(this.spine[0]), m[1]);
        if (p && this.zip.file(p)) this.coverPath = p;
      } catch {}
      if (!this.coverPath) return null;
    }
    const f = this.zip.file(this.coverPath); if (!f) return null;
    const ext = this.coverPath.split('.').pop().toLowerCase();
    return new Blob([await f.async('arraybuffer')], { type: ext === 'png' ? 'image/png' : ext === 'svg' ? 'image/svg+xml' : 'image/jpeg' });
  }
  /** Returns a DocumentFragment of sanitised chapter content. */
  async chapter(index) {
    const path = this.spine[index];
    const txt = (await this.readText(path)).replace(/^\uFEFF/, '');
    let doc = new DOMParser().parseFromString(txt, 'application/xhtml+xml');
    if (doc.querySelector('parsererror') || !doc.body) doc = new DOMParser().parseFromString(txt, 'text/html');
    const body = doc.body || doc.documentElement;
    const frag = document.createDocumentFragment();
    const wrap = document.createElement('div'); wrap.className = 'chapter'; wrap.dataset.spine = index;
    // Clean the parsed (inert) document first so nothing loads from the wrong path
    const root = body, mk = (t) => root.ownerDocument.createElement(t);
    root.querySelectorAll('script,style,link,meta,iframe,object,embed,form,audio,video,title').forEach((n) => n.remove());
    root.querySelectorAll('*').forEach((el) => {
      for (const a of [...el.attributes]) { const n = a.name.toLowerCase(); if (n.startsWith('on') || n === 'style' || n === 'srcset') el.removeAttribute(a.name); }
    });
    for (const img of root.querySelectorAll('img')) {
      const p = resolvePath(dirname(path), img.getAttribute('src') || '');
      const url = p && (await this.blobUrl(p)); if (url) img.setAttribute('src', url); else img.remove();
    }
    for (const svg of [...root.querySelectorAll('svg')]) {
      const im = svg.querySelector('image'); const href = im && (im.getAttribute('xlink:href') || im.getAttribute('href'));
      if (!href) { svg.removeAttribute('width'); svg.removeAttribute('height'); continue; }
      const p = resolvePath(dirname(path), href); const url = p && (await this.blobUrl(p));
      if (url) { const ni = mk('img'); ni.setAttribute('src', url); svg.replaceWith(ni); } else svg.remove();
    }
    root.querySelectorAll('a[href]').forEach((a) => {
      const h = a.getAttribute('href');
      if (h.startsWith('#')) { a.dataset.frag = decodeURIComponent(h.slice(1)); a.dataset.spine = index; }
      else if (!/^[a-z][a-z0-9+.-]*:/i.test(h)) {
        const t = this.tocEntry(h, path, '', 0); if (t) { a.dataset.spine = t.spine; a.dataset.frag = t.frag; }
      }
      a.removeAttribute('href'); a.setAttribute('role', 'link');
    });
    for (const n of [...root.childNodes]) wrap.appendChild(document.importNode(n, true));
    frag.appendChild(wrap); return frag;
  }
  destroy() { this.blobUrls.forEach((u) => URL.revokeObjectURL(u)); this.blobUrls.clear(); }
}

/* =====================================================================
   Translation engine — offline language packs
   ===================================================================== */
const Packs = {
  manifest: null, loaded: new Map(), installed: new Set(),
  async init() {
    for (const r of await db.all('packs')) this.installed.add(r.id);
    try {
      const res = await fetch('packs/manifest.json', { cache: 'no-cache' });
      if (!res.ok) throw 0;
      this.manifest = await res.json(); localStorage.setItem('biblioteca.manifest', JSON.stringify(this.manifest));
    } catch { try { this.manifest = readJSON('biblioteca.manifest', null); } catch {} }
    this.manifest ||= { packs: [], langs: {} };
    this.refresh();
  },
  async refresh() {   // quietly pick up improved dictionaries for packs already installed
    for (const id of [...this.installed]) {
      try {
        const rec = await db.get('packs', id), info = this.manifest.packs.find((p) => p.id === id);
        if (rec && info?.rev && rec.rev !== info.rev) await this.download(id);
      } catch {}
    }
  },
  name(code) { return this.manifest?.langs?.[code]?.[0] || { en: 'English', he: 'Hebrew' }[code] || code; },
  native(code) { return this.manifest?.langs?.[code]?.[1] || { en: 'English', he: 'עברית' }[code] || code; },
  langs() { const s = new Set(['en']); (this.manifest?.packs || []).forEach((p) => { s.add(p.from); s.add(p.to); }); this.installed.forEach((id) => id.split('-').forEach((c) => s.add(c))); return [...s]; },
  async download(id, onProgress) {
    const info = this.manifest.packs.find((p) => p.id === id); if (!info) throw new Error('Unknown pack');
    const res = await fetch(`packs/${id}.json`); if (!res.ok) throw new Error('Download failed (' + res.status + ')');
    const total = info.bytes; const reader = res.body.getReader(); const chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress?.(Math.min(1, got / total)); }
    const buf = await new Blob(chunks).arrayBuffer();
    await this.parse(buf); // validate before saving
    await db.put('packs', { id, data: buf, saved: Date.now(), rev: info.rev });
    this.installed.add(id); this.loaded.delete(id);
  },
  async parse(buf) {
    const u8 = new Uint8Array(buf);
    const stream = u8[0] === 0x1f && u8[1] === 0x8b ? new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')) : new Blob([buf]).stream();
    return JSON.parse(await new Response(stream).text());
  },
  async remove(id) { await db.del('packs', id); this.installed.delete(id); this.loaded.delete(id); },
  async load(id) {
    if (this.loaded.has(id)) return this.loaded.get(id);
    const rec = await db.get('packs', id); if (!rec) return null;
    const pack = await this.parse(rec.data); this.loaded.set(id, pack); return pack;
  },
};

const NIQQUD = /[\u0591-\u05C7]/g;
const HE_PREFIX = new Set([...'והבכלמש']);
const stripPunct = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// irregular English forms -> base word (shook -> shake, men -> man)
const IRREG = Object.assign(Object.create(null), Object.fromEntries('arose:arise arisen:arise awoke:awake awoken:awake was:be were:be been:be am:be is:be are:be bore:bear borne:bear born:bear beaten:beat became:become began:begin begun:begin bent:bend bent:bend bound:bind bound:bind bit:bite bitten:bite bled:bleed bled:bleed blew:blow blown:blow broke:break broken:break bred:breed bred:breed brought:bring brought:bring built:build built:build burnt:burn burnt:burn bought:buy bought:buy caught:catch caught:catch chose:choose chosen:choose clung:cling clung:cling came:come crept:creep crept:creep dealt:deal dealt:deal dug:dig dug:dig dove:dive dived:dive did:do done:do does:do drew:draw drawn:draw dreamt:dream dreamt:dream drank:drink drunk:drink drove:drive driven:drive dwelt:dwell dwelt:dwell ate:eat eaten:eat fell:fall fallen:fall fed:feed fed:feed felt:feel felt:feel fought:fight fought:fight found:find found:find fled:flee fled:flee flung:fling flung:fling flew:fly flown:fly flies:fly forbade:forbid forbidden:forbid forgot:forget forgotten:forget forgave:forgive forgiven:forgive froze:freeze frozen:freeze got:get gotten:get gave:give given:give went:go gone:go goes:go ground:grind ground:grind grew:grow grown:grow hung:hang hung:hang had:have had:have has:have heard:hear heard:hear hid:hide hidden:hide held:hold held:hold kept:keep kept:keep knelt:kneel knelt:kneel knew:know known:know laid:lay laid:lay led:lead led:lead leant:lean leant:lean leapt:leap leapt:leap learnt:learn learnt:learn left:leave left:leave lent:lend lent:lend lay:lie lain:lie lit:light lit:light lost:lose lost:lose made:make made:make meant:mean meant:mean met:meet met:meet misled:mislead misled:mislead mistook:mistake mistaken:mistake overcame:overcome oversaw:oversee overseen:oversee overtook:overtake overtaken:overtake paid:pay paid:pay proved:prove proven:prove rode:ride ridden:ride rang:ring rung:ring rose:rise risen:rise ran:run said:say said:say saw:see seen:see sought:seek sought:seek sold:sell sold:sell sent:send sent:send sewed:sew sewn:sew shook:shake shaken:shake shone:shine shone:shine shot:shoot shot:shoot showed:show shown:show shrank:shrink shrunk:shrink sang:sing sung:sing sank:sink sunk:sink sat:sit sat:sit slew:slay slain:slay slept:sleep slept:sleep slid:slide slid:slide slung:sling slung:sling smelt:smell smelt:smell spoke:speak spoken:speak sped:speed sped:speed spelt:spell spelt:spell spent:spend spent:spend spilt:spill spilt:spill spun:spin spun:spin spat:spit spat:spit sprang:spring sprung:spring stood:stand stood:stand stole:steal stolen:steal stuck:stick stuck:stick stung:sting stung:sting stank:stink stunk:stink strode:stride stridden:stride struck:strike stricken:strike strung:string strung:string strove:strive striven:strive swore:swear sworn:swear swept:sweep swept:sweep swelled:swell swollen:swell swam:swim swum:swim swung:swing swung:swing took:take taken:take taught:teach taught:teach tore:tear torn:tear told:tell told:tell thought:think thought:think threw:throw thrown:throw trod:tread trodden:tread understood:understand understood:understand undertook:undertake undertaken:undertake undid:undo undone:undo woke:wake woken:wake wore:wear worn:wear wove:weave woven:weave wept:weep wept:weep won:win won:win wound:wind wound:wind withdrew:withdraw withdrawn:withdraw wrung:wring wrung:wring wrote:write written:write men:man women:woman children:child feet:foot teeth:tooth geese:goose mice:mouse people:person dying:die lying:lie tying:tie'.split(' ').map((p) => p.split(':'))));
// contractions -> what to look up (the pack also has many of them as words of their own)
const CONTRACT = Object.assign(Object.create(null), { "can't": ['cannot', 'can'], "won't": ['will'], "shan't": ['shall'], "ain't": ['be'], "i'm": ['i'], "let's": ['let'],
  "gonna": ['going to', 'go'], "wanna": ['want'], "gotta": ['got to', 'must'], "y'all": ['you'], "o'clock": ['clock'], "'em": ['them'] });
function candidates(word, lang) {
  const out = []; const add = (w) => { if (w && !out.includes(w)) out.push(w); };
  let w = stripPunct(word.replace(/[’‘]/g, "'"));
  if (lang === 'he') {
    const base = w.replace(NIQQUD, '').replace(/[\u05F3']/g, '');
    add(w); add(base);
    for (let n = 1; n <= 3; n++) {      // strip clitic prefixes: ו ה ב כ ל מ ש
      const pre = [...base.slice(0, n)]; if (pre.length < n || !pre.every((c) => HE_PREFIX.has(c)) || base.length - n < 2) break;
      add(base.slice(n));
    }
    return out;
  }
  add(w); const lw = w.toLowerCase(); add(lw);
  if (lang === 'en') {
    if (CONTRACT[lw]) CONTRACT[lw].forEach(add);
    const s = lw.replace(/'s$|s'$/, ''); add(s);
    if (IRREG[s]) add(IRREG[s]);
    if (s.includes('-')) { add(s.replace(/-/g, '')); add(s.replace(/-/g, ' ')); const parts = s.split('-').filter((p) => p.length > 1); parts.reverse().forEach((p) => { add(p); if (IRREG[p]) add(IRREG[p]); }); }
    const rules = [[/ies$/, 'y'], [/ied$/, 'y'], [/ves$/, 'f'], [/ves$/, 'fe'], [/(ss|x|ch|sh|z)es$/, '$1'], [/s$/, ''], [/ied$/, 'y'], [/ed$/, ''], [/ed$/, 'e'], [/d$/, ''],
      [/(.)\1ing$/, '$1'], [/ing$/, ''], [/ing$/, 'e'], [/(.)\1ed$/, '$1'], [/ly$/, ''], [/ily$/, 'y'], [/ally$/, ''], [/ly$/, 'le'], [/(.)\1er$/, '$1'], [/ier$/, 'y'], [/er$/, ''], [/er$/, 'e'], [/(.)\1est$/, '$1'], [/iest$/, 'y'], [/est$/, ''], [/est$/, 'e'], [/n't$/, ''], [/'ll$|'re$|'ve$|'d$|'m$/, '']];
    for (const [re, rep] of rules) if (re.test(s)) add(s.replace(re, rep));
  }
  return out;
}

async function lookup(word, from, to, midSentence = true) {
  const id = `${from}-${to}`;
  if (!Packs.installed.has(id)) return { status: 'nopack', id };
  const pack = await Packs.load(id); if (!pack) return { status: 'nopack', id };
  const find = (w) => { for (const c of candidates(w, from)) { const i = pack.idx[c]; if (i !== undefined) return { key: c, entry: pack.defs[i] }; } return null; };
  const hit = find(word); if (hit) return { status: 'ok', id, ...hit };
  if (from === 'en') {
    const lw = stripPunct(word).toLowerCase();
    if (to === 'he') {   // word families the dictionary may not list: un-X, X-less, X-ness
      const neg = lw.startsWith('un') && lw.length > 5 && find(lw.slice(2));
      if (neg) { const adj = neg.entry.filter(([p]) => /adj|adv/.test(p)); if (adj.length) return { status: 'ok', id, key: 'un + ' + neg.key, entry: adj.map(([p, g]) => [p, g.map((x) => 'לא ' + x)]) }; }
      const less = /less(ly|ness)?$/.test(lw) && find(lw.replace(/less(ly|ness)?$/, ''));
      if (less) return { status: 'ok', id, key: less.key + ' + less', entry: [['adj', less.entry[0][1].slice(0, 2).map((x) => 'חסר ' + x)]] };
      const ness = /ness$/.test(lw) && find(lw.replace(/ness$/, '').replace(/i$/, 'y'));
      if (ness) return { status: 'ok', id, key: ness.key + ' + ness', entry: [['noun', ness.entry[0][1].slice(0, 2).map((x) => 'היות ' + x)]] };
    }
    // compound words (fingertips = finger + tips, waistline = waist + line): both halves must be whole dictionary words,
    // and words that look inflected or derived are left alone, so 'florist' never becomes 'flo + rist'
    if (!/(ing|ed|ly|er|est|ate|ous|ive|ist|ism|ity|ion|ment|able|ible|al|ic|ant|ent|ure)$/.test(lw.replace(/s$/, ''))) {
      const STOP = new Set(['for', 'out', 'dis', 'pre', 'sub', 'subs', 'trans', 'mis', 'miss', 'con', 'com', 'dec', 'can', 'end', 'inter', 'per', 'pro', 'bon', 'non', 'anti', 'semi', 'auto']);
      const exact = (w) => { const i = pack.idx[w] ?? pack.idx[w.replace(/s$/, '')]; return i === undefined ? null : { key: pack.idx[w] !== undefined ? w : w.replace(/s$/, ''), entry: pack.defs[i] }; };
      for (let k = lw.length - 4; k >= 3; k--) {
        const h1 = lw.slice(0, k); if (STOP.has(h1) || (h1.endsWith('s') && exact(h1.slice(0, -1)))) continue;   // pin+stripes, not pins+tripes
        const a = exact(h1), b = a && exact(lw.slice(k));
        if (a && b) return { status: 'ok', id, key: a.key + ' + ' + b.key, entry: [['compound', [`${a.key}: ${a.entry[0][1].slice(0, 2).join(', ')}`, `${b.key}: ${b.entry[0][1].slice(0, 2).join(', ')}`]]] };
      }
    }
    if (midSentence && /^\p{Lu}/u.test(stripPunct(word))) return { status: 'name', id };
  }
  return { status: 'miss', id };
}

/* =====================================================================
   Library
   ===================================================================== */
const state = { book: null, rec: null, epub: null, spine: 0, page: 0, pages: 1, step: 1, gap: 48, dir: 'ltr', pending: null, tapped: null };

const COVER_COLORS = ['#9b1c23', '#7a1220', '#b23a2e', '#5a1a24', '#2f3a4a', '#3d4a3a', '#6b3a2a', '#1f1f23'];
function coverColor(t) { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COVER_COLORS[h % COVER_COLORS.length]; }

async function renderLibrary() {
  const books = (await db.all('books')).sort((a, b) => (b.opened || b.added) - (a.opened || a.added));
  const shelf = $('#shelf'); shelf.innerHTML = '';
  $('#empty').hidden = books.length > 0; $('#btn-edit').hidden = !books.length; if (!books.length) setEditing(false); syncPromo();
  for (const b of books) {
    const el = document.createElement('div'); el.className = 'book'; el.tabIndex = 0; el.setAttribute('role', 'button');
    el.innerHTML = `<div class="cover ${b.cover ? '' : 'fallback'}">${b.cover ? '' : `<span class="ft"></span><span class="fa"></span>`}</div>
      <h3></h3><p></p><button class="del" aria-label="Remove book"></button>`;
    $('h3', el).textContent = b.title; $('p', el).textContent = bookMeta(b);
    const coverEl = $('.cover', el), plain = () => { coverEl.classList.add('fallback'); coverEl.innerHTML = '<span class="ft"></span><span class="fa"></span>'; $('.ft', coverEl).textContent = b.title; $('.fa', coverEl).textContent = b.author || ''; coverEl.style.setProperty('--cv', coverColor(b.title)); };
    el.dataset.id = b.id;
    if (b.cover) {
      const im = new Image(); im.alt = ''; im.decoding = 'async';
      im.src = URL.createObjectURL(b.cover instanceof Blob ? b.cover : new Blob([b.cover.buf], { type: b.cover.type }));
      im.onerror = async () => {   // cover bytes lost: rebuild from the book file, else show a plain cover
        im.onerror = null;
        try { const ep = await Epub.open(b.data); const bl = await ep.coverBlob(); ep.destroy(); if (!bl) throw 0; b.cover = { buf: await bl.arrayBuffer(), type: bl.type }; db.put('books', b); im.src = URL.createObjectURL(bl); } catch { im.remove(); plain(); }
      };
      coverEl.prepend(im);
    } else plain();
    el.addEventListener('click', (ev) => { if (ev.target.closest('.del') || $('#library').classList.contains('editing')) return; openBook(b.id, $('.cover', el)); });
    el.addEventListener('keydown', (ev) => { if (ev.target !== el) return; if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openBook(b.id, $('.cover', el)); } });
    $('.del', el).addEventListener('click', async () => { if (await ask('Remove book?', `“${b.title}” will be removed from this device. Your reading position is lost; the original file isn’t touched.`, 'Remove')) { await db.del('books', b.id); renderLibrary(); toast('Book removed'); } });
    shelf.appendChild(el);
  }
}

async function addBookBuffer(buf, name = '') {
  const epub = await Epub.open(buf);
  const cb = await epub.coverBlob().catch(() => null);
  const cover = cb ? { buf: await cb.arrayBuffer(), type: cb.type } : null;
  const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await db.put('books', { id, title: epub.title || name, author: epub.author, lang: epub.lang, cover, data: buf, added: Date.now(), nSpine: epub.spine.length, progress: { spine: 0, frac: 0 } });
  epub.destroy(); return id;
}
async function addFiles(files) {
  let n = 0;
  for (const f of files) {
    try { await addBookBuffer(await f.arrayBuffer(), f.name); n++; } catch (e) { console.error(e); toast(`Couldn’t open ${f.name}: ${e.message}`, 4000); }
  }
  if (n) { toast(n === 1 ? 'Book added' : `${n} books added`); renderLibrary(); }
}
$('#file-input').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
let dragDepth = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#drop').hidden = false; } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('#drop').hidden = true; addFiles([...(e.dataTransfer?.files || [])].filter((f) => /\.epub$/i.test(f.name))); });

/* =====================================================================
   Reader
   ===================================================================== */
const pager = $('#pager'), stage = $('#stage'), reader = $('#reader');
let chromeTimer = 0;   // pending auto-hide of the bars; cancelled by any interaction

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.32,.72,0,1)';   // the iOS navigation curve
const lib = $('#library');
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const libContent = () => [$('#lib-nav'), $('.lib-wrap', lib)];
let busy = false;   // one transition at a time

// A copy of a cover laid exactly over it, so it can grow out to fill the screen (or shrink back into its slot).
function heroFrom(cover) {
  const r = cover.getBoundingClientRect(), el = cover.cloneNode(true);
  el.classList.add('hero'); el.removeAttribute('tabindex'); el.style.visibility = '';
  Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.appendChild(el);
  return { el, r };
}
// transform that makes a rect cover the whole screen (aspect kept, centred)
function fillScreen(r) {
  const W = innerWidth, H = innerHeight, s = Math.max(W / r.width, H / r.height);
  return `translate(${(W - r.width * s) / 2 - r.left}px, ${(H - r.height * s) / 2 - r.top}px) scale(${s})`;
}
// One glass control becomes another (the library's pill and the book's ⋯, Edit and ✕): a glass blob moves and
// resizes while the old content fades out and the new one fades in.
function morph(from, to, ms = 520) {
  if (!from || !to || reduced()) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!a.width || !b.width) return Promise.resolve();
  const layer = (el) => {
    const d = document.createElement('div'), cs = getComputedStyle(el);
    d.innerHTML = el.innerHTML; d.style.font = cs.font; d.style.letterSpacing = cs.letterSpacing;
    d.querySelectorAll('.hz,input').forEach((n) => n.remove()); d.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    return d;
  };
  const g = document.createElement('div'), la = layer(from), lb = layer(to);
  g.className = 'glass morph'; g.append(la, lb);
  const box = (r) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: Math.min(r.width, r.height) / 2 + 'px' });
  Object.assign(g.style, box(a)); lb.style.opacity = '0';
  document.body.appendChild(g);
  from.style.visibility = 'hidden'; to.style.visibility = 'hidden';
  Glass.kick(ms + 200);
  la.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6)' }], { duration: ms * 0.4, easing: 'ease-in', fill: 'forwards' });
  lb.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: ms * 0.55, delay: ms * 0.35, easing: 'cubic-bezier(.34,1.3,.64,1)', fill: 'forwards' });
  return g.animate([box(a), box(b)], { duration: ms, easing: ease, fill: 'forwards' }).finished.catch(() => {})
    .then(() => { to.style.visibility = ''; g.remove(); });   // `from` stays hidden: its screen is going away
}
const fadeIn = (el, delay = 0, ms = 300) => el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, delay, easing: 'ease-out', fill: 'backwards' });
const bookMeta = (b) => {
  const pct = Math.round(((b.progress?.spine || 0) + (b.progress?.frac || 0)) / (b.nSpine || 1) * 100);
  return [b.author, pct ? pct + '%' : ''].filter(Boolean).join(' · ');
};

let wantClose = false;   // a back press that arrived mid-transition; honoured as soon as the transition ends
async function openBook(id, fromEl) {
  if (busy) return; busy = true;
  try { await openBookNow(id, fromEl); } finally { busy = false; }
  if (wantClose) { wantClose = false; closeBook(); }
}
async function openBookNow(id, fromEl) {
  const rec = await db.get('books', id); if (!rec) return;
  $('#toast').hidden = true; setMenu(false); setEditing(false);
  $('#book-title').textContent = rec.title; $('#pos-label').textContent = '';
  pager.innerHTML = ''; pager.style.transition = 'none'; pager.style.opacity = '0';
  // the history entry comes first, so a back press during the opening closes the book instead of leaving the app
  if (!history.state?.read) history.pushState({ read: 1 }, '', '#read');
  // the reader appears over the same backdrop, its chrome already in place (no slide-in), then the library's controls morph into it
  reader.classList.add('no-anim'); reader.classList.remove('chrome-off'); reader.hidden = false; applyTheme();
  const move = fromEl && !reduced();
  let hero = null, grow = null, libFade = [];
  if (move) {
    hero = heroFrom(fromEl); fromEl.style.visibility = 'hidden';
    grow = hero.el.animate([{ transform: 'none' }, { transform: fillScreen(hero.r) }], { duration: 560, easing: ease, fill: 'forwards' });
    libFade = libContent().map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' }));
    morph($('.pill-group'), $('#btn-menu'));
    const edit = $('#btn-edit');
    if (edit.hidden) fadeIn($('#btn-back'), 200); else morph(edit, $('#btn-back'));
    fadeIn($('.run-title'), 260); fadeIn($('#pos-label'), 260);
  } else lib.classList.add('away');
  await frame(); reader.classList.remove('no-anim');
  if (grow) await grow.finished.catch(() => {});
  const undo = () => {   // put the library back exactly as it was
    hero?.el.remove(); if (fromEl) fromEl.style.visibility = ''; libFade.forEach((x) => x.cancel());
    [$('.pill-group'), $('#btn-edit')].forEach((el) => (el.style.visibility = ''));
    reader.hidden = true; lib.classList.remove('away'); pager.innerHTML = '';
    if (history.state?.read) history.back();
  };
  // parse once the motion is done, so nothing stutters; the cover fills the screen meanwhile
  try {
    state.epub?.destroy(); state.epub = await Epub.open(rec.data);
    const lp = readJSON('biblioteca.p.' + rec.id, null); if (lp && typeof lp.spine === 'number') rec.progress = lp;
    state.rec = rec; rec.opened = Date.now();
    if (!rec.lang) rec.lang = state.epub.lang || 'en';
    buildToc(); applyLayout();
    await loadChapter(rec.progress?.spine || 0, rec.progress?.frac || 0);
  } catch (e) {
    undo(); toast('Could not open book: ' + e.message, 4000); return;
  }
  // the library stays as it is, just out of sight; this book moves to the front, ready for the way back
  lib.classList.add('away'); libFade.forEach((x) => x.cancel());
  const card = $(`.book[data-id="${id}"]`, lib);
  if (card && card !== $('#shelf').firstElementChild) $('#shelf').prepend(card);
  lib.scrollTop = 0;
  pager.style.transition = 'opacity .35s ease'; pager.style.opacity = '1';
  if (hero) {
    await hero.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    hero.el.remove(); if (fromEl) fromEl.style.visibility = '';
  }
  setTimeout(offerPack, 1100);
  armHide(2600);
}

async function closeBook() {
  if (reader.hidden) return;
  if (busy) { wantClose = true; return; }
  busy = true;
  try { await closeBookNow(); } finally { busy = false; }
}
async function closeBookNow() {
  clearTimeout(chromeTimer); closeTr(); setMenu(false);
  await saveProgress(true);
  const rec = state.rec, card = rec && $(`.book[data-id="${rec.id}"]`, lib);
  if (card) $('p', card).textContent = bookMeta(rec);
  [$('.pill-group'), $('#btn-edit')].forEach((el) => (el.style.visibility = ''));
  lib.classList.remove('away');
  if (!reduced()) {
    const tgt = card && $('.cover', card), r = tgt?.getBoundingClientRect();
    const shown = !reader.classList.contains('chrome-off');
    libContent().forEach((el) => fadeIn(el, 180, 360));
    pager.style.transition = 'opacity .2s ease'; pager.style.opacity = '0';
    [$('.run-title'), $('#pos-label')].forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }));
    const back = shown ? [morph($('#btn-menu'), $('.pill-group')), $('#btn-edit').hidden ? null : morph($('#btn-back'), $('#btn-edit'))]
      : [fadeIn($('.pill-group'), 200)?.finished, fadeIn($('#btn-edit'), 200)?.finished];
    if (!shown) [$('#btn-back'), $('#btn-menu')].forEach((el) => (el.style.visibility = 'hidden'));
    if (r && r.bottom > 0 && r.top < innerHeight) {
      const hero = heroFrom(tgt), T = fillScreen(hero.r); tgt.style.visibility = 'hidden';
      await hero.el.animate([{ transform: T, opacity: 0, easing: 'linear' }, { transform: T, opacity: 1, offset: 0.22, easing: ease }, { transform: 'none', opacity: 1 }],
        { duration: 680, fill: 'forwards' }).finished.catch(() => {});
      tgt.style.visibility = ''; hero.el.remove();
    } else await new Promise((res) => setTimeout(res, 380));
    await Promise.all(back.map((p) => p?.catch?.(() => {}) ?? p));
  }
  reader.hidden = true; pager.innerHTML = '';
  [$('#btn-back'), $('#btn-menu')].forEach((el) => (el.style.visibility = ''));
  [$('.run-title'), $('#pos-label')].forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
  state.epub?.destroy(); state.epub = null;
}
$('#btn-back').addEventListener('click', () => { if (history.state?.read) history.back(); else closeBook(); });

function bookLang() { return state.rec?.lang || 'en'; }
function targetLang() {
  const from = bookLang(); const t = state.rec?.target;
  if (t && t !== from) return t;
  return from === 'en' ? 'he' : 'en';
}

function applyLayout() {
  const root = document.documentElement.style;
  const scroll = settings.layout === 'scroll';
  pager.classList.toggle('scroll', scroll);
  const m = MARGINS[settings.mg];
  stage.classList.toggle('is-scroll', scroll);
  stage.style.setProperty('--px', Math.max(m, scroll ? 18 : 0) + 'px');   // top/bottom spacing (incl. safe areas) lives in CSS
  pager.style.setProperty('--bfont', FONTS[settings.font]);
  pager.style.setProperty('--fs', settings.fs + 'px');
  pager.style.setProperty('--lh', settings.lh);
  pager.style.setProperty('--ta', settings.align === 'left' ? 'start' : 'justify');
  measure();
}
function measure() {
  if (pager.classList.contains('scroll')) { pager.style.removeProperty('--cw'); state.pages = 1; return; }
  const ex0 = parseFloat(stage.style.getPropertyValue('--ex')) || 0, lineH = settings.fs * settings.lh;
  const base = Math.floor(pager.clientHeight) + ex0, ex = base - Math.floor(base / lineH) * lineH;
  stage.style.setProperty('--ex', ex + 'px');
  const W = Math.floor(pager.clientWidth), H = Math.floor(base - ex);
  const G = 48, cols = W >= 920 ? 2 : 1, cw = Math.floor((W - (cols - 1) * G) / cols);
  pager.style.setProperty('--cw', cw + 'px'); pager.style.setProperty('--cg', G + 'px'); pager.style.setProperty('--ph', H + 'px');
  state.gap = G; state.step = cols === 1 ? W + G : cols * cw + (cols - 1) * G + G;
}
const isScroll = () => pager.classList.contains('scroll');
const sign = () => (state.dir === 'rtl' ? -1 : 1);

function countPages() {
  if (isScroll()) { state.pages = 1; return; }
  state.pages = Math.max(1, Math.round((pager.scrollWidth + state.gap) / state.step));
}
function gotoPage(p, smooth = false) {
  p = Math.max(0, Math.min(state.pages - 1, p)); state.page = p;
  pager.scrollTo({ left: sign() * p * state.step, behavior: smooth ? 'smooth' : 'instant' });
  updateStatus();
}
function frac() {
  if (isScroll()) { const m = pager.scrollHeight - pager.clientHeight; return m > 0 ? pager.scrollTop / m : 0; }
  return state.pages > 1 ? state.page / state.pages : 0;
}
function pageOfEl(el) {
  const r = el.getBoundingClientRect(), c = pager.getBoundingClientRect();
  const x = state.dir === 'rtl' ? (c.right - r.right) + Math.abs(pager.scrollLeft) : r.left - c.left + pager.scrollLeft;
  return Math.max(0, Math.floor((x + 2) / state.step));
}

async function loadChapter(index, where = 0) {
  const ep = state.epub; index = Math.max(0, Math.min(ep.spine.length - 1, index));
  closeTr();
  const frag = await ep.chapter(index);
  pager.innerHTML = ''; pager.appendChild(frag);
  pager.classList.remove('settle'); void pager.offsetWidth; pager.classList.add('settle');
  state.spine = index;
  // direction: from content (Hebrew/Arabic letters) else book language
  const sample = pager.textContent.slice(0, 600);
  const rtlCount = (sample.match(/[\u0590-\u08FF]/g) || []).length, latin = (sample.match(/[A-Za-z]/g) || []).length;
  state.dir = rtlCount > latin ? 'rtl' : rtlCount === 0 && latin > 0 ? 'ltr' : ['he', 'ar', 'fa', 'ur'].includes(bookLang()) ? 'rtl' : 'ltr';
  pager.dir = state.dir; pager.lang = bookLang();   // lang drives hyphenation
  if (isScroll()) {
    const b = document.createElement('button'); b.className = 'next-ch'; b.textContent = index < ep.spine.length - 1 ? 'Next chapter' : 'The end';
    b.disabled = index >= ep.spine.length - 1; b.onclick = () => loadChapter(index + 1, 0); pager.appendChild(b);
  }
  measure(); countPages();
  await new Promise((r) => requestAnimationFrame(r)); measure(); countPages();
  if (typeof where === 'object' && where.frag) {
    const el = pager.querySelector(`[id="${CSS.escape(where.frag)}"]`) || pager.querySelector(`[name="${CSS.escape(where.frag)}"]`);
    if (el) { if (isScroll()) el.scrollIntoView(); else gotoPage(pageOfEl(el)); } else if (!isScroll()) gotoPage(0);
  } else if (where === 'end') { if (isScroll()) pager.scrollTop = pager.scrollHeight; else gotoPage(state.pages - 1); }
  else if (typeof where === 'number' && where > 0) { if (isScroll()) pager.scrollTop = where * (pager.scrollHeight - pager.clientHeight); else gotoPage(Math.round(where * state.pages)); }
  else if (isScroll()) pager.scrollTop = 0; else gotoPage(0);
  updateStatus(); markToc();
}

function next() {
  if (isScroll()) return pager.scrollBy({ top: pager.clientHeight * 0.9, behavior: 'smooth' });
  if (state.page < state.pages - 1) gotoPage(state.page + 1, true);
  else if (state.spine < state.epub.spine.length - 1) loadChapter(state.spine + 1, 0); else toast('The end');
}
function prev() {
  if (isScroll()) return pager.scrollBy({ top: -pager.clientHeight * 0.9, behavior: 'smooth' });
  if (state.page > 0) gotoPage(state.page - 1, true);
  else if (state.spine > 0) loadChapter(state.spine - 1, 'end');
}

let saveT;
function updateStatus() {
  const n = state.epub.spine.length, f = frac();
  const overall = Math.min(1, (state.spine + (isScroll() ? f : state.pages > 1 ? (state.page + 1) / state.pages : 1)) / n);
  $('#pos-label').textContent = isScroll() ? Math.round(overall * 100) + '%' : `Page ${state.page + 1} of ${state.pages}`;
  const cur = [...state.epub.toc].reverse().find((t) => t.spine <= state.spine);
  $('#book-title').textContent = cur?.label || state.rec.title;
  clearTimeout(saveT); saveT = setTimeout(saveProgress, 600);
}
async function saveProgress(now) {
  if (!state.rec) return;
  state.rec.progress = { spine: state.spine, frac: frac() };
  try { localStorage.setItem('biblioteca.p.' + state.rec.id, JSON.stringify(state.rec.progress)); } catch {}
  if (now === true) await db.put('books', state.rec);
}
pager.addEventListener('scroll', () => { if (isScroll()) updateStatus(); }, { passive: true });

/* ---- TOC ---- */
function buildToc() {
  const box = $('#toc-list'); box.innerHTML = '';
  state.epub.toc.forEach((t, i) => {
    const a = document.createElement('a'); a.textContent = t.label; a.style.paddingInlineStart = 6 + t.depth * 18 + 'px'; a.dataset.i = i;
    a.onclick = () => { closeSheets(true); loadChapter(t.spine, { frag: t.frag }); }; box.appendChild(a);
  });
}
function markToc() {
  const idx = state.epub.toc.reduce((acc, t, i) => (t.spine <= state.spine ? i : acc), -1);
  $$('#toc-list a').forEach((a, i) => a.classList.toggle('cur', i === idx));
}

/* ---- input: tap / swipe / keys ---- */
let down = null;
let lpT = 0;
stage.addEventListener('pointerdown', (e) => {
  clearTimeout(chromeTimer); setMenu(false); down = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId, fired: false };
  clearTimeout(lpT);
  lpT = setTimeout(() => {   // press and hold on a word: translate it
    if (!down || down.fired) return;
    const hit = wordAt(down.x, down.y);
    if (hit) { down.fired = true; translateHit(hit); haptic(); }
  }, 240);   // iOS default is 500ms; taps rarely exceed ~150ms, so 240 is quick yet safe
});
stage.addEventListener('pointermove', (e) => {
  if (!down) return; const far = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10;
  if (far) clearTimeout(lpT);
  if (far && down.fired && !down.gone) { down.gone = true; closeTr(); }   // moving the finger dismisses the card
});
stage.addEventListener('pointercancel', () => { clearTimeout(lpT); if (down?.fired) closeTr(); down = null; });
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('pointerup', (e) => {
  clearTimeout(lpT);
  if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y, d = down; down = null;
  if (d.fired) { closeTr(); return; }          // lifting the finger dismisses the card
  if (getSelection().toString().length > 1) return;
  if (!isScroll() && Math.abs(dx) > 50 && Math.abs(dy) < 70 && Date.now() - d.t < 700) { (dx < 0) === (state.dir === 'ltr') ? next() : prev(); return; }
  if (Math.hypot(dx, dy) < 10) handleTap(e);
});
function handleTap(e) {
  const a = e.target.closest?.('a[data-spine], a[data-frag]');
  if (a) {
    const sp = +a.dataset.spine, fr = a.dataset.frag;
    if (sp === state.spine && fr) { const el = pager.querySelector(`[id="${CSS.escape(fr)}"]`); if (el) { isScroll() ? el.scrollIntoView() : gotoPage(pageOfEl(el)); return; } }
    loadChapter(sp, { frag: fr }); return;
  }
  if (!$('#tr').hidden) { closeTr(); return; }
  const W = innerWidth, x = e.clientX;       // edges turn the page, anywhere else toggles menu + page number
  if (!isScroll() && (x < W * 0.22 || x > W * 0.78)) { ((x < W * 0.22) === (state.dir === 'ltr')) ? prev() : next(); return; }
  clearTimeout(chromeTimer); reader.classList.toggle('chrome-off');
  if (reader.classList.contains('chrome-off')) setMenu(false); else armHide();
}
addEventListener('keydown', (e) => {
  if (reader.hidden || e.target.matches('input,select')) return;
  const ltr = state.dir === 'ltr';
  if (e.key === 'ArrowRight') (ltr ? next : prev)(); else if (e.key === 'ArrowLeft') (ltr ? prev : next)();
  else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); next(); } else if (e.key === 'PageUp') prev();
  else if (e.key === 'Escape') { if (!$('#scrim').hidden) closeSheets(); else if (!$('#tr').hidden) closeTr(); }
});
let rzT;
addEventListener('resize', () => {
  if (reader.hidden || !state.epub) return; clearTimeout(rzT);
  rzT = setTimeout(() => { const f = frac(); measure(); countPages(); isScroll() ? 0 : gotoPage(Math.round(f * state.pages)); updateStatus(); }, 150);
});
function relayout() { const f = frac(); applyLayout(); countPages(); if (!isScroll()) gotoPage(Math.round(f * state.pages)); updateStatus(); }

/* ---- word picking ---- */
const WORD_CH = /[\p{L}\p{M}\p{N}'’\u05F3\u05F4]/u;
function caretAt(x, y) {
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p ? { node: p.offsetNode, off: p.offset } : null; }
  if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r ? { node: r.startContainer, off: r.startOffset } : null; }
  return null;
}
function wordAt(x, y) {
  const c = caretAt(x, y); if (!c || c.node.nodeType !== 3 || !pager.contains(c.node)) return null;
  const t = c.node.data; let s = c.off, e = c.off;
  // caret may sit after the tapped char; try both sides
  const chars = [...t]; // careful with astral chars — fine for most scripts
  if (!(s < t.length && WORD_CH.test(t[s])) && s > 0 && WORD_CH.test(t[s - 1])) { s--; e--; }
  if (!(s < t.length && WORD_CH.test(t[s]))) return null;
  while (s > 0 && WORD_CH.test(t[s - 1])) s--;
  e = c.off > s ? c.off : s; while (e < t.length && WORD_CH.test(t[e])) e++;
  let word = t.slice(s, e), ls = 0; while (/^['’\u05F3\u05F4]/.test(word.slice(ls))) ls++;
  word = word.replace(/^['’]+|['’]+$/g, ''); if (!word) return null;
  const range = document.createRange(); range.setStart(c.node, s); range.setEnd(c.node, e);
  const ok = [...range.getClientRects()].some((r) => x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6);
  void chars; return ok ? { word, range } : null;
}
function highlight(range) {
  if (window.CSS?.highlights) CSS.highlights.set('tapped', new Highlight(range));
}
function clearHighlight() { window.CSS?.highlights?.delete('tapped'); }

/* ---- translation card ---- */
const tr = $('#tr'), trBody = $('#tr-body');
let trOut = 0;
function closeTr() {
  state.tapped = null; clearHighlight();
  if (tr.hidden) return;
  clearTimeout(trOut); tr.classList.add('out');
  trOut = setTimeout(() => { tr.hidden = true; tr.classList.remove('out'); }, reduced() ? 0 : 240);
}
$('#tr-close').addEventListener('click', closeTr);

const POS = { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb', name: 'name', intj: 'interjection', prep: 'preposition', pron: 'pronoun', conj: 'conjunction', particle: 'particle', num: 'number', det: 'determiner', phrase: 'phrase', prefix: 'prefix', suffix: 'suffix', character: 'letter', symbol: 'symbol', article: 'article', contraction: 'contraction', compound: 'compound word' };

async function translateHit({ word, range }) {
  state.tapped = word; highlight(range);
  // a capital letter means a name only when it isn't just starting a sentence
  const before = (range.startContainer.textContent || '').slice(0, range.startOffset).trimEnd();
  state.midSentence = before.length > 0 && !/[.!?:"“”‘’'—–(\[]$/.test(before);
  const rect = range.getBoundingClientRect();
  tr.classList.toggle('top', rect.bottom > innerHeight * 0.5);
  clearTimeout(trOut); tr.classList.remove('out'); tr.hidden = false; tr.scrollTop = 0; tr.removeAttribute('style');
  await renderTr(word);
}
async function renderTr(word) {
  const from = bookLang(), to = targetLang();
  const res = await lookup(word, from, to, state.midSentence);
  if (state.tapped !== word) return;
  const rtlWord = /[\u0590-\u05FF]/.test(word);
  const head = `<div class="tr-word" dir="${rtlWord ? 'rtl' : 'ltr'}">${esc(word)}</div>`;
  if (res.status === 'nopack') {
    const info = Packs.manifest.packs.find((p) => p.id === res.id);
    trBody.innerHTML = head + `<div class="tr-sub">${Packs.name(from)} → ${Packs.name(to)}</div>` + `<p class="tr-miss">Offline pack not installed. Get it from the globe in your library.</p>`;
    return;
  }
  const foot = `<div class="tr-foot"><span class="dot"></span> Offline · ${Packs.name(from)} → ${Packs.name(to)}</div>`;
  if (res.status === 'name') { trBody.innerHTML = head + `<span class="tr-pos">name</span><p class="tr-miss">A name of a person or place. Names stay as they are.</p>` + foot; return; }
  if (res.status === 'miss') { trBody.innerHTML = head + `<p class="tr-miss">This word isn’t in the offline dictionary yet.</p>` + foot; return; }
  const outRtl = to === 'he';
  const sub = res.key.toLowerCase() !== stripPunct(word).toLowerCase() ? `<div class="tr-sub" dir="${/[\u0590-\u05FF]/.test(res.key) ? 'rtl' : 'ltr'}">↳ ${esc(res.key)}</div>` : '';
  trBody.innerHTML = head + sub + res.entry.map(([pos, gl]) => `${pos ? `<span class="tr-pos">${esc(POS[pos] || pos)}</span>` : ''}<ol class="tr-gl" dir="${pos === 'compound' ? 'ltr' : outRtl ? 'rtl' : 'ltr'}">${gl.map((g) => `<li dir="auto">${esc(g)}</li>`).join('')}</ol>`).join('') + foot;
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtBytes = (b) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB');

/* =====================================================================
   Sheets
   ===================================================================== */
function openSheet(id) { clearTimeout(chromeTimer); closeSheets(true); $('#scrim').hidden = false; $('#' + id).hidden = false; }
let closing = 0;
function closeSheets(now) {
  const open = $$('.sheet').filter((s) => !s.hidden);
  const done = () => { $('#scrim').hidden = true; $('#scrim').classList.remove('out'); $$('.sheet').forEach((s) => { s.hidden = true; s.classList.remove('out'); }); closing = 0; syncPromo(); };
  if (!open.length || now === true || reduced()) { clearTimeout(closing); done(); return; }
  if (closing) return;
  $('#scrim').classList.add('out'); open.forEach((s) => s.classList.add('out'));
  closing = setTimeout(done, 280);
}
$('#scrim').addEventListener('click', () => closeSheets());
$$('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheets()));
$('#btn-toc').addEventListener('click', () => {
  openSheet('sheet-toc');
  const cur = $('#toc-list a.cur'), body = $('#sheet-toc .sheet-body');   // scroll the list only, never the sheet itself
  if (cur) body.scrollTop = cur.offsetTop - body.clientHeight / 2 + cur.offsetHeight / 2;
});
for (const id of ['btn-packs']) $('#' + id).addEventListener('click', () => { renderPacks(); syncAa(); openSheet('sheet-packs'); });

function syncAa() {
  $('#fs-minus').disabled = settings.fs <= 13; $('#fs-plus').disabled = settings.fs >= 34;
}
const upd = (k, v, relay = true) => { settings[k] = v; saveSettings(); if (relay && state.epub) relayout(); syncAa(); };
$('#fs-minus').addEventListener('click', () => upd('fs', Math.max(13, settings.fs - 1)));
$('#fs-plus').addEventListener('click', () => upd('fs', Math.min(34, settings.fs + 1)));

function renderPacks() {
  const box = $('#pack-list'); box.innerHTML = '';
  const packs = Packs.manifest?.packs || [];
  if (!packs.length) box.innerHTML = '<p class="muted">No packs available. Connect to the internet once to load the pack list.</p>';
  for (const p of packs) {
    const row = document.createElement('div'); row.className = 'pack';
    const inst = Packs.installed.has(p.id);
    row.innerHTML = `<div class="meta"><b>${esc(Packs.name(p.from))} → ${esc(Packs.name(p.to))}</b><span>${p.words.toLocaleString()} words · ${fmtBytes(p.bytes)}</span><div class="pr" hidden><i></i></div></div>
      ${inst ? '<button class="go ghost" data-act="rm">Remove</button>' : '<button class="go" data-act="dl">Get</button>'}`;
    row.addEventListener('click', async (e) => {
      const act = e.target.dataset?.act; if (!act) return;
      if (act === 'rm') { await Packs.remove(p.id); renderPacks(); }
      if (act === 'dl') {
        const bar = $('.pr', row), btn = e.target; bar.hidden = false; btn.disabled = true; btn.textContent = 'Downloading…';
        try { await Packs.download(p.id, (v) => ($('i', bar).style.width = v * 100 + '%')); toast('Installed — works offline'); } catch (err) { toast('Download failed: ' + err.message, 4000); }
        renderPacks();
      }
    });
    box.appendChild(row);
  }
}

/* ---------- accessibility semantics ---------- */
$$('.sheet').forEach((s) => { s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.setAttribute('aria-label', $('h3', s).textContent); });
$('#tr').setAttribute('role', 'dialog'); $('#tr').setAttribute('aria-label', 'Translation');
$('#toast').setAttribute('role', 'status'); $('#toast').setAttribute('aria-live', 'polite');

/* ---------- boot ---------- */
paintIcons();
history.replaceState(null, '', location.pathname);
addEventListener('popstate', () => { if (!reader.hidden) closeBook(); });
addEventListener('pagehide', () => saveProgress());
document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(); });
(async () => {
  try { await Packs.init(); await renderLibrary(); } catch (e) { toast('Could not open your library storage. Private browsing or a full disk can cause this.', 6000); }
  $('#library').classList.add('ready');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then((r) => { addEventListener('visibilitychange', () => document.visibilityState === 'visible' && r.update().catch(() => {})); }).catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && reader.hidden) location.reload(); }); }
  navigator.storage?.persist?.();
})();


function setEditing(on) { $('#library').classList.toggle('editing', on); $('#btn-edit').textContent = on ? 'Done' : 'Edit'; }
$('#btn-edit').addEventListener('click', () => setEditing(!$('#library').classList.contains('editing')));

/* reader menu (floating glass popover, like Apple Books) */
$('#btn-menu').addEventListener('click', () => { clearTimeout(chromeTimer); syncAa(); setMenu($('#menu').hidden); armHide(); });
$('#menu').addEventListener('click', () => armHide());
$('#menu').addEventListener('click', (e) => { if (e.target.closest('#btn-toc')) setMenu(false); });

function setMenu(on) { $('#menu').hidden = !on; $('#btn-menu').setAttribute('aria-expanded', on); $('#btn-menu').classList.toggle('open', on); }

/* entering a book without the matching language pack: ask once, politely */
async function offerPack() {
  const from = bookLang(), to = targetLang();
  const p = (Packs.manifest?.packs || []).find((x) => x.from === from && x.to === to);
  if (!p || Packs.installed.has(p.id)) return;
  const asked = readJSON('biblioteca.asked', []);
  if (asked.includes(p.id)) return;
  const yes = await ask('Translate offline?', `Download the ${Packs.name(p.from)} → ${Packs.name(p.to)} pack (${fmtBytes(p.bytes)}) to translate words in this book.`, 'Download');
  asked.push(p.id); localStorage.setItem('biblioteca.asked', JSON.stringify(asked));
  if (!yes) return;
  toast('Downloading…', 60000);
  try { await Packs.download(p.id, () => {}); toast('Ready. Press and hold a word.'); } catch (e) { toast('Download failed: ' + e.message, 4000); }
}

// Bars glide out after a few idle seconds; a quick tap brings them back.
function armHide(ms = 3500) {
  clearTimeout(chromeTimer);
  chromeTimer = setTimeout(() => {
    if (!$('#scrim').hidden || !$('#tr').hidden || reader.hidden) return;
    setMenu(false); reader.classList.add('chrome-off');
  }, ms);
}

// Haptics: Android uses the Vibration API. iOS Safari only ticks when the finger itself lands on a native
// switch (a scripted click is ignored), so haptic() only covers Android; iOS gets it from the overlays below.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function haptic() { if (!calm.matches) navigator.vibrate?.(12); }
// Newer iOS only ticks when the finger itself lands on the switch (a scripted click() is ignored), so each
// control gets an invisible label+switch laid over it: the touch toggles the native switch, then bubbles to the button.
['fs-minus', 'fs-plus', 'btn-menu', 'btn-toc'].forEach((id) => {
  const b = document.getElementById(id); if (!b) return;
  const l = document.createElement('label'); l.className = 'hz'; l.setAttribute('aria-hidden', 'true');
  const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; i.addEventListener('click', (e) => e.stopPropagation());
  l.appendChild(i); b.appendChild(l);
  if (navigator.vibrate) b.addEventListener('click', () => { if (!b.disabled) haptic(); });
});

// Glass controls are windows onto the same zebra the library paints behind them: same size, same place, just brighter.
// Each control gets the offset of the page-sized zebra relative to itself (--zx/--zy) and its size (--zs).
const Glass = (() => {
  const SEL = '.glass,#btn-back,#btn-menu,#menu';
  const img = new Image(); let iw = 640, ih = 1137, until = 0, raf = 0;
  img.onload = () => { iw = img.naturalWidth; ih = img.naturalHeight; kick(); };
  img.src = 'img/stripes.jpg';
  function paint() {
    const W = innerWidth, H = innerHeight, k = Math.max(W / iw, H / ih), sw = iw * k, sh = ih * k;
    const ox = (W - sw) / 2, oy = (H - sh) / 2;
    document.querySelectorAll(SEL).forEach((el) => {
      const r = el.getBoundingClientRect(); if (!r.width) return;
      const L = r.left, T = r.top;
      el.style.setProperty('--zs', `${sw}px ${sh}px`);
      el.style.setProperty('--zx', `${ox - L}px`); el.style.setProperty('--zy', `${oy - T}px`);
    });
  }
  function loop() { paint(); raf = performance.now() < until ? requestAnimationFrame(loop) : 0; }
  function kick(ms = 900) { until = performance.now() + ms; if (!raf) raf = requestAnimationFrame(loop); }
  ['pointerdown', 'click', 'scroll', 'resize', 'transitionrun', 'animationstart', 'orientationchange'].forEach((t) => addEventListener(t, () => kick(), { capture: true, passive: true }));
  new MutationObserver(() => kick()).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  kick();
  return { kick };
})();
