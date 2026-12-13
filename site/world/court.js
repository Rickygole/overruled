// The title and the courtroom. Everything here lives around x = 0.
import * as T from '../vendor/three.js';
import { INK, WHITE, RED, BLUE, WOOD, calm, clamp, lerp, ease, pop, damp, mat, mesh, box, rod, group, card, dispose, gavel, robot, letter, sound } from './kit.js';
import { arcade } from './arcade.js';

const LETTER = 2.28, CAP = LETTER * 0.7;

export function court(scene, glyphs, pieces) {
  const root = group(scene);
  let mode = 'title';
  let tall = false;
  let shake = 0;

  // ---------- letters ----------

  const word = group(root);
  const letters = [...'OVERRULED'].map((c, i) => {
    const m = mesh(letter(glyphs[c], LETTER, 1.15), [mat(WHITE), mat(INK)], word);
    return { m, w: glyphs[c].w * LETTER * 0.97, y: calm ? 0 : 9 + i * 1.5, vy: 0, rz: calm ? 0 : (i % 2 ? 0.5 : -0.5), vz: 0, rx: 0, vx: 0, s: 1, vs: 0, base: 0, x: 0, landed: calm };
  });

  function layout(portrait) {
    tall = portrait;
    const rows = portrait ? [[0, 4, CAP + 0.16], [4, 9, 0]] : [[0, 9, 0]];
    for (const [a, b, y] of rows) {
      let x = -letters.slice(a, b).reduce((s, l) => s + l.w, 0) / 2;
      for (const l of letters.slice(a, b)) { l.x = x + l.w / 2; l.base = y; x += l.w; }
    }
    play.tall = portrait;
  }

  function knock(x, y, force = 1) {
    letters.forEach((l, i) => {
      const d = l.x - x;
      const near = Math.exp(-(d * d) / 5) * force;
      l.vy += near * 8;
      l.vz -= clamp(d, -1.4, 1.4) * near * 4;
      l.vx += near * (i % 2 ? 5 : -5);
      if (Math.abs(d) < l.w * 0.62 && Math.abs(l.base + CAP - y) < 1) l.vs = -11;
    });
  }

  function moveLetters(dt) {
    for (const l of letters) {
      l.vy -= 34 * dt;
      l.y += l.vy * dt;
      if (l.y < 0) {
        if (!l.landed) { l.landed = true; l.vs = -5; if (mode === 'title') shake = Math.max(shake, 0.08); }
        l.y = 0;
        l.vy = l.vy < -2 ? -l.vy * 0.36 : 0;
      }
      for (const [a, v] of [['rz', 'vz'], ['rx', 'vx']]) { l[v] += (-l[a] * 110 - l[v] * 9) * dt; l[a] += l[v] * dt; }
      l.vs += ((1 - l.s) * 260 - l.vs * 13) * dt;
      l.s = Math.max(0.35, l.s + l.vs * dt);
      l.m.position.set(l.x, l.base + l.y, 0);
      l.m.rotation.set(l.rx, 0, l.rz);
      l.m.scale.set(1 + (1 - l.s) * 0.3, l.s, 1);
    }
  }

  // ---------- the belt that brings tickets in ----------

  const belt = group(root, 0, 0, -4.4);
  mesh(box(70, 0.5, 2, 0.2), BLUE, belt, 0, 0.85, 0);
  for (let x = -33; x <= 33; x += 6) mesh(box(0.4, 0.7, 1.4, 0.08), BLUE, belt, x, 0.3, 0);
  const ribs = Array.from({ length: 36 }, (_, i) => mesh(box(0.14, 0.06, 1.8, 0.02), WHITE, belt, i * 2 - 35, 1.11, 0));
  const play = arcade(root, pieces);

  // ---------- one real ruling, acted out above the title ----------

  const example = group(root);
  let act = null, clock = 0;
  function show(run) {
    const day = new Date(`${run.finding.decidedOn}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const rule = run.finding.statement.split(';')[0];
    const build = (w, h, size) => {
      const g = group(example);
      const old = card(g, { w, h, head: `Decided ${day}`, headScale: 1.15, title: rule, px: 1100, size });
      const ticket = card(g, { w, h, head: 'New ticket', headScale: 1.15, band: '#2457ff', title: run.summary, px: 1100, size });
      const slab = card(g, { w: 3.5, h: 1.05, title: 'Conflict', paper: '#c20d15', ink: '#fff', size: 250, px: 700, middle: true });
      return { g, old, ticket, slab };
    };
    act = { wide: build(5.9, 2.95, 88), tall: build(7.3, 2.5, 76), struck: false };
  }
  function moveExample(dt) {
    if (!act) return;
    const on = mode === 'title';
    example.position.y = damp(example.position.y, on ? 0 : 12, 5, dt);
    example.visible = example.position.y < 11;
    act.wide.g.visible = !tall;
    act.tall.g.visible = tall;
    if (on) clock += dt;
    const c = tall ? act.tall : act.wide;
    const a = calm ? 1 : pop(clock, 0.5, 1.1), b = calm ? 1 : ease(clock, 1.5, 2.2);
    const z = -1.6;
    if (tall) {
      c.old.position.set(0, lerp(16, 8.9, a), z);
      c.ticket.position.set(lerp(-14, 0, b), 5.75, z);
      c.slab.position.set(1.9, 4.1, z + 0.5);
    } else {
      c.old.position.set(-3.5, lerp(13, 5.1, a), z);
      c.ticket.position.set(lerp(18, 3.5, b), 5.1, z);
      c.slab.position.set(4.7, 3.15, z + 0.5);
    }
    c.old.rotation.z = 0.015; c.ticket.rotation.z = -0.02;
    if (!act.struck && (calm || clock > 2.9) && on) {
      if (calm) act.struck = true;
      else {
        const t = c.ticket.position;
        strike(t.x, t.y + c.ticket.userData.h / 2, z + 0.4, () => { act.struck = true; act.at = clock; ring(t.x, t.y, false, z + 0.6); pieces.confetti(t.x, t.y, 0, 22, [WHITE, RED, INK]); });
      }
    }
    const k = !act.struck ? 0 : calm ? 1 : pop(clock, act.at, act.at + 0.4);
    for (const x of [act.wide, act.tall]) { x.slab.visible = k > 0.01; x.slab.scale.setScalar(Math.max(0.01, k)); x.slab.rotation.z = -0.07; }
  }

  // ---------- the gavel and how it strikes ----------

  const hammer = gavel(root);
  const { reach, half } = hammer.userData;
  const aim = { x: 2, y: 8, z: 0, r: -0.75, s: 1 };
  hammer.position.set(8, 12, 0);
  hammer.rotation.z = -0.75;
  let blow = null;

  /** Brings the head down on a point. `hit` runs at the moment of contact. */
  function strike(x, y, z, hit) {
    if (blow && !blow.done) return false;
    if (calm) { hit(); return true; }
    blow = { t: 0, x, y, z, hit, done: false, from: hammer.position.clone(), r0: hammer.rotation.z };
    return true;
  }

  function moveHammer(dt, time) {
    const s = hammer.scale.x;
    if (blow) {
      const b = blow;
      b.t += dt;
      const tx = b.x + reach * s, ty = b.y + half * s;
      const go = ease(b.t, 0, 0.17), fall = clamp((b.t - 0.15) / 0.1);
      if (!b.done) {
        hammer.position.set(lerp(b.from.x, tx, go), lerp(b.from.y, ty + 0.4, go) - 0.4 * fall, lerp(b.from.z, b.z, go));
        hammer.rotation.z = lerp(lerp(b.r0, -1.15, go), 0, fall * fall);
        if (fall >= 1) { b.done = true; b.t = 0; sound.knock(); shake = 0.34; b.hit(); }
      } else if (b.t > 0.16) blow = null;
      return;
    }
    hammer.position.x = damp(hammer.position.x, aim.x, 9, dt);
    hammer.position.y = damp(hammer.position.y, aim.y + Math.sin(time * 1.8) * (mode === 'title' ? 0.08 : 0), 9, dt);
    hammer.position.z = damp(hammer.position.z, aim.z, 9, dt);
    hammer.rotation.z = damp(hammer.rotation.z, aim.r, 9, dt);
    hammer.scale.setScalar(damp(s, aim.s, 8, dt));
  }

  // ---------- a ring of force on each hit ----------

  const wave = new T.Mesh(new T.RingGeometry(0.86, 1, 64), new T.MeshBasicMaterial({ color: WHITE, transparent: true, side: T.DoubleSide, depthWrite: false }));
  wave.visible = false;
  root.add(wave);
  let waveT = 1;
  function ring(x, y, flat = false, z = 0.5) {
    wave.position.set(x, y, flat ? 0.9 : z);
    wave.rotation.x = flat ? -Math.PI / 2 : 0;
    waveT = 0;
  }

  // ---------- the podium ----------

  const podium = group(root, 0, 0, 0);
  podium.visible = false;
  const bot = robot(podium);
  let pillars = [], podiumT = 0;
  function crown(scores) {
    pillars.forEach((p) => dispose(p.g));
    podiumT = 0;
    const colors = scores.length > 2 ? [RED, BLUE, WHITE] : [WHITE, BLUE];
    const gap = 4.6;
    pillars = scores.map((s, i) => {
      const height = 1.5 + (s.right / s.of) * 3;
      const x = (i - (scores.length - 1) / 2) * gap;
      const g = group(podium, x, -height - 1, 0);
      mesh(box(4, height, 3, 0.16), colors[i], g, 0, height / 2, 0);
      const plate = card(g, { w: 3.6, h: 1.25, title: s.name, body: `${s.right} of ${s.of} caught`, px: 800, size: 112, middle: true });
      plate.position.set(0, height - 0.75, 1.55);
      return { g, height, x };
    });
    podium.visible = true;
  }

  function movePodium(dt, time) {
    if (!podium.visible) return;
    podiumT += dt;
    if (mode !== 'end') {
      podium.position.y = damp(podium.position.y, -8, 5, dt);
      if (podium.position.y < -7.5) podium.visible = false;
      return;
    }
    podium.position.y = 0;
    pillars.forEach((p, i) => { p.g.position.y = lerp(-p.height - 1, 0, calm ? 1 : pop(podiumT, 0.25 + i * 0.28, 0.95 + i * 0.28)); });
    const b = pillars[1];
    bot.position.set(b.x, b.g.position.y + b.height, 0);
    bot.userData.pose({ time, carry: 0.5 + Math.sin(time * 5) * 0.5, happy: 1 });
  }

  // ---------- public ----------

  layout(false);

  return {
    root, layout, show, crown, play,
    get shake() { return shake; },
    tone: 0xffe71f,
    set mode(m) { mode = m; play.on = m === 'game'; },
    get mode() { return mode; },
    /** On the title, a click brings the gavel down wherever you point. */
    slam(x) {
      const row = tall ? CAP * 2 + 0.16 : CAP;
      return strike(x, row, 0, () => { knock(x, row); ring(x, 0.1, true); pieces.confetti(x, row, 0.6, 22, [WHITE, RED, INK]); });
    },
    /** In the game, the gavel lands on one ticket. False while it is still in the air. */
    hit(l, then) {
      const p = l.c.position;
      const went = strike(p.x, p.y + 0.5, p.z + 0.5, () => { ring(p.x, p.y, false, p.z + 0.4); play.smash(l); then(); });
      if (went) l.struck = true;
      return went;
    },
    celebrate() {
      const p = pillars[0];
      strike(p.x, p.height, 0, () => pieces.confetti(p.x, p.height + 0.4, 0.8, 110));
    },
    shot() {
      if (mode === 'game') return tall ? { at: [0.6, 5.1, -4.4], w: 9.3, h: 14.6, dir: [0, 0.1, 1] } : { at: [0, 4.15, -4.4], w: 18.4, h: 10.4, dir: [0, 0.13, 1] };
      if (mode === 'end') return tall ? { at: [0, 3.9, 0], w: 11.5, h: 9, dir: [0.15, 0.2, 1], shift: [0, -0.3] } : { at: [0, 4, 0], w: 19, h: 11.4, dir: [-0.25, 0.2, 1], shift: [-0.2, 0] };
      return tall ? { at: [0, 4.15, 0], w: 8.6, h: 17, dir: [0.05, 0.16, 1], shift: [0, -0.04] } : { at: [0, 2.7, 0], w: 15.4, h: 10.4, dir: [0.05, 0.2, 1] };
    },
    update(dt, time, pointer) {
      shake = calm ? 0 : Math.max(0, shake - dt * 1.1);
      const title = mode === 'title';
      word.position.y = damp(word.position.y, title ? 0 : -5.5, 5, dt);
      word.visible = word.position.y > -5.3;
      belt.position.y = damp(belt.position.y, mode === 'end' ? -6 : 0, 5, dt);

      if (title) Object.assign(aim, { x: clamp(pointer.wx - (tall ? 2.7 : 0), tall ? -3.4 : -6.5, tall ? 2 : 6.5) + reach * 0.5, y: (tall ? CAP * 2 + half * 0.36 + 0.2 : CAP + half * 0.5 + 0.35), z: 0.6, r: -0.35, s: tall ? 0.36 : 0.5 });
      else if (mode === 'game') {
        const t = play.aimed;
        const s = 0.5;
        Object.assign(aim, { x: (t ? t.x : clamp(pointer.wx, tall ? -3 : -7, tall ? 2 : 5)) + reach * s, y: play.top + half * s + 0.5, z: -3.4, r: -0.42, s });
      } else Object.assign(aim, { x: (pillars[0]?.x ?? 0) + reach, y: 8.2, z: 0, r: -0.5, s: 1 });

      const roll = calm && title ? 0 : dt * 1.7;
      ribs.forEach((r) => { r.position.x += roll; if (r.position.x > 35) r.position.x -= 72; });

      moveLetters(Math.min(dt, 0.03));
      moveHammer(dt, time);
      moveExample(dt);
      play.update(dt, time);
      movePodium(dt, time);

      waveT += dt * 2.6;
      wave.visible = waveT < 1 && !calm;
      if (wave.visible) { wave.scale.setScalar(0.6 + ease(waveT) * 5.5); wave.material.opacity = 1 - waveT; }
    },
  };
}
