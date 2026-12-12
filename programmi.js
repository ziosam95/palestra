'use strict';

/* ============================================================
   Schede di allenamento salvate: { id, name, sport, entries, created }
   `entries` ha la stessa forma di quelle di un'attività.
   Caricato prima di app.js: usa i suoi helper solo quando le funzioni vengono chiamate.
   ============================================================ */

const getPlans = async () => (await getAll('plans')).sort((a, b) => a.name.localeCompare(b.name, 'it'));
const cloneEntry = (e) => ({ ex: e.ex, sets: e.sets.map(cloneSet), ...(e.ss != null ? { ss: e.ss } : {}), ...(e.range ? { range: [...e.range] } : {}) });
const planText = (p) => p.entries.length ? p.entries.map((e) => exById(e.ex).name).join(' · ') : 'Ancora nessun esercizio';

// Serie da fare secondo la scheda: numero, tipi e ripetizioni dalla scheda, peso dall'ultima volta (se c'è).
function planEntries(plan, all, act) {
  return plan.entries.map((e) => {
    const out = cloneEntry(e);
    const last = lastBefore(all, e.ex, act);
    if (last) {
      for (const warm of [true, false]) {
        const old = last.sets.filter((s) => isWarmup(s) === warm);
        if (old.length) out.sets.filter((s) => isWarmup(s) === warm).forEach((s, i) => {
          const o = old[i] || old[old.length - 1];
          s.kg = o.kg ?? s.kg;
          if (e.range) { s.reps = o.reps ?? s.reps; s.secs = o.secs ?? s.secs; }   // nei programmi si riparte da dove si era arrivati
        });
      }
    }
    return out;
  });
}
// Aggiunge la scheda all'attività, saltando gli esercizi già presenti. Restituisce quanti ne ha aggiunti.
function addPlan(act, plan, all) {
  const have = new Set(act.entries.map((e) => e.ex));
  const base = Math.max(0, ...act.entries.map((e) => e.ss || 0));
  const add = planEntries(plan, all, act).filter((e) => !have.has(e.ex));
  add.forEach((e) => { if (e.ss != null) e.ss += base; });
  act.entries.push(...add);
  if (add.length) {
    act.plan ??= plan.id;                                           // serve a sapere qual è la prossima del programma
    if (plan.rest) writePref(REST_KEY, { ...restPref(), last: plan.rest });   // timer già sulla durata consigliata
  }
  tidySupersets(act.entries);
  return add.length;
}

async function startPlan(plan, date) {
  const act = { date, sport: plan.sport, duration: null, effort: null, note: '', entries: [], created: Date.now() };
  addPlan(act, plan, await getAll('activities'));
  go(`#/attivita/${await addRec('activities', act)}`);
}

const planChip = (p, onclick, next = false) => h('button', { class: 'chip', onclick }, h('span', { class: 'dot', style: `background:${sportColor(sportById(p.sport))}` }), p.name, next ? h('span', { class: 'tag' }, 'prossima') : null);

async function openSavePlan(act) {
  const plans = await getPlans();
  openSheet((sheet, close) => {
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Es. Giorno A, Gambe, Spinta…', 'aria-label': 'Nome della scheda' });
    const save = async (plan, msg) => { await putRec('plans', plan); close(); toast(msg); };
    const entries = () => act.entries.map(cloneEntry);
    sheet.append(...[
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'sheet-title' }, 'Salva come scheda'),
      h('p', { class: 'small muted' }, 'Salva esercizi, serie, ripetizioni e superserie di questo allenamento. La prossima volta parti da qui con un tocco.'),
      h('form', { class: 'newform', onsubmit: async (e) => {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) return name.focus();
        const same = plans.find((p) => p.name.toLowerCase() === n.toLowerCase());
        if (same && !confirm(`Esiste già la scheda "${same.name}". Vuoi sostituirla con questo allenamento?`)) return;
        await save(same ? { ...same, entries: entries() } : { id: 'sc-' + Date.now(), name: n, sport: act.sport, entries: entries(), created: Date.now() }, same ? 'Scheda aggiornata' : 'Scheda salvata');
      } }, name, h('button', { class: 'btn primary wide', type: 'submit' }, 'Salva')),
      plans.length ? h('p', { class: 'sheet-sub' }, 'Oppure aggiorna una scheda che hai già') : null,
      plans.length ? h('div', { class: 'chips' }, plans.map((p) => planChip(p, () => {
        if (confirm(`Sostituire gli esercizi della scheda "${p.name}" con quelli di questo allenamento?`)) save({ ...p, entries: entries() }, 'Scheda aggiornata');
      }))) : null].filter(Boolean));
  });
}

/* ---------- Schermate ---------- */

async function renderPlans() {
  const plans = await getPlans();
  const next = nextPlanIds(plans, await getAll('activities'));
  const create = async () => {
    const strength = SPORTS.filter((s) => s.kind === 'strength');
    const p = { id: 'sc-' + Date.now(), name: 'Nuova scheda', sport: strength[0]?.id || 'palestra', entries: [], created: Date.now() };
    await putRec('plans', p); go(`#/programma/${p.id}`);
  };
  return h('section', { class: 'screen' },
    topbar('#/impostazioni', 'Le mie schede'),
    h('p', { class: 'muted subhead' }, 'Allenamenti pronti da ripetere'),
    plans.length ? h('div', { class: 'stack' }, plans.map((p) => h('a', { class: 'card act', href: `#/programma/${p.id}`, style: `--sport:${sportColor(sportById(p.sport))}` },
      h('div', { class: 'act-head' }, h('strong', {}, p.name), next.has(p.id) ? h('span', { class: 'tag pr' }, 'prossima') : null, icon('next')),
      h('div', { class: 'muted small' }, planText(p)))))
      : h('p', { class: 'empty-box' }, 'Non hai ancora schede. Creane una qui, oppure apri un allenamento e tocca "Salva come scheda".'),
    h('button', { class: 'btn primary wide', onclick: create }, icon('plus'), 'Nuova scheda'),
    h('a', { class: 'btn wide ghost', href: '#/pronti' }, icon('search'), 'Programmi già pronti'));
}

async function renderPlan(id) {
  const plan = await getOne('plans', id);
  if (!plan) { go('#/programmi', true); return null; }
  let timer = null, dirty = false;
  const flush = async () => { clearTimeout(timer); if (dirty) { dirty = false; await putRec('plans', plan); } };
  const changed = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 400); };
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  leaveHooks.push(async () => { document.removeEventListener('visibilitychange', onHide); await flush(); });

  const name = h('input', { type: 'text', maxlength: 40, value: plan.name, 'aria-label': 'Nome della scheda', oninput: () => { plan.name = name.value.trim() || 'Scheda senza nome'; changed(); } });
  const sports = h('div', { class: 'chips small-chips' });
  const drawSports = () => sports.replaceChildren(...SPORTS.filter((s) => s.kind === 'strength').map((s) =>
    h('button', { class: 'chip' + (s.id === plan.sport ? ' on' : ''), 'aria-pressed': String(s.id === plan.sport), onclick: () => { plan.sport = s.id; drawSports(); changed(); } }, s.name)));
  drawSports();

  const list = h('div', { class: 'stack' });
  const draw = () => {
    list.replaceChildren(...plan.entries.map((e, i) => {
      const ex = exById(e.ex), key = ex.mode === 'time' ? 'secs' : 'reps';
      const work = () => e.sets.filter((s) => !isWarmup(s));
      const warm = e.sets.length - work().length;
      const same = work().every((s) => s[key] === work()[0][key]);
      const setCount = (n) => {
        n = Math.min(20, Math.max(1, Math.round(n)));
        while (work().length > n) e.sets.splice(e.sets.lastIndexOf(work().pop()), 1);
        while (work().length < n) { const l = work().pop(); e.sets.push(l ? cloneSet({ ...l, type: null }) : { reps: null, kg: null, secs: null }); }
        changed(); draw();
      };
      const move = (d) => { [plan.entries[i], plan.entries[i + d]] = [plan.entries[i + d], plan.entries[i]]; tidySupersets(plan.entries); changed(); draw(); };
      const ss = supersetName(plan.entries, i);
      return h('div', { class: 'card exercise' + (ss ? ' superset' : '') + (linkedNext(plan.entries, i) ? ' linked' : '') },
        ss ? h('div', { class: 'ss-tag' }, icon('link'), ss) : null,
        h('div', { class: 'ex-head' },
          h('button', { class: 'ex-title', onclick: () => openInfoSheet(ex) }, h('strong', {}, ex.name, icon('info')), h('div', { class: 'muted small' }, ex.group + (warm ? ` · + ${warm} di riscaldamento` : ''))),
          h('button', { class: 'iconbtn sm', disabled: i === 0, 'aria-label': `Sposta su ${ex.name}`, onclick: () => move(-1) }, icon('up')),
          h('button', { class: 'iconbtn sm', 'aria-label': `Togli ${ex.name}`, onclick: () => { plan.entries.splice(i, 1); tidySupersets(plan.entries); changed(); draw(); } }, icon('trash'))),
        h('div', { class: 'planrow' },
          h('div', { class: 'stepper' },
            h('button', { class: 'iconbtn sm', 'aria-label': 'Una serie in meno', onclick: () => setCount(work().length - 1) }, '−'),
            h('span', {}, h('strong', {}, work().length), ' serie'),
            h('button', { class: 'iconbtn sm', 'aria-label': 'Una serie in più', onclick: () => setCount(work().length + 1) }, '+')),
          h('label', { class: 'field' }, h('input', { type: 'text', inputmode: 'numeric', value: same ? work()[0]?.[key] ?? '' : '', placeholder: same ? '—' : 'miste', 'aria-label': `${ex.name}: ${key === 'secs' ? 'secondi' : 'ripetizioni'} per serie`,
            oninput: (ev) => { const n = num(ev.target.value); if (n == null && !same) return; work().forEach((s) => { s[key] = n; }); if (e.range && (n < e.range[0] || n > e.range[1])) delete e.range; changed(); } }), h('span', {}, key === 'secs' ? 's' : 'rip.'))));
    }));
    if (!plan.entries.length) list.append(h('p', { class: 'empty-box' }, 'Aggiungi il primo esercizio qui sotto.'));
    drawSelect();
  };
  const select = h('select', { class: 'planselect', 'aria-label': 'Aggiungi un esercizio', onchange: () => {
    if (!select.value) return;
    plan.entries.push({ ex: select.value, sets: Array.from({ length: 3 }, () => ({ reps: null, kg: null, secs: null })) });
    changed(); draw();
  } });
  const drawSelect = () => {
    const have = new Set(plan.entries.map((e) => e.ex));
    select.replaceChildren(h('option', { value: '' }, '+ Aggiungi un esercizio…'), ...GROUPS.map((g) => {
      const items = EXERCISES.filter((x) => x.group === g && !have.has(x.id));
      return items.length ? h('optgroup', { label: g }, items.map((x) => h('option', { value: x.id }, x.name))) : null;
    }).filter(Boolean));
    select.value = '';
  };
  draw();

  return h('section', { class: 'screen activity' },
    topbar('#/programmi', 'Scheda'),
    h('div', { class: 'newform', style: 'margin:0 0 20px' }, h('label', { class: 'small strong' }, 'Nome'), name, sports),
    h('div', { class: 'block' }, h('h2', {}, 'Esercizi'), list, select,
      h('p', { class: 'small muted' }, 'Il peso non si scrive qui: quando inizi, viene messo quello dell\'ultima volta.')),
    h('button', { class: 'btn primary wide', onclick: async () => {
      if (!plan.entries.length) { toast('Aggiungi almeno un esercizio'); return; }
      await flush(); await startPlan(plan, todayISO());
    } }, icon('start'), 'Inizia oggi'),
    h('button', { class: 'btn danger wide', onclick: async () => {
      if (!confirm(`Eliminare la scheda "${plan.name}"? Gli allenamenti già fatti restano.`)) return;
      dirty = false; clearTimeout(timer); await delRec('plans', plan.id); toast('Scheda eliminata'); go('#/programmi', true);
    } }, icon('trash'), 'Elimina scheda'));
}

/* ---------- Esercizi alternativi ---------- */

// Stessi muscoli principali e stesso modo di misurare; in cima i più simili.
function alternatives(ex, limit = 6) {
  const a = exInfo(ex);
  if (!a.p.length) return [];
  return EXERCISES.filter((x) => x.id !== ex.id && x.mode === ex.mode).map((x) => {
    const b = exInfo(x);
    const main = a.p.filter((m) => b.p.includes(m)).length;
    const help = a.s.filter((m) => b.s.includes(m)).length;
    // muscoli principali in comune rispetto al totale dei due esercizi, più un piccolo peso ai secondari
    return { ex: x, main, points: main / new Set([...a.p, ...b.p]).size + 0.1 * help };
  }).filter((x) => x.main > 0).sort((x, y) => y.points - x.points).slice(0, limit).map((x) => x.ex);
}
function alternativeList(ex, pick, exclude = new Set()) {
  return alternatives(ex, 6 + exclude.size).filter((x) => !exclude.has(x.id)).slice(0, 6).map((x) => h('button', { class: 'pick', onclick: () => pick(x) },
    h('span', { class: 'pick-name' }, x.name, h('span', { class: 'muted small block-line' }, [EQUIP[exEquip(x)], muscleNames(exInfo(x).p)].filter(Boolean).join(' · '))), icon('next')));
}
function alternativesCard(ex) {
  const list = alternativeList(ex, openInfoSheet);
  return list.length ? h('details', { class: 'card alts' }, h('summary', {}, 'Esercizi alternativi'),
    h('p', { class: 'muted small' }, 'Allenano gli stessi muscoli principali. Utili se una macchina è occupata o per cambiare.'), list) : null;
}

function openSwapSheet(act, ei, all, refresh) {
  const entry = act.entries[ei], ex = exById(entry.ex);
  openSheet((sheet, close) => {
    const list = alternativeList(ex, (alt) => {
      const compiled = filled(entry.sets, ex.mode).length;
      if (compiled && !confirm(`Sostituire "${ex.name}" con "${alt.name}"? Le serie già scritte per "${ex.name}" in questo allenamento vengono tolte.`)) return;
      const last = lastBefore(all, alt.id, act);
      entry.ex = alt.id;
      entry.sets = last ? last.sets.map(cloneSet) : entry.sets.map((s) => ({ ...cloneSet(s), kg: null }));   // peso da scegliere: l'esercizio è diverso
      close(); refresh(); toast(`Ora: ${alt.name}`);
    }, new Set(act.entries.map((e) => e.ex)));
    sheet.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-head' }, h('h2', { class: 'sheet-title' }, `Al posto di ${ex.name}`), h('button', { class: 'iconbtn sm', 'aria-label': 'Chiudi', onclick: close }, icon('close'))),
      ...(list.length ? [h('p', { class: 'small muted' }, 'Esercizi con gli stessi muscoli principali. Cambia solo questo allenamento.'), ...list]
        : [h('p', { class: 'empty-box' }, exInfo(ex).p.length ? 'Non ho trovato esercizi simili.' : 'Per trovare alternative, indica prima i muscoli nella scheda dell\'esercizio.')]));
  });
}
