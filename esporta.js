'use strict';

/* ============================================================
   Esportazione in CSV (Excel, Fogli Google).
   Formato italiano: separatore ";", virgola nei decimali, BOM per gli accenti.
   Caricato prima di app.js: usa i suoi helper solo quando le funzioni vengono chiamate.
   ============================================================ */

function toCSV(rows) {
  const cell = (v) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;      // un testo non deve diventare una formula
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// Una riga per serie compilata; le attività senza serie hanno una riga sola.
async function workoutRows() {
  const all = (await getAll('activities')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created));
  const rows = [['Data', 'Sport', 'Esercizio', 'Gruppo', 'Serie', 'Tipo', 'Superserie', 'Ripetizioni', 'Peso (kg)', 'Tempo (s)', 'Durata allenamento (min)', 'Sforzo (1-5)', 'Commento']];
  for (const a of all) {
    const tail = [a.duration ?? null, a.effort ?? null, a.note || null], sport = sportById(a.sport).name;
    const before = rows.length;
    (a.entries || []).forEach((e, i) => {
      const ex = exById(e.ex);
      filled(e.sets, ex.mode).forEach((s, k) => rows.push([a.date, sport, ex.name, ex.group, k + 1, (SET_TYPES[s.type] || SET_TYPES.normal)[0], supersetName(a.entries, i),
        ex.mode === 'time' ? null : s.reps, ex.mode === 'time' ? null : s.kg, ex.mode === 'time' ? s.secs : null, ...tail]));
    });
    if (rows.length === before) rows.push([a.date, sport, ...Array(8).fill(null), ...tail]);
  }
  return rows;
}
const weightRows = async () => [['Data', 'Peso corporeo (kg)'], ...(await getWeights()).map((w) => [w.date, w.kg])];

function csvBlock() {
  const msg = h('p', { class: 'small', role: 'status' });
  const button = (label, name, build) => h('button', { class: 'btn', onclick: async () => {
    try {
      const rows = await build();
      if (rows.length < 2) { msg.textContent = 'Non c\'è ancora niente da esportare.'; return; }
      const url = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }));
      const a = h('a', { href: url, download: `${name}-${todayISO()}.csv` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      msg.textContent = `File pronto: ${rows.length - 1} ${rows.length === 2 ? 'riga' : 'righe'}. Lo trovi nei Download.`;
    } catch (e) { console.error(e); msg.textContent = 'Esportazione non riuscita: ' + e.message; }
  } }, label);
  return h('div', { class: 'block' },
    h('h2', {}, 'Esporta per Excel'),
    h('p', { class: 'muted' }, 'Crea un file CSV da aprire con Excel o Fogli Google. Serve solo a consultare i dati: per ripristinarli usa il backup.'),
    h('div', { class: 'row' }, button('Allenamenti', 'allenamenti', workoutRows), button('Peso corporeo', 'peso-corporeo', weightRows)), msg);
}
