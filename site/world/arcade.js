// The game floor: a belt of tickets, the rules on the wall, a scanner and the build at the end.
import * as T from '../vendor/three.js';
import { INK, WHITE, RED, BLUE, GREEN, YELLOW, GREY, calm, clamp, lerp, ease, pop, damp, mesh, box, group, card, dispose, robot, sound } from './kit.js';

const BLOCKS = [BLUE, WHITE, YELLOW, GREEN];

export function arcade(root, pieces) {
  const g = group(root);
  g.visible = false;
  let tall = false, on = false, flash = 0, jolt = 0;
  const size = () => (tall
    ? { w: 4.1, h: 2.5, start: -7, end: 2.8, gap: 4.7, build: 4.2, scan: -2.6 }
    : { w: 4.3, h: 2.6, start: -11, end: 6, gap: 4.9, build: 7.4, scan: -5.5 });

  // ---------- rules on the wall ----------

  let rules = [];
  function setRules(list) {
    rules.forEach((r) => dispose(r.g));
    const many = list.length > 1;
    rules = list.map((r, i) => {
      const p = group(g);
      const w = many ? (tall ? 3.9 : 2.95) : tall ? 7 : 7.4, h = many ? (tall ? 1.55 : 1.9) : 1.9;
      const face = card(p, { w, h, title: r.text, size: many ? (tall ? 88 : 108) : 74, px: 900, middle: true });
      const back = card(p, { w, h, title: `Rule ${i + 1}`, size: many ? 170 : 90, px: 600, middle: true, paper: '#141414', ink: '#fff' });
      face.position.z = 0.09;
      back.position.z = -0.09;
      back.rotation.y = Math.PI;
      const x = !many ? (tall ? 0 : -1) : tall ? (i % 2 ? 2.05 : -2.05) * (i === 4 ? 0 : 1) : (i - 2) * 3.13 - 0.9;
      const y = tall ? (many ? 11.1 - Math.floor(i / 2) * 1.82 : 8.6) : 7.55;
      const wx = tall ? x + 0.55 : x;
      p.position.set(wx, 16, -5.6);
      return { id: r.id, text: r.text, g: p, face, x: wx, y, t: -i * 0.09, down: false, peek: 0, turn: 0, hot: 0 };
    });
  }
  const turnDown = (down) => rules.forEach((r) => { r.down = down; });
  /** Turns one rule back over for a moment. */
  function peek(id, seconds = 2.6) { const r = rules.find((x) => x.id === id); if (r) { r.peek = seconds; r.hot = 1; } }

  // ---------- the build ----------

  const build = group(g);
  const hull = group(build);
  mesh(box(2.7, 4, 3, 0.2), INK, hull, 0, 2, 0);
  mesh(box(0.2, 2.9, 2, 0.06), YELLOW, hull, -1.36, 2.2, 0);
  mesh(box(0.2, 2.6, 1.75, 0.04), new T.MeshBasicMaterial({ color: 0x000000 }), hull, -1.4, 2.2, 0);
  const sign = card(hull, { w: 2.1, h: 0.85, title: 'Build', size: 270, px: 420, middle: true });
  sign.position.set(0, 3.2, 1.58);
  const lamp = mesh(new T.SphereGeometry(0.28, 24, 18), new T.MeshStandardMaterial({ color: GREY, roughness: 0.3 }), hull, 0, 1.9, 1.5);
  let stack = [];
  const seat = (i) => [(i % 2 ? 0.66 : -0.66), 4.36 + Math.floor(i / 2) * 0.72];
  function addBlock(bad) {
    const i = stack.length;
    const [x, y] = seat(i);
    const b = mesh(box(1.25, 0.68, 1.5, 0.12), BLOCKS[i % BLOCKS.length], build, x, y + 5, 0);
    stack.push({ b, y, vy: 0, bad });
  }
  function breakBuild() {
    jolt = 1; flash = 1.6;
    const gone = stack.splice(Math.max(0, stack.length - 2));
    for (const s of gone) {
      build.remove(s.b);
      s.b.geometry.dispose();
    }
    pieces.confetti(build.position.x, 4.6, build.position.z + 0.6, 46, [INK, INK, RED, 0x555555]);
    sound.crash();
  }
  function clearBuild() { stack.forEach((s) => { build.remove(s.b); s.b.geometry.dispose(); }); stack = []; }

  // ---------- the scanner: only there once Overruled is switched on ----------

  const scanner = group(g, 0, -8, -4.4);
  mesh(box(0.5, 5, 0.5, 0.12), INK, scanner, 0, 2.5, -1.5);
  mesh(box(0.7, 0.7, 3.6, 0.16), INK, scanner, 0, 4.75, 0);
  const tag = card(scanner, { w: 3.1, h: 0.95, title: 'Overruled', size: 190, px: 620, middle: true });
  tag.position.set(0, 4.75, 1.9);
  const beam = new T.Mesh(new T.BoxGeometry(0.05, 3.3, 2.4), new T.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0.55, depthWrite: false }));
  beam.position.y = 2.75;
  scanner.add(beam);
  const bot = robot(g);
  let scanning = false, alarm = 0;

  // ---------- tickets ----------

  let line = [], speed = 1.3, moving = false, onScan = () => {}, onEnd = () => {}, aimed = null;

  /** Puts a round's tickets on the belt, all out of view. */
  function queue(tickets) {
    clearLine();
    const s = size();
    line = tickets.map((t, i) => {
      const c = card(g, { w: s.w, h: s.h, title: t.text, size: 112, px: 760 });
      c.position.set(s.start - i * s.gap, 2.5, -4.4);
      c.visible = false;
      return { t, c, x: s.start - i * s.gap, scanned: false, struck: false, lift: 0 };
    });
  }
  function clearLine() { line.forEach((l) => dispose(l.c)); line = []; aimed = null; }
  const seen = (l) => !l.struck && l.x > size().start + (tall ? 2.2 : 2.6) && l.x < size().end - 0.7;

  const V = new T.Vector3();
  /** The ticket under a screen point, if any. A small margin makes it kind to thumbs. */
  function pick(nx, ny, camera) {
    let best = null, near = Infinity;
    for (const l of line) {
      if (!seen(l)) continue;
      V.copy(l.c.position).project(camera);
      const cx = V.x, cy = V.y;
      V.copy(l.c.position); V.x += size().w / 2; V.y += size().h / 2;
      V.project(camera);
      const hw = Math.abs(V.x - cx) * 1.08, hh = Math.abs(V.y - cy) * 1.25;
      const d = Math.abs(nx - cx);
      if (d < hw && Math.abs(ny - cy) < hh && d < near) { best = l; near = d; }
    }
    return best;
  }
  /** For the keyboard: the ticket closest to the build, or the one beside the current target. */
  function step(dir) {
    const list = line.filter(seen).sort((a, b) => b.x - a.x);
    if (!list.length) { aimed = null; return null; }
    const i = list.indexOf(aimed);
    aimed = i < 0 ? list[0] : list[clamp(i - dir, 0, list.length - 1)];
    return aimed;
  }

  function smash(l) {
    pieces.shatter(l.c);
    line.splice(line.indexOf(l), 1);
    if (aimed === l) aimed = null;
    dispose(l.c);
  }

  function update(dt, time) {
    g.visible = on || scanner.position.y > -7.5;
    if (!g.visible) return;
    const s = size();
    build.position.x = s.build;
    build.position.z = -4.4;
    const shut = on ? 0 : -14;
    build.position.y = damp(build.position.y, shut, 5, dt);

    for (const r of rules) {
      r.t += dt;
      const k = calm ? 1 : pop(r.t, 0, 0.5);
      r.peek = Math.max(0, r.peek - dt);
      r.hot = damp(r.hot, r.peek > 0 ? 1 : 0, 6, dt);
      r.turn = damp(r.turn, r.down && r.peek <= 0 ? Math.PI : 0, 8, dt);
      r.g.position.set(r.x, on ? lerp(16, r.y, k) : damp(r.g.position.y, 17, 5, dt), -5.6 + r.hot * 1.1);
      r.g.rotation.y = r.turn;
      r.g.scale.setScalar(1 + r.hot * (tall ? 0.06 : 0.14));
    }

    if (moving) {
      for (const l of [...line]) {
        if (l.struck) continue;
        l.x += speed * dt;
        if (scanning && !l.scanned && l.x > s.scan) { l.scanned = true; alarm = l.t.breaks ? 1.1 : 0; if (l.t.breaks) l.c.userData.redraw({ tag: 'Breaks a rule', tagScale: 1.9 }); onScan(l); }
        if (l.x > s.end + 1.2) { line.splice(line.indexOf(l), 1); if (aimed === l) aimed = null; dispose(l.c); if (l.t.breaks) breakBuild(); else { addBlock(); sound.slide(); } onEnd(l); }
      }
    }
    for (const l of line) {
      l.lift = damp(l.lift, l === aimed && !l.struck ? 1 : 0, 14, dt);
      const into = ease(l.x, s.end - 0.7, s.end + 1.1);
      l.c.visible = l.x > s.start - 1.5;
      l.c.position.set(l.x, 2.48 + l.lift * 0.22 - into * 0.2 + (calm ? 0 : Math.abs(Math.sin(l.x * 1.6)) * 0.04), -4.4 + l.lift * 0.4);
      l.c.rotation.y = into * 1.35;
      l.c.scale.setScalar((1 + l.lift * 0.07) * (1 - into * 0.35));
    }

    for (const b of stack) {
      if (calm) { b.b.position.y = b.y; continue; }
      b.vy -= 40 * dt;
      b.b.position.y += b.vy * dt;
      if (b.b.position.y < b.y) { b.b.position.y = b.y; b.vy = b.vy < -3 ? -b.vy * 0.28 : 0; }
    }
    jolt = Math.max(0, jolt - dt * 1.6);
    flash = Math.max(0, flash - dt);
    hull.rotation.z = calm ? 0 : Math.sin(time * 46) * 0.05 * jolt;
    lamp.material.color.setHex(flash > 0 ? RED : moving ? GREEN : GREY);

    alarm = Math.max(0, alarm - dt);
    scanner.position.set(s.scan, damp(scanner.position.y, on && scanning ? 0 : -8, 5, dt), -4.4);
    beam.material.color.setHex(alarm > 0 ? 0xff3030 : 0x7fd0ff);
    beam.material.opacity = 0.4 + (calm ? 0 : Math.sin(time * 9) * 0.12);
    bot.visible = scanner.position.y > -7.5 && !tall;
    bot.position.set(s.scan - 1.45, scanner.position.y, -1.7);
    bot.scale.setScalar(0.62);
    bot.rotation.y = 0.35;
    bot.userData.pose({ time, carry: alarm > 0 ? 1 : 0, look: 0.2 });
  }

  return {
    update, setRules, turnDown, peek, queue, pick, step, smash, clearBuild,
    seen, hopper: () => build.position,
    set tall(v) { tall = v; },
    set on(v) { on = v; if (!v) { clearLine(); moving = false; scanning = false; } },
    get left() { return line.length; },
    set moving(v) { moving = v; },
    set speed(v) { speed = tall ? v * 0.72 : v; },
    set scanning(v) { scanning = v; },
    get aimed() { return aimed; }, set aimed(v) { aimed = v; },
    set onScan(f) { onScan = f; }, set onEnd(f) { onEnd = f; },
    get top() { return 2.48 + size().h / 2; },
  };
}
