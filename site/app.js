// Copy buttons and the results table. The page reads fine without this file.

(function () {
  'use strict';

  var live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('aria-live', 'polite');
  document.body.appendChild(live);

  if (navigator.clipboard && window.isSecureContext) {
    document.querySelectorAll('.paste').forEach(function (box) {
      var pre = box.querySelector('pre');
      var label = box.querySelector('span').textContent.toLowerCase();
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copy';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy ' + label);
      btn.addEventListener('click', function () {
        navigator.clipboard.writeText(pre.textContent).then(function () {
          btn.textContent = 'Copied';
          live.textContent = 'Copied ' + label;
          setTimeout(function () { btn.textContent = 'Copy'; live.textContent = ''; }, 1800);
        }, function () {
          live.textContent = 'Copy failed. Select the text instead.';
        });
      });
      box.appendChild(btn);
    });
  }

  // data/eval-results.json is written by eval/run.mjs. Until it holds a finished
  // run, the page keeps saying the test has not been run.
  var NAMES = {
    keywordOnly: 'Matching words only',
    llmAlone: 'Model with no checks',
    noSecondPass: 'Overruled, minus the last check',
    full: 'Overruled'
  };
  var box = document.querySelector('[data-eval]');

  if (box) {
    fetch('data/eval-results.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && data.ablations) render(data); })
      .catch(function () {});
  }

  function add(parent, tag, text, attrs) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    parent.appendChild(e);
    return e;
  }

  function share(row, part, whole) {
    var td = add(row, 'td', whole ? Math.round(100 * part / whole) + '%' : 'none');
    add(td, 'small', part + ' of ' + whole);
  }

  function render(data) {
    var rows = Array.isArray(data.ablations)
      ? data.ablations.map(function (a) { return [a.name || a.system || a.id, a.metrics || a]; })
      : Object.keys(data.ablations).map(function (k) { return [k, data.ablations[k].metrics || data.ablations[k]]; });
    rows = rows.filter(function (r) { return r[1] && typeof r[1].tp === 'number'; });
    if (!rows.length) return;

    box.textContent = '';
    var wrap = add(box, 'div', null, { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Results' });
    var table = add(wrap, 'table');
    add(table, 'caption', [data.split && data.split + ' set', data.model, data.date].filter(Boolean).join(', '));
    var head = add(add(table, 'thead'), 'tr');
    ['Version', 'Flags that were right', 'Conflicts it caught', 'Wrongly flagged', 'Errors'].forEach(function (h) {
      add(head, 'th', h, { scope: 'col' });
    });
    var body = add(table, 'tbody');
    rows.forEach(function (r) {
      var m = r[1];
      var tr = add(body, 'tr', null, r[0] === 'full' ? { 'class': 'is-primary' } : {});
      add(tr, 'th', NAMES[r[0]] || r[0], { scope: 'row' });
      share(tr, m.tp, m.tp + m.fp);
      share(tr, m.tp, m.tp + m.fn);
      // Out of the tickets with no conflict. A wrong decision on a real conflict is not one of these.
      var clean = m.n - m.tp - m.fn;
      share(tr, Math.round(m.falseFlagRate * clean), clean);
      add(tr, 'td', m.errors == null ? '0' : String(m.errors));
    });
  }
})();
