'use strict';

/* ============================================================
   Strumenti per l'allenamento: timer di recupero,
   calcolatore dei dischi, suggerimento di progressione,
   tipi di serie e superserie.
   Caricato prima di app.js: usa i suoi helper (h, icon, toast…)
   solo quando le funzioni vengono chiamate.
   ============================================================ */

const readPref = (key, def) => { try { return { ...def, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...def }; } };
const writePref = (key, val) => localStorage.setItem(key, JSON.stringify(val));

/* ---------- Timer di recupero ---------- */

const REST_KEY = 'palestra-recupero';          // preferenze: ultima durata e suono
const REST_RUN_KEY = 'palestra-recupero-ora';  // timer in corso
const REST_QUICK = [60, 90, 120, 180];
const REST_MAX = 60 * 60;
const restPref = () => readPref(REST_KEY, { last: 90, sound: true });
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// null = fermo; { end, total } = in corso; { left, total } = in pausa; { end, total, done } = finito.
// Conta l'orario di fine, non i secondi passati: resta giusto anche se il telefono rallenta l'app.
let rest = null;
let restTimer = null, restAudio = null, restLock = null, restLockWait = false, restBar = null;

const restRunning = () => !!rest && rest.left == null && !rest.done;
const restLeft = () => Math.max(0, rest.left ?? rest.end - Date.now());

function setRest(next) {
  rest = next;
  if (rest) writePref(REST_RUN_KEY, rest); else localStorage.removeItem(REST_RUN_KEY);
  clearInterval(restTimer);
  restTimer = rest && rest.left == null ? setInterval(restTick, 250) : null;
  restWake();
  drawRestBar();
}

function startRest(secs) {
  const s = Math.min(REST_MAX, Math.max(1, Math.round(secs)));
  writePref(REST_KEY, { ...restPref(), last: s });
  restUnlockAudio();
  setRest({ end: Date.now() + s * 1000, total: s * 1000 });
}
function shiftRest(secs) {
  const left = Math.min(REST_MAX * 1000, Math.max(1000, restLeft() + secs * 1000));
  const total = Math.max(rest.total, left);
  setRest(rest.left != null ? { left, total } : { end: Date.now() + left, total });
}
const pauseRest = () => setRest({ left: restLeft(), total: rest.total });
const resumeRest = () => { restUnlockAudio(); setRest({ end: Date.now() + rest.left, total: rest.total }); };

function restTick() {
  if (restRunning() && Date.now() >= rest.end) {
    const late = Date.now() - rest.end;
    setRest({ ...rest, done: true });
    if (late < 15000) {           // se torni nell'app molto dopo, basta la scritta
      navigator.vibrate?.([300, 150, 300, 150, 500]);
      if (restPref().sound) restBeep();
    }
    if (!restBar?.isConnected) toast('Recupero finito');
    return;
  }
  updateRestBar();
}

// Il browser permette i suoni solo dopo un tocco: si prepara quando avvii il timer.
function restUnlockAudio() {
  try { restAudio ??= new AudioContext(); if (restAudio.state === 'suspended') restAudio.resume().catch(() => {}); } catch { /* senza audio */ }
}
function restBeep() {
  restUnlockAudio();
  if (!restAudio) return;
  const t0 = restAudio.currentTime + 0.02;
  [880, 880, 1175].forEach((freq, i) => {
    const osc = restAudio.createOscillator(), gain = restAudio.createGain();
    const t = t0 + i * 0.22, len = i === 2 ? 0.35 : 0.14;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(gain).connect(restAudio.destination);
    osc.start(t); osc.stop(t + len + 0.02);
  });
}

// Tiene acceso lo schermo mentre il recupero è in corso (dove il telefono lo permette).
async function restWake() {
  const wanted = () => restRunning() && document.visibilityState === 'visible';
  if (!wanted()) { const l = restLock; restLock = null; l?.release().catch(() => {}); return; }
  if (restLock || restLockWait || !navigator.wakeLock) return;
  restLockWait = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!wanted()) lock.release().catch(() => {});
    else { restLock = lock; lock.addEventListener('release', () => { if (restLock === lock) restLock = null; }); }
  } catch { /* non permesso, per esempio con la batteria scarica */ }
  restLockWait = false;
}

function restBarView() {
  restBar = h('div', { class: 'restbar', role: 'group', 'aria-label': 'Timer di recupero', 'aria-live': 'off' });
  drawRestBar();
  return restBar;
}
function drawRestBar() {
  if (!restBar) return;
  const pref = restPref();
  if (!rest) {
    const times = REST_QUICK.includes(pref.last) ? REST_QUICK : [...REST_QUICK, pref.last].sort((a, b) => a - b);
    restBar.className = 'restbar';
    restBar.replaceChildren(h('div', { class: 'rest-row' }, icon('clock'),
      h('div', { class: 'rest-times' }, times.map((s) => h('button', { class: 'chip' + (s === pref.last ? ' on' : ''), 'aria-label': `Avvia recupero di ${fmtClock(s)}`, onclick: () => startRest(s) }, fmtClock(s)))),
      h('button', { class: 'iconbtn sm', 'aria-label': 'Altra durata e suono', onclick: openRestSheet }, icon('gear'))));
    return;
  }
  const btn = (label, name, onclick) => h('button', { class: 'iconbtn rest-btn', 'aria-label': label, onclick }, icon(name));
  const paused = rest.left != null;
  restBar.className = 'restbar' + (rest.done ? ' done' : ' run');
  restBar.replaceChildren(h('div', { class: 'rest-progress' }, h('span')),
    h('div', { class: 'rest-row' },
      h('div', { class: 'rest-info' }, h('strong', { class: 'rest-clock' }), h('span', { class: 'rest-label' }, rest.done ? 'Recupero finito' : paused ? 'In pausa' : 'Recupero')),
      rest.done
        ? [h('button', { class: 'btn primary', onclick: () => startRest(restPref().last) }, `Ancora ${fmtClock(pref.last)}`), btn('Chiudi', 'close', () => setRest(null))]
        : [h('button', { class: 'rest-shift', 'aria-label': '15 secondi in meno', onclick: () => shiftRest(-15) }, '−15'),
          h('button', { class: 'rest-shift', 'aria-label': '15 secondi in più', onclick: () => shiftRest(15) }, '+15'),
          paused ? btn('Riprendi', 'start', resumeRest) : btn('Pausa', 'pause', pauseRest),
          btn('Ferma il recupero', 'stop', () => setRest(null))]));
  updateRestBar();
}
function updateRestBar() {
  if (!rest || !restBar?.isConnected && !restBar?.firstChild) return;
  const clock = restBar.querySelector('.rest-clock');
  if (!clock) return;
  const text = rest.done ? '+' + fmtClock(Math.floor((Date.now() - rest.end) / 1000)) : fmtClock(Math.ceil(restLeft() / 1000));
  if (clock.textContent !== text) clock.textContent = text;
  restBar.querySelector('.rest-progress span').style.width = `${rest.done ? 100 : (restLeft() / rest.total) * 100}%`;
}

function openRestSheet() {
  openSheet((sheet, close) => {
    const last = restPref().last;
    const field = (value, label, unit) => {
      const input = h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, value, 'aria-label': label, onfocus: (e) => e.target.select() });
      return [input, h('label', { class: 'field' }, input, h('span', {}, unit))];
    };
    const [min, minField] = field(Math.floor(last / 60), 'Minuti', 'min');
    const [sec, secField] = field(last % 60, 'Secondi', 's');
    const sound = h('div', { class: 'seg' });
    const drawSound = () => sound.replaceChildren(...[[true, 'Suono acceso'], [false, 'Suono spento']].map(([v, label]) =>
      h('button', { type: 'button', class: restPref().sound === v ? 'on' : '', 'aria-pressed': String(restPref().sound === v), onclick: () => {
        writePref(REST_KEY, { ...restPref(), sound: v }); drawSound(); if (v) restBeep();
      } }, label)));
    drawSound();
    sheet.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'sheet-title' }, 'Recupero'),
      h('p', { class: 'sheet-sub' }, 'Durata a scelta'),
      h('form', { onsubmit: (e) => {
        e.preventDefault();
        const s = Math.round((num(min.value) || 0) * 60 + (num(sec.value) || 0));
        if (s < 1) { toast('Scrivi una durata'); return; }
        close(); startRest(s);
      } }, h('div', { class: 'row' }, minField, secField), h('button', { class: 'btn primary wide', type: 'submit' }, 'Avvia')),
      h('p', { class: 'sheet-sub' }, 'A fine recupero'),
      sound,
      h('p', { class: 'small muted' }, 'Il telefono vibra e, se vuoi, suona. Durante il recupero l\'app prova a tenere acceso lo schermo: se lo spegni o passi a un\'altra app, l\'avviso può arrivare in ritardo o non arrivare. Il tempo resta comunque giusto quando torni.'));
  });
}

document.addEventListener('visibilitychange', () => { if (rest) { if (document.visibilityState === 'visible' && rest.left == null) restTick(); restWake(); } });

// Riprende il timer se l'app è stata ricaricata durante il recupero.
try {
  const saved = JSON.parse(localStorage.getItem(REST_RUN_KEY));
  if (saved && (saved.left != null || Date.now() - saved.end < 10 * 60 * 1000)) setRest(saved);
  else localStorage.removeItem(REST_RUN_KEY);
} catch { localStorage.removeItem(REST_RUN_KEY); }

/* ---------- Calcolatore dei dischi ---------- */

const BAR_KEY = 'palestra-bilanciere';
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
const BARS = [20, 15, 10];
const barPref = () => {
  const p = readPref(BAR_KEY, { bar: 20, plates: PLATES });
  return { bar: p.bar >= 0 ? +p.bar : 20, plates: PLATES.filter((x) => Array.isArray(p.plates) && p.plates.includes(x)) };
};
const nfKg = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const fmtKg2 = (n) => `${nfKg.format(n)} kg`;

// Dischi per lato per arrivare a `kg`, o al peso componibile più vicino (a parità, il più leggero).
// Lavora in passi da 1,25 kg: con dischi diversi la scelta "sempre il più grande" può sbagliare (30 = 15 + 15).
function platesFor(kg, { bar, plates }) {
  const side = Math.max(0, (kg - bar) / 2);
  const units = plates.map((p) => p / 1.25);
  const top = Math.ceil(side / 1.25) + (units.length ? Math.max(...units) : 0);
  const count = [0], pick = [null];
  for (let i = 1; i <= top; i++) {
    count[i] = Infinity; pick[i] = null;
    units.forEach((u, k) => { if (u <= i && count[i - u] + 1 < count[i]) { count[i] = count[i - u] + 1; pick[i] = k; } });
  }
  let best = 0;
  for (let i = 1; i <= top; i++) if (count[i] < Infinity && Math.abs(i * 1.25 - side) < Math.abs(best * 1.25 - side) - 1e-9) best = i;
  const list = [];
  for (let i = best; i > 0; i -= units[pick[i]]) list.push(plates[pick[i]]);
  const total = bar + best * 2.5;
  return { list: list.sort((a, b) => b - a), total, exact: Math.abs(total - kg) < 0.001 };
}

function platesDrawing(list, bar) {
  const SIZE = { 25: 96, 20: 88, 15: 78, 10: 66, 5: 52, 2.5: 42, 1.25: 34 };
  const step = 34, x0 = 52, w = Math.max(300, x0 + list.length * step + 40), mid = 54;
  return sv('svg', { class: 'plates', viewBox: `0 0 ${w} 108`, role: 'img', 'aria-label': `Un lato del bilanciere: ${list.length ? list.map(fmtKg2).join(', ') : 'nessun disco'}` },
    sv('rect', { class: 'p-bar', x: 0, y: mid - 4, width: x0, height: 8 }),
    sv('rect', { class: 'p-bar', x: x0 - 10, y: mid - 13, width: 8, height: 26, rx: 2 }),
    sv('rect', { class: 'p-bar', x: x0 - 2, y: mid - 7, width: w - x0 - 4, height: 14, rx: 3 }),
    list.map((p, i) => [
      sv('rect', { class: 'p-plate', x: x0 + i * step, y: mid - SIZE[p] / 2, width: step - 3, height: SIZE[p], rx: 5 }),
      sv('text', { class: 'p-text', x: x0 + i * step + (step - 3) / 2, y: mid + 4.5 }, nfKg.format(p))]).flat(),
    list.length ? null : sv('text', { class: 'p-none', x: x0 + 12, y: mid + 30 }, `solo bilanciere (${fmtKg2(bar)})`));
}

// Scelta di bilanciere e dischi: la stessa in Impostazioni e nel foglio del calcolatore.
function plateSettings(onChange = () => {}) {
  const box = h('div');
  const save = (patch) => { writePref(BAR_KEY, { ...barPref(), ...patch }); onChange(); };
  const drawChips = () => {
    const pref = barPref();
    const custom = !BARS.includes(pref.bar);
    const own = h('input', { type: 'text', inputmode: 'decimal', maxlength: 5, value: custom ? nfKg.format(pref.bar) : '', placeholder: 'Altro', 'aria-label': 'Peso del bilanciere personalizzato in kg',
      oninput: (e) => { const n = num(e.target.value); if (n == null || n > 100) return; save({ bar: n }); box.querySelectorAll('.barchip').forEach((b) => b.classList.toggle('on', +b.dataset.kg === n)); } });
    box.replaceChildren(
      h('p', { class: 'sheet-sub' }, 'Peso del bilanciere'),
      h('div', { class: 'chips small-chips barchips' },
        BARS.map((b) => h('button', { type: 'button', class: 'chip barchip' + (pref.bar === b ? ' on' : ''), 'data-kg': b, onclick: () => { save({ bar: b }); drawChips(); } }, fmtKg2(b))),
        h('label', { class: 'field' }, own, h('span', {}, 'kg'))),
      h('p', { class: 'sheet-sub' }, 'Dischi disponibili (kg)'),
      h('div', { class: 'chips small-chips' }, PLATES.map((p) => {
        const on = pref.plates.includes(p);
        return h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
          save({ plates: on ? pref.plates.filter((x) => x !== p) : PLATES.filter((x) => x === p || pref.plates.includes(x)) }); drawChips();
        } }, nfKg.format(p));
      })));
  };
  drawChips();
  return box;
}

function openPlateSheet(kg, onUse) {
  openSheet((sheet, close) => {
    const result = h('div', { class: 'plate-result', 'aria-live': 'polite' });
    const input = h('input', { type: 'text', inputmode: 'decimal', maxlength: 6, value: kg != null ? nfKg.format(kg) : '', placeholder: '—', 'aria-label': 'Peso totale in kg', oninput: () => draw() });
    const draw = () => {
      const pref = barPref(), want = num(input.value);
      if (!want) { result.replaceChildren(h('p', { class: 'muted' }, 'Scrivi il peso totale, bilanciere compreso.')); return; }
      if (want > 1000) { result.replaceChildren(h('p', { class: 'muted' }, 'Questo peso è troppo alto per il calcolo.')); return; }
      const { list, total, exact } = platesFor(want, pref);
      const groups = PLATES.map((p) => [p, list.filter((x) => x === p).length]).filter(([, n]) => n);
      const parts = [];
      if (want < pref.bar) parts.push(h('p', { class: 'plate-warn' }, `${fmtKg2(want)} è meno del bilanciere da solo (${fmtKg2(pref.bar)}). Scegli un bilanciere più leggero qui sotto, oppure usa i manubri.`));
      else {
        if (!exact) parts.push(h('p', { class: 'plate-warn' }, `Con i tuoi dischi ${fmtKg2(want)} non si può fare. Il più vicino è `, h('strong', {}, fmtKg2(total)), '.'));
        parts.push(platesDrawing(list, pref.bar),
          h('p', { class: 'plate-text' }, list.length ? ['Per lato: ', h('strong', {}, groups.map(([p, n]) => (n > 1 ? `${n} × ${nfKg.format(p)}` : nfKg.format(p))).join(' + ') + ' kg')] : 'Nessun disco: solo il bilanciere.'));
      }
      if (total !== kg && onUse && want >= pref.bar) parts.push(h('button', { class: 'btn primary wide', onclick: () => { close(); onUse(total); } }, `Usa ${fmtKg2(total)} nella serie`));
      result.replaceChildren(...parts);
    };
    sheet.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'sheet-title' }, 'Dischi da caricare'),
      h('p', { class: 'small muted' }, 'Il peso della serie comprende anche il bilanciere.'),
      h('div', { class: 'dur' }, input, h('span', { class: 'muted' }, 'kg in totale')),
      result,
      h('details', { class: 'plate-set' }, h('summary', {}, 'Bilanciere e dischi'), plateSettings(draw)));
    draw();
  });
}

/* ---------- Suggerimento di progressione ---------- */

// Regola ("doppia progressione"): prima si aggiungono ripetizioni, poi peso.
// Servono due sessioni simili; se l'ultima è andata peggio, o è lontana, si ripete senza aumentare.
const PROG = { reps: 12, repsBigJump: 15, restart: 8, bodyReps: 20, secs: 120, pauseDays: 30 };

// `range` = [minimo, massimo] della scheda, se l'esercizio viene da un programma: sostituisce i valori generali.
function suggestNext(all, ex, act, range = null) {
  if (act.date < todayISO()) return null;      // niente consigli sugli allenamenti passati
  const [prev, last] = sessionsBefore(all, ex.id, act).slice(-2);
  if (!last || prev.m.kind !== last.m.kind) return null;
  const sets = workSets(last.sets, ex.mode).map(cloneSet);
  const result = (why, next = sets) => ({ why, sets: next });

  if (addDays(last.date, PROG.pauseDays) < act.date) return result('È passato più di un mese: riparti da dove eri, senza aumentare.');
  if (trend(last.m, prev.m) < 0) return result('L\'ultima volta è andata un po\' peggio della precedente: ripeti prima di aumentare.');

  if (last.m.kind === 'time') {
    const low = Math.min(...sets.map((s) => s.secs));
    const goal = range?.[1] ?? PROG.secs;
    if (low >= goal) return result(`Tieni già ${fmtSecs(goal)} in ogni serie: più che il tempo, conviene provare una variante più difficile.`, null);
    return result('Hai tenuto il ritmo nelle ultime due volte: prova 5 secondi in più nelle serie più brevi.',
      sets.map((s) => ({ ...s, secs: Math.max(s.secs, Math.min(goal, low + 5)) })));
  }

  // Contano le serie col peso più alto; le altre (piramidi, drop set) restano come sono.
  const isTop = (s) => (s.kg || 0) === last.m.topKg && s.type !== 'drop';
  const top = sets.filter(isTop);
  if (!top.length) return null;
  const low = Math.min(...top.map((s) => s.reps));
  const oneMore = () => sets.map((s) => (isTop(s) ? { ...s, reps: Math.max(s.reps, low + 1) } : s));

  if (last.m.kind === 'reps') {
    const goal = range?.[1] ?? PROG.bodyReps;
    if (low >= goal) return result(`Fai già ${goal} ripetizioni in ogni serie: conviene provare una variante più difficile.`, null);
    return result('Hai tenuto il ritmo nelle ultime due volte: prova 1 ripetizione in più nelle serie più basse.', oneMore());
  }

  const eq = exEquip(ex);
  const plates = barPref().plates;
  const step = eq === 'manubri' ? 2 : eq === 'bilanciere' && plates.length ? Math.min(...plates) * 2 : 2.5;
  // se lo scatto di peso è grande rispetto al carico, servono più ripetizioni prima di salire
  const bigJump = eq !== 'corpo' && step / last.m.topKg > 0.1;
  const goal = (range?.[1] ?? PROG.reps) + (bigJump ? PROG.repsBigJump - PROG.reps : 0);
  const restart = range?.[0] ?? PROG.restart;
  if (low >= goal) {
    return result(`Hai fatto almeno ${goal} ripetizioni in tutte le serie più pesanti: prova ${nfKg.format(step)} kg in più, ripartendo da ${restart} ripetizioni.`,
      sets.map((s) => (isTop(s) ? { ...s, kg: s.kg + step, reps: restart } : s)));
  }
  return result(`Stesso peso, 1 ripetizione in più nelle serie più basse: il peso si aumenta quando arrivi a ${goal} in tutte.`, oneMore());
}

// Mette i valori proposti nelle serie di lavoro, senza toccare il riscaldamento e le serie in più.
function applySuggestion(sets, proposed) {
  const out = sets.map((s) => ({ ...s }));
  const work = out.filter((s) => !isWarmup(s));
  proposed.forEach((p, i) => {
    if (work[i]) Object.assign(work[i], { reps: p.reps, kg: p.kg, secs: p.secs }); else out.push({ ...p });
  });
  return out;
}

const suggestUndo = new WeakMap();   // allenamento aperto → serie prima del tocco, per poter annullare
function suggestionBlock(all, ex, act, entry, refresh) {
  const sug = suggestNext(all, ex, act, entry.range);
  if (!sug) return null;
  const sameSets = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const set = (sets) => { entry.sets = sets; refresh(); };
  let button = null;
  if (sug.sets) {
    const undo = suggestUndo.get(entry);
    if (undo && sameSets(entry.sets, undo.after)) {
      button = h('button', { class: 'btn sm', onclick: () => {
        suggestUndo.delete(entry);
        if (!sameSets(entry.sets, undo.after)) { toast('Hai già cambiato le serie: le lascio così'); refresh(); return; }
        set(undo.before);
      } }, 'Annulla');
    } else if (!sameSets(applySuggestion(entry.sets, sug.sets), entry.sets)) {
      button = h('button', { class: 'btn sm', 'aria-label': `Usa il suggerimento per ${ex.name}`, onclick: () => {
        const before = entry.sets, after = applySuggestion(before, sug.sets);
        suggestUndo.set(entry, { before, after: after.map((s) => ({ ...s })) });
        set(after);
      } }, 'Usa');
    }
  }
  return h('div', { class: 'suggest small' },
    h('div', {}, sug.sets ? ['Suggerimento: ', h('strong', {}, summarizeSets(sug.sets, ex.mode))] : h('strong', {}, 'Suggerimento'), h('div', { class: 'muted' }, sug.why)),
    button);
}

/* ---------- Tipi di serie e superserie ---------- */

// id → [nome, lettera sul bollino, spiegazione]. Le serie normali non hanno il campo "type".
const SET_TYPES = {
  normal: ['Normale', '', 'Una serie di lavoro come le altre.'],
  warmup: ['Riscaldamento', 'R', 'Non conta per record, peso sollevato, muscoli e suggerimenti.'],
  fail: ['Cedimento', 'C', 'Portata fino a non riuscire a farne un\'altra.'],
  drop: ['Drop set', 'D', 'Subito dopo la serie prima, con meno peso e senza recupero.'],
};

function setBadge(sets, si, refresh) {
  const set = sets[si];
  const [name, letter] = SET_TYPES[set.type] || SET_TYPES.normal;
  // il riscaldamento non entra nella numerazione
  const n = sets.slice(0, si + 1).filter((s) => !isWarmup(s)).length;
  return h('button', { class: 'setn' + (letter ? ` t-${set.type}` : ''), 'aria-label': `Serie ${si + 1}: ${name}. Cambia tipo`, onclick: () => openSetType(set, refresh) }, letter || n);
}
function openSetType(set, refresh) {
  openSheet((sheet, close) => {
    const cur = SET_TYPES[set.type] ? set.type : 'normal';
    sheet.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'sheet-title' }, 'Tipo di serie'),
      h('div', { class: 'settypes' }, Object.entries(SET_TYPES).map(([id, [name, letter, text]]) =>
        h('button', { class: 'pick' + (id === cur ? ' on' : ''), 'aria-pressed': String(id === cur), onclick: () => {
          if (id === 'normal') delete set.type; else set.type = id;
          close(); refresh();
        } }, h('span', { class: `setn t-${id}`, 'aria-hidden': 'true' }, letter || '1'),
        h('span', { class: 'pick-name' }, name, h('span', { class: 'muted small block-line' }, text))))));
  });
}

// Superserie: gli esercizi vicini con lo stesso numero in `ss` si fanno uno dopo l'altro.
const linkedNext = (entries, i) => entries[i]?.ss != null && entries[i].ss === entries[i + 1]?.ss;
function tidySupersets(entries) {
  entries.forEach((e, i) => { if (e.ss != null && !linkedNext(entries, i) && !linkedNext(entries, i - 1)) delete e.ss; });
}
function toggleSuperset(entries, i) {
  const free = Math.max(0, ...entries.map((e) => e.ss || 0)) + 1;
  const a = entries[i], b = entries[i + 1], old = b.ss;
  if (linkedNext(entries, i)) {          // separa: da qui in giù diventa un altro gruppo
    for (let k = i + 1; entries[k]?.ss === old; k++) entries[k].ss = free;
  } else {
    a.ss ??= free;
    if (old == null) b.ss = a.ss; else for (let k = i + 1; entries[k]?.ss === old; k++) entries[k].ss = a.ss;
  }
  tidySupersets(entries);
}
function supersetName(entries, i) {
  if (entries[i].ss == null) return null;
  const ids = [...new Set(entries.map((e) => e.ss).filter((x) => x != null))];
  return 'Superserie' + (ids.length > 1 ? ' ' + String.fromCharCode(65 + ids.indexOf(entries[i].ss)) : '');
}
