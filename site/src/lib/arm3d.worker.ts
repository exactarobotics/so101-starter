// Draws the 3D copy of the leader and follower. It runs in its own thread, so
// drawing never delays the motor commands, even on a computer without a graphics card.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import model from '../assets/arms.glb?url';
import { MOTORS, type Motor } from './arm';
import type { Role } from './usb/session';

// The colours of our own arms, by part (same as tools/arm-pictures).
const PAINT: Record<Role, Record<string, number>> = {
  follower: { base_link: 0xd6cebf, shoulder_link: 0xd6cebf, upper_arm_link: 0xd6cebf, lower_arm_link: 0x7d7a75, wrist_link: 0xe9e4d8, gripper_link: 0xff6a1c, moving_jaw_so101_v1_link: 0xff6a1c },
  leader: { upper_arm_link: 0xaba398, lower_arm_link: 0xaba398 },
};
const ROLES: Role[] = ['follower', 'leader'];
const GREY = 0x6c6d6f, ORANGE = 0xff7020, BLACK = 0x1f2622, GREEN = 0x1fa04a;
// Each motor sits in the part before the joint it turns.
const HOLDS: Record<Motor, string> = { shoulder_pan: 'base_link', shoulder_lift: 'shoulder_link', elbow_flex: 'upper_arm_link', wrist_flex: 'lower_arm_link', wrist_roll: 'wrist_link', gripper: 'gripper_link' };
/** Motor angle (° from the middle, or % open) to the model's joint angle. */
const toModel = (role: Role, m: Motor, v: number) => T.MathUtils.degToRad(m !== 'gripper' ? v : role === 'follower' ? -10 + v * 1.1 : v * 0.45);

interface Joint { turn: T.Object3D; motor: T.MeshStandardMaterial; goal: number; seen: boolean; movedAt: number; ref: number }

export type ToScene =
  | { type: 'start'; canvas: OffscreenCanvas; ratio: number }
  | { type: 'size'; w: number; h: number }
  | { type: 'angle'; role: Role; m: Motor; v: number }
  | { type: 'show'; role: Role; on: boolean }
  | { type: 'turn'; dx: number; dy: number };

async function start(canvas: OffscreenCanvas, ratio: number) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(model);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const paint = (color: number, roughness = 0.55) => new T.MeshStandardMaterial({ color, roughness });
  const world = new T.Group();
  world.rotation.x = -Math.PI / 2; // the model's "up" is z
  scene.add(world);
  const smooth = new Map<T.BufferGeometry, T.BufferGeometry>();
  const arms = {} as Record<Role, { root: T.Object3D; joints: Record<Motor, Joint>; spots: T.Object3D[] }>;
  for (const role of ROLES) {
    const root = gltf.scene.getObjectByName(role)!;
    const joints = {} as Record<Motor, Joint>;
    for (const m of MOTORS) joints[m] = { turn: root.getObjectByName(`${role}-turn-${m}`)!, motor: paint(BLACK, 0.4), goal: 0, seen: false, movedAt: 0, ref: 0 };
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (!smooth.has(o.geometry)) smooth.set(o.geometry, toCreasedNormals(o.geometry, 0.6));
      o.geometry = smooth.get(o.geometry)!;
      o.castShadow = o.receiveShadow = true;
      let named: T.Object3D = o;
      while (!named.name.startsWith(`${role}-`)) named = named.parent!;
      const [, link, part] = named.name.split('-');
      const holder = MOTORS.find((m) => HOLDS[m] === link);
      o.material = part.startsWith('motor') && !part.startsWith('motor_holder') && holder ? joints[holder].motor : paint(part.startsWith('Trigger') ? ORANGE : (PAINT[role][link] ?? GREY));
    });
    root.visible = false;
    world.add(root);
    arms[role] = { root, joints, spots: [root.getObjectByName(`${role}-gripper_frame_link`)!, ...MOTORS.map((m) => joints[m].turn)] };
  }

  const floor = new T.Mesh(new T.PlaneGeometry(6, 6), new T.ShadowMaterial({ opacity: 0.13, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const sun = new T.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-0.16, 1.5, 0.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.1, far: 3 });
  scene.add(sun);

  const camera = new T.PerspectiveCamera(26, 1, 0.05, 10);
  let dirty = true;
  // Where the camera is: around (left/right), up, and how far.
  const target = new T.Vector3();
  let around = 0, up = 0, far = 0;
  function look() {
    camera.position.setFromSphericalCoords(far, Math.PI / 2 - up, around).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    dirty = true;
  }
  function frame() {
    const two = arms.leader.root.visible;
    arms.leader.root.position.set(two ? -0.5 : 0, 0, 0);
    target.set(two ? -0.07 : 0.17, 0.15, 0);
    [around, up, far] = [0.4, 0.23, two ? 1.4 : 0.98];
    look();
  }
  /** Step back when a part of the arm would leave the picture. */
  const spot = new T.Vector3();
  function fit() {
    let edge = 0;
    for (const role of ROLES) {
      if (!arms[role].root.visible) continue;
      for (const o of arms[role].spots) {
        spot.setFromMatrixPosition(o.matrixWorld).project(camera);
        edge = Math.max(edge, Math.abs(spot.x), Math.abs(spot.y));
      }
    }
    if (edge > 0.88 && far < 2.4) {
      far *= 1 + Math.min(0.03, (edge - 0.88) * 0.3);
      look();
    }
  }
  frame();

  let before = performance.now();
  let slow = 0;
  let drawn = false;
  renderer.setAnimationLoop((now) => {
    const step = now - before;
    const k = 1 - Math.exp(-step / 45); // glide between readings
    before = now;
    for (const role of ROLES) {
      if (!arms[role].root.visible) continue;
      for (const m of MOTORS) {
        const j = arms[role].joints[m];
        const gap = j.goal - j.turn.rotation.z;
        if (Math.abs(gap) > 1e-4) {
          j.turn.rotation.z += gap * k;
          dirty = true;
        }
        const color = now - j.movedAt < 350 ? GREEN : BLACK;
        if (j.motor.color.getHex() !== color) {
          j.motor.color.setHex(color);
          dirty = true;
        }
      }
    }
    if (!dirty) {
      slow = 0;
      return;
    }
    dirty = false;
    renderer.render(scene, camera);
    if (!drawn && arms.follower.root.visible && MOTORS.every((m) => arms.follower.joints[m].seen)) {
      drawn = true;
      requestAnimationFrame(() => self.postMessage('drawn'));
    }
    fit();
    // Struggling for a while: draw it simpler, once.
    slow = step > 60 ? slow + 1 : 0;
    if (slow > 12 && renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = sun.castShadow = false;
      renderer.setPixelRatio(1);
      dirty = true;
    }
  });

  return (msg: ToScene) => {
    if (msg.type === 'size') {
      renderer.setSize(msg.w, msg.h, false);
      camera.aspect = msg.w / msg.h;
      camera.updateProjectionMatrix();
      dirty = true;
    } else if (msg.type === 'turn') {
      around -= msg.dx * 0.008;
      up = Math.min(1.45, Math.max(0.03, up + msg.dy * 0.008));
      look();
    } else if (msg.type === 'show') {
      arms[msg.role].root.visible = msg.on;
      for (const m of MOTORS) arms[msg.role].joints[m].seen = false;
      if (msg.role === 'leader') frame();
      dirty = true;
    } else if (msg.type === 'angle') {
      const j = arms[msg.role].joints[msg.m];
      j.goal = toModel(msg.role, msg.m, msg.v);
      if (!j.seen) {
        j.turn.rotation.z = j.goal; // first reading: no glide from zero
        j.ref = msg.v;
        j.seen = dirty = true;
      } else if (Math.abs(msg.v - j.ref) > 0.4) {
        j.ref = msg.v;
        j.movedAt = performance.now();
      }
    }
  };
}

let handle: Promise<(msg: ToScene) => void> | null = null;
self.onmessage = (e: MessageEvent<ToScene>) => {
  const msg = e.data;
  if (msg.type === 'start') {
    handle = start(msg.canvas, msg.ratio);
    handle.then(() => self.postMessage('ready'), () => self.postMessage('failed'));
  } else handle?.then((h) => h(msg), () => undefined);
};
