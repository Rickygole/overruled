// The results squares, the example agent calls and the copy buttons. The pages read fine without this file.

(function () {
  'use strict';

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
