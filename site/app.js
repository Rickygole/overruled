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

  // ---------- agent calls: one example at a time instead of four stacked ----------

  var calls = document.querySelector('[data-calls]');
  if (calls) {
    var panels = Array.prototype.slice.call(calls.querySelectorAll('section'));
    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Example calls');
    calls.insertBefore(tabs, calls.firstChild);
    calls.classList.add('live');
    var tabList = panels.map(function (panel, i) {
      var t = el(tabs, 'button', panel.querySelector('h3').textContent);
      t.type = 'button';
      t.id = 'call-tab-' + i;
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-controls', 'call-' + i);
      panel.id = 'call-' + i;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', t.id);
      t.addEventListener('click', function () { openCall(i); });
      return t;
    });
    var openCall = function (n) {
      tabList.forEach(function (t, i) {
        t.setAttribute('aria-selected', String(i === n));
        t.tabIndex = i === n ? 0 : -1;
        panels[i].hidden = i !== n;
      });
    };
    tabs.addEventListener('keydown', function (e) {
      var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      var n = (tabList.indexOf(document.activeElement) + step + tabList.length) % tabList.length;
      openCall(n);
      tabList[n].focus();
    });
    openCall(0);
  }

  // ---------- results: data/tickets.json is written by eval/site-tickets.mjs ----------

  var VERSIONS = [
    ['full', 'Overruled'],
    ['noSecondPass', 'Without the last check'],
    ['llmAlone', 'The model with no checks'],
    ['keywordOnly', 'Matching words, no model']
  ];
  var SAID = { hit: 'Caught it', miss: 'Missed it', wrong: 'Wrongly flagged it', ok: 'Left it alone' };
  var box = document.querySelector('[data-eval]');

  function drawResults(tickets) {
    var broken = tickets.filter(function (t) { return t.breaks; }).length;
    var rows = [];
    box.textContent = '';
    var runs = el(box, 'div', null, 'runs');

    VERSIONS.forEach(function (v) {
      var count = function (kind) { return tickets.filter(function (t) { return t.did[v[0]] === kind; }).length; };
      var run = el(runs, 'div', null, 'run' + (v[0] === 'full' ? ' us' : ''));
      var words = el(run, 'div');
      el(words, 'h3', v[1]);
      var counts = el(words, 'p');
      el(counts, 'span', 'Caught ' + count('hit') + ' of ' + broken + '. ');
      el(counts, 'span', 'Wrongly flagged ' + count('wrong') + ' of ' + (tickets.length - broken) + '.');
      var row = el(run, 'div', null, 'squares');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', v[1] + ', one button per ticket');
      var groups = [el(row, 'span'), el(row, 'span')];
      var buttons = tickets.map(function (t, i) {
        var b = el(groups[t.breaks ? 0 : 1], 'button', null, t.did[v[0]]);
        b.type = 'button';
        b.title = t.summary;
        b.setAttribute('aria-label', t.summary + '. ' + SAID[t.did[v[0]]]);
        el(b, 'i');
        b.addEventListener('click', function () { pick(i); });
        return b;
      });
      // One tab stop per row; the arrow keys move along it.
      row.addEventListener('keydown', function (e) {
        var step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        var n = (buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length;
        pick(n);
        buttons[n].focus();
      });
      rows.push(buttons);
    });

    var key = el(box, 'ul', null, 'key');
    [['hit', 'Caught'], ['miss', 'Missed'], ['', 'Rightly left alone'], ['wrong', 'Wrongly flagged']].forEach(function (k) {
      var li = el(key, 'li');
      el(li, 'i', null, k[0]);
      li.appendChild(document.createTextNode(k[1]));
    });

    var card = el(box, 'div', null, 'ticket');
    card.setAttribute('aria-live', 'polite');

    function pick(n) {
      var t = tickets[n];
      rows.forEach(function (buttons) {
        buttons.forEach(function (b, i) {
          b.classList.toggle('on', i === n);
          b.tabIndex = i === n ? 0 : -1;
        });
      });
      card.textContent = '';
      var papers = el(card, 'div', null, 'papers');
      var left = el(papers, 'div', null, 'paper');
      el(left, 'h3', t.breaks ? 'This ticket breaks a decision' : 'This ticket breaks nothing');
      var marked = write(el(left, 'p', null, 'big'), t.summary, t.itemQuote);
      write(el(left, 'p', null, 'body'), t.description, marked ? null : t.itemQuote);
      var right = el(papers, 'div', null, 'paper');
      if (t.decision) {
        el(right, 'h3', 'Decision approved by ' + t.decision.approver);
        write(el(right, 'p', null, 'big'), t.decision.statement, t.decisionQuote);
        if (!t.breaks && t.why) el(right, 'p', t.why, 'body');
      } else {
        el(right, 'h3', 'No related decision');
        el(right, 'p', 'Nothing on record shares a system or topic with this ticket, so the model was never asked.', 'body');
      }
      var did = el(card, 'ul', null, 'did');
      VERSIONS.forEach(function (v) {
        var kind = t.did[v[0]];
        var li = el(did, 'li', null, kind === 'wrong' || kind === 'miss' ? 'bad ' + kind : kind);
        el(li, 'b', SAID[kind]);
        el(li, 'span', v[1]);
      });
    }

    // Start on a ticket where the versions disagree.
    pick(Math.max(0, tickets.findIndex(function (t) { return t.did.noSecondPass === 'miss'; })));
  }

  if (box) load('data/tickets.json', function (data) { drawResults(data.tickets); });
}());
