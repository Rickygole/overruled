// The rounds. Round two is played from memory, round three has Overruled switched on.
import { sound } from './kit.js';

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};
const MEMORY = ['eu', 'clinical', 'keep', 'limit', 'database'];

export function game(root, stage, data, recorded) {
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const floor = stage.play;
  // Whether a ticket breaks its rule comes from the recorded test, not from this file.
  const all = data.tickets.map((t) => ({ ...t, breaks: recorded.find((r) => r.summary === t.from).breaks }));
  const text = (id) => data.rules[id];

  let mode = 'title', round = 0, score = 0, streak = 0, live = false, rest = 0, decks = [], tally = [], missed = [], note = 0;

  const ROUNDS = [
    { title: 'One rule', body: 'Tickets are heading for the build. Smash the ones that break the rule, and let the rest through.', go: 'Start', rules: ['friday'], speed: 1.55 },
    { title: 'Now five rules', body: 'Read them. When you start, they turn over and you work from memory, like everybody does.', go: 'I’ve got them', rules: MEMORY, speed: 1.75, memory: true },
    { title: 'Switch Overruled on', body: 'Same five rules, and a faster belt. It checks each ticket and shows you the rule. Stopping it is still your call.', go: 'Switch it on', rules: MEMORY, speed: 2.35, helped: true },
  ];

  function setMode(m) {
    mode = m;
    root.dataset.mode = m;
    document.documentElement.classList.toggle('playing', m === 'game');
    stage.mode = m;
  }

  /** Each rule has two tickets that break it: one for round two and one for round three. */
  function makeDecks() {
    const first = [], second = [];
    for (const id of MEMORY) {
      const [x, y] = shuffle(all.filter((t) => t.rule === id && t.breaks));
      first.push(x); second.push(y);
    }
    const fine = shuffle(all.filter((t) => !t.breaks && t.rule !== 'friday' && !/cookie/.test(t.text)));
    const half = Math.ceil(fine.length / 2);
    first.push(...fine.slice(0, half)); second.push(...fine.slice(half));
    return [shuffle(all.filter((t) => t.rule === 'friday' || /cookie/.test(t.text))), shuffle(first), shuffle(second)];
  }

  function start() {
    sound.wake();
    window.scrollTo(0, 0);
    decks = makeDecks();
    score = 0; streak = 0; missed = [];
    tally = ROUNDS.map((_, i) => ({ caught: 0, of: decks[i].filter((t) => t.breaks).length, wrong: 0 }));
    setMode('game');
    floor.clearBuild();
    brief(0);
  }

  function brief(i) {
    round = i;
    live = false;
    const r = ROUNDS[i];
    floor.moving = false;
    floor.scanning = false;
    stage.tone = [0xffe71f, 0xff9a3d, 0x8fd6ff][i];
    if (i < 2) floor.setRules(r.rules.map((id) => ({ id, text: text(id) })));
    $('round').textContent = `Round ${i + 1} of 3`;
    $('brief-title').textContent = r.title;
    $('brief-body').textContent = r.body;
    $('brief-rules').textContent = r.helped ? '' : `The rules: ${r.rules.map(text).join('. ')}.`;
    $('go').textContent = r.go;
    $('brief').hidden = false;
    tell('');
    paint();
    $('go').focus({ preventScroll: true });
  }

  function begin() {
    const r = ROUNDS[round];
    $('brief').hidden = true;
    floor.queue(decks[round]);
    floor.turnDown(Boolean(r.memory || r.helped));
    floor.scanning = Boolean(r.helped);
    floor.speed = r.speed;
    floor.moving = true;
    live = true;
    rest = 0;
    tell(round ? '' : 'Click a ticket to smash it. On a keyboard, use the arrows and space.', 5);
    root.focus({ preventScroll: true });
  }

  function paint() {
    $('score').textContent = score;
    $('streak').textContent = streak > 1 ? `${streak} in a row` : '';
  }
  function tell(line, seconds = 2.8, bad = false) {
    const el = $('tell');
    el.textContent = line;
    el.classList.toggle('bad', bad);
    el.hidden = !line;
    note = seconds;
  }

  function strike() {
    const l = floor.aimed;
    if (!live || !l || l.struck) return;
    stage.hit(l, () => {
      const t = l.t;
      if (t.breaks) {
        streak += 1;
        tally[round].caught += 1;
        score += 100 * Math.min(streak, 5);
        tell(`Caught. ${text(t.rule)}.`);
        floor.peek(t.rule, 1.8);
        sound.right();
      } else {
        streak = 0;
        tally[round].wrong += 1;
        score = Math.max(0, score - 100);
        tell('That ticket was fine.', 2.8, true);
        sound.wrong();
      }
      paint();
    });
  }

  floor.onScan = (l) => { if (l.t.breaks) { floor.peek(l.t.rule, 3.2); sound.right(); } };
  floor.onEnd = (l) => {
    if (l.t.breaks) {
      streak = 0;
      if (round === 1) missed.push(l.t);
      tell(`That broke the build. ${text(l.t.rule)}.`, 3.6, true);
      floor.peek(l.t.rule, 3);
    } else score += 25;
    paint();
  };

  function finish() {
    live = false;
    const own = tally[1], helped = tally[2];
    $('tell').hidden = true;
    setMode('end');
    stage.tone = 0xffe71f;
    stage.crown([{ name: 'From memory', right: own.caught, of: own.of }, { name: 'With Overruled', right: helped.caught, of: helped.of }]);
    $('total').textContent = `${score} points`;
    const perfect = own.caught === own.of && own.wrong === 0;
    $('sum').textContent = perfect
      ? 'You held all five rules in your head for half a minute. A real team has dozens, and months to forget them.'
      : `From memory you caught ${own.caught} of ${own.of}${own.wrong ? ` and smashed ${own.wrong} that ${own.wrong === 1 ? 'was' : 'were'} fine` : ''}. With the rule in front of you, ${helped.caught} of ${helped.of}, on a faster belt.`;
    const list = $('missed');
    list.textContent = '';
    missed.forEach((t) => {
      const li = document.createElement('li'), b = document.createElement('b');
      b.textContent = t.text;
      li.append(b, document.createElement('br'), `Rule: ${text(t.rule)}.`);
      list.append(li);
    });
    $('got-by').hidden = missed.length === 0;
    $('again').focus({ preventScroll: true });
    setTimeout(() => { if (mode === 'end') stage.celebrate(); }, 1500);
  }

  function quit() { live = false; $('brief').hidden = true; $('tell').hidden = true; setMode('title'); stage.tone = 0xffe71f; $('play').focus({ preventScroll: true }); }

  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('go').addEventListener('click', begin);
  $('quit').addEventListener('click', quit);
  $('leave').addEventListener('click', () => { setMode('title'); document.getElementById('agent').scrollIntoView({ behavior: 'smooth' }); });
  $('sound').addEventListener('click', () => {
    sound.on = !sound.on;
    sound.wake();
    $('sound').textContent = sound.on ? 'Sound on' : 'Sound off';
    $('sound').setAttribute('aria-pressed', String(sound.on));
  });
  document.addEventListener('keydown', (e) => {
    if (mode !== 'game') return;
    if (e.key === 'Escape') { quit(); return; }
    if (!live || (e.target.closest('button') && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const l = floor.step(e.key === 'ArrowRight' ? 1 : -1);
      if (l) $('read').textContent = l.t.text;
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!floor.aimed) floor.step(1);
      strike();
    }
  });

  $('play').disabled = false;

  return {
    strike,
    point(l) { if (live) floor.aimed = l; },
    tick(dt) {
      if (mode !== 'game') return;
      if (note > 0) { note -= dt; if (note <= 0) $('tell').hidden = true; }
      if (!live || floor.left) return;
      rest += dt;
      if (rest < 1.9) return;
      if (round < 2) brief(round + 1); else finish();
    },
  };
}
