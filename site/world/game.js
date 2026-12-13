// The game: seven real test tickets, one rule each, and a clock.
import { sound } from './kit.js';

const ROUNDS = 7, BROKEN = 4, SECONDS = 30;

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};

export function game(root, stage, tickets, onMode) {
  const $ = (name) => root.querySelector(`[data-${name}]`);
  // Rules that no longer count say so on the card. Tickets whose rule is about something else make no sense as a question.
  const pool = tickets.filter((t) => t.decision).map((t) => ({
    ...t,
    lapsed: /replaced/.test(t.why) && !t.breaks ? 'Replaced by a newer rule' : /review date/.test(t.why) && !t.breaks ? 'Past its review date' : null,
  })).filter((t) => t.breaks || t.lapsed || /consistent/.test(t.why));

  let deck = [], round = 0, score = 0, left = 0, open = false, log = [], mode = 'title';

  function setMode(m) {
    mode = m;
    root.dataset.mode = m;
    document.documentElement.classList.toggle('playing', m === 'game');
    stage.mode = m;
    onMode(m);
  }

  function start() {
    sound.wake();
    window.scrollTo(0, 0);
    const pick = (breaks, n) => shuffle(pool.filter((t) => t.breaks === breaks)).slice(0, n);
    deck = shuffle([...pick(true, BROKEN), ...pick(false, ROUNDS - BROKEN)]);
    round = 0; score = 0; log = [];
    $('pips').textContent = '';
    deck.forEach(() => $('pips').appendChild(document.createElement('i')));
    setMode('game');
    deal();
  }

  function deal() {
    const t = deck[round];
    $('call').hidden = true;
    $('choice').hidden = false;
    $('score').textContent = score;
    [...$('pips').children].forEach((p, i) => p.classList.toggle('now', i === round));
    $('read').textContent = `Ticket ${round + 1} of ${ROUNDS}. ${t.summary}. ${t.description} The rule: ${t.decision.statement} ${t.lapsed ?? ''}`;
    stage.deal(t);
    left = SECONDS;
    open = true;
    $('overrule').focus({ preventScroll: true });
  }

  function rule(answer) {
    if (!open) return;
    open = false;
    const t = deck[round];
    const right = answer === t.breaks;
    const bonus = right ? 100 + Math.round(left * 5) : 0;
    score += bonus;
    log.push(right);
    $('pips').children[round].className = right ? 'yes' : 'no';
    $('choice').hidden = true;
    const then = () => setTimeout(() => call(t, answer, right, bonus), answer ? 700 : 450);
    if (answer === true) stage.overrule(then); else stage.pass(then);
  }

  const SAID = { hit: 'caught it', miss: 'missed it', wrong: 'flagged it by mistake', ok: 'left it alone' };

  function call(t, answer, right, bonus) {
    if (mode !== 'game') return;
    if (right) sound.right(); else sound.wrong();
    $('score').textContent = score;
    const box = $('call');
    box.className = `call ${right ? 'yes' : 'no'}`;
    $('word').textContent = right ? `Right, +${bonus}` : answer === null ? 'Out of time' : 'Wrong';
    $('why').textContent = t.breaks ? 'This ticket breaks the rule.'
      : t.lapsed ? `That rule no longer counts. It’s ${t.lapsed.toLowerCase().replace('replaced', 'been replaced')}.`
        : 'This ticket doesn’t break the rule. It only talks about the same things.';
    $('quotes').hidden = !t.breaks;
    $('q1').textContent = t.itemQuote ?? t.summary;
    $('q2').textContent = t.decisionQuote ?? t.decision.statement;
    $('app').textContent = SAID[t.did.full];
    $('words').textContent = SAID[t.did.keywordOnly];
    $('next').textContent = round === ROUNDS - 1 ? 'See the result' : 'Next ticket';
    box.hidden = false;
    $('next').focus({ preventScroll: true });
  }

  function next() {
    round += 1;
    if (round < ROUNDS) { deal(); return; }
    const won = (key) => deck.filter((t) => ['hit', 'ok'].includes(t.did[key])).length;
    const you = log.filter(Boolean).length, app = won('full'), words = won('keywordOnly');
    $('call').hidden = true;
    setMode('end');
    stage.crown([{ name: 'You', right: you, of: ROUNDS }, { name: 'Overruled', right: app, of: ROUNDS }, { name: 'Word match', right: words, of: ROUNDS }]);
    $('total').textContent = you === ROUNDS ? 'A perfect court' : `You got ${you} of ${ROUNDS}`;
    $('sum').textContent = `${score} points. ${you >= app ? 'You tied with Overruled. ' : ''}You had the right rule in front of you every time. At work, you’d have to remember it exists.`;
    $('again').focus({ preventScroll: true });
    if (you >= 5) setTimeout(() => { if (mode === 'end') stage.celebrate(); }, 1500);
  }

  function quit() { open = false; $('call').hidden = true; setMode('title'); $('play').focus({ preventScroll: true }); }

  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('quit').addEventListener('click', quit);
  $('leave').addEventListener('click', () => { setMode('title'); document.getElementById('agent').scrollIntoView({ behavior: 'smooth' }); });
  $('next').addEventListener('click', next);
  $('overrule').addEventListener('click', () => rule(true));
  $('pass').addEventListener('click', () => rule(false));
  $('sound').addEventListener('click', () => {
    sound.on = !sound.on;
    sound.wake();
    $('sound').textContent = sound.on ? 'Sound on' : 'Sound off';
    $('sound').setAttribute('aria-pressed', String(sound.on));
  });
  document.addEventListener('keydown', (e) => {
    if (mode !== 'game') return;
    if (e.key === 'Escape') quit();
    else if (open && e.key === 'ArrowRight') { e.preventDefault(); rule(true); }
    else if (open && e.key === 'ArrowLeft') { e.preventDefault(); rule(false); }
  });

  $('play').disabled = false;

  return {
    tick(dt) {
      if (!open) return;
      left -= dt;
      $('time').style.setProperty('transform', `scaleX(${Math.max(0, left / SECONDS)})`);
      $('time').classList.toggle('low', left < 8);
      if (left <= 0) rule(null);
    },
  };
}
