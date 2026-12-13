// The ticket replay, the results squares and the copy buttons. The page reads fine without this file.

(function () {
  'use strict';

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  function el(parent, tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  function load(path, then) {
    fetch(path, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data) then(data); })
      .catch(function () {});
  }

  // ---------- copy buttons ----------

  var live = el(document.body, 'p', null, 'visually-hidden');
  live.setAttribute('aria-live', 'polite');

  if (navigator.clipboard && window.isSecureContext) {
    document.querySelectorAll('.paste').forEach(function (box) {
      var pre = box.querySelector('pre');
      var label = box.querySelector('span').textContent.toLowerCase();
      var btn = el(box, 'button', 'Copy', 'copy');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Copy ' + label);
      btn.addEventListener('click', function () {
        navigator.clipboard.writeText(pre.textContent).then(function () {
          btn.textContent = 'Copied';
          live.textContent = 'Copied ' + label;
          setTimeout(function () { btn.textContent = 'Copy'; live.textContent = ''; }, 1800);
        }, function () { live.textContent = 'Copy failed. Select the text instead.'; });
      });
    });
  }

  // ---------- the bench: data/demo.json is written by eval/record-demo.mjs ----------

  var CHECKS = [
    ['status', 'Decision still in force'],
    ['quotes', 'Both quotes are real'],
    ['label', 'They contradict'],
    ['confidence', 'Model is sure enough'],
    ['sharedTag', 'Same subject'],
    ['secondPass', 'Can’t both be true']
  ];
  var STOPPED = { consistent: 'They don’t contradict', ambiguous: 'Too vague to say', unrelated: 'Not about this decision' };

  var bench = document.querySelector('[data-bench]');
  var get = function (name) { return bench.querySelector('[data-' + name + ']'); };
  var timers = [];

  /** Writes `text`, marking `quote` where it appears word for word. Returns true if it did. */
  function write(node, text, quote) {
    node.textContent = '';
    var at = quote ? text.indexOf(quote) : -1;
    if (at < 0) { node.textContent = text; return false; }
    node.appendChild(document.createTextNode(text.slice(0, at)));
    el(node, 'mark', quote);
    node.appendChild(document.createTextNode(text.slice(at + quote.length)));
    return true;
  }

  function outcome(f) {
    var stopped = false;
    return CHECKS.map(function (c) {
      if (stopped) return { cls: 'skip-check', text: c[1] };
      if (f.stoppedBy === c[0]) {
        stopped = true;
        return { cls: 'stop', text: c[0] === 'label' ? STOPPED[f.label] || c[1] : c[1] };
      }
      // With an unrelated ticket there is nothing to quote, so that check never ran.
      if (c[0] === 'quotes' && !f.gates.quotes) return { cls: 'skip-check', text: c[1] };
      return { cls: 'pass', text: c[1] };
    });
  }

  function show(run, animate) {
    var f = run.finding;
    timers.forEach(clearTimeout);
    timers = [];
    bench.classList.remove('play');

    var inSummary = write(get('ticket'), run.summary, f.itemQuote);
    write(get('body'), run.description, inSummary ? null : f.itemQuote);
    get('adr').textContent = f.adr + ', approved by ' + f.approver;
    write(get('decision'), f.statement, f.decisionQuote);

    var results = outcome(f);
    var list = get('checks');
    list.textContent = '';
    var items = results.map(function (r, i) { return el(list, 'li', CHECKS[i][1], 'wait'); });
    var verdict = get('verdict');

    function settle(i) {
      items[i].className = results[i].cls;
      items[i].textContent = results[i].text;
      var note = { pass: 'passed', stop: 'stopped here', 'skip-check': 'not needed' }[results[i].cls];
      el(items[i], 'span', ', ' + note, 'visually-hidden');
    }
    function rule() {
      verdict.textContent = '';
      var conflict = run.state === 'conflict';
      verdict.className = 'verdict' + (conflict ? ' conflict' : '');
      el(verdict, 'strong', conflict ? 'Conflict' : 'Left alone');
      var took = ' Answered in ' + (run.ms / 1000).toFixed(1) + ' seconds.';
      el(verdict, 'p', (conflict
        ? 'All six checks passed, so the ticket is flagged with both quotes.'
        : run.state === 'related'
          ? 'Related to ' + f.adr + ', but nothing is broken. Nothing is posted on the ticket.'
          : run.reason + ' Nothing is posted on the ticket.') + took);
    }

    if (!animate || calm.matches) {
      results.forEach(function (r, i) { settle(i); });
      rule();
      return;
    }
    verdict.className = 'verdict';
    verdict.textContent = '';
    void bench.offsetWidth; // restart the animation
    bench.classList.add('play');
    results.forEach(function (r, i) { timers.push(setTimeout(settle, 1050 + i * 170, i)); });
    timers.push(setTimeout(rule, 1050 + results.length * 170 + 120));
  }

  if (bench) {
    load('data/demo.json', function (data) {
      var queue = get('queue');
      queue.textContent = '';
      var buttons = data.runs.map(function (run, i) {
        var b = el(queue, 'button', run.summary);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(i === 0));
        b.addEventListener('click', function () {
          buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          show(run, true);
        });
        return b;
      });
      show(data.runs[0], true);
    });
  }

  // ---------- results: data/eval-results.json is written by eval/run.mjs ----------

  var NAMES = {
    full: 'Overruled',
    noSecondPass: 'Without the “both true?” check',
    llmAlone: 'The model with no checks',
    keywordOnly: 'Matching words, no model'
  };
  var box = document.querySelector('[data-eval]');

  function squares(parent, groups) {
    var row = el(parent, 'div', null, 'squares');
    row.setAttribute('aria-hidden', 'true');
    groups.forEach(function (group) {
      var span = el(row, 'span');
      group.forEach(function (g) { for (var i = 0; i < g[1]; i += 1) el(span, 'i', null, g[0]); });
    });
  }

  if (box) {
    load('data/eval-results.json', function (data) {
      if (!data.ablations) return;
      box.textContent = '';
      var runs = el(box, 'div', null, 'runs');
      Object.keys(NAMES).forEach(function (key) {
        var m = data.ablations[key] && (data.ablations[key].metrics || data.ablations[key]);
        if (!m) return;
        var broken = m.tp + m.fn;
        var clean = m.n - broken;
        var wrong = Math.round(m.falseFlagRate * clean);
        var run = el(runs, 'div', null, 'run' + (key === 'full' ? ' us' : ''));
        var words = el(run, 'div');
        el(words, 'h3', NAMES[key]);
        el(words, 'p', 'Caught ' + m.tp + ' of ' + broken + '. Wrongly flagged ' + wrong + ' of ' + clean + '.');
        squares(run, [[['hit', m.tp], ['miss', m.fn]], [['wrong', wrong], ['', clean - wrong]]]);
      });
      var key = el(box, 'ul', null, 'key');
      [['hit', 'Caught'], ['miss', 'Missed'], ['', 'Rightly left alone'], ['wrong', 'Wrongly flagged']].forEach(function (k) {
        var li = el(key, 'li');
        squares(li, [[[k[0], 1]]]);
        li.appendChild(document.createTextNode(k[1]));
      });
    });
  }
}());
