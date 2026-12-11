'use strict';

/* ============================================================
   Massimale stimato e riepiloghi (allenamento, settimana, mese, anno).
   Caricato prima di app.js: usa i suoi helper solo quando le funzioni vengono chiamate.
   ============================================================ */

/* ---------- Massimale stimato ---------- */

// Formula di Epley. Oltre le 12 ripetizioni la stima non è affidabile, quindi non si calcola.
const ONE_RM_MAX_REPS = 12;
const oneRM = (s) => (!(s.kg > 0) || !(s.reps > 0) || s.reps > ONE_RM_MAX_REPS ? 0 : s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30));
// A corpo libero il peso segnato è solo la zavorra: il massimale non avrebbe senso.
const hasOneRM = (ex) => ex.mode !== 'time' && exEquip(ex) !== 'corpo';

function oneRMCard(ex, hst) {
  if (!hasOneRM(ex)) return null;
  const from = addDays(todayISO(), -56);
  const best = hst.filter((s) => s.date >= from).reduce((b, s) => (s.m.oneRM > (b?.m.oneRM || 0) ? s : b), null);
  if (!best) return null;
  const rows = [[95, '2'], [90, '3–4'], [85, '5–6'], [80, '7–8'], [75, '9–10'], [70, '11–12']];
  const round = (kg) => Math.round(kg / 2.5) * 2.5;
  return h('details', { class: 'card onerm' },
    h('summary', {}, 'Massimale stimato: ', h('strong', {}, fmtKg(best.m.oneRM))),
    h('p', { class: 'muted small' }, `È il peso che potresti sollevare una volta sola, calcolato dalla tua serie migliore delle ultime 8 settimane (${shortDate(best.date)}). È una stima: non serve provarlo davvero.`),
    h('table', { class: 'pct' },
      h('thead', {}, h('tr', {}, h('th', {}, '%'), h('th', {}, 'Peso'), h('th', {}, 'Ripetizioni indicative'))),
      h('tbody', {}, rows.map(([p, reps]) => h('tr', {}, h('td', {}, `${p}%`), h('td', {}, h('strong', {}, fmtKg(round(best.m.oneRM * p / 100)))), h('td', {}, reps))))));
}

/* ---------- Parti comuni ---------- */

const recapTile = (label, value, extra = null) => h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, label), h('strong', {}, value), extra);
const sumSets = (acts, fn) => acts.reduce((n, a) => n + (a.entries || []).reduce((k, e) => k + fn(workSets(e.sets, exById(e.ex).mode)), 0), 0);
const countSets = (acts) => sumSets(acts, (s) => s.length);
const countReps = (acts) => sumSets(acts, (s) => s.reduce((n, x) => n + (x.reps || 0), 0));

function musclesRecap(load) {
  const list = Object.entries(load).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!list.length) return null;
  return h('div', { class: 'card' }, h('h2', {}, 'Muscoli allenati'),
    bodyMap(Object.fromEntries(list.map(([m, v]) => [m, v / list[0][1]])), 'Muscoli allenati'),
    h('p', { class: 'small' }, h('strong', {}, 'Più allenati: '), muscleNames(list.slice(0, 4).map(([m]) => m))));
}

/* ---------- Riepilogo di un allenamento ---------- */

function openWorkoutRecap(all, act) {
  const entries = (act.entries || []).map((e) => {
    const ex = exById(e.ex), m = metrics(e.sets, ex.mode);
    if (!m) return null;
    const before = sessionsBefore(all, e.ex, act), prev = before[before.length - 1];
    return { ex, sets: e.sets, t: prev ? trend(m, prev.m) : null, pr: before.length > 0 && before.every((s) => score(m) > score(s.m)) };
  }).filter(Boolean);
  const records = entries.filter((e) => e.pr).length, volume = activityVolume(act);
  openSheet((sheet, close) => sheet.append(...[
    h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-head' }, h('h2', { class: 'sheet-title' }, 'Riepilogo dell\'allenamento'), h('button', { class: 'iconbtn sm', 'aria-label': 'Chiudi', onclick: close }, icon('close'))),
    entries.length ? null : h('p', { class: 'empty-box' }, 'Compila almeno una serie per vedere il riepilogo.'),
    entries.length ? h('div', { class: 'tiles' },
      recapTile('Serie di lavoro', countSets([act])), recapTile('Ripetizioni', countReps([act])),
      volume ? recapTile('Peso sollevato', fmtKg0(volume)) : null,
      act.duration ? recapTile('Durata', fmtMin(act.duration)) : null) : null,
    records ? h('p', { class: 'advice' }, h('strong', {}, records === 1 ? 'Nuovo record in 1 esercizio!' : `Nuovi record in ${records} esercizi!`)) : null,
    entries.length ? h('div', { class: 'card' }, h('h2', {}, 'Rispetto alla volta prima'), h('div', { class: 'exlist' }, entries.map((e) => h('div', { class: 'exrow' },
      h('div', {}, h('strong', {}, e.ex.name, e.pr ? h('span', { class: 'tag pr' }, 'record') : null), h('div', { class: 'muted small' }, summarizeSets(e.sets, e.ex.mode))),
      trendBadge(e.t, e.t !== null))))) : null,
    entries.length ? musclesRecap(muscleLoad([act], act.date, act.date)) : null,
  ].filter(Boolean)));
}

/* ---------- Riepilogo di settimana, mese, anno ---------- */

const PERIODS = { settimana: 'Settimana', mese: 'Mese', anno: 'Anno' };
// Primo giorno, ultimo giorno e titolo del periodo che contiene `date`
function periodOf(kind, date) {
  const d = parseISO(date), y = d.getFullYear(), m = d.getMonth();
  if (kind === 'anno') return { from: iso(y, 0, 1), to: iso(y, 11, 31), title: String(y) };
  if (kind === 'mese') return { from: iso(y, m, 1), to: toISO(new Date(y, m + 1, 0)), title: cap(fmtMonth.format(d)) };
  const from = mondayOf(date), to = addDays(from, 6);
  return { from, to, title: `${shortDate(from)} – ${shortDate(to)} ${parseISO(to).getFullYear()}` };
}
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// Record battuti nel periodo: per ogni esercizio, l'ultimo risultato migliore di tutti i precedenti
function recordsIn(all, from, to) {
  const out = [];
  for (const exId of new Set(all.flatMap((a) => (a.entries || []).map((e) => e.ex)))) {
    let best = -1, rec = null;
    for (const s of history(all, exId)) {
      const v = score(s.m);
      if (v > best) { if (best >= 0 && s.date >= from && s.date <= to) rec = s; best = v; }
    }
    if (rec) out.push({ ex: exById(exId), s: rec });
  }
  return out.sort((a, b) => (a.s.date < b.s.date ? 1 : -1));
}

async function renderRecap(kind, date) {
  const all = await getAll('activities');
  const p = periodOf(kind, date), prev = periodOf(kind, addDays(p.from, -1)), next = addDays(p.to, 1);
  const today = todayISO();
  const running = p.from <= today && today <= p.to;
  const inside = (from, to) => all.filter((a) => a.date >= from && a.date <= to);
  // Periodo ancora in corso: si confronta con gli stessi giorni di quello prima
  const prevTo = running ? [addDays(prev.from, daysBetween(p.from, today)), prev.to].sort()[0] : prev.to;
  const list = inside(p.from, p.to), upToNow = running ? inside(p.from, today) : list, before = inside(prev.from, prevTo);
  const stats = (acts) => ({ days: new Set(acts.map((a) => a.date)).size, min: acts.reduce((n, a) => n + (a.duration || 0), 0), vol: acts.reduce((n, a) => n + activityVolume(a), 0), sets: countSets(acts) });
  const cur = stats(upToNow), old = stats(before);
  const label = prevTo === prev.from ? shortDate(prev.from) : kind === 'anno' && !running ? prev.title : `${shortDate(prev.from)} – ${shortDate(prevTo)}`;
  const delta = (key, pct) => (before.length ? deltaBadge(cur[key], old[key], { pct, label }) : null);

  const times = new Map();
  for (const a of list) for (const e of a.entries || []) if (workSets(e.sets, exById(e.ex).mode).length) times.set(e.ex, (times.get(e.ex) || 0) + 1);
  const favourites = [...times].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const records = recordsIn(all, p.from, p.to);
  const link = (k, d) => `#/riepilogo/${k}/${d}`;

  return h('section', { class: 'screen stats' },
    topbar('#/statistiche', 'Riepilogo'),
    h('div', { class: 'seg three' }, Object.entries(PERIODS).map(([k, name]) => h('button', { class: k === kind ? 'on' : '', 'aria-pressed': String(k === kind), onclick: () => go(link(k, running ? today : p.from), true) }, name))),
    h('div', { class: 'monthnav' },
      h('button', { class: 'iconbtn', 'aria-label': 'Periodo precedente', onclick: () => go(link(kind, prev.from), true) }, icon('prev')),
      h('h2', {}, p.title),
      h('button', { class: 'iconbtn', 'aria-label': 'Periodo successivo', disabled: next > today, onclick: () => go(link(kind, next), true) }, icon('next'))),
    !list.length ? h('p', { class: 'empty-box' }, 'Nessun allenamento in questo periodo.') : [
      h('div', { class: 'tiles' },
        recapTile('Giorni di allenamento', cur.days, delta('days')),
        recapTile('Tempo totale', fmtMin(cur.min), delta('min', true)),
        recapTile('Serie di lavoro', cur.sets, delta('sets')),
        recapTile('Peso sollevato', fmtKg0(cur.vol), delta('vol', true))),
      h('div', { class: 'card' }, h('h2', {}, 'Sport'), sportBars(list)),
      records.length ? h('div', { class: 'card' }, h('h2', {}, records.length === 1 ? '1 record battuto' : `${records.length} record battuti`),
        h('div', { class: 'exlist' }, records.slice(0, 15).map(({ ex, s }) => h('a', { class: 'exrow', href: `#/esercizio/${ex.id}` },
          h('div', {}, h('strong', {}, ex.name), h('div', { class: 'muted small' }, `${shortDate(s.date)} · ${summarizeSets(s.sets, ex.mode)}`)), icon('next'))))) : null,
      favourites.length ? h('div', { class: 'card' }, h('h2', {}, 'Esercizi più fatti'),
        h('div', { class: 'exlist' }, favourites.map(([id, n]) => h('a', { class: 'exrow', href: `#/esercizio/${id}` }, h('strong', {}, exById(id).name), h('span', { class: 'muted small' }, n === 1 ? '1 volta' : `${n} volte`))))) : null,
      musclesRecap(muscleLoad(all, p.from, p.to)),
    ]);
}
