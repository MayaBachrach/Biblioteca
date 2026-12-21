// Builds offline language packs from the Wiktionary-derived dictionaries
// (Vuizur/Wiktionary-Dictionaries, CC-BY-SA). Output: packs/<from>-<to>.json.gz + packs/manifest.json
// usage: node tools/build-packs.mjs [es fr de ...]
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawDir = path.join(root, 'tools/raw');
const outDir = path.join(root, 'packs');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const LANGS = {
  es: ['Spanish', 'Español'], fr: ['French', 'Français'], de: ['German', 'Deutsch'],
  it: ['Italian', 'Italiano'], pt: ['Portuguese', 'Português'], ru: ['Russian', 'Русский'],
  la: ['Latin', 'Latina'], pl: ['Polish', 'Polski'], tr: ['Turkish', 'Türkçe'],
  el: ['Greek', 'Ελληνικά'], he: ['Hebrew', 'עברית'], ar: ['Arabic', 'العربية'],
  ja: ['Japanese', '日本語'], zh: ['Chinese', '中文'], ko: ['Korean', '한국어'],
};
const only = process.argv.slice(2);
const wanted = only.length ? only : Object.keys(LANGS);

const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

function parseDef(html) {
  const out = [];
  for (const block of html.split(/<br>(?=<i>)/)) {
    const m = block.match(/^<i>(.*?)<\/i>(.*)$/s);
    if (!m) continue;
    const pos = strip(m[1]);
    const glosses = [...m[2].matchAll(/<li>(.*?)<\/li>/gs)].map((x) => clip(strip(x[1]), 110)).filter(Boolean);
    if (glosses.length) out.push([pos, glosses.slice(0, 4)]);
  }
  return out.slice(0, 3);
}

const FORM_OF = /\b(of|form of|spelling of|variant of|participle of|inflection of|person (singular|plural))\b.*$/i;
function shortKey(g) {
  let s = g.replace(/^\([^)]*\)\s*/g, '').replace(/^\([^)]*\)\s*/g, '');
  s = s.split(/[;,(]/)[0].trim().toLowerCase();
  if (!s || s.length > 28) return null;
  if (/^(initialism|abbreviation|alternative|obsolete|plural|singular|feminine|masculine|first|second|third|gerund|present|past|imperative|inflection|nominative|accusative|genitive|dative|comparative|superlative|diminutive|augmentative|synonym|eye dialect|clipping|romanization|apocopic|rare|misspelling|archaic|dated)/.test(s)) return null;
  if (FORM_OF.test(s) && /\bof\b/.test(s)) return null;
  s = s.replace(/^(to|a|an|the)\s+/, '');
  if (!/^[a-z][a-z' -]*$/.test(s)) return null;
  if (s.split(' ').length > 3) return null;
  return s;
}

async function fetchRaw(name) {
  const file = path.join(rawDir, `${name}-English.tsv`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1e5) return file;
  const url = `https://raw.githubusercontent.com/Vuizur/Wiktionary-Dictionaries/master/${encodeURIComponent(name + '-English Wiktionary dictionary.tsv')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

async function fetchMuse() {
  const file = path.join(rawDir, 'muse-en-he.txt');
  if (!fs.existsSync(file) || fs.statSync(file).size < 1e5) {
    const res = await fetch('https://media.githubusercontent.com/media/tomlimi/MT-Tokenizer-Bias/1b404eaab3255d52598837a6940c5cd22ab84330/data/muse-dic/en-he.txt');
    if (!res.ok) throw new Error(`MUSE: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return fs.readFileSync(file, 'utf8');
}

const manifest = { generated: new Date().toISOString(), packs: [] };
const mfPath = path.join(outDir, 'manifest.json');
if (fs.existsSync(mfPath)) manifest.packs = JSON.parse(fs.readFileSync(mfPath, 'utf8')).packs;

function save(from, to, defs, idx) {
  const json = JSON.stringify({ v: 1, from, to, defs, idx });
  const id = `${from}-${to}`;
  fs.writeFileSync(path.join(outDir, `${id}.json`), json);
  const gz = { length: json.length }; // size shown to the user = bytes downloaded (servers usually gzip on the fly)
  manifest.packs = manifest.packs.filter((p) => p.id !== id);
  manifest.packs.push({ id, from, to, words: Object.keys(idx).length, bytes: gz.length, raw: json.length, rev: crypto.createHash('sha1').update(json).digest('hex').slice(0, 10) });
  console.log(id.padEnd(7), String(Object.keys(idx).length).padStart(7), 'forms', (gz.length / 1e6).toFixed(2), 'MB gz');
}

for (const code of wanted) {
  const [name] = LANGS[code];
  let file;
  try { file = await fetchRaw(name); } catch (e) { console.warn('skip', e.message); continue; }
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  // ---- X -> en
  const defs = [], idx = {}, merged = new Map();
  const rev = new Map(); // english key -> Map(pos -> lemma[])
  for (const line of lines) {
    const t = line.indexOf('\t');
    if (t < 0) continue;
    const forms = line.slice(0, t).split('|').map((f) => f.trim()).filter(Boolean);
    const d = parseDef(line.slice(t + 1));
    if (!forms.length || !d.length) continue;
    const i = defs.push(d) - 1;
    for (const f of forms) {
      for (const k of new Set([f, f.toLowerCase()])) {
        if (!(k in idx)) { idx[k] = i; continue; }
        const j = idx[k]; if (j === i) continue;
        // same spelling, different entry (e.g. Hebrew unpointed homographs): merge senses
        const ck = j + '+' + i; let m = merged.get(ck);
        if (m === undefined) {
          const blocks = [...defs[j]];
          for (const b of defs[i]) if (blocks.length < 5 && !blocks.some((x) => x[0] === b[0] && x[1][0] === b[1][0])) blocks.push(b);
          m = defs.push(blocks) - 1; merged.set(ck, m);
        }
        idx[k] = m;
      }
    }
    // reverse index (lemma = first form)
    const lemma = forms[0];
    for (const [pos, glosses] of d) {
      for (const g of glosses) {
        const plain = g.replace(/\([^)]*\)/g, ' ');
        for (const seg of plain.split(/[;,:.]/)) {
        const key = shortKey(seg.trim());
        if (!key) continue;
        let m = rev.get(key); if (!m) rev.set(key, (m = new Map()));
        let a = m.get(pos); if (!a) m.set(pos, (a = []));
        if (a.length < 6 && !a.includes(lemma)) a.push(lemma);
        }
      }
    }
  }
  save(code, 'en', defs, idx);
  // ---- en -> X
  const rdefs = [], ridx = {};
  if (code === 'he' && fs.existsSync(path.join(root, 'tools/core-en-he.tsv'))) {   // hand-written core vocabulary goes first
    const core = new Map();
    for (const row of fs.readFileSync(path.join(root, 'tools/core-en-he.tsv'), 'utf8').split('\n')) {
      const [w, pos, tr] = row.split('\t'); if (!w || !tr) continue;
      const k = w.toLowerCase(); let m = core.get(k); if (!m) core.set(k, (m = new Map()));
      m.set(pos, tr.split(',').map((x) => x.trim()));
    }
    for (const [k, cm] of core) {
      const old = rev.get(k) || new Map(); const m = new Map(cm);
      for (const [pos, ls] of old) if (!m.has(pos)) m.set(pos, ls);
      rev.set(k, m);
    }
  }
  if (code === 'he') {   // MUSE bilingual dictionary (Conneau et al. 2018, CC BY-NC 4.0): fills words Wiktionary lacks
    const muse = await fetchMuse(); const add = new Map();
    for (const row of muse.split('\n')) {
      const [en, he] = row.split('\t'); if (!en || !he || !/^[a-z][a-z'-]*$/.test(en) || !/^[\u05D0-\u05EA'"״׳-]+$/.test(he)) continue;
      if (rev.has(en)) continue;
      let a = add.get(en); if (!a) add.set(en, (a = []));
      if (!a.includes(he)) a.push(he);
    }
    for (const [en, list] of add) {
      // drop forms that are just another candidate with a clitic prefix (ה, ו, ש, ב, ל, מ, כ)
      const keep = list.filter((h) => !(h.length > 2 && 'הושבלמכ'.includes(h[0]) && list.includes(h.slice(1))));
      rev.set(en, new Map([['', keep.slice(0, 3)]]));
    }
  }
  for (const [key, m] of rev) {
    const entry = [...m.entries()].slice(0, 3).map(([pos, ls]) => [pos, ls]);
    ridx[key] = rdefs.push(entry) - 1;
  }
  save('en', code, rdefs, ridx);
  fs.writeFileSync(mfPath, JSON.stringify(manifest, null, 1));
}
manifest.langs = { en: ['English', 'English'], ...Object.fromEntries(Object.entries(LANGS).map(([k, v]) => [k, v])) };
manifest.packs.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(mfPath, JSON.stringify(manifest, null, 1));
console.log('total', (manifest.packs.reduce((s, p) => s + p.bytes, 0) / 1e6).toFixed(1), 'MB');
