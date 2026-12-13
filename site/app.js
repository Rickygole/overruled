// Overruled project page. Progressive enhancement only: without this file
// every scenario is shown stacked, the paste text is selectable, and the
// evaluation section says "Not yet run".

(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- scenario tabs (WAI-ARIA tabs pattern, automatic activation) ----------

  var root = document.querySelector('[data-scenarios]');
  if (root) setupScenarios(root);

  function setupScenarios(root) {
    var tablist = root.querySelector('[data-tablist]');
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });

    tablist.hidden = false;
    root.classList.add('is-tabbed');
    panels.forEach(function (p, i) {
      p.setAttribute('tabindex', '0');
      p.setAttribute('aria-labelledby', tabs[i].id);
      p.hidden = i !== 0;
      addReplay(p);
    });

    function select(i, animate) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        panels[j].hidden = !on;
      });
      if (animate) step(panels[i]);
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i, true); });
      t.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next === null) return;
        e.preventDefault();
        tabs[next].focus();
        select(next, true);
      });
    });

    // Play the first scenario once, when it first comes into view.
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (en) { return en.isIntersecting; })) {
          io.disconnect();
          step(panels[0]);
        }
      }, { threshold: 0.35 });
      io.observe(panels[0].querySelector('.gates'));
    }
  }

  function addReplay(panel) {
    var gates = panel.querySelector('.gates');
    var row = document.createElement('div');
    row.className = 'replay-row';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'button replay';
    btn.textContent = 'Replay the checks';
    btn.addEventListener('click', function () { step(panel); });
    row.appendChild(btn);
    gates.parentNode.insertBefore(row, gates);
  }

  // Reveal each check in order, then the result. The motion says one thing:
  // the checks run top to bottom and the first failure ends the run.
  // Content stays in the DOM and readable throughout; only opacity changes.
  var timers = [];
  function step(panel) {
    timers.forEach(clearTimeout);
    timers = [];
    var gates = panel.querySelector('.gates');
    var items = Array.prototype.slice.call(gates.children);
    var result = panel.querySelector('.result');
    if (reduceMotion.matches) return;

    gates.classList.add('is-stepping');
    items.forEach(function (li) { li.classList.add('is-pending'); });
    result.classList.add('is-pending');

    var delay = 120;
    var gap = 260;
    var stopped = false;
    items.forEach(function (li) {
      timers.push(setTimeout(function () { li.classList.remove('is-pending'); }, delay));
      if (!stopped) delay += gap;
      if (li.getAttribute('data-result') === 'stop') { stopped = true; delay += gap; }
    });
    timers.push(setTimeout(function () { result.classList.remove('is-pending'); }, delay + 80));
  }

  // ---------- copy buttons on paste text ----------

  var live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('aria-live', 'polite');
  document.body.appendChild(live);

  if (navigator.clipboard && window.isSecureContext) {
    document.querySelectorAll('.paste pre').forEach(function (pre) {
      var box = document.createElement('div');
      box.className = 'paste-box';
      pre.parentNode.insertBefore(box, pre);
      box.appendChild(pre);
      var label = document.getElementById(pre.getAttribute('aria-labelledby'));
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'button copy';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy ' + (label ? label.textContent.toLowerCase() : 'text'));
      btn.addEventListener('click', function () {
        navigator.clipboard.writeText(pre.textContent).then(function () {
          btn.textContent = 'Copied';
          live.textContent = 'Copied to clipboard.';
          setTimeout(function () { btn.textContent = 'Copy'; live.textContent = ''; }, 1800);
        }, function () {
          live.textContent = 'Copy failed. Select the text instead.';
        });
      });
      box.appendChild(btn);
    });
  }

  // ---------- evaluation results ----------
  // Reads data/eval-results.json written by the eval script. If the file is
  // missing or unreadable, the section keeps saying "Not yet run". Nothing on
  // this page computes, estimates or fills in a number the file does not hold.

  var evalBox = document.querySelector('[data-eval]');
  if (evalBox && window.fetch) {
    fetch('data/eval-results.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data) renderEval(evalBox, data); })
      .catch(function () { /* keep "Not yet run" */ });
  }

  var SYSTEM_LABELS = {
    'keyword-only': 'Keyword overlap only',
    keywordOnly: 'Keyword overlap only',
    keyword: 'Keyword overlap only',
    'llm-alone': 'Model only, no checks',
    llmAlone: 'Model only, no checks',
    llm: 'Model only, no checks',
    'no-second-pass': 'Overruled without the second pass',
    noSecondPass: 'Overruled without the second pass',
    full: 'Overruled, full'
  };

  function isMetrics(o) {
    return o && typeof o === 'object' && ('tp' in o || 'precision' in o);
  }

  function systemsFrom(data) {
    var src = data.ablations || data.systems || null;
    var rows = [];
    if (Array.isArray(src)) {
      src.forEach(function (s) {
        var m = isMetrics(s.metrics) ? s.metrics : s;
        if (isMetrics(m)) rows.push({ key: s.name || s.system || s.id || '', m: m });
      });
    } else if (src && typeof src === 'object') {
      Object.keys(src).forEach(function (k) {
        var v = src[k];
        var m = isMetrics(v && v.metrics) ? v.metrics : v;
        if (isMetrics(m)) rows.push({ key: k, m: m });
      });
    }
    if (!rows.length) {
      var m = isMetrics(data.metrics) ? data.metrics : (isMetrics(data) ? data : null);
      if (m) rows.push({ key: 'full', m: m });
    }
    return rows;
  }

  function num(v) { return typeof v === 'number' && isFinite(v); }

  function pct(v) {
    if (!num(v)) return 'n/a';
    return v <= 1 ? (v * 100).toFixed(1) + '%' : String(v);
  }

  function ratio(v, a, b) {
    // The file's value, with the raw counts it rests on when the file has them.
    var out = pct(v);
    if (num(a) && num(b)) out += ' (' + a + '/' + b + ')';
    return out;
  }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function renderEval(box, data) {
    var rows = systemsFrom(data);
    if (!rows.length) {
      box.textContent = '';
      var p = el('p', { class: 'eval-empty' });
      p.appendChild(el('strong', null, 'Results file found, but not in a shape this page can read. '));
      p.appendChild(document.createTextNode('No numbers are shown rather than guessed. See data/eval-results.json in the repository.'));
      box.appendChild(p);
      return;
    }

    box.textContent = '';

    var meta = el('dl', { class: 'eval-meta' });
    var model = data.model || (data.models && (data.models.classify || data.models.check)) || null;
    var nCases = num(data.nCases) ? data.nCases : (Array.isArray(data.cases) ? data.cases.length : (Array.isArray(data.results) ? data.results.length : null));
    [
      ['Split', data.split],
      ['Cases', nCases],
      ['Model', model],
      ['Prompt', data.promptVersion],
      ['Commit', data.commit || data.gitSha || data.git_sha],
      ['Run', data.date || data.ranAt || data.runAt]
    ].forEach(function (pair) {
      if (pair[1] === undefined || pair[1] === null || pair[1] === '') return;
      var d = el('div');
      d.appendChild(el('dt', null, pair[0]));
      d.appendChild(el('dd', null, String(pair[1])));
      meta.appendChild(d);
    });
    box.appendChild(meta);

    var scroll = el('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Evaluation results' });
    var table = el('table');
    table.appendChild(el('caption', null, 'Results' + (data.split ? ' on the ' + data.split + ' split' : '')));
    var thead = el('thead');
    var hr = el('tr');
    hr.appendChild(el('th', { scope: 'col' }, 'System'));
    ['Precision', 'Recall', 'False flag rate', 'TP', 'FP', 'FN', 'TN', 'Errors'].forEach(function (h) {
      hr.appendChild(el('th', { scope: 'col', class: 'num' }, h));
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    rows.forEach(function (r) {
      var m = r.m;
      var tr = el('tr', r.key === 'full' ? { class: 'is-primary' } : null);
      tr.appendChild(el('th', { scope: 'row' }, SYSTEM_LABELS[r.key] || r.key));
      var cells = [
        ratio(m.precision, m.tp, num(m.tp) && num(m.fp) ? m.tp + m.fp : null),
        ratio(m.recall, m.tp, num(m.tp) && num(m.fn) ? m.tp + m.fn : null),
        ratio(m.falseFlagRate, m.fp, num(m.fp) && num(m.tn) ? m.fp + m.tn : null),
        m.tp, m.fp, m.fn, m.tn, m.errors
      ];
      cells.forEach(function (c) { tr.appendChild(el('td', { class: 'num' }, num(c) || typeof c === 'string' ? String(c) : 'n/a')); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    box.appendChild(scroll);

    var full = rows.filter(function (r) { return r.key === 'full'; })[0] || rows[rows.length - 1];
    var extra = el('ul', { class: 'eval-extra' });
    if (num(full.m.abstained)) extra.appendChild(el('li', null, 'Abstained (ended as Related or Nothing found): ' + full.m.abstained + (nCases ? ' of ' + nCases : '') + ' cases.'));
    if (num(full.m.evidenceValidity)) extra.appendChild(el('li', null, 'Evidence validity (shown quotes found word for word in their source): ' + pct(full.m.evidenceValidity) + '.'));
    if (extra.children.length) box.appendChild(extra);
  }
})();
