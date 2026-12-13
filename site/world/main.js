// Draws one world for the whole page: the courtroom at the top, then the agent's journey as you scroll.
import * as T from '../vendor/three.js';
import { calm, clamp, lerp, ease, damp, setSharp, Pieces, sound } from './kit.js';
import { court } from './court.js';
import { journey } from './journey.js';
import { game } from './game.js';
import { building, lights } from './set.js';

const html = document.documentElement;
const top = document.querySelector('[data-court]');
const canvas = document.querySelector('[data-world]');
const steps = [...document.querySelectorAll('[data-step]')];
const json = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(path); return r.json(); });

function flat() { html.classList.add('flat'); }

async function open() {
  let gl;
  try {
    gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch { flat(); return; }

  const [glyphs, tickets, demo, arcade] = await Promise.all([
    json('data/letters.json'), json('data/tickets.json'), json('data/demo.json'), json('data/game.json'),
    document.fonts.load('800 40px "Schibsted Grotesk"'),
  ]);

  gl.outputColorSpace = T.SRGBColorSpace;
  gl.shadowMap.enabled = true;
  setSharp(Math.min(8, gl.capabilities.getMaxAnisotropy()));

  const scene = new T.Scene();
  const sky = new T.Color(0xffe71f);
  scene.background = sky;
  const camera = new T.PerspectiveCamera(32, 1, 0.5, 260);
  scene.add(new T.HemisphereLight(0xffffff, 0xffe9c4, 0.75));
  const sun = new T.DirectionalLight(0xfff6e6, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -9, near: 1, far: 70 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  scene.environment = lights(gl);
  scene.environmentIntensity = 0.75;
  const around = building(scene);

  const pieces = new Pieces(scene);
  const hall = court(scene, glyphs, pieces);
  hall.load(tickets.tickets.filter((t) => t.summary.length < 44).slice(0, 12).map((t) => t.summary));
  const trip = journey(scene, demo.runs);

  const pointer = { x: 0, y: 0, wx: 0 };
  let slow = 0, eased = false;
  let wide = 1, high = 1, tall = false, s = 0, down = 0, pose = null;

  function size() {
    wide = canvas.clientWidth;
    high = canvas.clientHeight;
    tall = wide / high < 0.95;
    gl.setPixelRatio(Math.min(window.devicePixelRatio, eased ? 0.8 : tall ? 2 : 1.75));
    gl.setSize(wide, high, false);
    camera.aspect = wide / high;
    hall.layout(tall);
  }
  new ResizeObserver(size).observe(canvas);
  size();

  // ---------- camera ----------

  const tan = Math.tan((camera.fov * Math.PI) / 360);
  /** Turns "show this much of the world" into a position that works on any screen shape. */
  function place(v) {
    const d = Math.max(v.h / 2 / tan, v.w / 2 / (tan * camera.aspect));
    const n = Math.hypot(...v.dir);
    const shift = v.shift ?? [0, 0];
    return { at: v.at, from: v.at.map((a, i) => a + (v.dir[i] / n) * d), shift };
  }
  const mix = (a, b, k) => ({
    at: a.at.map((v, i) => lerp(v, b.at[i], k)),
    from: a.from.map((v, i) => lerp(v, b.from[i], k)),
    shift: a.shift.map((v, i) => lerp(v, b.shift[i], k)),
  });

  function aimCamera(dt, time) {
    const home = place(hall.shot());
    pose = pose ? mix(pose, home, calm ? 1 : 1 - Math.exp(-6 * dt)) : home;
    let view = pose;
    if (down > 0) {
      const side = tall ? [0, -0.2] : [-0.19, 0];
      const shots = trip.shots(tall).map((v) => place({ ...v, shift: side }));
      const i = clamp(Math.floor(s), 0, 5);
      const there = i < 5 ? mix(shots[i], shots[i + 1], ease(s - i, i === 3 ? 0.88 : 0.7, 1)) : shots[5];
      view = mix(pose, there, ease(down));
    }
    const q = hall.shake * (down > 0.5 ? 0 : 1);
    const px = calm ? 0 : pointer.x * 0.35, py = calm ? 0 : pointer.y * 0.2;
    camera.position.set(view.from[0] + px + Math.sin(time * 71) * q, view.from[1] + py + Math.sin(time * 93) * q, view.from[2]);
    camera.lookAt(...view.at);
    far = Math.hypot(...view.from.map((v, i) => v - view.at[i]));
    camera.setViewOffset(wide, high, wide * view.shift[0], -high * view.shift[1], wide, high);
    pointer.wx = pointer.x * tan * camera.aspect * Math.hypot(...home.from.map((v, i) => v - home.at[i]));
  }

  const look = new T.Vector3();
  let far = 20;
  const a = new T.Color(), b = new T.Color();
  const tone = new T.Color(hall.tone), next = new T.Color();
  function paintSky(dt) {
    tone.lerp(next.setHex(hall.tone), calm ? 1 : 1 - Math.exp(-5 * dt));
    const i = clamp(Math.floor(s), 0, 5);
    a.setHex(trip.ground(i)); b.setHex(trip.ground(Math.min(5, i + 1)));
    sky.copy(a).lerp(b, ease(s - i, i === 3 ? 0.88 : 0.7, 1));
    if (down === 0) sky.copy(tone);
    around.tint(sky, far);
  }

  // ---------- input ----------

  const move = (e) => {
    pointer.x = (e.clientX / wide) * 2 - 1;
    pointer.y = 1 - (e.clientY / high) * 2;
  };
  window.addEventListener('pointermove', move, { passive: true });
  top.addEventListener('click', (e) => {
    if (hall.mode !== 'title' || e.target.closest('a, button')) return;
    move(e);
    sound.wake();
    const half = tan * camera.aspect * Math.hypot(camera.position.x, camera.position.y, camera.position.z);
    hall.slam(clamp(pointer.x * half, tall ? -3.6 : -7, tall ? 3.6 : 7));
  });

  const play = game(top, hall, arcade, tickets.tickets);
  const aimAt = (e) => { move(e); if (hall.mode === 'game') play.point(hall.play.pick(pointer.x, pointer.y, camera)); };
  top.addEventListener('pointermove', aimAt, { passive: true });
  top.addEventListener('pointerdown', (e) => { if (hall.mode !== 'game' || e.target.closest('a, button, [data-card]')) return; aimAt(e); play.strike(); });

  document.querySelectorAll('[data-run]').forEach((btn) => btn.addEventListener('click', () => {
    trip.choose(Number(btn.dataset.run));
    html.dataset.case = btn.dataset.run;
    document.querySelectorAll('[data-run]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.run === btn.dataset.run)));
  }));

  // ---------- loop ----------

  let current = -2;
  function progress() {
    const mid = high * 0.6;
    let v = 0, here = -1;
    steps.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.top < mid) here = i;
      if (r.top < mid) v = i + clamp((mid - r.top) / r.height, 0, 0.9999);
    });
    if (here !== current) { current = here; steps.forEach((el, i) => el.classList.toggle('here', i === here)); }
    return v;
  }

  let last = performance.now(), time = 0, first = true;
  const end = document.querySelector('[data-after]');

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (end.getBoundingClientRect().top < 0) return; // the world is covered
    time += dt;
    down = damp(down, clamp(window.scrollY / (high * 0.85)), 9, dt);
    if (down < 0.001) down = 0;
    s = damp(s, progress(), 7, dt);
    play.tick(dt);
    hall.root.visible = down < 0.98;
    trip.root.visible = down > 0.02;
    if (hall.root.visible) hall.update(dt, time, pointer);
    if (trip.root.visible) trip.update(s, time);
    pieces.update(dt);
    aimCamera(dt, time);
    paintSky(dt);
    const focus = down > 0.5 ? camera.position.x + (camera.getWorldDirection(look).x / -look.z) * camera.position.z : 0;
    sun.target.position.set(focus, 0, 0);
    sun.position.set(focus - 9, 22, 15);
    gl.render(scene, camera);
    // Weak graphics: after a slow second and a half, draw fewer pixels.
    if (time > 3 && !eased) { slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45) { eased = true; size(); } }
    if (first) { first = false; html.classList.add('ready'); }
  }
  requestAnimationFrame(frame);

  if (!calm) setTimeout(() => { if (hall.mode === 'title' && down < 0.1) hall.slam(0); }, 2300);
}

open().catch((e) => { console.error(e); flat(); });
