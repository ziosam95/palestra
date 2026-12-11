'use strict';

/* ============================================================
   Peso corporeo: una misura al giorno, { date, kg }.
   Caricato prima di app.js: usa i suoi helper solo quando le funzioni vengono chiamate.
   ============================================================ */

const getWeights = async () => (await getAll('weights')).sort((a, b) => (a.date < b.date ? -1 : 1));
// Differenza con segno, senza colori: salire o scendere non è di per sé un bene o un male.
const signedKg = (n) => (Math.abs(n) < 0.05 ? '= uguale' : `${n > 0 ? '+' : '−'}${fmtKg(Math.abs(n))}`);
const average = (list) => list.reduce((n, w) => n + w.kg, 0) / list.length;

async function weightCard() {
  const last = (await getWeights()).pop();
  return h('a', { class: 'card act-head', href: '#/peso' }, h('span', {}, 'Peso corporeo'),
    h('span', { class: 'muted small' }, last ? `${fmtKg(last.kg)} · ${shortDate(last.date)}` : 'segna il primo'), icon('next'));
}

async function renderWeight() {
  let all = await getWeights(), range = 90;
  const today = todayISO();
  const date = h('input', { type: 'date', max: today, value: today, 'aria-label': 'Giorno della misura' });
  const kg = h('input', { type: 'text', inputmode: 'decimal', maxlength: 5, placeholder: '—', 'aria-label': 'Peso corporeo in kg' });
  const fillDay = () => { const w = all.find((x) => x.date === date.value); kg.value = w ? nfKg.format(w.kg) : ''; };
  date.addEventListener('change', fillDay);
  fillDay();

  const body = h('div');
  const reload = async () => { all = await getWeights(); fillDay(); draw(); };
  const draw = () => {
    if (!all.length) { body.replaceChildren(h('p', { class: 'empty-box' }, 'Segna il tuo peso quando vuoi: qui vedrai l\'andamento.')); return; }
    const last = all[all.length - 1];
    const week = all.filter((w) => w.date > addDays(last.date, -7));
    const monthAgo = all.filter((w) => w.date <= addDays(last.date, -28) && w.date >= addDays(last.date, -45)).pop();
    const shown = all.filter((w) => !range || w.date >= addDays(today, -range));
    const chips = h('div', { class: 'chips small-chips', style: 'margin:0' }, [[30, '1 mese'], [90, '3 mesi'], [365, '1 anno'], [0, 'Tutto']].map(([d, label]) =>
      h('button', { class: 'chip' + (d === range ? ' on' : ''), 'aria-pressed': String(d === range), onclick: () => { range = d; draw(); } }, label)));
    body.replaceChildren(
      h('div', { class: 'tiles' },
        recapTile('Ultimo peso', fmtKg(last.kg), h('span', { class: 'muted small' }, shortDate(last.date) + (monthAgo ? ` · ${signedKg(last.kg - monthAgo.kg)} rispetto al ${shortDate(monthAgo.date)}` : ''))),
        recapTile('Media degli ultimi 7 giorni', fmtKg(average(week)), h('span', { class: 'muted small' }, week.length === 1 ? '1 misura' : `${week.length} misure`))),
      h('div', { class: 'card' }, chips, lineChart(shown.map((w) => ({ x: parseISO(w.date).getTime(), y: w.kg, date: w.date, text: fmtKg(w.kg) })), 'kg'),
        h('p', { class: 'muted small' }, 'Il peso cambia anche di 1–2 kg da un giorno all\'altro per acqua e cibo: guarda l\'andamento, non il singolo giorno.')),
      h('h2', { class: 'sec' }, 'Misure'),
      h('div', { class: 'card exlist' }, all.slice().reverse().slice(0, 60).map((w, i, arr) => h('div', { class: 'exrow' },
        h('span', {}, cap(shortDate(w.date))),
        h('span', { class: 'muted small', style: 'margin-left:auto' }, arr[i + 1] ? signedKg(w.kg - arr[i + 1].kg) : ''),
        h('strong', {}, fmtKg(w.kg)),
        h('button', { class: 'iconbtn sm', 'aria-label': `Elimina la misura del ${shortDate(w.date)}`, onclick: async () => {
          if (!confirm(`Eliminare la misura del ${shortDate(w.date)}?`)) return;
          await delRec('weights', w.date); await reload();
        } }, icon('close'))))));
  };
  draw();

  return h('section', { class: 'screen stats' },
    topbar('#/statistiche', 'Peso corporeo'),
    h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const n = num(kg.value);
      if (!isValidISO(date.value) || date.value > today) { toast('Scegli un giorno fino a oggi'); return; }
      if (n == null || n < 20 || n > 400) { toast('Scrivi un peso tra 20 e 400 kg'); kg.focus(); return; }
      await putRec('weights', { date: date.value, kg: Math.round(n * 100) / 100 });
      kg.blur(); toast('Peso salvato'); await reload();
    } }, h('div', { class: 'row', style: 'margin-top:0' }, h('label', { class: 'field' }, date), h('label', { class: 'field' }, kg, h('span', {}, 'kg'))),
    h('button', { class: 'btn primary wide', type: 'submit' }, 'Salva')),
    body);
}
