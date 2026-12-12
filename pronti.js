'use strict';

/* ============================================================
   Programmi già pronti: guida alla scelta e schede da aggiungere.
   Esercizi: [id, serie, minimo, massimo] — ripetizioni, o secondi se l'esercizio è a tempo.
   Si parte dal minimo; il suggerimento di progressione porta al massimo, poi aumenta il peso.
   Caricato prima di app.js: usa i suoi helper solo quando le funzioni vengono chiamate.
   ============================================================ */

const READY = [
  { id: 'primi-passi', name: 'Primi passi', sport: 'palestra', place: 'palestra', level: 'nuovo', goals: ['iniziare', 'massa'], per: '2–3 giorni', rest: 90, weeks: '8–12 settimane',
    text: 'Tutto il corpo a ogni allenamento, soprattutto con macchine: movimenti guidati e facili da imparare. Il punto di partenza giusto se è la tua prima volta in palestra o riprendi dopo tanto.',
    week: 'Per esempio lunedì A, mercoledì B, venerdì A. La settimana dopo riparti da B.',
    days: [['A', [['leg-press', 3, 10, 15], ['chest-press', 3, 10, 15], ['lat-machine', 3, 10, 15], ['shoulder-press-con-manubri', 2, 10, 15], ['leg-curl', 2, 10, 15], ['plank', 3, 20, 45]]],
      ['B', [['leg-press', 2, 10, 15], ['pulley-basso', 3, 10, 15], ['panca-inclinata-con-manubri', 3, 8, 12], ['leg-curl', 3, 10, 15], ['alzate-laterali', 2, 12, 15], ['crunch', 2, 10, 15]]]] },
  { id: 'movimento', name: 'Forza e movimento', sport: 'palestra', place: 'palestra', level: 'nuovo', goals: ['dimagrire', 'iniziare'], per: '2–3 giorni + camminate', rest: 60, weeks: '8–12 settimane',
    text: 'Tutto il corpo con recuperi brevi, più camminate negli altri giorni. Aiuta a muoverti di più e a mantenere i muscoli mentre dimagrisci. Per perdere peso conta soprattutto l\'alimentazione: l\'allenamento da solo di solito non basta.',
    week: 'Alterna A e B, con un giorno in mezzo. Negli altri giorni cammina 30 minuti a passo svelto: l\'obiettivo è arrivare a circa 150 minuti a settimana.',
    days: [['A', [['leg-press', 3, 12, 15], ['chest-press', 3, 12, 15], ['pulley-basso', 3, 12, 15], ['hip-thrust', 2, 10, 15], ['crunch', 3, 10, 15]]],
      ['B', [['affondi', 2, 8, 12], ['lat-machine', 3, 12, 15], ['shoulder-press-con-manubri', 3, 10, 15], ['leg-curl', 3, 12, 15], ['plank', 3, 20, 45]]]] },
  { id: 'forza', name: 'Forza di base', sport: 'palestra', place: 'palestra', level: 'esperto', goals: ['forza'], per: '3 giorni', rest: 180, weeks: '8–12 settimane',
    text: 'Pochi esercizi grandi con il bilanciere, poche ripetizioni e recuperi lunghi. Serve saper già eseguire bene squat, panca e stacco: se hai dubbi, fatti guardare da un istruttore.',
    week: 'Per esempio lunedì A, mercoledì B, venerdì A. La settimana dopo riparti da B.',
    days: [['A', [['squat-con-bilanciere', 3, 5, 8], ['panca-piana-con-bilanciere', 3, 5, 8], ['rematore-con-bilanciere', 3, 6, 8], ['plank', 3, 30, 60]]],
      ['B', [['stacco-da-terra', 2, 5, 6], ['lento-avanti', 3, 5, 8], ['lat-machine', 3, 8, 10], ['affondi', 2, 8, 10], ['leg-raise', 3, 8, 15]]]] },
  { id: 'massa-4', name: 'Massa in 4 giorni', sport: 'palestra', place: 'palestra', level: 'esperto', goals: ['massa'], per: '4 giorni', rest: 120, weeks: '8–12 settimane',
    text: 'Due giorni per la parte alta e due per le gambe: ogni muscolo lavora due volte a settimana. Adatto dopo qualche mese di allenamento regolare.',
    week: 'Lunedì Alta 1, martedì Gambe 1, giovedì Alta 2, venerdì Gambe 2.',
    days: [['Alta 1', [['panca-piana-con-bilanciere', 3, 6, 10], ['rematore-con-bilanciere', 3, 6, 10], ['shoulder-press-con-manubri', 3, 8, 12], ['lat-machine', 3, 8, 12], ['curl-con-manubri', 2, 10, 15], ['pushdown-ai-cavi', 2, 10, 15]]],
      ['Gambe 1', [['squat-con-bilanciere', 3, 6, 10], ['stacco-rumeno', 3, 8, 12], ['leg-extension', 2, 10, 15], ['leg-curl', 2, 10, 15], ['calf-raise', 3, 10, 15], ['crunch', 3, 10, 15]]],
      ['Alta 2', [['panca-inclinata-con-manubri', 3, 8, 12], ['pulley-basso', 3, 8, 12], ['rematore-con-manubrio', 2, 8, 12], ['alzate-laterali', 3, 12, 15], ['face-pull', 2, 12, 15], ['hammer-curl', 2, 10, 15], ['french-press', 2, 10, 15]]],
      ['Gambe 2', [['leg-press', 3, 8, 12], ['hip-thrust', 3, 8, 12], ['affondi', 2, 8, 12], ['leg-curl', 3, 10, 15], ['calf-raise', 3, 10, 15], ['plank', 3, 30, 60]]]] },
  { id: 'ppl', name: 'Spinta, tirata, gambe', sport: 'palestra', place: 'palestra', level: 'esperto', goals: ['massa'], per: '3 giorni', rest: 120, weeks: '8–12 settimane',
    text: 'Il classico "push, pull, legs": un giorno petto, spalle e tricipiti, uno schiena e bicipiti, uno gambe. Facile da ricordare; ogni muscolo lavora forte, ma una volta sola a settimana.',
    week: 'Per esempio lunedì Spinta, mercoledì Tirata, venerdì Gambe.',
    days: [['Spinta', [['panca-piana-con-bilanciere', 4, 6, 10], ['panca-inclinata-con-manubri', 3, 8, 12], ['shoulder-press-con-manubri', 3, 8, 12], ['alzate-laterali', 3, 12, 15], ['pushdown-ai-cavi', 3, 10, 15]]],
      ['Tirata', [['lat-machine', 4, 8, 12], ['rematore-con-bilanciere', 3, 6, 10], ['pulley-basso', 3, 8, 12], ['face-pull', 3, 12, 15], ['curl-con-bilanciere', 3, 8, 12]]],
      ['Gambe', [['squat-con-bilanciere', 4, 6, 10], ['stacco-rumeno', 3, 8, 12], ['leg-press', 3, 10, 15], ['leg-curl', 3, 10, 15], ['calf-raise', 4, 10, 15], ['leg-raise', 3, 8, 15]]]] },
  { id: 'casa', name: 'A casa senza attrezzi', sport: 'calisthenics', place: 'casa', level: 'nuovo', goals: ['iniziare', 'dimagrire'], per: '3 giorni', rest: 60, weeks: '6–8 settimane',
    text: 'Solo il tuo corpo e un po\' di spazio. Se i piegamenti sono troppo difficili, falli con le ginocchia a terra o le mani su un tavolo stabile. Senza una sbarra la schiena lavora poco: appena puoi, aggiungi qualche esercizio di trazione.',
    week: 'Per esempio lunedì A, mercoledì B, venerdì A. La settimana dopo riparti da B.',
    days: [['A', [['squat-a-corpo-libero', 3, 10, 20], ['piegamenti', 3, 6, 15], ['affondi', 2, 8, 15], ['plank', 3, 20, 45], ['mountain-climber', 2, 16, 30]]],
      ['B', [['squat-a-corpo-libero', 3, 12, 20], ['pike-push-up', 2, 5, 12], ['crunch', 3, 10, 20], ['plank-laterale', 2, 15, 40], ['burpees', 2, 5, 10], ['hollow-body-hold', 2, 15, 30]]]] },
  { id: 'cali-base', name: 'Calisthenics: le basi', sport: 'calisthenics', place: 'sbarra', level: 'nuovo', goals: ['iniziare', 'massa', 'forza', 'dimagrire'], per: '3 giorni', rest: 120, weeks: '8–12 settimane',
    text: 'Per costruire la forza che serve alle prime trazioni e ai primi dip. Se una trazione completa non riesce ancora, aiutati con un elastico o scendi lentamente dalla sbarra.',
    week: 'Per esempio lunedì A, mercoledì B, venerdì A. La settimana dopo riparti da B.',
    days: [['A', [['australian-pull-up', 3, 6, 12], ['piegamenti', 3, 8, 15], ['squat-a-corpo-libero', 3, 12, 20], ['plank', 3, 30, 60]]],
      ['B', [['trazioni-presa-inversa', 3, 3, 8], ['dip-alla-panca', 3, 6, 12], ['affondi', 3, 8, 15], ['leg-raise', 3, 6, 12]]]] },
  { id: 'cali-forza', name: 'Calisthenics: forza', sport: 'calisthenics', place: 'sbarra', level: 'esperto', goals: ['forza', 'massa'], per: '3 giorni', rest: 150, weeks: '8–12 settimane',
    text: 'Per chi fa già almeno 5 trazioni e 5 dip puliti. Più forza su sbarra e parallele, con i primi esercizi di tenuta.',
    week: 'Per esempio lunedì A, mercoledì B, venerdì A. La settimana dopo riparti da B.',
    days: [['A', [['trazioni', 4, 5, 10], ['dip-alle-parallele', 4, 5, 12], ['pistol-squat', 3, 3, 8], ['l-sit', 3, 10, 30]]],
      ['B', [['verticale', 3, 15, 45], ['trazioni-presa-inversa', 4, 5, 10], ['pike-push-up', 4, 6, 12], ['affondi', 3, 10, 15], ['hollow-body-hold', 3, 20, 45]]]] },
];
const READY_ASK = {
  level: ['Da quanto ti alleni?', { nuovo: 'Inizio ora', esperto: 'Da almeno qualche mese' }],
  place: ['Dove?', { palestra: 'In palestra', casa: 'A casa, senza attrezzi', sbarra: 'Con sbarra e parallele' }],
  goal: ['Cosa vuoi soprattutto?', { iniziare: 'Prendere l\'abitudine', massa: 'Più muscoli', forza: 'Più forza', dimagrire: 'Dimagrire' }],
};
let readyAnswers = {};

// Il posto è un vincolo; poi contano esperienza (per sicurezza, più dell'obiettivo) e obiettivo.
function readyFor({ level, place, goal }) {
  return READY.filter((p) => p.place === place)
    .map((p) => ({ p, v: (level === 'nuovo' ? (p.level === level ? 3 : -3) : p.level === level ? 1.5 : 0) + (p.goals.includes(goal) ? 2 - p.goals.indexOf(goal) * 0.5 : 0) }))
    .sort((a, b) => b.v - a.v)[0].p;
}
const readyMeta = (p) => `${p.per} · ${p.level === 'nuovo' ? 'per iniziare' : 'con un po\' di esperienza'}`;

/* ---------- Schede di un programma ---------- */

const programPlans = (plans, id) => plans.filter((p) => p.program === id).sort((a, b) => a.day - b.day);
// La prossima da fare: quella dopo l'ultima usata (si ricomincia dalla prima)
function nextPlan(plans, all) {
  const last = all.filter((a) => a.date <= todayISO() && plans.some((p) => p.id === a.plan)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created)).pop();
  return plans[last ? (plans.findIndex((p) => p.id === last.plan) + 1) % plans.length : 0];
}
// Id delle prossime schede di tutti i programmi aggiunti
const nextPlanIds = (plans, all) => new Set([...new Set(plans.map((p) => p.program).filter(Boolean))].map((id) => nextPlan(programPlans(plans, id), all).id));

async function addProgram(p) {
  const t = Date.now();
  await tx('plans', 'readwrite', (store) => p.days.forEach(([day, list], i) => store.objectStore('plans').put({
    id: `sc-${t}-${i}`, name: `${p.name} · ${day}`, sport: p.sport, program: p.id, day: i, rest: p.rest, created: t,
    entries: list.map(([ex, n, lo, hi]) => ({ ex, range: [lo, hi], sets: Array.from({ length: n }, () => ({ reps: null, kg: null, secs: null, [exById(ex).mode === 'time' ? 'secs' : 'reps']: lo })) })),
  })));
}

/* ---------- Schermate ---------- */

async function renderReady() {
  const have = new Set((await getPlans()).map((p) => p.program).filter(Boolean));
  const ask = h('div', { class: 'card ready-ask' }), list = h('div', { class: 'stack' });
  const draw = () => {
    const done = Object.keys(READY_ASK).every((k) => readyAnswers[k]);
    const best = done ? readyFor(readyAnswers) : null;
    ask.replaceChildren(...[h('h2', {}, 'Non sai quale scegliere? Rispondi qui'), ...Object.entries(READY_ASK).flatMap(([key, [q, opts]]) => [
      h('p', { class: 'sheet-sub' }, q),
      h('div', { class: 'chips small-chips', style: 'margin:0', role: 'group', 'aria-label': q }, Object.entries(opts).map(([v, label]) => h('button', { class: 'chip' + (readyAnswers[key] === v ? ' on' : ''), 'aria-pressed': String(readyAnswers[key] === v),
        onclick: () => { readyAnswers = { ...readyAnswers, [key]: v }; draw(); } }, label)))]),
    best ? h('a', { class: 'advice ready-best', href: `#/pronti/${best.id}` }, h('div', {}, h('span', { class: 'small' }, 'Ti consiglio'), h('strong', {}, best.name), h('span', { class: 'small muted' }, readyMeta(best))), icon('next')) : null].filter(Boolean));
    list.replaceChildren(...READY.map((p) => h('a', { class: 'card act', href: `#/pronti/${p.id}`, style: `--sport:${sportColor(sportById(p.sport))}` },
      h('div', { class: 'act-head' }, h('strong', {}, p.name), p === best ? h('span', { class: 'tag pr' }, 'consigliato') : null, have.has(p.id) ? h('span', { class: 'tag' }, 'aggiunto') : null, icon('next')),
      h('div', { class: 'muted small' }, readyMeta(p)))));
  };
  draw();
  return h('section', { class: 'screen' },
    topbar('#/programmi', 'Programmi pronti'),
    ask, h('h2', { class: 'sec' }, 'Tutti i programmi'), list,
    h('p', { class: 'disclaimer' }, 'Sono indicazioni generali, non un programma personale. Con problemi di salute, dolori, in gravidanza o dopo un infortunio, chiedi prima a un medico.'));
}

async function renderReadyProgram(id) {
  const p = READY.find((x) => x.id === id);
  if (!p) { go('#/pronti', true); return null; }
  const [plans, all] = await Promise.all([getPlans(), getAll('activities')]);
  const mine = programPlans(plans, id), next = mine.length ? nextPlan(mine, all) : null;
  const dayCards = p.days.map(([day, list]) => h('div', { class: 'card' }, h('h2', {}, p.days.length > 1 ? `Giorno ${day}` : 'Allenamento'),
    h('div', { class: 'exlist' }, list.map(([ex, n, lo, hi]) => {
      const x = exById(ex);
      return h('button', { class: 'exrow rowbtn', onclick: () => openInfoSheet(x) }, h('strong', {}, x.name, icon('info')), h('span', { class: 'muted small' }, `${n} × ${lo}–${hi}${x.mode === 'time' ? ' s' : ''}`));
    }))));
  return h('section', { class: 'screen' },
    topbar('#/pronti', p.name),
    h('p', { class: 'muted subhead' }, readyMeta(p)),
    h('p', {}, p.text),
    next ? h('div', { class: 'block' },
      h('button', { class: 'btn primary wide', onclick: () => startPlan(next, todayISO()) }, icon('start'), `Inizia: ${p.days[next.day]?.[0] ? `Giorno ${p.days[next.day][0]}` : next.name}`),
      h('p', { class: 'small muted' }, 'È la prossima del programma. Trovi tutte le giornate in "Le mie schede", dove puoi anche modificarle.'))
      : h('button', { class: 'btn primary wide', style: 'margin-bottom:24px', onclick: async (e) => { e.currentTarget.disabled = true; await addProgram(p); toast('Programma aggiunto alle tue schede'); route(); } }, icon('plus'), 'Usa questo programma'),
    h('div', { class: 'card' }, h('h2', {}, 'La settimana'), h('p', { class: 'plain' }, p.week), h('p', { class: 'small muted' }, `Recupero tra le serie: circa ${fmtClock(p.rest)}. Seguilo per ${p.weeks}, poi valuta se cambiare.`)),
    dayCards,
    h('div', { class: 'card' }, h('h2', {}, 'Come seguirlo'), h('ul', { class: 'steps' }, [
      'Prima di iniziare, 5–10 minuti di riscaldamento e una serie leggera del primo esercizio.',
      'Scegli un peso con cui, a fine serie, ne faresti ancora 2 o 3 bene. Le prime volte resta leggero.',
      'Parti dal numero più basso e aggiungi ripetizioni un po\' alla volta. Quando arrivi al più alto in tutte le serie, l\'app ti propone un po\' più di peso.',
      'Lascia almeno un giorno di riposo prima di allenare di nuovo gli stessi muscoli.',
      'Un po\' di indolenzimento è normale. Se senti un dolore acuto, fermati.',
    ].map((t) => h('li', {}, t)))),
    next ? h('button', { class: 'btn danger wide', onclick: async () => {
      if (!confirm(`Togliere "${p.name}" dalle tue schede, comprese le modifiche che hai fatto? Gli allenamenti già fatti restano.`)) return;
      for (const x of mine) await delRec('plans', x.id);
      toast('Programma tolto'); route();
    } }, icon('trash'), 'Togli dalle mie schede') : null,
    h('p', { class: 'disclaimer' }, 'Indicazioni generali, non un programma personale. Con problemi di salute, dolori, in gravidanza o dopo un infortunio, chiedi prima a un medico.'));
}
