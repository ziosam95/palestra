'use strict';

/* ============================================================
   Strumenti per l'allenamento: timer di recupero.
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
