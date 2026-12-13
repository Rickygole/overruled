// The building around everything: an arcade of arches, a floor and haze, all painted from the colour of the sky.
import * as T from '../vendor/three.js';

const SPAN = 8, FROM = -56, COUNT = 42;

/** Light for reflections, drawn once from a small room of lamps. */
export function lights(gl) {
  const room = new T.Scene();
  const lamp = (w, h, x, y, z, v) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(v, v, v), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  room.add(new T.Mesh(new T.BoxGeometry(40, 40, 40), new T.MeshBasicMaterial({ color: 0x8d8a84, side: T.BackSide })));
  lamp(16, 8, -8, 14, 9, 7);
  lamp(5, 16, 17, 5, 5, 4);
  lamp(5, 16, -17, 4, 2, 3);
  lamp(22, 3, 0, 8, 18, 3);
  const maker = new T.PMREMGenerator(gl);
  const map = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return map;
}

export function building(scene) {
  const wall = new T.Shape();
  const w = SPAN / 2, top = 30, r = 2.5, spring = 7.2;
  wall.moveTo(-w, 0); wall.lineTo(-w, top); wall.lineTo(w, top); wall.lineTo(w, 0);
  wall.lineTo(r, 0); wall.lineTo(r, spring);
  for (let i = 1; i <= 24; i += 1) { const a = (i / 24) * Math.PI; wall.lineTo(Math.cos(a) * r, spring + Math.sin(a) * r); }
  wall.lineTo(-r, 0);
  const stone = new T.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.35 });
  const arches = new T.InstancedMesh(new T.ExtrudeGeometry(wall, { depth: 2.4, bevelEnabled: false }), stone, COUNT);
  const foot = new T.InstancedMesh(new T.BoxGeometry(SPAN - r * 2 + 0.5, 0.9, 3.1), stone, COUNT);
  const at = new T.Object3D();
  for (let i = 0; i < COUNT; i += 1) {
    at.position.set(FROM + i * SPAN, 0, -15); at.updateMatrix(); arches.setMatrixAt(i, at.matrix);
    at.position.set(FROM + (i + 0.5) * SPAN, 0.45, -13.8); at.updateMatrix(); foot.setMatrixAt(i, at.matrix);
  }
  for (const m of [arches, foot]) { m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false; scene.add(m); }

  // The floor is opaque, so whatever sinks below it is gone. Shadows are laid over it.
  const plane = new T.PlaneGeometry(700, 400);
  const paint = new T.MeshBasicMaterial();
  const floor = new T.Mesh(plane, paint);
  const shade = new T.Mesh(plane, new T.ShadowMaterial({ opacity: 0.26 }));
  floor.position.set(90, -0.03, 0);
  shade.position.set(90, 0, 0);
  floor.rotation.x = shade.rotation.x = -Math.PI / 2;
  shade.receiveShadow = true;
  scene.add(floor, shade);
  scene.fog = new T.Fog(0xffffff, 20, 60);

  return {
    tint(sky, distance) {
      stone.color.copy(sky).multiplyScalar(0.8);
      paint.color.copy(sky).multiplyScalar(0.93);
      scene.fog.color.copy(sky);
      scene.fog.near = distance + 4;
      scene.fog.far = distance + 58;
    },
  };
}
