'use strict';

/* ============================================================
   Allenamenti — registro sport, esercizi, serie, foto e statistiche.
   Tutti i dati restano sul telefono (IndexedDB).
   ============================================================ */

const DB_NAME = 'palestra';
const DB_VERSION = 3;
const FULL_MAX = 1600;
const THUMB = 360;
const GOAL_KEY = 'palestra-goal';

/* ---------- Catalogo iniziale ---------- */

const DEFAULT_SPORTS = [
  ['palestra', 'Palestra', 'strength'], ['calisthenics', 'Calisthenics', 'strength'],
  ['tennis', 'Tennis', 'cardio'], ['padel', 'Padel', 'cardio'], ['corsa', 'Corsa', 'cardio'],
  ['camminata', 'Camminata', 'cardio'], ['bici', 'Bici', 'cardio'], ['nuoto', 'Nuoto', 'cardio'],
  ['calcio', 'Calcio', 'cardio'], ['yoga', 'Yoga', 'cardio'],
];

const GROUPS = ['Petto', 'Schiena', 'Gambe', 'Spalle', 'Braccia', 'Addome', 'Corpo libero', 'Altro'];
// "*" = esercizio a tempo (si segnano i secondi invece delle ripetizioni)
const DEFAULT_EXERCISES = {
  'Petto': ['Panca piana con bilanciere', 'Panca inclinata con manubri', 'Distensioni con manubri', 'Croci ai cavi', 'Chest press', 'Pectoral machine'],
  'Schiena': ['Lat machine', 'Rematore con bilanciere', 'Rematore con manubrio', 'Pulley basso', 'Stacco da terra', 'Pullover ai cavi'],
  'Gambe': ['Squat con bilanciere', 'Leg press', 'Affondi', 'Leg extension', 'Leg curl', 'Hip thrust', 'Stacco rumeno', 'Calf raise'],
  'Spalle': ['Lento avanti', 'Shoulder press con manubri', 'Alzate laterali', 'Alzate posteriori', 'Face pull', 'Tirate al mento'],
  'Braccia': ['Curl con bilanciere', 'Curl con manubri', 'Hammer curl', 'French press', 'Pushdown ai cavi', 'Dip alla panca'],
  'Addome': ['Crunch', 'Plank*', 'Plank laterale*', 'Leg raise', 'Russian twist', 'Ab wheel', 'Mountain climber'],
  'Corpo libero': ['Piegamenti', 'Trazioni', 'Trazioni presa inversa', 'Dip alle parallele', 'Australian pull-up', 'Squat a corpo libero',
    'Pistol squat', 'Burpees', 'Pike push-up', 'Muscle-up', 'Verticale*', 'L-sit*', 'Front lever*', 'Back lever*', 'Hollow body hold*'],
};

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* Colori degli sport: palette categoriale validata, assegnata in ordine fisso.
   Dal 9° sport in poi: grigio neutro (il nome è sempre scritto accanto). */
// Tavolozza "tranquilla" pensata per lo sfondo scuro e l'arancione dell'app (palestra, cali, tennis, padel,
// corsa, camminata, bici, nuoto). Il nome dello sport è sempre scritto accanto al colore.
const SERIES_DARK = ['#6a8fd6', '#9cc47e', '#3aa89a', '#a983d8', '#d9687a', '#e8c6a8', '#f0a8c8', '#a6d4f0'];
const SERIES_LIGHT = SERIES_DARK;
const darkMQ = { matches: true, addEventListener() {} };   // tema scuro fisso
const sportColor = (s) => {
  const i = SPORTS.findIndex((x) => x.id === s.id);
  return i >= 0 && i < 8 ? (darkMQ.matches ? SERIES_DARK : SERIES_LIGHT)[i] : '#8c8c8c';
};
const chartColor = () => '#ff8a3d';   // grafici nel colore dell'app

/* ---------- Database ---------- */

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = (e) => {
        const d = r.result;
        if (e.oldVersion < 1) {
          const sp = d.createObjectStore('sports', { keyPath: 'id' });
          DEFAULT_SPORTS.forEach(([id, name, kind], order) => sp.put({ id, name, kind, order, builtin: true }));
          const ex = d.createObjectStore('exercises', { keyPath: 'id' });
          let order = 0;
          for (const [group, names] of Object.entries(DEFAULT_EXERCISES)) {
            for (const raw of names) {
              const name = raw.replace('*', '');
              ex.put({ id: slug(name), name, group, mode: raw.endsWith('*') ? 'time' : 'reps', order: order++, builtin: true });
            }
          }
          d.createObjectStore('activities', { keyPath: 'id', autoIncrement: true }).createIndex('date', 'date');
          d.createObjectStore('photos', { keyPath: 'id', autoIncrement: true }).createIndex('date', 'date');
        }
        // Dalla 2: schede salvate e peso corporeo. Si aggiungono solo archivi nuovi, i dati esistenti non si toccano.
        if (e.oldVersion < 2) {
          d.createObjectStore('plans', { keyPath: 'id' });
          d.createObjectStore('weights', { keyPath: 'date' });
        }
        // Dalla 3: altri esercizi predefiniti. Se ne esiste già uno con lo stesso nome (anche creato da te) resta il tuo.
        if (e.oldVersion < 3) {
          const ex = r.transaction.objectStore('exercises');
          ex.getAll().onsuccess = (ev) => {
            const names = new Set(ev.target.result.map((x) => x.name.trim().toLowerCase()));
            MORE_EXERCISES.forEach(([raw, group], i) => {
              const name = raw.replace('*', '');
              if (!names.has(name.toLowerCase())) ex.put({ id: slug(name), name, group, mode: raw.endsWith('*') ? 'time' : 'reps', order: 1000 + i, builtin: true });
            });
          };
        }
      };
      r.onblocked = () => toast('Chiudi le altre finestre dell\'app per completare l\'aggiornamento');
      r.onsuccess = () => {
        // se un'altra finestra aggiorna l'archivio, questa si fa da parte invece di bloccarla
        r.result.onversionchange = () => { r.result.close(); dbPromise = null; };
        resolve(r.result);
      };
      r.onerror = () => { dbPromise = null; reject(r.error); };
    });
  }
  return dbPromise;
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function tx(stores, mode, fn) {
  const d = await db();
  const t = d.transaction(stores, mode);
  const done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  const result = fn(t);
  await done;
  return result;
}
const getOne = (store, key) => tx(store, 'readonly', (t) => req(t.objectStore(store).get(key)));
const getAll = (store, index, query) => tx(store, 'readonly', (t) => {
  const s = t.objectStore(store);
  return req((index ? s.index(index) : s).getAll(query));
});
const putRec = (store, val) => tx(store, 'readwrite', (t) => req(t.objectStore(store).put(val)));
const addRec = (store, val) => tx(store, 'readwrite', (t) => req(t.objectStore(store).add(val)));
const delRec = (store, key) => tx(store, 'readwrite', (t) => t.objectStore(store).delete(key));
const count = (store) => tx(store, 'readonly', (t) => req(t.objectStore(store).count()));

function uniqueDates(store, range) {
  return tx(store, 'readonly', (t) => new Promise((res, rej) => {
    const out = new Set();
    const c = t.objectStore(store).index('date').openKeyCursor(range, 'nextunique');
    c.onsuccess = () => { const cur = c.result; if (!cur) return res(out); out.add(cur.key); cur.continue(); };
    c.onerror = () => rej(c.error);
  }));
}

let SPORTS = [];
let EXERCISES = [];
async function loadCatalog() {
  const [s, e] = await Promise.all([getAll('sports'), getAll('exercises')]);
  SPORTS = s.sort((a, b) => a.order - b.order);
  EXERCISES = e.sort((a, b) => a.order - b.order);
}
// Nome corto mostrato solo nelle caselle del calendario
const SHORT_NAMES = { calisthenics: 'Cali', camminata: 'Walk' };
const shortName = (s) => s.short || SHORT_NAMES[s.id] || s.name;
const sportById = (id) => SPORTS.find((s) => s.id === id) || { id, name: 'Sport', kind: 'cardio' };
const exById = (id) => EXERCISES.find((x) => x.id === id) || { id, name: 'Esercizio', group: 'Altro', mode: 'reps' };

/* ---------- Date e numeri ---------- */

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const toISO = (dt) => iso(dt.getFullYear(), dt.getMonth(), dt.getDate());
const todayISO = () => toISO(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
const isValidISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parseISO(s)) === s;
const mondayOf = (s) => { const d = parseISO(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toISO(d); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtMonth = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
const fmtMonthName = new Intl.DateTimeFormat('it-IT', { month: 'long' });
const fmtLong = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const fmtDM = new Intl.DateTimeFormat('it-IT', { day: '2-digit', month: '2-digit' });
const nf = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const fmtKg = (n) => `${nf.format(n)} kg`;
const fmtKg0 = (n) => `${Math.round(n).toLocaleString('it-IT', { useGrouping: 'always' })} kg`;
function fmtMin(min) {
  if (!min) return '0 min';
  const hh = Math.floor(min / 60), mm = Math.round(min % 60);
  return hh ? (mm ? `${hh} h ${mm} min` : `${hh} h`) : `${mm} min`;
}
const fmtSecs = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${pad(Math.round(s % 60))} min` : `${s} s`);
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
const shortDate = (s) => fmtShort.format(parseISO(s));

/* ---------- Serie e metriche ---------- */

// Tipo di serie (facoltativo): senza "type" è una serie normale.
const isWarmup = (s) => s.type === 'warmup';
const cloneSet = (s) => ({ reps: s.reps ?? null, kg: s.kg ?? null, secs: s.secs ?? null, ...(s.type ? { type: s.type } : {}) });
const filled = (sets, mode) => (sets || []).filter((s) => (mode === 'time' ? s.secs > 0 : s.reps > 0));
// Serie che contano per record, volume, tendenze e muscoli: il riscaldamento resta fuori.
const workSets = (sets, mode) => filled(sets, mode).filter((s) => !isWarmup(s));

function summarizeSets(sets, mode) {
  const f = workSets(sets, mode);
  if (!f.length) return filled(sets, mode).length ? 'solo riscaldamento' : 'nessuna serie compilata';
  if (mode === 'time') {
    return f.every((s) => s.secs === f[0].secs) ? `${f.length} × ${fmtSecs(f[0].secs)}` : f.map((s) => fmtSecs(s.secs)).join(', ');
  }
  if (f.every((s) => s.reps === f[0].reps && (s.kg || 0) === (f[0].kg || 0))) {
    return `${f.length} × ${f[0].reps}` + (f[0].kg ? ` · ${fmtKg(f[0].kg)}` : ' rip.');
  }
  const anyKg = f.some((s) => s.kg);
  return f.map((s) => (anyKg ? `${s.reps}×${nf.format(s.kg || 0)}` : `${s.reps}`)).join(', ') + (anyKg ? ' kg' : ' rip.');
}

function metrics(sets, mode) {
  const f = workSets(sets, mode);
  if (!f.length) return null;
  if (mode === 'time') return { kind: 'time', top: Math.max(...f.map((s) => s.secs)), total: f.reduce((a, s) => a + s.secs, 0) };
  const topKg = Math.max(0, ...f.map((s) => s.kg || 0));
  return {
    kind: topKg > 0 ? 'weight' : 'reps',
    topKg,
    repsAtTop: Math.max(...f.filter((s) => (s.kg || 0) === topKg).map((s) => s.reps)),
    topReps: Math.max(...f.map((s) => s.reps)),
    totalReps: f.reduce((a, s) => a + s.reps, 0),
    volume: f.reduce((a, s) => a + s.reps * (s.kg || 0), 0),
    oneRM: Math.max(...f.map(oneRM)),
  };
}
// Punteggio per confrontare due sessioni: prima il peso, poi le ripetizioni.
function score(m) {
  if (!m) return -1;
  if (m.kind === 'time') return m.top * 1000 + m.total;
  if (m.kind === 'weight') return 1e9 + m.topKg * 1000 + m.repsAtTop;
  return m.topReps * 1000 + m.totalReps;
}
const trend = (cur, prev) => (!prev ? 0 : Math.sign(score(cur) - score(prev)));

function history(all, exId) {
  const mode = exById(exId).mode;
  const out = [];
  for (const a of all) {
    for (const e of a.entries || []) {
      if (e.ex !== exId) continue;
      const m = metrics(e.sets, mode);
      if (m) out.push({ date: a.date, created: a.created, actId: a.id, sets: e.sets, m });
    }
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.created - y.created));
}
// Sessioni dello stesso esercizio precedenti a questa attività, dalla più vecchia alla più recente
const sessionsBefore = (all, exId, act) => history(all, exId).filter((s) => s.actId !== act.id && (s.date < act.date || (s.date === act.date && s.created < act.created)));
const lastBefore = (all, exId, act) => sessionsBefore(all, exId, act).pop() || null;

function activitySummary(a) {
  const sp = sportById(a.sport);
  const parts = [];
  if (sp.kind === 'strength') {
    const ex = (a.entries || []).length;
    const sets = (a.entries || []).reduce((n, e) => n + workSets(e.sets, exById(e.ex).mode).length, 0);
    const vol = (a.entries || []).reduce((n, e) => n + (metrics(e.sets, exById(e.ex).mode)?.volume || 0), 0);
    parts.push(ex === 1 ? '1 esercizio' : `${ex} esercizi`, sets === 1 ? '1 serie' : `${sets} serie`);
    if (vol) parts.push(fmtKg0(vol));
    if (a.duration) parts.push(fmtMin(a.duration));
    if (!ex) return 'Tocca per scegliere gli esercizi';
  } else {
    if (a.duration) parts.push(fmtMin(a.duration));
    if (a.effort) parts.push(`sforzo ${a.effort}/5`);
    if (!parts.length) return 'Tocca per segnare la durata';
  }
  return parts.join(' · ');
}
const activityVolume = (a) => (a.entries || []).reduce((n, e) => n + (metrics(e.sets, exById(e.ex).mode)?.volume || 0), 0);

/* ---------- DOM ---------- */

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;   // solo icone fisse
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

const ICONS = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gallery: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 3h5"/></svg>',
  plate: '<svg viewBox="0 0 24 24"><path d="M2 12h3M19 12h3M10 12h4"/><rect x="7" y="5" width="3" height="14" rx="1"/><rect x="14" y="5" width="3" height="14" rx="1"/><path d="M5 8.5v7M19 8.5v7"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M9.5 14.5l5-5M11 7l1.5-1.5a3.9 3.9 0 0 1 6 6L17 13M13 17l-1.5 1.5a3.9 3.9 0 0 1-6-6L7 11"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12L5 15.5 8.5 19"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 11l6-6 6 6"/></svg>',
  start: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/></svg>',
};
const icon = (name) => h('span', { class: 'icon', 'aria-hidden': 'true', html: ICONS[name] });

let objectURLs = [];
function blobURL(blob) { const u = URL.createObjectURL(blob); objectURLs.push(u); return u; }

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function topbar(backHref, title, ...right) {
  return h('header', { class: 'topbar' },
    backHref ? h('a', { class: 'iconbtn', href: backHref, 'aria-label': 'Indietro' }, icon('back')) : null,
    h('h1', { class: backHref ? 'brand small' : 'brand' }, title),
    h('div', { class: 'topbar-right' }, ...right));
}

/* ---------- Router ---------- */

const view = document.getElementById('view');
let leaveHooks = [];
let routeToken = 0;
const go = (hash, replace = false) => (replace ? location.replace(hash) : (location.hash = hash));

async function route() {
  const token = ++routeToken;
  for (const fn of leaveHooks) { try { await fn(); } catch (e) { console.error(e); } }
  leaveHooks = [];
  document.querySelectorAll('.viewer, .sheet-back').forEach((el) => el.remove());
  const old = objectURLs; objectURLs = [];
  if (!SPORTS.length) await loadCatalog();

  const hash = location.hash || '#/';
  let m, screen;
  try {
    if (pinConfig() && !unlocked) screen = renderLock();
    else if ((m = hash.match(/^#\/giorno\/(\d{4}-\d{2}-\d{2})$/)) && isValidISO(m[1])) screen = await renderDay(m[1]);
    else if ((m = hash.match(/^#\/attivita\/(\d+)\/esercizi$/))) screen = await renderPicker(+m[1]);
    else if ((m = hash.match(/^#\/attivita\/(\d+)$/))) screen = await renderActivity(+m[1]);
    else if ((m = hash.match(/^#\/riepilogo\/(settimana|mese|anno)\/(\d{4}-\d{2}-\d{2})$/)) && isValidISO(m[2])) screen = await renderRecap(m[1], m[2]);
    else if (hash === '#/statistiche') screen = await renderStats();
    else if ((m = hash.match(/^#\/esercizio\/([\w-]+)$/))) screen = await renderExercise(m[1]);
    else if ((m = hash.match(/^#\/scheda\/([\w-]+)$/))) screen = await renderInfo(m[1]);
    else if (hash === '#/peso') screen = await renderWeight();
    else if (hash === '#/pronti') screen = await renderReady();
    else if ((m = hash.match(/^#\/pronti\/([\w-]+)$/))) screen = await renderReadyProgram(m[1]);
    else if (hash === '#/programmi') screen = await renderPlans();
    else if ((m = hash.match(/^#\/programma\/([\w-]+)$/))) screen = await renderPlan(m[1]);
    else if (hash === '#/schede') screen = await renderInfoList();
    else if (hash === '#/impostazioni') screen = await renderSettings();
    else if (hash === '#/pin') screen = renderPinSetup('set');
    else if (hash === '#/pin/rimuovi') screen = renderPinSetup('remove');
    else if ((m = hash.match(/^#\/mese\/(\d{4})-(\d{2})$/))) screen = await renderMonth(+m[1], +m[2] - 1);
    else { const n = new Date(); screen = await renderMonth(n.getFullYear(), n.getMonth()); }
  } catch (e) {
    console.error(e);
    screen = h('section', { class: 'screen' }, topbar('#/', 'Ops'), h('p', {}, 'Qualcosa è andato storto: ' + e.message));
  }
  if (token !== routeToken) return;
  if (!screen) return;              // la schermata ha già reindirizzato altrove
  view.replaceChildren(screen);
  old.forEach((u) => URL.revokeObjectURL(u));
  window.scrollTo(0, 0);
}

function onSwipe(el, left, right) {
  let x0, y0, t0;
  el.addEventListener('touchstart', (e) => {
    if (e.target.closest('textarea, input, .chart, .viewer, .sheet-back')) { x0 = null; return; }
    const p = e.changedTouches[0]; x0 = p.clientX; y0 = p.clientY; t0 = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const p = e.changedTouches[0]; const dx = p.clientX - x0; const dy = p.clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - t0 < 600) (dx < 0 ? left : right)();
  }, { passive: true });
}

/* ---------- Obiettivo settimanale ---------- */

const weeklyGoal = () => Math.min(7, Math.max(1, +localStorage.getItem(GOAL_KEY) || 3));
function streakWeeks(dates) {
  // settimane consecutive (fino alla scorsa, più questa se già completata) con obiettivo raggiunto
  const goal = weeklyGoal();
  const perWeek = new Map();
  for (const d of dates) { const w = mondayOf(d); perWeek.set(w, (perWeek.get(w) || 0) + 1); }
  let w = mondayOf(todayISO());
  let streak = (perWeek.get(w) || 0) >= goal ? 1 : 0;
  for (;;) {
    w = addDays(w, -7);
    if ((perWeek.get(w) || 0) >= goal) streak++; else break;
  }
  return streak;
}

/* ---------- Schermata: mese ---------- */

async function renderMonth(y, m) {
  const first = new Date(y, m, 1);
  const daysIn = new Date(y, m + 1, 0).getDate();
  const range = IDBKeyRange.bound(iso(y, m, 1), iso(y, m, daysIn));
  const [acts, photoDates, allDates] = await Promise.all([getAll('activities', 'date', range), uniqueDates('photos', range), uniqueDates('activities')]);
  const byDate = new Map();
  for (const a of acts) { if (!byDate.has(a.date)) byDate.set(a.date, []); byDate.get(a.date).push(a); }
  const today = todayISO();
  const prev = new Date(y, m - 1, 1), next = new Date(y, m + 1, 1);
  const monthHash = (d) => `#/mese/${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

  const grid = h('div', { class: 'cal' });
  ['L', 'M', 'M', 'G', 'V', 'S', 'D'].forEach((w) => grid.append(h('div', { class: 'wd', 'aria-hidden': 'true' }, w)));
  for (let i = 0, lead = (first.getDay() + 6) % 7; i < lead; i++) grid.append(h('div', { class: 'cell empty' }));
  const usedSports = new Set();
  for (let d = 1; d <= daysIn; d++) {
    const date = iso(y, m, d);
    const list = byDate.get(date) || [];
    const sports = [...new Set(list.map((a) => a.sport))];
    sports.forEach((s) => usedSports.add(s));
    const cls = ['cell'];
    if (date === today) cls.push('today');
    if (date > today) cls.push('future');
    if (list.length) cls.push('active');
    const label = cap(fmtLong.format(parseISO(date))) + (sports.length ? ': ' + sports.map((s) => sportById(s).name).join(', ') : '') + (photoDates.has(date) ? ', con foto' : '');
    grid.append(h('a', { class: cls.join(' '), href: `#/giorno/${date}`, 'aria-label': label },
      h('span', { class: 'num' }, d),
      photoDates.has(date) ? h('span', { class: 'photo-mark', 'aria-hidden': 'true' }) : null,
      sports.length ? h('span', { class: 'names' + (sports.length === 1 ? ' single' : ''), 'aria-hidden': 'true' },
        sports.slice(0, sports.length > 3 ? 2 : 3).map((s) => h('span', { class: 'sname', style: `--c:${sportColor(sportById(s))}` }, shortName(sportById(s)))),
        sports.length > 3 ? h('span', { class: 'sname more' }, `+${sports.length - 2}`) : null) : null));
  }

  // Settimana corrente e serie di settimane
  const goal = weeklyGoal();
  const weekStart = mondayOf(today);
  const thisWeek = [...allDates].filter((d) => d >= weekStart && d <= addDays(weekStart, 6)).length;
  const streak = streakWeeks(allDates);
  const week = h('a', { class: 'card week', href: '#/statistiche' },
    h('div', { class: 'week-row' },
      h('div', {}, h('div', { class: 'eyebrow' }, 'Questa settimana'),
        h('div', { class: 'big' }, `${thisWeek} / ${goal}`, h('span', { class: 'muted small' }, ' giorni di allenamento'))),
      streak ? h('div', { class: 'streak' }, h('strong', {}, streak), h('span', {}, streak === 1 ? 'settimana\ndi fila' : 'settimane\ndi fila')) : null),
    h('div', { class: 'progress', role: 'img', 'aria-label': `${thisWeek} su ${goal}` },
      h('span', { style: `width:${Math.min(100, (thisWeek / goal) * 100)}%` })));

  const legend = usedSports.size ? h('div', { class: 'legend' },
    [...usedSports].map((s) => sportById(s)).sort((a, b) => a.order - b.order)
      .map((s) => h('span', {}, h('span', { class: 'dot', style: `background:${sportColor(s)}` }), s.name))) : null;

  const screen = h('section', { class: 'screen month' },
    topbar(null, 'Allenamenti',
      h('a', { class: 'iconbtn', href: '#/statistiche', 'aria-label': 'Statistiche' }, icon('stats')),
      h('a', { class: 'iconbtn', href: '#/impostazioni', 'aria-label': 'Impostazioni e backup' }, icon('gear'))),
    h('div', { class: 'monthnav' },
      h('button', { class: 'iconbtn', 'aria-label': 'Mese precedente', onclick: () => go(monthHash(prev), true) }, icon('prev')),
      h('h2', {}, cap(fmtMonth.format(first))),
      h('button', { class: 'iconbtn', 'aria-label': 'Mese successivo', onclick: () => go(monthHash(next), true) }, icon('next'))),
    grid,
    legend || h('p', { class: 'muted center small' }, 'Nessun allenamento in questo mese.'),
    h('a', { class: 'btn primary wide', href: `#/giorno/${today}` }, 'Allenamento di oggi'),
    week);
  onSwipe(screen, () => go(monthHash(next), true), () => go(monthHash(prev), true));
  return screen;
}

/* ---------- Schermata: giorno ---------- */

async function renderDay(date) {
  const [acts, photos] = await Promise.all([getAll('activities', 'date', date), getAll('photos', 'date', date)]);
  acts.sort((a, b) => a.created - b.created);
  const isToday = date === todayISO();

  const cards = acts.map((a) => {
    const sp = sportById(a.sport);
    const names = (a.entries || []).map((e) => exById(e.ex).name);
    return h('a', { class: 'card act', href: `#/attivita/${a.id}`, style: `--sport:${sportColor(sp)}` },
      h('div', { class: 'act-head' }, h('span', { class: 'dot' }), h('strong', {}, sp.name), icon('next')),
      h('div', { class: 'muted small' }, activitySummary(a)),
      names.length ? h('div', { class: 'act-ex small' }, names.slice(0, 4).join(' · ') + (names.length > 4 ? ` +${names.length - 4}` : '')) : null,
      a.note ? h('div', { class: 'act-note small' }, '“' + a.note.slice(0, 120) + (a.note.length > 120 ? '…' : '') + '”') : null);
  });

  const photoBlock = photoSection(date, photos);
  const screen = h('section', { class: 'screen day' },
    h('header', { class: 'topbar' },
      h('a', { class: 'iconbtn', href: `#/mese/${date.slice(0, 7)}`, 'aria-label': 'Torna al calendario' }, icon('back')),
      h('div', { class: 'topbar-right' },
        h('button', { class: 'iconbtn', 'aria-label': 'Giorno precedente', onclick: () => go(`#/giorno/${addDays(date, -1)}`, true) }, icon('prev')),
        h('button', { class: 'iconbtn', 'aria-label': 'Giorno successivo', onclick: () => go(`#/giorno/${addDays(date, 1)}`, true) }, icon('next')))),
    h('div', { class: 'dayhead' },
      h('div', { class: 'eyebrow' }, isToday ? 'Oggi' : date < todayISO() ? 'Allenamento passato' : 'In programma'),
      h('h1', { class: 'daytitle' }, cap(fmtLong.format(parseISO(date))))),
    h('div', { class: 'block' },
      h('h2', {}, 'Attività'),
      cards.length ? h('div', { class: 'stack' }, cards) : h('p', { class: 'empty-box' }, 'Nessuna attività segnata.'),
      h('button', { class: 'btn primary wide', onclick: () => openSportChooser(date) }, icon('plus'), cards.length ? 'Aggiungi un\'altra attività' : 'Aggiungi attività')),
    photoBlock);
  onSwipe(screen, () => go(`#/giorno/${addDays(date, 1)}`, true), () => go(`#/giorno/${addDays(date, -1)}`, true));
  return screen;
}

/* Foglio in basso per scegliere lo sport */
function openSheet(build) {
  const close = () => back.remove();
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' });
  const back = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === back) close(); } }, sheet);
  build(sheet, close);
  document.body.append(back);
  return close;
}

async function openSportChooser(date) {
  const plans = await getPlans();
  const next = nextPlanIds(plans, await getAll('activities'));
  plans.sort((a, b) => next.has(b.id) - next.has(a.id));   // prima le prossime dei programmi
  openSheet((sheet, close) => {
    const pick = async (s) => {
      close();
      const id = await addRec('activities', { date, sport: s.id, duration: null, effort: null, note: '', entries: [], created: Date.now() });
      go(s.kind === 'strength' ? `#/attivita/${id}/esercizi` : `#/attivita/${id}`);
    };
    const chip = (s) => h('button', { class: 'chip', onclick: () => pick(s) },
      h('span', { class: 'dot', style: `background:${sportColor(s)}` }), s.name);
    const draw = (formOpen = false) => {
      const name = h('input', { type: 'text', placeholder: 'Es. Arrampicata, Boxe, Pilates…', maxlength: 40, 'aria-label': 'Nome dello sport' });
      const short = h('input', { type: 'text', placeholder: 'Nome corto per il calendario (facoltativo), es. Arrampi', maxlength: 8, 'aria-label': 'Nome corto per il calendario' });
      let kind = 'cardio';
      const kindBtns = h('div', { class: 'seg' },
        ['cardio', 'strength'].map((k) => h('button', { class: k === kind ? 'on' : '', type: 'button', onclick: (e) => {
          kind = k; kindBtns.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
        } }, k === 'cardio' ? 'Segno solo la durata' : 'Scelgo gli esercizi')));
      sheet.replaceChildren(
        h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
        h('h2', { class: 'sheet-title' }, 'Che allenamento fai?'),
        ...(plans.length ? [h('p', { class: 'sheet-sub' }, 'Dalle tue schede'), h('div', { class: 'chips' }, plans.map((p) => planChip(p, () => { close(); startPlan(p, date); }, next.has(p.id))))] : []),
        h('button', { class: 'btn wide ghost', onclick: () => { close(); go('#/pronti'); } }, icon('search'), 'Non sai cosa fare? Programmi pronti'),
        h('p', { class: 'sheet-sub' }, 'Con esercizi e serie'),
        h('div', { class: 'chips' }, SPORTS.filter((s) => s.kind === 'strength').map(chip)),
        h('p', { class: 'sheet-sub' }, 'Sport e cardio (solo durata)'),
        h('div', { class: 'chips' }, SPORTS.filter((s) => s.kind === 'cardio').map(chip)),
        formOpen
          ? h('form', { class: 'newform', onsubmit: async (e) => {
            e.preventDefault();
            const n = name.value.trim();
            if (!n) return name.focus();
            const existing = SPORTS.find((s) => s.name.toLowerCase() === n.toLowerCase());
            if (existing) return pick(existing);
            const s = { id: 'sp-' + Date.now(), name: n, short: short.value.trim() || null, kind, order: Math.max(0, ...SPORTS.map((x) => x.order)) + 1, builtin: false };
            await putRec('sports', s); await loadCatalog(); pick(s);
          } }, h('label', { class: 'small strong' }, 'Nuovo sport'), name, short, kindBtns,
          h('button', { class: 'btn primary wide', type: 'submit' }, 'Salva e aggiungi'))
          : h('button', { class: 'btn wide ghost', onclick: () => { draw(true); sheet.querySelector('input')?.focus(); } }, icon('plus'), 'Aggiungi un nuovo sport'));
    };
    draw();
  });
}

/* ---------- Schermata: attività ---------- */

async function renderActivity(id) {
  const act = await getOne('activities', id);
  if (!act) { go('#/', true); return null; }
  const sp = sportById(act.sport);
  const all = sp.kind === 'strength' ? await getAll('activities') : [];
  const status = h('span', { class: 'muted small status' });

  let timer = null, dirty = false;
  const flush = async () => {
    clearTimeout(timer); timer = null;
    if (!dirty) return;
    dirty = false;
    await putRec('activities', act);
    status.textContent = 'Salvato';
  };
  const changed = () => { dirty = true; status.textContent = 'Salvataggio…'; clearTimeout(timer); timer = setTimeout(flush, 500); };
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  leaveHooks.push(async () => { document.removeEventListener('visibilitychange', onHide); await flush(); });

  // Durata
  const durInput = h('input', { type: 'text', inputmode: 'numeric', min: 0, max: 1440, placeholder: '—', value: act.duration ?? '', 'aria-label': 'Durata in minuti' });
  const quick = h('div', { class: 'chips small-chips' });
  const drawQuick = () => quick.replaceChildren(...[30, 45, 60, 90, 120].map((v) =>
    h('button', { class: 'chip' + (act.duration === v ? ' on' : ''), onclick: () => { act.duration = v; durInput.value = v; drawQuick(); changed(); } }, fmtMin(v))));
  durInput.addEventListener('input', () => { act.duration = num(durInput.value); drawQuick(); changed(); });
  drawQuick();
  const duration = h('div', { class: 'block' },
    h('h2', {}, sp.kind === 'strength' ? 'Durata (facoltativa)' : 'Durata'),
    h('div', { class: 'dur' }, durInput, h('span', { class: 'muted' }, 'minuti')),
    quick);

  // Sforzo (solo sport aerobici)
  const EFFORT = ['Leggero', 'Moderato', 'Medio', 'Intenso', 'Massimo'];
  const effortRow = h('div', { class: 'effort' });
  const drawEffort = () => effortRow.replaceChildren(...EFFORT.map((label, i) =>
    h('button', { class: act.effort === i + 1 ? 'on' : '', 'aria-pressed': String(act.effort === i + 1), onclick: () => {
      act.effort = act.effort === i + 1 ? null : i + 1; drawEffort(); changed();
    } }, h('strong', {}, i + 1), h('span', {}, label))));
  drawEffort();

  // Commento
  const note = h('textarea', { class: 'note', rows: 3, placeholder: 'Com\'è andata? (facoltativo)', 'aria-label': 'Commento' });
  note.value = act.note || '';
  note.addEventListener('input', () => { act.note = note.value; changed(); });

  // Esercizi e serie
  const exWrap = h('div', { class: 'stack' });
  const tools = h('div', { class: 'row' });   // pulsanti che servono solo se c'è almeno un esercizio
  const drawEntries = () => {
    exWrap.replaceChildren(...(act.entries || []).map((entry, ei) => {
      const ex = exById(entry.ex);
      const timeMode = ex.mode === 'time';
      const barbell = !timeMode && exEquip(ex) === 'bilanciere';
      const last = lastBefore(all, entry.ex, act);
      const rows = entry.sets.map((set, si) => h('div', { class: 'setrow' },
        setBadge(entry.sets, si, () => { changed(); drawEntries(); }),
        timeMode
          ? h('label', { class: 'field' }, h('input', { type: 'text', inputmode: 'numeric', min: 0, value: set.secs ?? '', placeholder: '—', 'aria-label': `Serie ${si + 1}: secondi`,
            oninput: (e) => { set.secs = num(e.target.value); changed(); } }), h('span', {}, 's'))
          : [h('label', { class: 'field' }, h('input', { type: 'text', inputmode: 'numeric', min: 0, value: set.reps ?? '', placeholder: '—', 'aria-label': `Serie ${si + 1}: ripetizioni`,
            oninput: (e) => { set.reps = num(e.target.value); changed(); } }), h('span', {}, 'rip.')),
          h('label', { class: 'field' }, h('input', { type: 'text', inputmode: 'decimal', min: 0, step: 'any', value: set.kg != null ? String(set.kg).replace('.', ',') : '', placeholder: '—', 'aria-label': `Serie ${si + 1}: peso in kg`,
            oninput: (e) => { set.kg = num(e.target.value); changed(); } }), h('span', {}, 'kg')),
          barbell ? h('button', { class: 'iconbtn sm platebtn', 'aria-label': `Serie ${si + 1}: dischi da caricare`, onclick: () => openPlateSheet(set.kg, (kg) => { set.kg = kg; changed(); drawEntries(); }) }, icon('plate')) : null],
        h('button', { class: 'iconbtn sm', 'aria-label': `Elimina serie ${si + 1}`, onclick: () => { entry.sets.splice(si, 1); changed(); drawEntries(); } }, icon('close'))));
      const linked = linkedNext(act.entries, ei);
      const superset = supersetName(act.entries, ei);
      return h('div', { class: 'card exercise' + (superset ? ' superset' : '') + (linked ? ' linked' : '') },
        superset ? h('div', { class: 'ss-tag' }, icon('link'), superset) : null,
        h('div', { class: 'ex-head' },
          h('button', { class: 'ex-title', onclick: () => openInfoSheet(ex) }, h('strong', {}, ex.name, icon('info')), h('div', { class: 'muted small' }, ex.group + (timeMode ? ' · a tempo' : '') + (entry.range ? ` · obiettivo ${entry.range.join('–')} ${timeMode ? 's' : 'rip.'}` : ''))),
          h('button', { class: 'iconbtn sm', 'aria-label': `Sostituisci ${ex.name}`, onclick: () => openSwapSheet(act, ei, all, () => { changed(); drawEntries(); }) }, icon('swap')),
          h('button', { class: 'iconbtn sm', 'aria-label': `Togli ${ex.name}`, onclick: () => {
            if (filled(entry.sets, ex.mode).length && !confirm(`Togliere "${ex.name}" da questo allenamento?`)) return;
            act.entries.splice(ei, 1); tidySupersets(act.entries); changed(); drawEntries();
          } }, icon('trash'))),
        last ? h('p', { class: 'last small' }, `Ultima volta (${shortDate(last.date)}): `, h('strong', {}, summarizeSets(last.sets, ex.mode))) : h('p', { class: 'last small muted' }, 'Prima volta con questo esercizio'),
        suggestionBlock(all, ex, act, entry, () => { changed(); drawEntries(); }),
        h('div', { class: 'sets' }, rows),
        h('div', { class: 'ex-foot' }, h('button', { class: 'btn sm', onclick: () => {
          const prev = entry.sets[entry.sets.length - 1];
          // la nuova serie parte dai valori di quella prima; solo il drop set resta tale
          entry.sets.push(prev ? cloneSet({ ...prev, type: prev.type === 'drop' ? 'drop' : null }) : { reps: null, kg: null, secs: null });
          changed(); drawEntries();
          exWrap.querySelectorAll('.exercise')[ei]?.querySelector('.setrow:last-child input')?.focus();
        } }, icon('plus'), 'Serie'),
        ei < act.entries.length - 1 ? h('button', { class: 'btn sm ss-btn', 'aria-label': linked ? `Separa ${ex.name} dall'esercizio sotto` : `Unisci ${ex.name} in superserie con l'esercizio sotto`,
          onclick: () => { toggleSuperset(act.entries, ei); changed(); drawEntries(); } }, icon('link'), linked ? 'Separa' : 'Superserie') : null));
    }));
    tools.hidden = !(act.entries || []).length;
    if (!(act.entries || []).length) exWrap.append(h('p', { class: 'empty-box' }, 'Nessun esercizio: aggiungine qualcuno.'));
  };
  tools.append(h('button', { class: 'btn', onclick: () => openWorkoutRecap(all, act) }, icon('stats'), 'Riepilogo'),
    h('button', { class: 'btn', onclick: () => openSavePlan(act) }, icon('plus'), 'Salva scheda'));
  drawEntries();

  const screen = h('section', { class: 'screen activity' + (sp.kind === 'strength' ? ' has-rest' : ''), style: `--sport:${sportColor(sp)}` },
    topbar(`#/giorno/${act.date}`, sp.name, status),
    h('p', { class: 'muted subhead' }, h('span', { class: 'dot' }), cap(fmtLong.format(parseISO(act.date)))),
    sp.kind === 'strength' ? h('div', { class: 'block' },
      h('h2', {}, 'Esercizi'),
      exWrap,
      h('a', { class: 'btn primary wide', href: `#/attivita/${id}/esercizi` }, icon('plus'), 'Aggiungi esercizi'),
      tools) : null,
    duration,
    sp.kind === 'cardio' ? h('div', { class: 'block' }, h('h2', {}, 'Sforzo (facoltativo)'), effortRow) : null,
    h('div', { class: 'block' }, h('h2', {}, 'Commento (facoltativo)'), note),
    h('button', { class: 'btn danger wide', onclick: async () => {
      if (!confirm(`Eliminare questa attività (${sp.name})?`)) return;
      dirty = false; await delRec('activities', id); toast('Attività eliminata'); go(`#/giorno/${act.date}`, true);
    } }, icon('trash'), 'Elimina attività'),
    sp.kind === 'strength' ? restBarView() : null);
  return screen;
}

/* ---------- Schermata: scelta esercizi ---------- */

// Riga di pulsanti per filtrare gli esercizi per gruppo muscolare
function groupChips(groups, onPick) {
  let cur = null;
  const box = h('div', { class: 'chips small-chips eqfilter', role: 'group', 'aria-label': 'Filtra per gruppo' });
  const draw = () => box.replaceChildren(...[null, ...groups].map((g) => h('button', { class: 'chip' + (g === cur ? ' on' : ''), 'aria-pressed': String(g === cur), onclick: () => { cur = g; draw(); onPick(g); } }, g || 'Tutti i gruppi')));
  draw();
  return box;
}

async function renderPicker(id) {
  const act = await getOne('activities', id);
  if (!act) { go('#/', true); return null; }
  const sp = sportById(act.sport);
  const all = await getAll('activities');
  act.entries ||= [];
  const plans = await getPlans();
  const inAct = new Set(act.entries.map((e) => e.ex));
  const selected = new Set();
  let query = '';
  let equipFilter = null, groupFilter = null;

  // Usati di recente (più recenti prima)
  const lastUse = new Map();
  for (const a of all) for (const e of a.entries || []) {
    const k = a.date + String(a.created).padStart(15, '0');
    if (a.id !== id && (!lastUse.has(e.ex) || lastUse.get(e.ex) < k)) lastUse.set(e.ex, k);
  }
  const recent = [...lastUse.entries()].sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, 6).map(([ex]) => ex).filter((ex) => EXERCISES.some((x) => x.id === ex));

  const groupOrder = sp.id === 'calisthenics' ? ['Corpo libero', ...GROUPS.filter((g) => g !== 'Corpo libero')] : GROUPS;
  const list = h('div', { class: 'picklist' });
  const confirmBtn = h('button', { class: 'btn primary wide', disabled: true, onclick: async () => {
    for (const exId of selected) {
      const last = lastBefore(all, exId, act);
      const sets = last ? last.sets.map(cloneSet) : [{ reps: null, kg: null, secs: null }];
      act.entries.push({ ex: exId, sets });
    }
    await putRec('activities', act);
    go(`#/attivita/${id}`, true);
  } }, 'Scegli gli esercizi');
  const drawConfirm = () => {
    confirmBtn.disabled = !selected.size;
    confirmBtn.textContent = selected.size ? (selected.size === 1 ? 'Aggiungi 1 esercizio' : `Aggiungi ${selected.size} esercizi`) : 'Scegli gli esercizi';
  };

  const item = (ex) => {
    const already = inAct.has(ex.id);
    const on = selected.has(ex.id);
    return h('div', { class: 'pickrow' }, h('button', { class: 'pick' + (on ? ' on' : '') + (already ? ' done' : ''), disabled: already, 'aria-pressed': String(on), onclick: () => {
      if (on) selected.delete(ex.id); else selected.add(ex.id);
      draw(); drawConfirm();
    } },
    h('span', { class: 'box', 'aria-hidden': 'true' }, on || already ? icon('check') : null),
    h('span', { class: 'pick-name' }, ex.name, ex.mode === 'time' ? h('span', { class: 'tag' }, 'a tempo') : null, !ex.builtin ? h('span', { class: 'tag' }, 'tuo') : null),
    already ? h('span', { class: 'muted small' }, 'già aggiunto') : null),
    h('button', { class: 'iconbtn infobtn', 'aria-label': `Scheda di ${ex.name}`, onclick: () => openInfoSheet(ex) }, icon('info')));
  };

  const draw = () => {
    const q = query.trim().toLowerCase();
    const match = (ex) => (!q || ex.name.toLowerCase().includes(q) || ex.group.toLowerCase().includes(q)) && (!groupFilter || ex.group === groupFilter) && (!equipFilter || exEquip(ex) === equipFilter);
    const parts = [];
    const rec = recent.map(exById).filter(match);
    if (!q && rec.length) parts.push(h('h3', {}, 'Usati di recente'), rec.map(item));
    for (const g of groupOrder) {
      const items = EXERCISES.filter((ex) => ex.group === g && match(ex));
      if (items.length) parts.push(h('h3', {}, g), items.map(item));
    }
    if (!EXERCISES.some(match)) parts.push(h('p', { class: 'empty-box' }, q ? `Nessun esercizio trovato per "${query.trim()}".` : 'Nessun esercizio con questi filtri.'));
    list.replaceChildren(...parts.flat());
  };

  // Nuovo esercizio
  const formBox = h('div');
  const drawForm = (open) => {
    if (!open) {
      formBox.replaceChildren(h('button', { class: 'btn wide ghost', onclick: () => { drawForm(true); formBox.querySelector('input').focus(); } }, icon('plus'), 'Aggiungi nuovo esercizio'));
      return;
    }
    const name = h('input', { type: 'text', maxlength: 50, placeholder: 'Nome dell\'esercizio', value: query.trim(), 'aria-label': 'Nome dell\'esercizio' });
    const group = h('select', { 'aria-label': 'Gruppo muscolare' }, GROUPS.map((g) => h('option', { value: g }, g)));
    group.value = sp.id === 'calisthenics' ? 'Corpo libero' : 'Altro';
    const equip = h('select', { 'aria-label': 'Attrezzatura' }, h('option', { value: '' }, 'Non indicata'), Object.entries(EQUIP).map(([id, n]) => h('option', { value: id }, n)));
    equip.value = equipFilter || (sp.id === 'calisthenics' ? 'corpo' : '');
    let mode = 'reps';
    const modeSeg = h('div', { class: 'seg' }, [['reps', 'Ripetizioni e peso'], ['time', 'A tempo (secondi)']].map(([k, label]) =>
      h('button', { type: 'button', class: k === mode ? 'on' : '', onclick: (e) => { mode = k; modeSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, label)));
    formBox.replaceChildren(h('form', { class: 'card newform', onsubmit: async (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!n) return name.focus();
      let ex = EXERCISES.find((x) => x.name.toLowerCase() === n.toLowerCase());
      if (!ex) {
        ex = { id: 'ex-' + Date.now(), name: n, group: group.value, mode, equip: equip.value || null, order: Math.max(0, ...EXERCISES.map((x) => x.order)) + 1, builtin: false };
        await putRec('exercises', ex); await loadCatalog();
        toast(`"${n}" aggiunto: tocca ⓘ per indicare i muscoli`);
      }
      if (!inAct.has(ex.id)) selected.add(ex.id);
      query = ''; search.value = '';
      drawForm(false); draw(); drawConfirm();
    } },
    h('label', { class: 'small strong' }, 'Nuovo esercizio'), name,
    h('label', { class: 'small muted' }, 'Gruppo'), group,
    h('label', { class: 'small muted' }, 'Attrezzatura'), equip,
    h('label', { class: 'small muted' }, 'Come lo misuri'), modeSeg,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => drawForm(false) }, 'Annulla'), h('button', { type: 'submit', class: 'btn primary' }, 'Salva'))));
  };
  drawForm(false);

  const search = h('input', { type: 'search', placeholder: 'Cerca esercizio…', 'aria-label': 'Cerca esercizio', oninput: (e) => { query = e.target.value; draw(); } });
  const equipChips = h('div', { class: 'chips small-chips eqfilter', role: 'group', 'aria-label': 'Filtra per attrezzatura' });
  const drawEquip = () => equipChips.replaceChildren(...[[null, 'Tutti'], ...Object.entries(EQUIP)].map(([id, name]) =>
    h('button', { class: 'chip' + (equipFilter === id ? ' on' : ''), 'aria-pressed': String(equipFilter === id), onclick: () => { equipFilter = id; drawEquip(); draw(); } }, name)));
  drawEquip();
  draw();
  return h('section', { class: 'screen picker' },
    topbar(`#/attivita/${id}`, 'Scegli gli esercizi'),
    h('p', { class: 'muted subhead' }, `${sp.name} · ${shortDate(act.date)} · tocca quelli che farai`),
    plans.length ? h('div', { class: 'block' }, h('h2', {}, 'Parti da una scheda'), h('div', { class: 'chips' }, plans.map((p) => planChip(p, async () => {
      if (!addPlan(act, p, all)) { toast('Gli esercizi di questa scheda ci sono già'); return; }
      await putRec('activities', act); go(`#/attivita/${id}`, true);
    })))) : null,
    h('label', { class: 'search' }, icon('search'), search),
    groupChips(groupOrder, (g) => { groupFilter = g; draw(); }),
    equipChips,
    formBox,
    list,
    h('div', { class: 'sticky-bottom' }, confirmBtn));
}

/* ---------- Foto ---------- */

function photoSection(date, photos) {
  const list = photos.slice();
  const grid = h('div', { class: 'photos' });
  const drawPhotos = () => {
    grid.replaceChildren(...list.map((p, i) => h('button', { class: 'thumb', 'aria-label': `Apri foto ${i + 1}`, onclick: () => openViewer(list, i, (removed) => {
      list.splice(list.indexOf(removed), 1); drawPhotos();
    }) }, h('img', { src: blobURL(p.thumb), alt: '' }))));
    grid.classList.toggle('none', !list.length);
  };
  drawPhotos();
  const busy = h('p', { class: 'muted small', hidden: true }, 'Sto preparando le foto…');
  const handle = async (files) => {
    if (!files?.length) return;
    busy.hidden = false;
    let ok = 0;
    for (const file of files) {
      try {
        const { full, thumb } = await processImage(file);
        const rec = { date, full, thumb, created: Date.now() };
        rec.id = await addRec('photos', rec);
        list.push(rec); ok++; drawPhotos();
      } catch (e) { console.error(e); toast('Una foto non è stata letta: formato non supportato?'); }
    }
    busy.hidden = true;
    if (ok) toast(ok === 1 ? 'Foto aggiunta' : `${ok} foto aggiunte`);
  };
  const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: (e) => { handle([...e.target.files]); e.target.value = ''; } });
  const gal = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => { handle([...e.target.files]); e.target.value = ''; } });
  return h('div', { class: 'block' },
    h('h2', {}, 'Foto dell\'allenamento'),
    grid, busy,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { pickingFiles = true; cam.click(); } }, icon('camera'), 'Scatta'),
      h('button', { class: 'btn', onclick: () => { pickingFiles = true; gal.click(); } }, icon('gallery'), 'Dalla galleria')),
    cam, gal);
}

function openViewer(list, index, onDelete) {
  let i = index;
  const img = h('img', { alt: '' });
  const counter = h('span', { class: 'small' });
  const show = () => { img.src = blobURL(list[i].full); counter.textContent = `${i + 1} / ${list.length}`; };
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const step = (d) => { if (list.length > 1) { i = (i + d + list.length) % list.length; show(); } };
  const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
  const overlay = h('div', { class: 'viewer', role: 'dialog', 'aria-label': 'Foto' },
    h('div', { class: 'viewer-bar' },
      h('button', { class: 'iconbtn light', 'aria-label': 'Chiudi', onclick: close }, icon('close')),
      counter,
      h('button', { class: 'iconbtn light', 'aria-label': 'Elimina foto', onclick: async () => {
        if (!confirm('Eliminare questa foto?')) return;
        const removed = list[i];
        await delRec('photos', removed.id);
        close(); onDelete(removed); toast('Foto eliminata');
      } }, icon('trash'))),
    img,
    list.length > 1 ? h('button', { class: 'viewer-nav left', 'aria-label': 'Foto precedente', onclick: () => step(-1) }, icon('prev')) : null,
    list.length > 1 ? h('button', { class: 'viewer-nav right', 'aria-label': 'Foto successiva', onclick: () => step(1) }, icon('next')) : null);
  let x0 = null;
  overlay.addEventListener('touchstart', (e) => { x0 = e.changedTouches[0].clientX; }, { passive: true });
  overlay.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); x0 = null; }, { passive: true });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  show();
}

async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
  }
}
const canvasBlob = (c, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', q));
async function processImage(file) {
  const src = await decode(file);
  const w = src.width, hgt = src.height;
  const s = Math.min(1, FULL_MAX / Math.max(w, hgt));
  const c1 = document.createElement('canvas');
  c1.width = Math.round(w * s); c1.height = Math.round(hgt * s);
  c1.getContext('2d').drawImage(src, 0, 0, c1.width, c1.height);
  const full = await canvasBlob(c1, 0.82);
  const side = Math.min(w, hgt);
  const c2 = document.createElement('canvas');
  c2.width = c2.height = THUMB;
  c2.getContext('2d').drawImage(src, (w - side) / 2, (hgt - side) / 2, side, side, 0, 0, THUMB, THUMB);
  const thumb = await canvasBlob(c2, 0.75);
  src.close?.();
  return { full, thumb };
}

/* ---------- Grafici (SVG, con tooltip al tocco) ---------- */

function niceScale(min, max, ticks = 4) {
  if (min === max) { const d = Math.abs(min) * 0.1 || 1; min -= d; max += d; }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6));
  return out;
}

function tooltipLayer(wrap) {
  const tip = h('div', { class: 'tip', hidden: true });
  wrap.append(tip);
  return {
    show(xPct, yPct, html) { tip.innerHTML = ''; tip.append(...html); tip.hidden = false; tip.style.left = `${Math.min(80, Math.max(20, xPct))}%`; tip.style.top = `${yPct}%`; },
    hide() { tip.hidden = true; },
  };
}

/** points: [{ x: ms, y: number, date, text }] — una serie, asse unico */
function lineChart(points, unit) {
  const W = 340, H = 190, L = 40, R = 14, T = 14, B = 26;
  const wrap = h('div', { class: 'chart' });
  if (!points.length) { wrap.append(h('p', { class: 'empty-box' }, 'Ancora nessun dato.')); return wrap; }
  const ticks = niceScale(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)));
  const y0 = Math.max(0, ticks[0]) === ticks[0] ? ticks[0] : 0, y1 = ticks[ticks.length - 1];
  let x0 = points[0].x, x1 = points[points.length - 1].x;
  if (x0 === x1) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const color = chartColor();
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Andamento: da ${nf.format(points[0].y)} a ${nf.format(points[points.length - 1].y)} ${unit}` });
  for (const t of ticks.filter((t) => t >= y0)) {
    svg.append(sv('line', { x1: L, x2: W - R, y1: Y(t), y2: Y(t), class: 'grid' }),
      sv('text', { x: L - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'axis' }, nf.format(t)));
  }
  svg.append(sv('text', { x: L, y: H - 6, class: 'axis' }, fmtDM.format(parseISO(points[0].date))));
  if (points.length > 1) svg.append(sv('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'axis' }, fmtDM.format(parseISO(points[points.length - 1].date))));
  if (points.length > 1) {
    svg.append(sv('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(''), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  const showDots = points.length <= 24;
  points.forEach((p, i) => {
    if (showDots || i === points.length - 1) svg.append(sv('circle', { cx: X(p.x), cy: Y(p.y), r: 4, fill: color, class: 'ring' }));
  });
  const cross = sv('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const hot = sv('circle', { r: 6, fill: color, class: 'ring', visibility: 'hidden' });
  svg.append(cross, hot);
  const hit = sv('rect', { x: L, y: 0, width: W - L - R, height: H, fill: 'transparent' });
  svg.append(hit);
  wrap.append(svg);
  const tip = tooltipLayer(wrap);
  const pick = (e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    let best = points[0];
    for (const p of points) if (Math.abs(X(p.x) - vx) < Math.abs(X(best.x) - vx)) best = p;
    cross.setAttribute('x1', X(best.x)); cross.setAttribute('x2', X(best.x)); cross.setAttribute('visibility', 'visible');
    hot.setAttribute('cx', X(best.x)); hot.setAttribute('cy', Y(best.y)); hot.setAttribute('visibility', 'visible');
    tip.show((X(best.x) / W) * 100, (Y(best.y) / H) * 100, [h('strong', {}, best.text), h('span', {}, shortDate(best.date))]);
  };
  hit.addEventListener('pointermove', pick);
  hit.addEventListener('pointerdown', pick);
  hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tip.hide(); cross.setAttribute('visibility', 'hidden'); hot.setAttribute('visibility', 'hidden'); } });
  return wrap;
}

/** weeks: [{ start, count }] — giorni di allenamento per settimana, con linea obiettivo */
function weekChart(weeks, goal) {
  const W = 340, H = 160, L = 22, R = 8, T = 16, B = 24;
  const wrap = h('div', { class: 'chart' });
  const max = 7;
  const Y = (v) => T + (1 - v / max) * (H - T - B);
  const slot = (W - L - R) / weeks.length;
  const bw = Math.max(6, slot - 6);
  const color = chartColor();
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Giorni di allenamento nelle ultime ${weeks.length} settimane` });
  for (const t of [0, 7]) svg.append(sv('line', { x1: L, x2: W - R, y1: Y(t), y2: Y(t), class: 'grid' }), sv('text', { x: L - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'axis' }, t));
  const tip = tooltipLayer(wrap);
  weeks.forEach((w, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    if (w.count > 0) {
      const top = Y(w.count), base = Y(0), r = Math.min(4, (base - top) / 2);
      svg.append(sv('path', { d: `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${base}Z`, fill: color }));
    }
    if (i === 0 || i === weeks.length - 1 || i === Math.floor(weeks.length / 2)) {
      svg.append(sv('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' }, fmtDM.format(parseISO(w.start))));
    }
    const hit = sv('rect', { x: L + i * slot, y: 0, width: slot, height: H - B, fill: 'transparent' });
    const showTip = () => tip.show(((x + bw / 2) / W) * 100, (Y(Math.max(w.count, 1)) / H) * 100,
      [h('strong', {}, w.count === 1 ? '1 giorno' : `${w.count} giorni`), h('span', {}, `settimana del ${shortDate(w.start)}`)]);
    hit.addEventListener('pointerenter', showTip);
    hit.addEventListener('pointerdown', showTip);
    svg.append(hit);
  });
  svg.append(sv('line', { x1: L, x2: W - R, y1: Y(goal), y2: Y(goal), class: 'goal' }),
    sv('text', { x: L - 6, y: Y(goal) + 4, 'text-anchor': 'end', class: 'axis strong' }, goal));
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hide(); });
  wrap.append(svg);
  return wrap;
}

/* ---------- Schermata: statistiche ---------- */

function deltaBadge(cur, prev, { pct = false, label }) {
  if (!prev && !cur) return h('span', { class: 'delta flat' }, '—');
  if (!prev) return h('span', { class: 'delta up' }, '▲ ', 'nuovo');
  const diff = cur - prev;
  if (Math.abs(diff) < 1e-9) return h('span', { class: 'delta flat' }, '= ', `come ${label}`);
  const txt = pct ? `${Math.round((diff / prev) * 100)}%` : nf.format(Math.abs(diff));
  return h('span', { class: 'delta ' + (diff > 0 ? 'up' : 'down') }, diff > 0 ? '▲ ' : '▼ ', pct ? (diff > 0 ? '+' : '') + txt : `${diff > 0 ? '+' : '−'}${txt}`, ` vs ${label}`);
}

// Quante volte e per quanto tempo si è fatto ogni sport
function sportBars(list) {
  const bySport = new Map();
  for (const a of list) {
    const s = bySport.get(a.sport) || { n: 0, min: 0 };
    s.n++; s.min += a.duration || 0; bySport.set(a.sport, s);
  }
  const maxN = Math.max(1, ...[...bySport.values()].map((s) => s.n));
  return [...bySport.entries()].sort((a, b) => b[1].n - a[1].n).map(([id, s]) => {
    const sp = sportById(id);
    return h('div', { class: 'srow' },
      h('div', { class: 'srow-head' }, h('span', { class: 'dot', style: `background:${sportColor(sp)}` }), h('span', {}, sp.name),
        h('span', { class: 'muted small' }, (s.n === 1 ? '1 volta' : `${s.n} volte`) + (s.min ? ` · ${fmtMin(s.min)}` : ''))),
      h('div', { class: 'sbar' }, h('span', { style: `width:${(s.n / maxN) * 100}%;background:${sportColor(sp)}` })));
  });
}
const trendBadge = (t, hasPrev) => (!hasPrev ? h('span', { class: 'delta flat' }, 'nuovo')
  : t > 0 ? h('span', { class: 'delta up' }, '▲ meglio') : t < 0 ? h('span', { class: 'delta down' }, '▼ peggio') : h('span', { class: 'delta flat' }, '= uguale'));

async function renderStats() {
  const all = await getAll('activities');
  const now = new Date();
  const curKey = toISO(now).slice(0, 7);
  const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevKey = toISO(prevD).slice(0, 7);
  // confronto equo: dal 1 a oggi, contro gli stessi giorni del mese prima
  const dayN = now.getDate();
  const prevLabel = `1–${Math.min(dayN, new Date(prevD.getFullYear(), prevD.getMonth() + 1, 0).getDate())} ${fmtMonthName.format(prevD).slice(0, 3)}`;
  const monthStats = (key) => {
    const list = all.filter((a) => a.date.startsWith(key) && +a.date.slice(8) <= dayN);
    return {
      list,
      days: new Set(list.map((a) => a.date)).size,
      minutes: list.reduce((n, a) => n + (a.duration || 0), 0),
      volume: list.reduce((n, a) => n + activityVolume(a), 0),
    };
  };
  const cur = monthStats(curKey), prev = monthStats(prevKey);
  cur.list = all.filter((a) => a.date.startsWith(curKey));

  const tiles = h('div', { class: 'tiles' },
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'Giorni di allenamento'), h('strong', {}, cur.days), deltaBadge(cur.days, prev.days, { label: prevLabel })),
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'Tempo totale'), h('strong', {}, fmtMin(cur.minutes)), deltaBadge(cur.minutes, prev.minutes, { pct: true, label: prevLabel })),
    h('div', { class: 'tile wide' }, h('span', { class: 'tile-label' }, 'Peso sollevato (serie × rip. × kg)'), h('strong', {}, fmtKg0(cur.volume)), deltaBadge(cur.volume, prev.volume, { pct: true, label: prevLabel })));

  // Ultime 12 settimane
  const dates = new Set(all.map((a) => a.date));
  const weeks = [];
  for (let i = 11, w0 = mondayOf(todayISO()); i >= 0; i--) {
    const start = addDays(w0, -7 * i);
    let c = 0;
    for (let k = 0; k < 7; k++) if (dates.has(addDays(start, k))) c++;
    weeks.push({ start, count: c });
  }
  const streak = streakWeeks(dates);

  const sportRows = cur.list.length ? sportBars(cur.list) : [];

  // Esercizi: ultimo risultato e tendenza
  const exIds = new Set();
  for (const a of all) for (const e of a.entries || []) exIds.add(e.ex);
  const exRows = [...exIds].map((exId) => {
    const hst = history(all, exId);
    if (!hst.length) return null;
    const last = hst[hst.length - 1], before = hst[hst.length - 2];
    const isPR = hst.length > 1 && hst.slice(0, -1).every((s) => score(last.m) > score(s.m));
    return { exId, last, t: trend(last.m, before?.m), isPR, n: hst.length };
  }).filter(Boolean).sort((a, b) => (a.last.date < b.last.date ? 1 : -1));

  return h('section', { class: 'screen stats' },
    topbar('#/', 'Statistiche'),
    h('h2', { class: 'sec' }, cap(fmtMonth.format(now))),
    tiles,
    h('a', { class: 'btn wide ghost', href: `#/riepilogo/mese/${todayISO()}`, style: 'margin:0 0 12px' }, icon('stats'), 'Riepilogo di settimana, mese e anno'),
    await weightCard(),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Giorni di allenamento a settimana'),
        streak ? h('span', { class: 'muted small' }, `${streak} ${streak === 1 ? 'settimana' : 'settimane'} di fila`) : null),
      weekChart(weeks, weeklyGoal()),
      h('p', { class: 'muted small' }, 'Ultime 12 settimane. La linea tratteggiata è il tuo obiettivo. Tocca una barra per il dettaglio.')),
    muscleCard(all),
    h('div', { class: 'card' },
      h('h2', {}, 'Sport di questo mese'),
      sportRows.length ? sportRows : h('p', { class: 'muted small' }, 'Nessuna attività questo mese.')),
    h('div', { class: 'card' },
      h('h2', {}, 'Esercizi'),
      h('p', { class: 'muted small' }, 'Ultima sessione confrontata con la precedente. Tocca per il grafico.'),
      exRows.length ? h('div', { class: 'exlist' }, exRows.map((r) => {
        const ex = exById(r.exId);
        return h('a', { class: 'exrow', href: `#/esercizio/${r.exId}` },
          h('div', {}, h('strong', {}, ex.name, r.isPR ? h('span', { class: 'tag pr' }, 'record') : null),
            h('div', { class: 'muted small' }, `${shortDate(r.last.date)} · ${summarizeSets(r.last.sets, ex.mode)}`)),
          trendBadge(r.t, r.n > 1));
      })) : h('p', { class: 'muted small' }, 'Quando segnerai le serie in palestra o calisthenics, qui vedrai i progressi.')));
}

async function renderExercise(exId) {
  const ex = exById(exId);
  const all = await getAll('activities');
  const hst = history(all, exId);
  const kind = hst.some((s) => s.m.kind === 'weight') ? 'weight' : ex.mode === 'time' ? 'time' : 'reps';
  const options = kind === 'weight'
    ? [['topKg', 'Peso massimo', 'kg', (m) => m.topKg, (m) => `${fmtKg(m.topKg)} × ${m.repsAtTop}`], ...(hasOneRM(ex) && hst.some((s) => s.m.oneRM) ? [['oneRM', 'Massimale stimato', 'kg', (m) => m.oneRM, (m) => fmtKg(m.oneRM)]] : []), ['volume', 'Volume', 'kg', (m) => m.volume, (m) => fmtKg0(m.volume)], ['topReps', 'Ripetizioni max', 'rip.', (m) => m.topReps, (m) => `${m.topReps} rip.`]]
    : kind === 'time'
      ? [['top', 'Tempo massimo', 's', (m) => m.top, (m) => fmtSecs(m.top)], ['total', 'Tempo totale', 's', (m) => m.total, (m) => fmtSecs(m.total)]]
      : [['topReps', 'Ripetizioni max', 'rip.', (m) => m.topReps, (m) => `${m.topReps} rip.`], ['totalReps', 'Ripetizioni totali', 'rip.', (m) => m.totalReps, (m) => `${m.totalReps} rip.`]];
  let sel = 0;
  const chartBox = h('div');
  const chips = h('div', { class: 'chips small-chips' });
  const draw = () => {
    const [, , unit, val, text] = options[sel];
    chips.replaceChildren(...options.map((o, i) => h('button', { class: 'chip' + (i === sel ? ' on' : ''), onclick: () => { sel = i; draw(); } }, o[1])));
    const pts = hst.filter((s) => (options[sel][0] !== 'oneRM' || s.m.oneRM) && (kind !== 'weight' || s.m.kind === 'weight' || options[sel][0] === 'topReps'))
      .map((s) => ({ x: parseISO(s.date).getTime(), y: val(s.m), date: s.date, text: text(s.m) }));
    chartBox.replaceChildren(lineChart(pts, unit));
  };
  draw();

  // Record personali
  const best = (fn) => hst.reduce((b, s) => (!b || fn(s.m) > fn(b.m) ? s : b), null);
  const recs = options.map(([, label, , val, text]) => { const b = best(val); return b ? h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, label), h('strong', {}, text(b.m)), h('span', { class: 'muted small' }, shortDate(b.date))) : null; });

  const rows = hst.slice().reverse().slice(0, 30).map((s, i, arr) => {
    const prev = arr[i + 1];
    const t = prev ? trend(s.m, prev.m) : null;
    return h('a', { class: 'exrow', href: `#/attivita/${s.actId}` },
      h('div', {}, h('strong', {}, cap(fmtShort.format(parseISO(s.date)))), h('div', { class: 'muted small' }, summarizeSets(s.sets, ex.mode))),
      t === null ? null : t > 0 ? h('span', { class: 'delta up' }, '▲') : t < 0 ? h('span', { class: 'delta down' }, '▼') : h('span', { class: 'delta flat' }, '='));
  });

  return h('section', { class: 'screen stats' },
    topbar('#/statistiche', ex.name),
    h('p', { class: 'muted subhead' }, `${ex.group} · ${hst.length === 1 ? '1 sessione' : `${hst.length} sessioni`}`),
    EXERCISES.some((x) => x.id === exId) ? h('a', { class: 'btn wide ghost', href: `#/scheda/${exId}`, style: 'margin:0 0 12px' }, icon('info'), 'Scheda: muscoli ed esecuzione') : null,
    hst.length ? [
      h('div', { class: 'card' }, chips, chartBox),
      oneRMCard(ex, hst),
      h('h2', { class: 'sec' }, 'Record personali'),
      h('div', { class: 'tiles' }, recs),
      h('h2', { class: 'sec' }, 'Storico'),
      h('div', { class: 'card exlist' }, rows),
    ] : h('p', { class: 'empty-box' }, 'Ancora nessuna serie compilata per questo esercizio.'));
}

/* ---------- Schede esercizi: sagoma dei muscoli ---------- */

// Ogni muscolo: [vista, forma SVG]. Vista 0 = davanti (x 0–100), 1 = dietro (x 100–200).
const E = (cx, cy, rx, ry) => ['ellipse', { cx, cy, rx, ry }];
const P = (d) => ['path', { d }];
const BODY_MUSCLES = {
  trapezi: [P('M42,28 L45,25 L45,31 L38,32 Z'), P('M58,28 L55,25 L55,31 L62,32 Z'), P('M150,25 L163,32 L156,46 L150,52 L144,46 L137,32 Z')],
  deltA: [E(32.5, 36, 5, 6), E(67.5, 36, 5, 6)],
  deltL: [E(25.5, 38, 4, 6.5), E(74.5, 38, 4, 6.5), E(125.5, 38, 4, 6.5), E(174.5, 38, 4, 6.5)],
  deltP: [E(132.5, 36, 5, 6), E(167.5, 36, 5, 6)],
  petto: [P('M49.5,33 L36.5,33 Q33,42 37.5,50 L49.5,50 Z'), P('M50.5,33 L63.5,33 Q67,42 62.5,50 L50.5,50 Z')],
  bicipiti: [E(25, 52, 4.2, 8.5), E(75, 52, 4.2, 8.5)],
  tricipiti: [E(125, 52, 4.2, 8.5), E(175, 52, 4.2, 8.5)],
  avambracci: [E(22, 74, 3.8, 10.5), E(78, 74, 3.8, 10.5), E(122, 74, 3.8, 10.5), E(178, 74, 3.8, 10.5)],
  addome: [['rect', { x: 44.5, y: 52.5, width: 11, height: 27, rx: 4 }]],
  obliqui: [P('M37.5,53 L43,53 L43,79 L38.5,77 Q35.5,65 37.5,53 Z'), P('M62.5,53 L57,53 L57,79 L61.5,77 Q64.5,65 62.5,53 Z')],
  dorsali: [P('M137.5,39 L148.5,51 L148.5,71 Q140,69 136,57 Z'), P('M162.5,39 L151.5,51 L151.5,71 Q160,69 164,57 Z')],
  lombari: [['rect', { x: 145, y: 71, width: 10, height: 12, rx: 3 }]],
  glutei: [E(142.5, 92, 7.5, 7), E(157.5, 92, 7.5, 7)],
  quadricipiti: [E(41.5, 114, 6.5, 18), E(58.5, 114, 6.5, 18)],
  adduttori: [E(48.3, 104, 2.2, 9), E(51.7, 104, 2.2, 9), E(148.3, 108, 2, 7), E(151.7, 108, 2, 7)],
  femorali: [E(141.5, 119, 6.5, 15), E(158.5, 119, 6.5, 15)],
  polpacci: [E(39, 155, 3.4, 11), E(61, 155, 3.4, 11), E(141.5, 154, 5, 12), E(158.5, 154, 5, 12)],
};
function bodyShell(dx) {
  return [
    sv('circle', { cx: 50 + dx, cy: 15, r: 9.5 }),
    sv('rect', { x: 45 + dx, y: 23, width: 10, height: 8, rx: 2 }),
    sv('path', { d: `M${33 + dx},31 Q${50 + dx},27 ${67 + dx},31 L${66 + dx},84 L${34 + dx},84 Z` }),
    sv('path', { d: `M${34 + dx},82 L${66 + dx},82 L${67.5 + dx},98 L${32.5 + dx},98 Z` }),
    ...[[20, 31], [70, 31]].map(([x, y]) => sv('rect', { x: x + dx, y, width: 10, height: 32, rx: 5 })),
    ...[[17, 61], [73, 61]].map(([x, y]) => sv('rect', { x: x + dx, y, width: 10, height: 30, rx: 5 })),
    ...[22, 78].map((x) => sv('circle', { cx: x + dx, cy: 95, r: 4 })),
    ...[[34, 94], [51, 94]].map(([x, y]) => sv('rect', { x: x + dx, y, width: 15, height: 46, rx: 7 })),
    ...[[35.5, 138], [52.5, 138]].map(([x, y]) => sv('rect', { x: x + dx, y, width: 12, height: 44, rx: 6 })),
    ...[41.5, 58.5].map((x) => sv('ellipse', { cx: x + dx, cy: 185, rx: 6, ry: 3 })),
  ];
}
/* levels: { muscolo: 0..1 } → più alto, più intenso il colore */
function bodyMap(levels, label) {
  const svg = sv('svg', { viewBox: '0 0 200 204', role: 'img', 'aria-label': label });
  svg.append(sv('g', { class: 'body-shell' }, bodyShell(0), bodyShell(100)));
  for (const [m, shapes] of Object.entries(BODY_MUSCLES)) {
    const v = levels[m] || 0;
    const g = sv('g', { class: 'muscle' + (v ? ' on' : ''), style: v ? `fill-opacity:${(0.3 + 0.7 * v).toFixed(2)}` : null }, sv('title', {}, MUSCLES[m]));
    for (const [tag, attrs] of shapes) g.append(sv(tag, attrs));
    svg.append(g);
  }
  svg.append(sv('text', { x: 50, y: 201, class: 'body-label' }, 'Davanti'), sv('text', { x: 150, y: 201, class: 'body-label' }, 'Dietro'));
  return h('div', { class: 'bodymap' }, svg);
}

/* ---------- Schede esercizi: dati ---------- */

// Per gli esercizi predefiniti la scheda viene da esercizi.js; per quelli aggiunti dall'utente dai suoi dati.
function exInfo(ex) {
  const base = EX_INFO[ex.id];
  if (base) return base;
  return { eq: ex.equip || null, img: 0, p: ex.muscles?.p || [], s: ex.muscles?.s || [], steps: [], err: [], tip: '', custom: true };
}
const exEquip = (ex) => exInfo(ex).eq;
const videoURL = (ex) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${ex.name} esecuzione corretta`);
const muscleNames = (ids) => ids.map((m) => MUSCLES[m]).join(', ');

async function saveExercise(ex) {
  await putRec('exercises', ex);
}

/* Contenuto della scheda (usato sia nella pagina sia nel foglio in basso) */
function infoContent(ex, { page = false } = {}) {
  const info = exInfo(ex);
  const out = [];

  // Immagini del movimento
  const imgs = exImages(ex.id);
  if (imgs.length) {
    const credit = IMG_CREDITS[info.img === 2 ? 'ek' : ex.id];
    out.push(h('figure', { class: 'ex-figure' + (imgs.length === 2 ? ' pair' : ' photo') },
      h('div', { class: 'ex-imgs' }, imgs.map((src, i) => h('div', { class: 'ex-img' },
        h('img', { src, alt: imgs.length === 2 ? `${ex.name}: ${i ? 'posizione di arrivo' : 'posizione di partenza'}` : ex.name, loading: 'lazy' }),
        imgs.length === 2 ? h('span', { class: 'ex-step' }, i ? '2 · Arrivo' : '1 · Partenza') : null))),
      credit ? h('figcaption', { class: 'credit' }, `${credit.text} · ${credit.license} · `,
        h('a', { href: credit.url, target: '_blank', rel: 'noopener' }, 'fonte')) : null));
  } else if (!ex.photo) {
    out.push(h('p', { class: 'muted small noimg' }, info.custom ? 'Puoi aggiungere una tua foto del movimento qui sotto.' : 'Per questo esercizio non c\'è un\'immagine: guarda la sagoma dei muscoli e il video.'));
  }

  // Attrezzatura e gruppo
  const tags = h('div', { class: 'ex-tags' });
  const drawTags = () => {
    const eq = exInfo(ex).eq;
    tags.replaceChildren(...[h('span', { class: 'tag' }, ex.group), eq && EQUIP[eq] !== ex.group ? h('span', { class: 'tag' }, EQUIP[eq]) : null,
      ex.mode === 'time' ? h('span', { class: 'tag' }, 'a tempo') : null].filter(Boolean));
  };
  drawTags();
  out.push(tags);

  // Muscoli
  const musclesBox = h('div', { class: 'card' });
  const drawMuscles = () => {
    drawTags();
    const i = exInfo(ex);
    const levels = {};
    for (const m of i.s) levels[m] = 0.45;
    for (const m of i.p) levels[m] = 1;
    musclesBox.replaceChildren(...[
      h('h2', {}, 'Muscoli allenati'),
      i.p.length || i.s.length ? [
        bodyMap(levels, `Muscoli: ${muscleNames(i.p)}`),
        h('p', { class: 'mlegend' }, h('span', { class: 'sw main' }), h('span', {}, h('strong', {}, 'Principali: '), muscleNames(i.p) || '—')),
        i.s.length ? h('p', { class: 'mlegend' }, h('span', { class: 'sw sec' }), h('span', {}, h('strong', {}, 'Secondari: '), muscleNames(i.s))) : null,
      ] : h('p', { class: 'muted small' }, 'Non hai ancora indicato i muscoli: usa "Modifica" qui sotto.'),
      info.custom ? customEditor(ex, drawMuscles) : null].flat().filter(Boolean));
  };
  drawMuscles();
  out.push(musclesBox);

  // Esecuzione, errori, consiglio
  if (info.steps.length) out.push(h('div', { class: 'card' }, h('h2', {}, 'Come si esegue'), h('ol', { class: 'steps' }, info.steps.map((s) => h('li', {}, s)))));
  if (info.err.length) out.push(h('div', { class: 'card' }, h('h2', {}, 'Errori comuni'), h('ul', { class: 'errs' }, info.err.map((s) => h('li', {}, s)))));
  if (info.tip) out.push(h('div', { class: 'advice' }, h('strong', {}, 'Consiglio'), h('p', {}, info.tip)));

  // Video
  out.push(h('a', { class: 'btn wide video', href: videoURL(ex), target: '_blank', rel: 'noopener' }, icon('play'), 'Guarda un video (YouTube)'));

  // Alternative
  const alts = alternativesCard(ex);
  if (alts) out.push(alts);

  // Note e foto personali
  out.push(personalBlock(ex));

  if (page) out.push(h('a', { class: 'btn wide ghost', href: `#/esercizio/${ex.id}` }, icon('stats'), 'I tuoi progressi'));
  out.push(h('p', { class: 'disclaimer' }, 'Indicazioni generali, non sostituiscono un istruttore o un medico. Se senti dolore fermati; in caso di infortuni o problemi di salute chiedi a un professionista prima di allenarti.'));
  return out;
}

/* Note e foto dell'utente (per qualunque esercizio) */
function personalBlock(ex) {
  const status = h('span', { class: 'muted small' });
  let timer = null;
  const save = async () => { clearTimeout(timer); timer = null; await saveExercise(ex); status.textContent = 'Salvato'; };
  const note = h('textarea', { class: 'note', rows: 3, maxlength: 2000, placeholder: 'Es. sedile al 4, presa larga, sento la spalla destra…', 'aria-label': 'Le tue note' });
  note.value = ex.note || '';
  note.addEventListener('input', () => { ex.note = note.value; status.textContent = 'Salvataggio…'; clearTimeout(timer); timer = setTimeout(save, 500); });
  note.addEventListener('change', () => { if (timer) save(); });

  const photoBox = h('div');
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const { full } = await processImage(file);
      ex.photo = full; await saveExercise(ex); drawPhoto(); toast('Foto salvata');
    } catch (err) { console.error(err); toast('Foto non letta: formato non supportato?'); }
  } });
  const drawPhoto = () => {
    photoBox.replaceChildren(ex.photo
      ? h('div', { class: 'myphoto' },
        h('img', { src: blobURL(ex.photo), alt: `La tua foto di ${ex.name}` }),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: () => { pickingFiles = true; input.click(); } }, 'Cambia foto'),
          h('button', { class: 'btn sm', onclick: async () => {
            if (!confirm('Togliere la tua foto da questo esercizio?')) return;
            delete ex.photo; await saveExercise(ex); drawPhoto();
          } }, 'Togli foto')))
      : h('button', { class: 'btn wide', onclick: () => { pickingFiles = true; input.click(); } }, icon('gallery'), 'Aggiungi una tua foto'));
  };
  drawPhoto();
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Le tue note'), status),
    note, photoBox, input);
}

/* Muscoli e attrezzatura per gli esercizi aggiunti dall'utente */
function customEditor(ex, redraw) {
  const box = h('div', { class: 'cedit' });
  const draw = (open) => {
    if (!open) { box.replaceChildren(h('button', { class: 'btn sm', onclick: () => draw(true) }, 'Modifica muscoli e attrezzatura')); return; }
    const m = { p: [...(ex.muscles?.p || [])], s: [...(ex.muscles?.s || [])] };
    let equip = ex.equip || null;
    const state = (id) => (m.p.includes(id) ? 'p' : m.s.includes(id) ? 's' : '');
    const mchips = h('div', { class: 'chips mchips' });
    const drawM = () => mchips.replaceChildren(...Object.entries(MUSCLES).map(([id, name]) => {
      const st = state(id);
      return h('button', { type: 'button', class: 'chip' + (st ? ' m' + st : ''), 'aria-label': `${name}: ${st === 'p' ? 'principale' : st === 's' ? 'secondario' : 'no'}`, onclick: () => {
        m.p = m.p.filter((x) => x !== id); m.s = m.s.filter((x) => x !== id);
        if (st === '') m.p.push(id); else if (st === 'p') m.s.push(id);
        drawM();
      } }, name, st ? h('small', {}, st === 'p' ? ' · princ.' : ' · second.') : null);
    }));
    drawM();
    const echips = h('div', { class: 'chips small-chips' });
    const drawE = () => echips.replaceChildren(...Object.entries(EQUIP).map(([id, name]) =>
      h('button', { type: 'button', class: 'chip' + (equip === id ? ' on' : ''), onclick: () => { equip = equip === id ? null : id; drawE(); } }, name)));
    drawE();
    box.replaceChildren(
      h('p', { class: 'small muted' }, 'Tocca un muscolo: una volta = principale, due = secondario, tre = nessuno.'),
      mchips,
      h('p', { class: 'small strong' }, 'Attrezzatura'),
      echips,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => draw(false) }, 'Annulla'),
        h('button', { class: 'btn primary', onclick: async () => {
          ex.muscles = m; ex.equip = equip; await saveExercise(ex); toast('Scheda aggiornata'); redraw();
        } }, 'Salva')));
  };
  draw(false);
  return box;
}

function openInfoSheet(ex) {
  openSheet((sheet, close) => {
    sheet.classList.add('info-sheet');
    sheet.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-head' }, h('h2', { class: 'sheet-title' }, ex.name), h('button', { class: 'iconbtn sm', 'aria-label': 'Chiudi', onclick: close }, icon('close'))),
      ...infoContent(ex));
  });
}

async function renderInfoList() {
  let equipFilter = null, groupFilter = null, query = '';
  const list = h('div', { class: 'picklist' });
  const draw = () => {
    const q = query.trim().toLowerCase();
    const parts = [];
    for (const g of GROUPS) {
      const items = EXERCISES.filter((ex) => ex.group === g && (!groupFilter || g === groupFilter) && (!q || ex.name.toLowerCase().includes(q)) && (!equipFilter || exEquip(ex) === equipFilter));
      if (items.length) parts.push(h('h3', {}, g), items.map((ex) => {
        const i = exInfo(ex);
        return h('a', { class: 'pick', href: `#/scheda/${ex.id}` },
          exImages(ex.id)[0] ? h('img', { class: 'pick-thumb', src: exImages(ex.id)[0], alt: '', loading: 'lazy' }) : h('span', { class: 'pick-thumb none' }, icon('info')),
          h('span', { class: 'pick-name' }, ex.name, h('span', { class: 'muted small block-line' }, muscleNames(i.p) || 'Muscoli non indicati')));
      }));
    }
    if (!parts.length) parts.push(h('p', { class: 'empty-box' }, 'Nessun esercizio trovato.'));
    list.replaceChildren(...parts.flat());
  };
  const chips = h('div', { class: 'chips small-chips eqfilter' });
  const drawChips = () => chips.replaceChildren(...[[null, 'Tutti'], ...Object.entries(EQUIP)].map(([id, name]) =>
    h('button', { class: 'chip' + (equipFilter === id ? ' on' : ''), onclick: () => { equipFilter = id; drawChips(); draw(); } }, name)));
  drawChips(); draw();
  return h('section', { class: 'screen picker' },
    topbar('#/impostazioni', 'Schede degli esercizi'),
    h('label', { class: 'search' }, icon('search'), h('input', { type: 'search', placeholder: 'Cerca esercizio…', 'aria-label': 'Cerca esercizio', oninput: (e) => { query = e.target.value; draw(); } })),
    groupChips(GROUPS, (g) => { groupFilter = g; draw(); }), chips, list);
}

async function renderInfo(exId) {
  const ex = EXERCISES.find((x) => x.id === exId);
  if (!ex) { go('#/', true); return null; }
  const bar = topbar('#/', ex.name);
  bar.querySelector('a.iconbtn').addEventListener('click', (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
  return h('section', { class: 'screen info' }, bar, ...infoContent(ex, { page: true }));
}

/* Muscoli allenati negli ultimi 7 giorni (serie: principali 1, secondari ½) */
function muscleLoad(all, from = addDays(todayISO(), -6), to = todayISO()) {
  const load = {};
  for (const a of all) {
    if (a.date < from || a.date > to) continue;
    for (const e of a.entries || []) {
      const ex = exById(e.ex);
      const n = workSets(e.sets, ex.mode).length;
      if (!n) continue;
      const i = exInfo(ex);
      for (const m of i.p) load[m] = (load[m] || 0) + n;
      for (const m of i.s) load[m] = (load[m] || 0) + n / 2;
    }
  }
  return load;
}
function muscleCard(all) {
  const load = muscleLoad(all);
  const entries = Object.entries(load).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const fmtSets = (v) => `${nf.format(Math.round(v * 2) / 2)} serie`;
  if (!entries.length) {
    return h('div', { class: 'card' }, h('h2', {}, 'Muscoli allenati (ultimi 7 giorni)'),
      h('p', { class: 'muted small' }, 'Quando segnerai le serie in palestra o calisthenics, qui vedrai quali muscoli hai allenato e quali stai trascurando.'));
  }
  const max = entries[0][1];
  const levels = Object.fromEntries(entries.map(([m, v]) => [m, v / max]));
  const missing = Object.keys(MUSCLES).filter((m) => !load[m]);
  return h('div', { class: 'card' },
    h('h2', {}, 'Muscoli allenati (ultimi 7 giorni)'),
    bodyMap(levels, 'Muscoli allenati negli ultimi 7 giorni'),
    h('p', { class: 'muted small' }, 'Più il colore è intenso, più serie hai fatto. Le serie in cui il muscolo lavora solo in aiuto contano metà.'),
    h('div', { class: 'mlist' }, entries.map(([m, v]) => h('div', { class: 'mrow' },
      h('span', {}, MUSCLES[m]),
      h('span', { class: 'mbar' }, h('span', { style: `width:${(v / max) * 100}%` })),
      h('span', { class: 'muted small' }, fmtSets(v))))),
    missing.length ? h('p', { class: 'small neglect' }, h('strong', {}, 'Non allenati questa settimana: '), missing.map((m) => MUSCLES[m]).join(', ')) : h('p', { class: 'small up' }, 'Hai allenato tutti i gruppi muscolari: ottimo!'));
}

/* ---------- ZIP minimale per il backup ---------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

async function makeZip(entries, onProgress) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (let k = 0; k < entries.length; k++) {
    const { name, blob } = entries[k];
    const nb = enc.encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const size = blob.size;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nb.length, true);
    parts.push(lh.buffer, nb, blob);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
    central.push(ch.buffer, nb);
    offset += 30 + nb.length + size;
    onProgress?.(k + 1, entries.length);
  }
  const cdSize = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

async function readZip(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 22)).arrayBuffer());
  if (tail.getUint32(0, true) !== 0x06054b50) throw new Error('Non è un backup valido.');
  const n = tail.getUint16(10, true), cdSize = tail.getUint32(12, true), cdOff = tail.getUint32(16, true);
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  const out = new Map();
  let p = 0;
  for (let k = 0; k < n; k++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('Backup danneggiato.');
    if (cd.getUint16(p + 10, true) !== 0) throw new Error('Questo ZIP è compresso: usa un file creato dall\'app.');
    const size = cd.getUint32(p + 20, true);
    const nl = cd.getUint16(p + 28, true), el = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    const lho = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl));
    const lh = new DataView(await file.slice(lho, lho + 30).arrayBuffer());
    const start = lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    out.set(name, file.slice(start, start + size));
    p += 46 + nl + el + cl;
  }
  return out;
}

async function exportBackup(progress) {
  const [sports, exercises, activities, photos, plans, weights] = await Promise.all(['sports', 'exercises', 'activities', 'photos', 'plans', 'weights'].map((s) => getAll(s)));
  const meta = {
    app: 'palestra', version: 1, exported: new Date().toISOString(), goal: weeklyGoal(),
    prefs: Object.fromEntries([REST_KEY, BAR_KEY].map((k) => [k, localStorage.getItem(k)]).filter(([, v]) => v)),
    sports,
    exercises: exercises.map(({ photo, ...x }) => (photo ? { ...x, photoFile: `esercizi/${x.id}.jpg` } : x)),
    activities: activities.map(({ id, ...a }) => a),
    plans, weights,
    photos: photos.map((p) => ({ file: `foto/${p.date}_${p.id}.jpg`, date: p.date, created: p.created })),
  };
  const entries = [{ name: 'allenamenti.json', blob: new Blob([JSON.stringify(meta)], { type: 'application/json' }) }];
  photos.forEach((p, k) => entries.push({ name: meta.photos[k].file, blob: p.full }));
  for (const x of exercises) if (x.photo) entries.push({ name: `esercizi/${x.id}.jpg`, blob: x.photo });
  return { zip: await makeZip(entries, progress), acts: activities.length, photos: photos.length };
}

async function importBackup(file, progress) {
  const files = await readZip(file);
  const mb = files.get('allenamenti.json');
  if (!mb) throw new Error('Nel file manca allenamenti.json: non sembra un backup di questa app.');
  const meta = JSON.parse(await mb.text());
  if (meta.app !== 'palestra') throw new Error('Non è un backup di questa app.');
  await loadCatalog();
  for (const s of meta.sports || []) if (!SPORTS.some((x) => x.id === s.id)) await putRec('sports', s);
  for (const { photoFile, ...x } of meta.exercises || []) {
    const photo = photoFile && files.get(photoFile) ? new Blob([files.get(photoFile)], { type: 'image/jpeg' }) : null;
    const cur = EXERCISES.find((y) => y.id === x.id);
    if (!cur) { if (photo) x.photo = photo; await putRec('exercises', x); continue; }
    // esercizio già presente: aggiunge solo ciò che manca (note, muscoli, attrezzatura, foto)
    let changed = false;
    if (!cur.note && x.note) { cur.note = x.note; changed = true; }
    if (!cur.muscles && x.muscles) { cur.muscles = x.muscles; changed = true; }
    if (!cur.equip && x.equip) { cur.equip = x.equip; changed = true; }
    if (!cur.photo && photo) { cur.photo = photo; changed = true; }
    if (changed) await putRec('exercises', cur);
  }
  // preferenze del timer e dei dischi: solo se qui non sono ancora state scelte
  for (const k of [REST_KEY, BAR_KEY]) if (typeof meta.prefs?.[k] === 'string' && !localStorage.getItem(k)) localStorage.setItem(k, meta.prefs[k]);
  await loadCatalog();
  const existing = await getAll('activities');
  const seen = new Set(existing.map((a) => `${a.date}|${a.created}`));
  let acts = 0, pics = 0;
  const planIds = new Set((await getAll('plans')).map((p) => p.id));
  for (const p of meta.plans || []) if (p.id && Array.isArray(p.entries) && !planIds.has(p.id)) await putRec('plans', p);
  const weighed = new Set((await getAll('weights')).map((w) => w.date));
  for (const w of meta.weights || []) if (isValidISO(w.date || '') && w.kg > 0 && !weighed.has(w.date)) await putRec('weights', w);
  for (const a of meta.activities || []) {
    if (!isValidISO(a.date) || seen.has(`${a.date}|${a.created}`)) continue;
    await addRec('activities', a); acts++;
  }
  const photosSeen = new Set((await getAll('photos')).map((p) => `${p.date}|${p.created}`));
  for (let k = 0; k < (meta.photos || []).length; k++) {
    const p = meta.photos[k];
    progress?.(k + 1, meta.photos.length);
    const blob = files.get(p.file);
    if (!blob || !isValidISO(p.date) || photosSeen.has(`${p.date}|${p.created}`)) continue;
    const { thumb } = await processImage(blob);
    await addRec('photos', { date: p.date, full: new Blob([blob], { type: 'image/jpeg' }), thumb, created: p.created }); pics++;
  }
  return { acts, pics };
}

/* ---------- Schermata: impostazioni ---------- */

const mbFmt = (n) => (n / 1024 / 1024).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' MB';

async function renderSettings() {
  const info = h('div', { class: 'tiles three' });
  const fill = async () => {
    const [a, p] = await Promise.all([count('activities'), count('photos')]);
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const persisted = await navigator.storage?.persisted?.().catch(() => false);
    info.replaceChildren(
      h('div', { class: 'tile' }, h('strong', {}, a), h('span', { class: 'tile-label' }, 'attività')),
      h('div', { class: 'tile' }, h('strong', {}, p), h('span', { class: 'tile-label' }, 'foto')),
      h('div', { class: 'tile' }, h('strong', {}, est ? mbFmt(est.usage) : '—'), h('span', { class: 'tile-label' }, 'spazio')),
      h('p', { class: 'small muted full' }, persisted ? '✓ Memoria protetta: Chrome non cancellerà i dati per fare spazio.' : 'Memoria non ancora protetta: installa l\'app sulla schermata Home e fai backup regolari.'));
  };
  fill();

  const goalVal = h('strong', { class: 'goal-val' }, weeklyGoal());
  const setGoal = (d) => { const g = Math.min(7, Math.max(1, weeklyGoal() + d)); localStorage.setItem(GOAL_KEY, g); goalVal.textContent = g; };

  const msg = h('p', { class: 'small', role: 'status' });
  let lastZip = null;
  const fileName = () => `allenamenti-backup-${todayISO()}.zip`;
  const shareBtn = h('button', { class: 'btn wide', hidden: true, onclick: async () => {
    pickingFiles = true;
    try { await navigator.share({ files: [new File([lastZip], fileName(), { type: 'application/zip' })], title: 'Backup allenamenti' }); }
    catch (e) { if (e.name !== 'AbortError') toast('Condivisione non riuscita'); }
  } }, 'Condividi (Drive, email…)');
  const exportBtn = h('button', { class: 'btn primary wide', onclick: async () => {
    exportBtn.disabled = true;
    try {
      const { zip, acts, photos } = await exportBackup((a, b) => { msg.textContent = `Preparo il backup… ${a}/${b}`; });
      lastZip = zip;
      const a = h('a', { href: URL.createObjectURL(zip), download: fileName() });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      msg.textContent = `Backup pronto: ${acts} attività, ${photos} foto (${mbFmt(zip.size)}). Lo trovi nei Download.`;
      const f = new File([zip], fileName(), { type: 'application/zip' });
      shareBtn.hidden = !(navigator.canShare && navigator.canShare({ files: [f] }));
    } catch (e) { console.error(e); msg.textContent = 'Backup non riuscito: ' + e.message; }
    exportBtn.disabled = false;
  } }, 'Crea backup');
  const importInput = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (!confirm('Importare questo backup? Quello che hai già resta: si aggiunge solo ciò che manca.')) return;
    try {
      const r = await importBackup(file, (a, b) => { msg.textContent = `Importo le foto… ${a}/${b}`; });
      msg.textContent = `Import completato: ${r.acts} attività e ${r.pics} foto aggiunte.`;
      fill();
    } catch (err) { console.error(err); msg.textContent = 'Import non riuscito: ' + err.message; }
  } });

  const hasPin = !!pinConfig();
  return h('section', { class: 'screen settings' },
    topbar('#/', 'Impostazioni'),
    info,
    h('div', { class: 'block' },
      h('h2', {}, 'Obiettivo settimanale'),
      h('p', { class: 'muted' }, 'Quanti giorni a settimana vuoi allenarti. Serve per la barra della settimana e le settimane di fila.'),
      h('div', { class: 'stepper' },
        h('button', { class: 'iconbtn', 'aria-label': 'Un giorno in meno', onclick: () => setGoal(-1) }, '−'),
        goalVal, h('span', { class: 'muted' }, 'giorni'),
        h('button', { class: 'iconbtn', 'aria-label': 'Un giorno in più', onclick: () => setGoal(1) }, '+'))),
    h('div', { class: 'block' },
      h('h2', {}, 'Le mie schede'),
      h('p', { class: 'muted' }, 'Allenamenti pronti, con esercizi e serie, da ripetere con un tocco.'),
      h('a', { class: 'btn wide', href: '#/programmi' }, icon('check'), 'Apri le mie schede')),
    h('div', { class: 'block' },
      h('h2', {}, 'Bilanciere e dischi'),
      h('p', { class: 'muted' }, 'Servono al calcolatore: negli esercizi con bilanciere, tocca l\'icona dei dischi accanto al peso.'),
      plateSettings()),
    h('div', { class: 'block' },
      h('h2', {}, 'Blocco con PIN'),
      h('p', { class: 'muted' }, hasPin ? '✓ Attivo: chiede il PIN quando apri l\'app e dopo 1 minuto passato in un\'altra app.' : 'Chiede un PIN di 4–6 cifre ogni volta che apri l\'app.'),
      hasPin ? h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/pin' }, 'Cambia PIN'), h('a', { class: 'btn', href: '#/pin/rimuovi' }, 'Rimuovi PIN'))
        : h('a', { class: 'btn wide', href: '#/pin' }, 'Imposta un PIN')),
    h('div', { class: 'block' },
      h('h2', {}, 'Salva una copia'),
      h('p', { class: 'muted' }, 'I dati vivono solo su questo telefono. Ogni tanto crea un backup e salvalo su Drive o sul PC: se cancelli i dati di Chrome o cambi telefono, lo potrai reimportare.'),
      exportBtn, shareBtn, msg),
    h('div', { class: 'block' },
      h('h2', {}, 'Schede degli esercizi'),
      h('p', { class: 'muted' }, 'Muscoli, esecuzione, errori comuni e le tue note per ogni esercizio.'),
      h('a', { class: 'btn wide', href: '#/schede' }, icon('info'), 'Apri le schede')),
    h('div', { class: 'block' },
      h('h2', {}, 'Ripristina'),
      h('p', { class: 'muted' }, 'Scegli un file di backup di questa app. Non cancella nulla: aggiunge solo ciò che manca.'),
      h('button', { class: 'btn wide', onclick: () => { pickingFiles = true; importInput.click(); } }, 'Importa un backup'),
      importInput),
    csvBlock(),
    h('details', { class: 'block credits' },
      h('summary', {}, 'Crediti delle immagini'),
      h('p', { class: 'small muted' }, 'Le immagini degli esercizi hanno licenze libere. Sono state ridimensionate e convertite e restano sotto le licenze originali.'),
      h('ul', { class: 'small' }, Object.values(IMG_CREDITS).map((c) => h('li', {}, `${c.text} — ${c.license} — `, h('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'fonte'))))));
}

/* ---------- Blocco con PIN (come nel diario) ---------- */

const PIN_KEY = 'palestra-pin';
const FAIL_KEY = 'palestra-pin-fails';
const LOCK_AFTER = 60 * 1000;
let unlocked = false;
let hiddenAt = null;
let pickingFiles = false;

const b64e = (u8) => btoa(String.fromCharCode(...u8));
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function pinConfig() { try { return JSON.parse(localStorage.getItem(PIN_KEY)); } catch { return null; } }
function fails() { try { return JSON.parse(localStorage.getItem(FAIL_KEY)) || { count: 0, until: 0 }; } catch { return { count: 0, until: 0 }; } }
async function derive(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return b64e(new Uint8Array(bits));
}
async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iter = 200000;
  localStorage.setItem(PIN_KEY, JSON.stringify({ v: 1, salt: b64e(salt), iter, hash: await derive(pin, salt, iter), len: pin.length }));
  localStorage.removeItem(FAIL_KEY);
}
async function checkPin(pin) { const c = pinConfig(); return !c || (await derive(pin, b64d(c.salt), c.iter)) === c.hash; }

function pinPad({ fixedLen = null, onSubmit }) {
  let value = '', busy = false;
  const dots = h('div', { class: 'pin-dots', 'aria-hidden': 'true' });
  const msg = h('p', { class: 'pin-msg', role: 'alert' });
  const okBtn = fixedLen ? null : h('button', { class: 'key ok', onclick: () => submit() }, 'OK');
  const draw = () => {
    const n = fixedLen || Math.max(4, value.length);
    dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', { class: i < value.length ? 'on' : '' })));
    if (okBtn) okBtn.disabled = value.length < 4;
  };
  const submit = async () => {
    if (busy || value.length < 4) return;
    busy = true;
    const err = await onSubmit(value);
    busy = false;
    if (err) { msg.textContent = err; value = ''; draw(); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); }
  };
  const press = (d) => { if (busy || value.length >= 6) return; msg.textContent = ''; value += d; draw(); if (fixedLen && value.length === fixedLen) setTimeout(submit, 120); };
  const del = () => { if (!busy) { value = value.slice(0, -1); draw(); } };
  const key = (d) => h('button', { class: 'key', onclick: () => press(d) }, d);
  const root = h('div', { class: 'pinpad' }, dots, msg,
    h('div', { class: 'keypad' }, ...'123456789'.split('').map(key), okBtn || h('span'), key('0'),
      h('button', { class: 'key fn', 'aria-label': 'Cancella cifra', onclick: del }, '⌫')));
  const onKey = (e) => {
    if (!root.isConnected) return document.removeEventListener('keydown', onKey);
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') del(); else if (e.key === 'Enter') submit();
  };
  document.addEventListener('keydown', onKey);
  leaveHooks.push(() => document.removeEventListener('keydown', onKey));
  draw();
  return root;
}

function renderLock() {
  const c = pinConfig();
  return h('section', { class: 'screen lock' },
    h('div', { class: 'lock-head' }, h('img', { src: 'icons/icon-192.png', alt: '', class: 'lock-logo' }), h('h1', { class: 'brand' }, 'Allenamenti'), h('p', { class: 'muted' }, 'Inserisci il PIN')),
    pinPad({ fixedLen: c.len, onSubmit: async (pin) => {
      const f = fails();
      if (f.until > Date.now()) return `Troppi tentativi: riprova tra ${Math.ceil((f.until - Date.now()) / 1000)} secondi.`;
      if (await checkPin(pin)) { localStorage.removeItem(FAIL_KEY); unlocked = true; route(); return; }
      const n = f.count + 1;
      const until = n >= 5 ? Date.now() + 30000 * (n - 4) : 0;
      localStorage.setItem(FAIL_KEY, JSON.stringify({ count: n, until }));
      return until ? `PIN errato. Riprova tra ${Math.round((until - Date.now()) / 1000)} secondi.` : 'PIN errato';
    } }),
    h('button', { class: 'linkbtn', onclick: forgotPin }, 'PIN dimenticato?'));
}

async function forgotPin() {
  if (!confirm('Il PIN non si può recuperare.\n\nL\'unico modo per rientrare è CANCELLARE tutti i dati di questa app sul telefono (allenamenti e foto). Se hai un backup, dopo potrai reimportarlo.\n\nContinuare?')) return;
  const word = prompt('Per confermare la cancellazione scrivi CANCELLA');
  if ((word || '').trim().toUpperCase() !== 'CANCELLA') return;
  const d = await db(); d.close(); dbPromise = null;
  await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = res; r.onblocked = res; r.onerror = () => rej(r.error); });
  localStorage.removeItem(PIN_KEY); localStorage.removeItem(FAIL_KEY);
  SPORTS = []; EXERCISES = [];
  unlocked = true;
  toast('Dati cancellati');
  if (location.hash && location.hash !== '#/') go('#/', true); else route();
}

function renderPinSetup(mode) {
  const current = pinConfig();
  const body = h('div', { class: 'pin-body' });
  const title = mode === 'remove' ? 'Rimuovi PIN' : current ? 'Cambia PIN' : 'Imposta un PIN';
  const step = (text, pad) => body.replaceChildren(h('p', { class: 'pin-title' }, text), pad);
  let first = '';
  const askNew = () => step('Scegli un PIN di 4–6 cifre', pinPad({ onSubmit: (pin) => { first = pin; askConfirm(); } }));
  const askConfirm = () => step('Ripeti il PIN per conferma', pinPad({ fixedLen: first.length, onSubmit: async (pin) => {
    if (pin !== first) { setTimeout(askNew, 1100); return 'I due PIN non coincidono: ricomincia.'; }
    await setPin(pin); unlocked = true; toast(current ? 'PIN cambiato' : 'PIN attivato'); go('#/impostazioni', true);
  } }));
  const askCurrent = (next) => step('Inserisci il PIN attuale', pinPad({ fixedLen: current.len, onSubmit: async (pin) => { if (!(await checkPin(pin))) return 'PIN errato'; next(); } }));
  if (mode === 'remove') {
    if (!current) setTimeout(() => go('#/impostazioni', true));
    else askCurrent(() => { localStorage.removeItem(PIN_KEY); localStorage.removeItem(FAIL_KEY); toast('PIN rimosso'); go('#/impostazioni', true); });
  } else if (current) askCurrent(askNew);
  else askNew();
  return h('section', { class: 'screen lock' }, topbar('#/impostazioni', title), body);
}

/* ---------- Avvio ---------- */

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = null;
  if (pickingFiles) { pickingFiles = false; return; }
  if (pinConfig() && unlocked && away > LOCK_AFTER) { unlocked = false; route(); }
});
darkMQ.addEventListener('change', () => route());
window.addEventListener('hashchange', route);
route();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
