// The title and the courtroom. Everything here lives around x = 0.
import * as T from '../vendor/three.js';
import { INK, WHITE, RED, BLUE, WOOD, calm, clamp, lerp, ease, pop, damp, mesh, box, rod, group, card, dispose, gavel, robot, letter, sound } from './kit.js';

const LETTER = 2.28, CAP = LETTER * 0.7;

export function court(scene, glyphs, pieces) {
  const root = group(scene);
  let mode = 'title';
  let tall = false;
  let shake = 0;

  // ---------- letters ----------

  const word = group(root);
  const letters = [...'OVERRULED'].map((c, i) => {
    const m = mesh(letter(glyphs[c], LETTER, 0.95), INK, word);
    return { m, w: glyphs[c].w * LETTER * 0.97, y: calm ? 0 : 9 + i * 1.5, vy: 0, rz: calm ? 0 : (i % 2 ? 0.5 : -0.5), vz: 0, rx: 0, vx: 0, s: 1, vs: 0, base: 0, x: 0, landed: calm };
  });

  function layout(portrait) {
    tall = portrait;
    const rows = portrait ? [[0, 4, CAP + 0.16], [4, 9, 0]] : [[0, 9, 0]];
    for (const [a, b, y] of rows) {
      let x = -letters.slice(a, b).reduce((s, l) => s + l.w, 0) / 2;
      for (const l of letters.slice(a, b)) { l.x = x + l.w / 2; l.base = y; x += l.w; }
    }
    bench.scale.x = portrait ? 0.5 : 1;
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
  let riders = [];
  function load(titles) {
    riders = titles.map((title, i) => {
      const c = card(belt, { w: 2.9, h: 1.9, title, px: 420, size: 108 });
      c.position.set(i * 6.2 - 34, 2.12, 0);
      return c;
    });
  }

  // ---------- the bench ----------

  const bench = group(root, 0, -4, 0);
  mesh(box(13.4, 1.15, 2.2, 0.16), INK, bench, 0, 0.57, 0);
  mesh(box(13.8, 0.16, 2.5, 0.07), WOOD, bench, 0, 1.14, 0);
  const block = group(root, 0, -4, 2.5);
  mesh(box(5, 0.35, 1.8, 0.12), WOOD, block, 0.4, 0.17, 0);
  mesh(rod(0.75, 0.16), INK, block, -0.35, 0.42, 0);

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

  // ---------- the two cards of a round ----------

  let ticket = null, rule = null;
  const leaving = [];
  const spots = () => (tall
    ? { w: 5.5, h: 4, t: [0, 7.62], r: [0, 3.36] }
    : { w: 6, h: 3.8, t: [-3.2, 3.2], r: [3.2, 3.2] });

  function deal(t) {
    clear();
    const s = spots();
    const size = tall ? 70 : 62;
    ticket = card(root, { w: s.w, h: s.h, head: 'Ticket', band: '#2457ff', title: t.summary, body: t.description, size, px: 1200 });
    rule = card(root, { w: s.w, h: s.h, head: `Rule, approved by ${t.decision.approver}`, title: t.decision.statement, size, px: 1200, tag: t.lapsed });
    ticket.userData.t = 0;
    rule.userData.t = 0;
    ticket.position.set(-18, 2, -4);
    rule.position.set(s.r[0], 16, 0);
    sound.slide();
  }

  function clear() {
    for (const c of [ticket, rule, ...leaving.splice(0)]) if (c) dispose(c);
    ticket = rule = null;
  }

  function moveCards(dt, time, pointer) {
    const s = spots();
    if (ticket) {
      const u = ticket.userData; u.t += dt;
      const k = calm ? 1 : ease(u.t, 0, 0.62);
      ticket.position.set(lerp(-15, s.t[0], k), lerp(2, s.t[1], k) + Math.sin(k * Math.PI) * 1.5, lerp(-4, 0, k));
      ticket.rotation.set(0, lerp(-1.5, pointer.x * 0.05, k), Math.sin(k * Math.PI) * -0.25);
    }
    if (rule) {
      const u = rule.userData; u.t += dt;
      const k = calm ? 1 : pop(u.t, 0.3, 0.8);
      rule.position.set(s.r[0], lerp(16, s.r[1], k), 0);
      rule.rotation.set(0, pointer.x * 0.05, (1 - k) * 0.3);
    }
    for (const c of [...leaving]) {
      const u = c.userData; u.t += dt;
      const k = ease(u.t, 0, 0.5);
      c.position.set(lerp(u.x, 2, k) + Math.max(0, u.t - 0.5) * 22, lerp(u.y, 3.1, k) + Math.sin(k * Math.PI) * 1.8, lerp(0, -4.4, k));
      c.rotation.set(0, k * -0.35, Math.sin(k * Math.PI) * 0.2);
      if (u.t > 1.6 || calm) { leaving.splice(leaving.indexOf(c), 1); dispose(c); }
    }
  }

  function overrule(then) {
    const c = ticket;
    if (!c) return;
    strike(c.position.x, c.position.y + 0.4, 0.7, () => {
      pieces.shatter(c);
      ring(c.position.x, c.position.y);
      ticket = null;
      dispose(c);
      then();
    });
  }

  function pass(then) {
    if (!ticket) return;
    Object.assign(ticket.userData, { t: 0, x: ticket.position.x, y: ticket.position.y });
    leaving.push(ticket);
    ticket = null;
    sound.slide();
    setTimeout(then, calm ? 0 : 420);
  }

  // ---------- a ring of force on each hit ----------

  const wave = new T.Mesh(new T.RingGeometry(0.86, 1, 64), new T.MeshBasicMaterial({ color: WHITE, transparent: true, side: T.DoubleSide, depthWrite: false }));
  wave.visible = false;
  root.add(wave);
  let waveT = 1;
  function ring(x, y, flat = false) {
    wave.position.set(x, y, flat ? 0.9 : 0.5);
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
    const colors = [RED, BLUE, WHITE];
    pillars = scores.map((s, i) => {
      const height = 1.3 + (s.right / s.of) * 3;
      const g = group(podium, (i - 1) * 3.5, -height - 1, 0);
      mesh(box(3, height, 3, 0.16), colors[i], g, 0, height / 2, 0);
      const plate = card(g, { w: 2.6, h: 1.05, title: s.name, body: `${s.right} of ${s.of}`, px: 640, size: 150, middle: true });
      plate.position.set(0, height - 0.75, 1.55);
      return { g, height };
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
    bot.position.set(0, b.g.position.y + b.height, 0);
    bot.userData.pose({ time, carry: 0.5 + Math.sin(time * 5) * 0.5, happy: 1 });
  }

  // ---------- public ----------

  layout(false);

  return {
    root, layout, load, deal, clear, overrule, pass, crown,
    get shake() { return shake; },
    set mode(m) { mode = m; if (m !== 'game') clear(); },
    get mode() { return mode; },
    /** On the title, a click brings the gavel down wherever you point. */
    slam(x) {
      const row = tall ? CAP * 2 + 0.16 : CAP;
      return strike(x, row, 0, () => { knock(x, row); ring(x, 0.1, true); pieces.confetti(x, row, 0.6, 22, [WHITE, RED, INK]); });
    },
    celebrate() {
      const p = pillars[0];
      strike(-3.5, p.height, 0, () => pieces.confetti(-3.5, p.height + 0.4, 0.8, 110));
    },
    shot() {
      if (mode === 'game') return tall ? { at: [0, 4.75, 0], w: 5.9, h: 12.9, dir: [0, 0.1, 1] } : { at: [0, 2.72, 0], w: 12.9, h: 7.3, dir: [0, 0.14, 1] };
      if (mode === 'end') return tall ? { at: [0, 3.2, 0], w: 11, h: 9, dir: [0.15, 0.3, 1], shift: [0, -0.24] } : { at: [0, 3.1, 0], w: 18, h: 9.8, dir: [-0.25, 0.3, 1], shift: [-0.2, 0] };
      return tall ? { at: [0, 2.2, 0], w: 8.6, h: 13.5, dir: [0.05, 0.22, 1], shift: [0, -0.04] } : { at: [0, 2.75, 0], w: 15.4, h: 9.6, dir: [0.05, 0.2, 1] };
    },
    update(dt, time, pointer) {
      shake = calm ? 0 : Math.max(0, shake - dt * 1.1);
      const title = mode === 'title';
      word.position.y = damp(word.position.y, title ? 0 : -5.5, 5, dt);
      word.visible = word.position.y > -5.3;
      belt.position.y = damp(belt.position.y, mode === 'end' ? -6 : 0, 5, dt);
      const up = mode === 'game' ? 0 : -4;
      bench.position.y = damp(bench.position.y, up, 6, dt);
      block.position.y = damp(block.position.y, up, 6, dt);
      bench.visible = block.visible = bench.position.y > -3.8;

      if (title) Object.assign(aim, { x: clamp(pointer.wx, tall ? -3.4 : -6.5, tall ? 3.4 : 6.5) + reach, y: (tall ? CAP * 2 : CAP) + half + 0.9, z: 0, r: -0.62, s: 1 });
      else if (mode === 'game') Object.assign(aim, { x: -0.35 + reach * 0.58, y: 0.5 + half * 0.58, z: 2.5, r: 0, s: 0.58 });
      else Object.assign(aim, { x: -3.5 + reach, y: 8.2, z: 0, r: -0.5, s: 1 });

      const roll = calm ? 0 : dt * 1.7;
      ribs.forEach((r) => { r.position.x += roll; if (r.position.x > 35) r.position.x -= 72; });
      riders.forEach((r) => { r.position.x += roll; if (r.position.x > 34) r.position.x -= riders.length * 6.2; });

      moveLetters(Math.min(dt, 0.03));
      moveHammer(dt, time);
      moveCards(dt, time, pointer);
      movePodium(dt, time);

      waveT += dt * 2.6;
      wave.visible = waveT < 1 && !calm;
      if (wave.visible) { wave.scale.setScalar(0.6 + ease(waveT) * 5.5); wave.material.opacity = 1 - waveT; }
    },
  };
}
