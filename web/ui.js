// This module is assembled with index.js and the sample catalogs by build.js.
const el = id => document.getElementById(id);
let report;
const make = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
function reset(title) {
  report = undefined;
  el('save').disabled = true;
  el('pair').textContent = 'Report';
  el('summary').textContent = title;
  el('problems').replaceChildren();
  el('rows').replaceChildren();
  el('cases').hidden = true;
}
function errorMessage(message) {
  reset('Check your input');
  const row = make('div', '');
  row.className = 'issue';
  row.append(make('span', 'Input error'), make('code', message));
  el('problems').append(row);
}
function catalog(id) {
  try { return parseCatalog(el(id).value); }
  catch (error) { throw new Error(id + ' — ' + error.message); }
}
const numberText = n => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
function run() {
  reset('Checking…');
  try {
    report = audit(catalog('source'), catalog('target'), {
      from: el('from').value.trim(), to: el('to').value.trim(),
      literal: el('literal').checked, probes: true
    });
  } catch (e) { errorMessage(e.message); return; }
  const { from, to, errors, warnings, diagnostics, probes } = report;
  el('pair').textContent = from + ' → ' + to;
  el('summary').textContent = diagnostics.length ?
    errors + (errors === 1 ? ' error' : ' errors') + ' · ' + warnings +
    (warnings === 1 ? ' warning' : ' warnings') : 'All checks passed';
  for (const d of diagnostics.slice(0, 200)) {
    const row = make('div', '');
    row.className = 'issue ' + d.severity;
    row.append(make('span', d.side + ' · ' + d.severity), make('code', d.path),
      make('span', d.message + (d.count === undefined ? '' : ' · count ' + numberText(d.count))));
    el('problems').append(row);
  }
  if (diagnostics.length > 200 || probes.length > 200) {
    el('problems').append(make('p', 'Showing up to 200 rows per section. Export JSON for all rows.'));
  }
  el('cases').hidden = !probes.length;
  for (const p of probes.slice(0, 200)) {
    const row = make('tr', '');
    const complete = p.sourcePresent && p.targetPresent;
    if (!complete) row.className = 'missing';
    row.append(make('td', numberText(p.count)), make('td', p.source), make('td', p.target),
      make('td', complete ? 'Present' : 'Missing'));
    el('rows').append(row);
  }
  el('save').disabled = false;
}
function loadExample() {
  const key = el('preset').value;
  el('source').value = JSON.stringify(samples.en, null, 2);
  el('target').value = JSON.stringify(samples[key], null, 2);
  el('from').value = 'en';
  el('to').value = key.split('-')[0];
  el('literal').checked = false;
  run();
}
for (const [id, dest, locale] of [['leftfile', 'source', 'from'], ['rightfile', 'target', 'to']]) {
  el(id).addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Use the CLI for files larger than 2 MiB');
      el(dest).value = await file.text();
      const tag = file.name.replace(/\.json$/i, '');
      if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag)) el(locale).value = tag;
      run();
    } catch (e) { errorMessage(e.message); }
    finally { event.target.value = ''; }
  });
}
for (const id of ['source', 'target', 'from', 'to', 'literal']) {
  el(id).addEventListener('input', () => reset('Run check to refresh'));
}
el('save').addEventListener('click', () => {
  if (!report) return;
  const a = make('a', '');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  a.download = 'pluraldelta-' + report.from + '-' + report.to + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
el('load').addEventListener('click', loadExample);
el('check').addEventListener('click', run);
loadExample();
