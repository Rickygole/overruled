// The agent's journey. Nothing here keeps its own clock: every position is worked out from how far you have scrolled.
import * as T from '../vendor/three.js';
import { INK, WHITE, YELLOW, RED, BLUE, GREEN, WOOD, GREY, calm, clamp, lerp, ease, pop, mesh, box, rod, group, card, gavel, robot } from './kit.js';

const DESK = 60, BOOTH = 84, SHELF = 114, GATE = 142, GAP = 3.6, COURT = 190, HOME = 218;
const GATES = ['Rule still in force', 'Both quotes are real', 'They contradict', 'Model is sure enough', 'Same subject', 'Can’t both be true'];
const KEYS = ['status', 'quotes', 'label', 'confidence', 'sharedTag', 'secondPass'];

const SKY = [0xffe71f, 0xff9a3d, 0x7fd0ff, 0xffb3d1, 0xff5a52, 0x6fe09a];

export function journey(scene, runs) {
  const root = group(scene);
  let run = runs[0];

  // ---------- 1. the desk ----------

  const desk = group(root, DESK + 2.6, 0, -1.2);
  mesh(box(3.6, 0.22, 1.9, 0.08), WOOD, desk, 0, 1.5, 0);
  for (const x of [-1.5, 1.5]) for (const z of [-0.7, 0.7]) mesh(box(0.2, 1.4, 0.2, 0.05), INK, desk, x, 0.7, z);
  mesh(box(2, 1.3, 0.16, 0.08), INK, desk, 0, 2.5, -0.4);
  mesh(box(0.4, 0.4, 0.2, 0.05), INK, desk, 0, 1.75, -0.4);
  const lines = Array.from({ length: 5 }, (_, i) => {
    const l = new T.Mesh(box(1, 0.09, 0.03, 0.01), new T.MeshBasicMaterial({ color: [YELLOW, WHITE, 0x7fd0ff][i % 3] }));
    l.position.set(0, 2.94 - i * 0.2, -0.29);
    desk.add(l);
    return l;
  });

  // ---------- 2. the booth ----------

  const booth = group(root, BOOTH + 3, 0, -0.4);
  mesh(box(4.2, 4.6, 2.6, 0.24), INK, booth, 0, 2.3, 0);
  mesh(box(2.9, 0.5, 0.3, 0.1), YELLOW, booth, 0, 1.75, 1.3);
  mesh(box(2.6, 0.2, 0.4, 0.05), INK, booth, 0, 1.75, 1.34);
  const sign = card(booth, { w: 3.5, h: 1.25, title: 'Overruled', body: 'check-conflict', size: 150, px: 800, middle: true });
  sign.position.set(0, 3.4, 1.4);
  const lamp = mesh(new T.SphereGeometry(0.36, 28, 20), new T.MeshStandardMaterial({ color: GREY, roughness: 0.4 }), booth, 0, 4.9, 0);

  // ---------- 3. the shelves: the recorded rules ----------

  const shelf = group(root, SHELF, 0, -3.4);
  const books = [];
  mesh(box(12.6, 0.3, 1.5, 0.08), WOOD, shelf, 0, 0.3, 0);
  for (let row = 0; row < 3; row += 1) {
    const y = 0.45 + row * 2;
    mesh(box(12.6, 0.2, 1.5, 0.06), WOOD, shelf, 0, y + 1.9, 0);
    for (let i = 0; i < 20; i += 1) {
      const tone = [INK, WHITE, BLUE, RED, WHITE, YELLOW][(i * 5 + row * 7) % 6];
      const h = 1.25 + ((i * 7 + row * 3) % 5) * 0.09;
      const b = mesh(box(0.46, h, 1.1, 0.05), tone, shelf, -5.7 + i * 0.6, y + h / 2, 0);
      if ((i * 3 + row) % 11 === 4) b.rotation.z = 0.12;
      books.push(b);
    }
  }
  for (const x of [-6.3, 6.3]) mesh(box(0.26, 6.6, 1.6, 0.08), WOOD, shelf, x, 3.3, 0);
  // The app looked at four decisions for the first ticket. Each one is pulled off a shelf.
  const pulled = [[-4.4, 1], [-1.5, 2], [1.4, 0], [4.3, 1]].map(([x, row], i) => {
    const c = card(root, { w: 2.9, h: 1.9, head: 'Rule', headScale: 1.7, title: '', px: 600, size: 92 });
    c.userData.home = [SHELF + x, 1.3 + row * 2];
    c.userData.out = [[SHELF - 3.1, 5.7], [SHELF + 0.15, 5.7], [SHELF + 3.4, 5.7], [SHELF + 3.4, 3.4]][i];
    return c;
  });

  // ---------- 4. six gates ----------

  const gates = GATES.map((name, i) => {
    const g = group(root, GATE + i * GAP, 0, 0);
    for (const z of [-1.9, 1.9]) mesh(box(0.55, 4.2, 0.55, 0.12), INK, g, 0, 2.1, z);
    mesh(box(0.6, 0.6, 4.4, 0.14), INK, g, 0, 4.3, 0);
    const doors = [-1, 1].map((s) => {
      return mesh(box(0.16, 3.7, 1.56, 0.06), WHITE, g, 0, 1.95, s * 0.8);
    });
    const plate = card(g, { w: 3, h: 1.15, title: name, px: 620, size: 130, middle: true });
    plate.position.set(0, 5.35, 0.6);
    const light = mesh(new T.SphereGeometry(0.3, 24, 18), new T.MeshStandardMaterial({ color: GREY, roughness: 0.4 }), g, 0, 4.35, 2.35);
    return { g, doors, light, x: GATE + i * GAP };
  });
  const track = mesh(box(GAP * 6 + 4, 0.16, 1.5, 0.06), INK, root, GATE + GAP * 2.5, 0.08, 0);
  track.castShadow = false;

  // ---------- 5. the ruling ----------

  const stand = group(root, COURT, 0, 0);
  mesh(box(9.6, 1, 2.4, 0.16), INK, stand, 0, 0.5, 0);
  mesh(box(10, 0.16, 2.7, 0.07), WOOD, stand, 0, 1.04, 0);
  const hammer = gavel(root);
  const slab = card(root, { w: 6.2, h: 1.7, title: 'Conflict', paper: '#c20d15', ink: '#fff', size: 260, px: 900, middle: true });
  const right = card(root, { w: 4.6, h: 3.2, head: 'The rule', title: '', px: 900, size: 74 });

  // ---------- 6. back at work ----------

  const yard = group(root, HOME + 3.6, 0, -1);
  const bricks = Array.from({ length: 10 }, (_, i) => {
    const row = i < 4 ? 0 : i < 7 ? 1 : i < 9 ? 2 : 3;
    const col = i - [0, 4, 7, 9][row];
    const b = mesh(box(1.25, 0.82, 1.2, 0.12), [BLUE, WHITE, RED, YELLOW][(i * 3) % 4], yard, col * 1.32 - 2 + row * 0.66, 0, 0);
    b.userData.y = 0.42 + row * 0.86;
    return b;
  });

  // ---------- the plan and the agent ----------

  const plan = card(root, { w: 4.6, h: 2.75, head: 'The plan', band: '#2457ff', title: '', px: 900, size: 84 });
  const bot = robot(root);

  let changed = false;

  function choose(i) {
    run = runs[i];
    const f = run.finding;
    plan.userData.redraw({ title: run.summary });
    right.userData.redraw({ head: `The rule, ${f.approver}`, title: f.statement, size: 62 });
    pulled.forEach((c, n) => {
      c.visible = n < run.checked;
      c.userData.redraw(n === 0 ? { title: f.statement.split(';')[0], size: 78 } : { title: 'Checked, not broken' });
    });
    changed = false;
    const conflict = run.state === 'conflict';
    slab.userData.redraw(conflict ? {} : { title: 'Left alone', paper: '#fff', ink: '#141414' });
  }
  choose(0);

  const V = new T.Vector3();
  const path = (points, t) => {
    for (let i = 1; i < points.length; i += 1) {
      const [t1, ...b] = points[i], [t0, ...a] = points[i - 1];
      if (t <= t1 || i === points.length - 1) {
        const k = ease(t, t0, t1);
        return V.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k) + Math.sin(k * Math.PI) * (b[3] ?? 0), lerp(a[2], b[2], k));
      }
    }
    return V;
  };
  const tint = (light, color) => light.material.color.setHex(color);

  function update(s, time) {
    const conflict = run.state === 'conflict';
    const stop = conflict ? 99 : KEYS.indexOf(run.finding.stoppedBy);

    // the robot walks between stations
    const walk = [[0, DESK], [0.62, DESK], [1.02, BOOTH], [4.6, BOOTH], [4.61, HOME - 7], [5.12, HOME]];
    let x = HOME, going = 0;
    for (let i = 1; i < walk.length; i += 1) {
      const [t0, a] = walk[i - 1], [t1, b] = walk[i];
      if (s <= t1) { x = lerp(a, b, ease(s, t0, t1)); going = a === b ? 0 : Math.sin(clamp((s - t0) / (t1 - t0)) * Math.PI); break; }
    }
    const back = s > 4.6;
    bot.position.set(x, 0, back ? 0.6 : 1.3);
    bot.rotation.y = lerp(0.25, 1.25, clamp(going * 1.6));
    const carrying = s < 1.3 ? ease(s, 0.12, 0.3) * (1 - ease(s, 1.22, 1.32)) : back ? ease(s, 5.1, 5.25) : 0;
    bot.userData.pose({ time, walk: x, going, carry: carrying, look: s < 0.6 ? 0.25 : 0, happy: s > 5.2 ? 1 : 0 });

    // code appears on the desk screen while it thinks
    lines.forEach((l, i) => { const k = ease(s, 0.02 + i * 0.07, 0.1 + i * 0.07); l.scale.x = Math.max(0.001, k * (1.4 - (i % 3) * 0.35)); });

    // the plan: above the robot, into the booth, past the shelves, through the gates, onto the stand
    const over = [x, 4.95, bot.position.z];
    const inGates = (k) => GATE - 2.6 + k * (GAP * 6 + 2);
    let size = 1, spin = 0;
    if (s < 1.22) {
      plan.position.set(...over);
      size = pop(s, 0.12, 0.3);
      spin = bot.rotation.y * 0.25;
    } else if (s < 2) {
      const p = path([[1.22, BOOTH, 4.95, 1.3], [1.5, BOOTH + 3, 1.8, 1.6, 1.2], [1.72, BOOTH + 3, 1.8, 0]], s);
      plan.position.copy(p);
      size = lerp(1, 0.12, ease(s, 1.22, 1.5)) * (1 - ease(s, 1.5, 1.6));
    } else if (s < 3) {
      const p = path([[2, SHELF, 9, 1], [2.22, SHELF - 1, 2.4, 0.8], [2.8, SHELF - 1, 2.4, 0.8], [3, GATE - 2.6, 2.4, 0, 2.5]], s);
      plan.position.copy(p);
      size = lerp(1, 0.62, ease(s, 2.82, 3));
    } else if (s < 4) {
      let k = ease(s, 3.06, 3.84) * 0.35 + clamp((s - 3.06) / 0.78) * 0.65;
      let px = inGates(k);
      if (stop < 99) {
        const wall = GATE + stop * GAP - 1.7;
        if (px > wall) { const past = px - wall; px = wall - Math.abs(Math.sin(past * 1.5)) * 1.3 * Math.exp(-past * 0.55); }
      }
      plan.position.set(px, 2.3 + (calm ? 0 : Math.sin(time * 3) * 0.05), 0);
      size = 0.62;
      spin = 0.5;
    } else {
      const rise = calm ? 1 : pop(s, 4, 4.16);
      plan.position.set(COURT - 2.6, lerp(-3, 2.55, rise), 0.2);
    }
    if (back !== changed && conflict) {
      changed = back;
      plan.userData.redraw(back ? { head: 'The new plan', title: 'Billing asks the Orders service for the data' } : { title: run.summary });
    }
    if (back) {
      plan.position.set(...over);
      size = pop(s, 5.08, 5.24);
      spin = 0.1;
    }
    plan.visible = size > 0.01;
    plan.scale.setScalar(Math.max(0.01, size));
    plan.rotation.set(0, spin, 0);

    // the booth thinks
    tint(lamp, s > 1.5 && s < 2.2 ? (Math.sin(time * 14) > 0 || calm ? YELLOW : RED) : GREY);
    booth.scale.y = s > 1.5 && s < 2 && !calm ? 1 + Math.sin(time * 22) * 0.012 : 1;

    // rules come off the shelf; the one that matters comes closest
    pulled.forEach((c, i) => {
      const k = calm ? ease(s, 2.2, 2.3) : pop(s, 2.2 + i * 0.07, 2.42 + i * 0.07);
      const { home, out } = c.userData;
      c.position.set(lerp(home[0], out[0], k), lerp(home[1], out[1], k), lerp(-3.4, 0.4, k) + (i === 0 ? ease(s, 2.55, 2.75) * 1.6 : 0));
      const big = i === 0 ? 1 + ease(s, 2.55, 2.75) * 0.22 : 1 - ease(s, 2.55, 2.75) * 0.25;
      c.scale.setScalar(Math.max(0.01, clamp(k * 1.4) * big));
      c.rotation.y = (1 - k) * 2.4;
    });

    // gates
    gates.forEach((g, i) => {
      const passed = i < stop && (s >= 4 || (s > 3 && plan.position.x > g.x - 2));
      const blocked = i === stop && s > 3 && (s >= 4 || plan.position.x > g.x - 3.6);
      const open = i < stop ? (s >= 4 ? 1 : s > 3 ? ease(plan.position.x, g.x - 3, g.x - 1.2) : 0) : 0;
      g.doors.forEach((d) => { d.position.y = 2 - open * 4; d.visible = open < 0.99; });
      // a gate that has done its job sinks out of the way
      const gone = s >= 3.9 ? ease(s, 3.9, 3.96) : s > 3 ? ease(plan.position.x, g.x + 1.4, g.x + 4.2) : 0;
      g.g.position.y = gone * -7;
      g.g.visible = gone < 0.99;
      tint(g.light, passed ? GREEN : blocked ? RED : GREY);
      g.g.position.x = g.x + (blocked && s < 4 && !calm ? Math.sin(time * 40) * 0.02 : 0);
    });

    // the ruling
    const r = calm ? ease(s, 4.06, 4.1) : pop(s, 4.06, 4.22);
    right.position.set(COURT + 2.6, lerp(-3, 2.75, r), 0.2);
    const fall = ease(s, 4.34, 4.42);
    hammer.visible = s > 3.6 && s < 5;
    hammer.position.set(COURT + 4.1, conflict ? lerp(8.6, 7.63, fall) : 8.6, 0.6);
    hammer.rotation.z = conflict ? lerp(-0.85, 0, fall * fall) + ease(s, 4.5, 4.7) * -0.6 : -0.5;
    const hit = calm ? ease(s, 4.36, 4.4) : pop(s, conflict ? 4.41 : 4.3, conflict ? 4.5 : 4.45);
    slab.visible = hit > 0.01;
    slab.position.set(COURT, 5.55, 0.7);
    slab.rotation.z = conflict ? -0.05 * hit : 0;
    slab.scale.setScalar(Math.max(0.01, hit));

    // building starts only now
    bricks.forEach((b, i) => {
      const k = ease(s, 5.22 + i * 0.045, 5.34 + i * 0.045);
      b.position.y = lerp(11, b.userData.y, k * k);
      b.visible = k > 0;
    });
  }

  const shots = (tall) => (tall ? [
    { at: [DESK + 0.75, 3, 0], w: 7.8, h: 8, dir: [0.12, 0.2, 1] },
    { at: [BOOTH + 1.7, 3.2, 0], w: 8, h: 8.4, dir: [-0.25, 0.2, 1] },
    { at: [SHELF, 3.6, -1], w: 12.6, h: 9, dir: [0, 0.16, 1] },
    { at: [0, 3, 0], w: 8, h: 8, dir: [-0.5, 0.36, 1], ride: true },
    { at: [COURT, 4, 0], w: 10.6, h: 9, dir: [0.1, 0.14, 1] },
    { at: [HOME + 1.6, 2.1, 0], w: 9.6, h: 8.6, dir: [0.12, 0.18, 1] },
  ] : [
    { at: [DESK + 0.9, 3.2, 0], w: 8.4, h: 8, dir: [0.35, 0.2, 1] },
    { at: [BOOTH + 1.7, 3.4, 0], w: 9, h: 8.4, dir: [-0.35, 0.2, 1] },
    { at: [SHELF + 0.6, 3.7, -1], w: 17, h: 9.8, dir: [0.1, 0.16, 1] },
    { at: [0, 3.1, 0], w: 12, h: 8.6, dir: [-0.5, 0.36, 1], ride: true },
    { at: [COURT, 4, 0], w: 11.4, h: 9.6, dir: [0.16, 0.14, 1] },
    { at: [HOME + 1.8, 3.4, 0], w: 9.4, h: 8.8, dir: [0.3, 0.2, 1] },
  ]).map((v) => (v.ride ? { ...v, at: [clamp(plan.position.x, GATE - 2, GATE + GAP * 5 + 1) + 1.2, v.at[1], 0] } : v));

  /** The ground colour of each station. Only a conflict turns the court red. */
  const ground = (i) => (i === 4 && run.state !== 'conflict' ? 0xd9c7ff : SKY[i]);

  return { root, update, choose, shots, ground };
}
