// Parts shared by the court and the journey: materials, cards, the gavel, the robot and flying pieces.
import * as T from '../vendor/three.js';

export const INK = 0x141414, WHITE = 0xffffff, YELLOW = 0xffe71f, RED = 0xe3171f, BLUE = 0x2457ff, GREEN = 0x12a150, WOOD = 0xd9924a, GREY = 0xb9b9b9;
const FONT = '"Schibsted Grotesk", "Helvetica Neue", Arial, sans-serif';

export const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** 0 before a, 1 after b, smooth between. */
export const ease = (v, a = 0, b = 1) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const pop = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t === 0 ? 0 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; };
export const damp = (now, to, speed, dt) => (calm ? to : lerp(now, to, 1 - Math.exp(-speed * dt)));

const cache = new Map();
export function mat(color, roughness = 0.42) {
  const key = `${color}-${roughness}`;
  if (!cache.has(key)) cache.set(key, new T.MeshStandardMaterial({ color, roughness }));
  return cache.get(key);
}

export function mesh(geometry, color, parent, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}
export const box = (w, h, d, r = 0.12) => new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const rod = (r, h, seg = 40) => new T.CylinderGeometry(r, r, h, seg);

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}

// ---------- drawn cards ----------

function wrap(ctx, text, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * Paints a paper card. opts: { head, title, body, tag, w, h, paper, band, size }
 * The type shrinks until everything fits, so long tickets are never cut off.
 */
function paint(canvas, o) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, pad = W * 0.06;
  const px = W / 1000;
  ctx.fillStyle = o.paper ?? '#fff';
  ctx.fillRect(0, 0, W, H);
  let top = pad * 0.9;
  if (o.head) {
    const bar = 92 * px * (o.headScale ?? 1);
    ctx.fillStyle = o.band ?? '#141414';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillStyle = o.bandText ?? '#fff';
    ctx.font = `700 ${40 * px * (o.headScale ?? 1)}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(o.head, pad, bar / 2 + 2 * px);
    top = bar + pad * 0.75;
  }
  const foot = o.tag ? 96 * px * (o.tagScale ?? 1) : 0;
  const room = H - top - pad * 0.7 - foot;
  let size = (o.size ?? 66) * px, title, body, tl, bl, total;
  for (; ; size *= 0.94) {
    title = size;
    body = size * 0.76;
    ctx.font = `800 ${title}px ${FONT}`;
    tl = o.title ? wrap(ctx, o.title, W - pad * 2) : [];
    ctx.font = `500 ${body}px ${FONT}`;
    bl = o.body ? wrap(ctx, o.body, W - pad * 2) : [];
    total = tl.length * title * 1.14 + (bl.length ? title * 0.45 : 0) + bl.length * body * 1.32;
    if (total <= room || size < 18 * px) break;
  }
  ctx.textBaseline = 'top';
  ctx.fillStyle = o.ink ?? '#141414';
  let y = top + (o.middle ? Math.max(0, (room - total) / 2) : 0);
  const line = (text, font, lh) => {
    ctx.font = font;
    const x = o.middle ? (W - ctx.measureText(text).width) / 2 : pad;
    ctx.fillText(text, x, y);
    y += lh;
  };
  for (const t of tl) line(t, `800 ${title}px ${FONT}`, title * 1.14);
  if (bl.length) y += title * 0.45;
  for (const t of bl) line(t, `500 ${body}px ${FONT}`, body * 1.32);
  if (o.tag) {
    ctx.fillStyle = o.tagFill ?? '#e3171f';
    ctx.fillRect(0, H - foot, W, foot);
    ctx.fillStyle = '#fff';
    ctx.font = `750 ${42 * px * (o.tagScale ?? 1)}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(o.tag, pad, H - foot / 2 + 2 * px);
  }
}

let sharp = 1;
export const setSharp = (n) => { sharp = n; };

/** A thick paper card with text on the front. Its origin is its centre. */
export function card(parent, o) {
  const w = o.w ?? 5.2, h = o.h ?? 3.4, d = o.d ?? 0.16;
  const g = group(parent);
  const canvas = document.createElement('canvas');
  canvas.width = o.px ?? 1000;
  canvas.height = Math.round(canvas.width * (h / w));
  paint(canvas, { ...o, w, h });
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = sharp;
  const face = new T.MeshBasicMaterial({ map });
  mesh(box(w + 0.14, h + 0.14, d, 0.07), o.edge ?? INK, g);
  const front = new T.Mesh(new T.PlaneGeometry(w, h), face);
  front.position.z = d / 2 + 0.006;
  g.add(front);
  g.userData = {
    w, h, map,
    redraw(next) { paint(canvas, { ...o, ...next, w, h }); map.needsUpdate = true; },
  };
  return g;
}

export function dispose(g) {
  g.removeFromParent();
  g.traverse((m) => {
    if (!m.isMesh) return;
    m.geometry.dispose();
    if (m.material.map) { m.material.map.dispose(); m.material.dispose(); }
  });
}

// ---------- the gavel: it turns around the end of its handle, so rotation.z swings it ----------

export function gavel(parent) {
  const g = group(parent);
  const reach = 4.1;
  const handle = mesh(rod(0.2, reach, 24), WOOD, g, -reach / 2, 0, 0);
  handle.rotation.z = Math.PI / 2;
  mesh(new T.SphereGeometry(0.3, 24, 16), WOOD, g);
  const head = group(g, -reach, 0, 0);
  mesh(rod(0.86, 2.1), RED, head);
  for (const s of [-1, 1]) {
    mesh(rod(0.98, 0.36), INK, head, 0, s * 1.05, 0);
    mesh(rod(0.9, 0.14), YELLOW, head, 0, s * 0.72, 0);
  }
  g.userData = { reach, half: 1.23 };
  return g;
}

// ---------- the robot ----------

export function robot(parent) {
  const g = group(parent);
  const body = group(g, 0, 1.05, 0);
  mesh(box(1.3, 1.15, 0.95, 0.28), BLUE, body);
  mesh(box(0.62, 0.34, 0.1, 0.05), YELLOW, body, 0, 0.08, 0.47);
  const head = group(body, 0, 1.12, 0);
  mesh(box(1.5, 1.05, 1.05, 0.3), BLUE, head);
  mesh(box(1.18, 0.7, 0.12, 0.06), INK, head, 0, 0, 0.5);
  const eyes = [-0.28, 0.28].map((x) => {
    const e = new T.Mesh(box(0.2, 0.34, 0.06, 0.03), new T.MeshBasicMaterial({ color: YELLOW }));
    e.position.set(x, 0, 0.58);
    head.add(e);
    return e;
  });
  mesh(rod(0.05, 0.45, 12), INK, head, 0, 0.7, 0);
  mesh(new T.SphereGeometry(0.15, 20, 14), RED, head, 0, 0.98, 0);
  const limb = (x, y, parentNode, color, len) => {
    const hip = group(parentNode, x, y, 0);
    mesh(box(0.3, len, 0.34, 0.12), color, hip, 0, -len / 2 + 0.08, 0);
    return hip;
  };
  const legs = [limb(-0.34, 0.55, g, INK, 0.62), limb(0.34, 0.55, g, INK, 0.62)];
  const arms = [limb(-0.82, 0.32, body, BLUE, 0.85), limb(0.82, 0.32, body, BLUE, 0.85)];

  /** walk: distance covered. carry: 0 arms down, 1 arms up. look: turn of the head. */
  g.userData.pose = ({ walk = 0, going = 0, carry = 0, look = 0, time = 0, happy = 0 }) => {
    const swing = Math.sin(walk * 3.4) * going;
    legs[0].rotation.x = swing * 0.8;
    legs[1].rotation.x = -swing * 0.8;
    arms[0].rotation.x = lerp(-swing * 0.7, 0, carry);
    arms[1].rotation.x = lerp(swing * 0.7, 0, carry);
    arms[0].rotation.z = -carry * 2.75;
    arms[1].rotation.z = carry * 2.75;
    body.position.y = 1.05 + Math.abs(Math.cos(walk * 3.4)) * 0.1 * going + Math.sin(time * 2.2) * 0.02;
    head.rotation.y = look;
    head.rotation.z = Math.sin(time * 1.3) * 0.03;
    const blink = time % 3.7 < 0.12 ? 0.12 : 1;
    eyes.forEach((e) => { e.scale.y = happy > 0.5 ? 0.45 : blink; });
  };
  g.userData.pose({});
  return g;
}

// ---------- extruded letters ----------

const area = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;

export function letter(glyph, size, depth) {
  const trace = (path, c) => {
    for (const [op, ...n] of c) {
      const v = n.map((k) => k * size);
      if (op === 'm') path.moveTo(v[0], v[1]);
      else if (op === 'l') path.lineTo(v[0], v[1]);
      else if (op === 'q') path.quadraticCurveTo(v[0], v[1], v[2], v[3]);
      else path.bezierCurveTo(...v);
    }
    return path;
  };
  const all = glyph.c.map((c) => ({ c, a: area(trace(new T.Path(), c).getPoints(8)) }));
  const main = Math.sign(all.reduce((m, x) => (Math.abs(x.a) > Math.abs(m.a) ? x : m)).a);
  const shapes = all.filter((x) => Math.sign(x.a) === main).map((x) => trace(new T.Shape(), x.c));
  all.filter((x) => Math.sign(x.a) !== main).forEach((x) => shapes[0].holes.push(trace(new T.Path(), x.c)));
  const g = new T.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 3, curveSegments: 14 });
  g.translate((-glyph.w * size) / 2, 0, -depth / 2);
  return g;
}

// ---------- flying pieces ----------

export class Pieces {
  constructor(scene) {
    this.scene = scene;
    this.live = [];
    const n = 160;
    this.paper = new T.InstancedMesh(box(0.2, 0.3, 0.04, 0.015), new T.MeshStandardMaterial({ roughness: 0.6 }), n);
    this.paper.frustumCulled = false;
    this.bits = Array.from({ length: n }, () => ({ life: 0, p: new T.Vector3(), v: new T.Vector3(), r: new T.Vector3(), s: new T.Vector3() }));
    this.dummy = new T.Object3D();
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < n; i += 1) { this.paper.setMatrixAt(i, this.dummy.matrix); this.paper.setColorAt(i, new T.Color(WHITE)); }
    scene.add(this.paper);
    this.next = 0;
  }

  /** Breaks a card into a grid of pieces that keep their part of the text. */
  shatter(cardGroup, force = 1) {
    if (calm) return;
    const { w, h } = cardGroup.userData;
    const face = cardGroup.children[1].material;
    const cols = 8, rows = 5, pw = w / cols, ph = h / rows;
    const shared = { front: face.clone(), side: mat(WHITE), left: cols * rows };
    for (let i = 0; i < cols; i += 1) for (let j = 0; j < rows; j += 1) {
      const geo = new T.BoxGeometry(pw * 0.97, ph * 0.97, 0.16);
      const uv = geo.attributes.uv;
      for (let k = 16; k < 20; k += 1) uv.setXY(k, (i + uv.getX(k)) / cols, (j + uv.getY(k)) / rows);
      const s = shared.side;
      const m = new T.Mesh(geo, [s, s, s, s, shared.front, s]);
      m.castShadow = true;
      const lx = (i + 0.5) * pw - w / 2, ly = (j + 0.5) * ph - h / 2;
      m.position.set(lx, ly, 0).applyEuler(cardGroup.rotation).add(cardGroup.position);
      m.rotation.copy(cardGroup.rotation);
      this.scene.add(m);
      const out = 1 + Math.random();
      this.live.push({
        m, shared, life: 2.6 + Math.random() * 0.8,
        v: new T.Vector3(lx * 2.4 * out * force + (Math.random() - 0.5) * 4, (3.5 + ly * 1.6 + Math.random() * 5) * force, (2 + Math.random() * 9) * force),
        r: new T.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
      });
    }
  }

  confetti(x, y, z, count = 70, colors = [RED, BLUE, WHITE, INK, GREEN]) {
    if (calm) return;
    for (let i = 0; i < count; i += 1) {
      const n = this.next = (this.next + 1) % this.bits.length;
      const b = this.bits[n];
      b.life = 2.6 + Math.random();
      b.p.set(x, y, z);
      const a = Math.random() * Math.PI * 2, f = 2 + Math.random() * 6;
      b.v.set(Math.cos(a) * f, 6 + Math.random() * 9, Math.sin(a) * f * 0.7 + 1);
      b.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      b.s.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      this.paper.setColorAt(n, new T.Color(colors[i % colors.length]));
    }
    this.paper.instanceColor.needsUpdate = true;
  }

  update(dt) {
    this.live = this.live.filter((s) => {
      s.life -= dt;
      s.v.y -= 22 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.r.x * dt; s.m.rotation.y += s.r.y * dt; s.m.rotation.z += s.r.z * dt;
      if (s.m.position.y < 0.15 && s.v.y < 0) {
        s.m.position.y = 0.15;
        s.v.set(s.v.x * 0.6, -s.v.y * 0.35, s.v.z * 0.6);
        s.r.multiplyScalar(0.5);
      }
      if (s.life < 0.4) s.m.scale.setScalar(Math.max(0.001, s.life / 0.4));
      if (s.life > 0) return true;
      s.m.removeFromParent();
      s.m.geometry.dispose();
      s.shared.left -= 1;
      if (s.shared.left === 0) s.shared.front.dispose();
      return false;
    });
    let moved = false;
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return;
      moved = true;
      b.life -= dt;
      b.v.y -= 11 * dt;
      b.v.multiplyScalar(1 - 0.9 * dt);
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.06) { b.p.y = 0.06; b.v.set(0, 0, 0); b.s.multiplyScalar(0.8); }
      b.r.addScaledVector(b.s, dt);
      this.dummy.position.copy(b.p);
      this.dummy.rotation.set(b.r.x, b.r.y, b.r.z);
      this.dummy.scale.setScalar(clamp(b.life * 3));
      this.dummy.updateMatrix();
      this.paper.setMatrixAt(i, this.dummy.matrix);
    });
    if (moved) this.paper.instanceMatrix.needsUpdate = true;
  }
}

// ---------- sound: two synthesized knocks, no files ----------

let audio = null;
export const sound = {
  on: true,
  wake() {
    if (!this.on) return;
    audio ??= window.AudioContext ? new AudioContext() : null;
    audio?.resume();
  },
  note(freq, to, time, volume, type = 'sine', delay = 0) {
    if (!this.on || !audio) return;
    const t = audio.currentTime + delay;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + time);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + time);
  },
  knock() { this.note(190, 45, 0.22, 0.5, 'triangle'); this.note(900, 120, 0.05, 0.16, 'square'); },
  crash() { this.note(140, 38, 0.6, 0.4, 'sawtooth'); this.note(90, 30, 0.8, 0.4, 'triangle', 0.05); },
  slide() { this.note(300, 520, 0.14, 0.07); },
  right() { this.note(520, 520, 0.12, 0.12); this.note(780, 780, 0.2, 0.12, 'sine', 0.1); },
  wrong() { this.note(210, 120, 0.35, 0.14, 'sawtooth'); },
};
