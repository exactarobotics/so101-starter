// The Simple tasks, run in the browser over USB. Each one is a port of the
// matching sub-command in tasks/so101_task.py, with the same messages, so the
// output box looks the same whichever way the task runs.
import { MOTORS, MOTOR_INFO, fmt, unit, type Motor } from '../arm';
import { Fail, NICE, SPEEDS, sleep, type Speed, type WebArm } from './robot';
import { loadPaths, loadPoses, savePath, savePose, type Pose } from './poses';

export interface TaskIO {
  say(line?: string): void;
  /** Raw text, e.g. "\r" to redraw a line. */
  write(text: string): void;
  /** Shows a button with this label and resolves when it is pressed (or Enter in the output box). */
  enter(label: string): Promise<void>;
  signal: AbortSignal;
  leader: WebArm | null;
}
type V = Record<string, string>;
type Task = (arm: WebArm, v: V, io: TaskIO) => Promise<void>;
type Dir = 'clockwise' | 'anticlockwise';

const AMOUNTS: Record<string, number> = { small: 10, medium: 20, large: 30 };
const DANCES: Record<string, Partial<Record<Motor, number>>[]> = {
  robot: [{ shoulder_pan: 20 }, { shoulder_pan: -20 }, { wrist_flex: 25 }, { wrist_flex: -25 }, { elbow_flex: 15, wrist_flex: 15 }],
  wave: [{ wrist_roll: 40 }, { wrist_roll: -40 }, { wrist_roll: 40, wrist_flex: 15 }, { wrist_roll: -40, wrist_flex: -15 }, { wrist_roll: 0 }],
  disco: [{ shoulder_pan: 25, wrist_roll: 45 }, { shoulder_pan: -25, wrist_roll: -45 }, { shoulder_lift: -10, elbow_flex: 10 }, { gripper: 60 }, { gripper: 10 }],
};

const motor = (s: string): Motor => {
  if (!(MOTORS as readonly string[]).includes(s)) throw new Fail(`“${s}” is not one of the arm's motors.`);
  return s as Motor;
};
const num = (s: string, lo: number, hi: number, what: string) => {
  const n = Number(s);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Fail(`${what} must be between ${lo} and ${hi}.`);
  return n;
};
/** A pose taught right at the end of a joint is moved just inside its safe range. */
const near = (arm: WebArm, p: Pose): Pose => Object.fromEntries((Object.keys(p) as Motor[]).map((m) => [m, arm.reachable(m, p[m]!)]));
const speedOf = (s: string): Speed => (s in SPEEDS ? (s as Speed) : 'slow');
const turned = (start: number, angle: number, d: string) => (d === 'clockwise' ? start + angle : start - angle);
const pad = (s: string, n: number) => s.padEnd(n);
const table = (pos: Partial<Record<Motor, number>>) => (Object.keys(pos) as Motor[]).map((m) => `  ${pad(NICE(m), 22)} ${fmt(pos[m]!, m).padStart(9)}`).join('\n');

function getPose(name: string) {
  const poses = loadPoses();
  if (!poses[name]) {
    const have = Object.keys(poses).sort().join(', ') || 'none yet';
    throw new Fail(`This arm has no saved pose called “${name}”. Its saved poses: ${have}. Teach it first (step 1 on this page, or task 10).`);
  }
  return { ...poses[name] };
}
const home = () => Object.fromEntries(MOTORS.filter((m) => m !== 'gripper').map((m) => [m, 0])) as Partial<Record<Motor, number>>;

const TASKS: Record<string, Task> = {
  'task-positions': async (arm, _v, io) => {
    io.say('Where every motor is now (0° = middle of its range):');
    io.say(table(await arm.positions()));
  },

  'task-rotate': async (arm, v, io) => {
    const m = motor(v.motor);
    const angle = num(v.angle, 0, 180, 'Angle');
    const now = (await arm.positions([m]))[m];
    const goal = turned(now, angle, v.direction);
    io.say('Connected to the follower arm over USB');
    io.say(`${m} is now at ${fmt(now, m)}`);
    arm.check(m, goal);
    io.say(`Turning ${angle}${unit(m)} ${v.direction} → goal ${fmt(goal, m)} (${v.speed})`);
    const r = await arm.move({ [m]: goal }, speedOf(v.speed), io.signal);
    io.say(`Arrived at ${fmt(r.positions[m], m)} in ${r.seconds.toFixed(1)} s ✓`);
  },

  'task-move-two': async (arm, v, io) => {
    const ma = motor(v.motor_a), mb = motor(v.motor_b);
    const aa = num(v.angle_a, 0, 180, 'Angle A'), ab = num(v.angle_b, 0, 180, 'Angle B');
    if (ma === mb) throw new Fail('Choose two different motors.');
    const now = await arm.positions([ma, mb]);
    const ga = turned(now[ma], aa, v.direction_a), gb = turned(now[mb], ab, v.direction_b);
    const together = v.timing === 'start-together' ? 'start' : 'finish';
    io.say(`${pad(ma, 14)} ${fmt(now[ma], ma)} → ${fmt(ga, ma)}  (${aa}${unit(ma)} ${v.direction_a})`);
    io.say(`${pad(mb, 14)} ${fmt(now[mb], mb)} → ${fmt(gb, mb)}  (${ab}${unit(mb)} ${v.direction_b})`);
    arm.check(ma, ga);
    arm.check(mb, gb);
    const t0 = performance.now();
    io.say(`Moving both… ${together === 'finish' ? 'finishing' : 'starting'} together`);
    const r = await arm.move({ [ma]: ga, [mb]: gb }, speedOf(v.speed), io.signal, together);
    io.say(`Arrived after ${((performance.now() - t0) / 1000).toFixed(1)} s: ${ma} ${fmt(r.positions[ma], ma)}, ${mb} ${fmt(r.positions[mb], mb)} ✓`);
  },

  'task-watch': async (arm, v, io) => {
    const m = motor(v.watch_motor);
    const seconds = num(v.seconds, 1, 600, 'Seconds');
    io.say(`${NICE(m)} is now switched OFF. Turn it gently with your fingers.`);
    io.say(`Watching for ${seconds} s… (Stop ends early)`);
    await arm.relax([m]);
    const [lo, hi] = arm.limits(m);
    const end = performance.now() + seconds * 1000;
    try {
      while (performance.now() < end) {
        const val = (await arm.positions([m]))[m];
        const n = Math.max(0, Math.min(30, Math.floor(((val - lo) / Math.max(1e-6, hi - lo)) * 30)));
        io.write(`\r  ${fmt(val, m).padStart(9)}  ${fmt(lo, m)} [${'█'.repeat(n)}${'·'.repeat(30 - n)}] ${fmt(hi, m)}   `);
        await sleep(100, io.signal);
      }
    } finally {
      io.say();
      await arm.stiffen([m]);
      io.say(`${NICE(m)} is ON again and holds at ${fmt((await arm.positions([m]))[m], m)} ✓`);
    }
  },

  'task-speed-test': async (arm, v, io) => {
    const m = motor(v.test_motor);
    const angle = num(v.test_angle, 0, 180, 'Angle');
    const start = (await arm.positions([m]))[m];
    const goal = turned(start, angle, 'clockwise');
    arm.check(m, goal);
    io.say(`${NICE(m)}: ${angle}${unit(m)} out and back at three speeds`);
    const took: number[] = [];
    for (const s of ['slow', 'medium', 'fast'] as Speed[]) {
      const t0 = performance.now();
      await arm.move({ [m]: goal }, s, io.signal);
      await arm.move({ [m]: start }, s, io.signal);
      took.push((performance.now() - t0) / 1000);
      io.say(`  ${pad(s, 7)} ${took.at(-1)!.toFixed(1).padStart(5)} s  (${SPEEDS[s]}${unit(m)}/s)`);
    }
    io.say(`Fast was ${(took[0] / took[2]).toFixed(1)}× quicker than slow ✓`);
  },

  'task-gripper': async (arm, v, io) => {
    const open = num(v.gripper_open, 0, 100, 'Open');
    const now = (await arm.positions(['gripper'])).gripper;
    io.say(`Gripper is ${fmt(now, 'gripper')} open → going to ${open}% (${v.speed})`);
    const r = await arm.move({ gripper: open }, speedOf(v.speed), io.signal);
    io.say(`Gripper now ${fmt(r.positions.gripper, 'gripper')} open ✓`);
  },

  'task-home': async (arm, v, io) => {
    const now = await arm.positions();
    io.say('Going to the home pose: every joint to its middle (0°)');
    io.say(table(now));
    const r = await arm.move(home(), speedOf(v.speed), io.signal);
    io.say(`Home in ${r.seconds.toFixed(1)} s ✓`);
  },

  'task-wave': async (arm, v, io) => {
    const m: Motor = 'wrist_roll';
    const angle = num(v.wave_angle, 0, 180, 'Angle');
    const times = num(v.times, 1, 20, 'Times');
    const centre = (await arm.positions([m]))[m];
    arm.check(m, centre + angle);
    arm.check(m, centre - angle);
    io.say(`Waving hello ${times}× (${angle}° each way)`);
    for (let i = 0; i < times; i++) {
      await arm.move({ [m]: centre + angle }, speedOf(v.speed), io.signal);
      await arm.move({ [m]: centre - angle }, speedOf(v.speed), io.signal);
      io.say(`  wave ${i + 1} 👋`);
    }
    await arm.move({ [m]: centre }, speedOf(v.speed), io.signal);
    io.say('Done ✓');
  },

  'task-nod': async (arm, v, io) => {
    const [m, amp]: [Motor, number] = v.answer === 'no' ? ['shoulder_pan', 25] : ['wrist_flex', 20];
    const times = num(v.times, 1, 20, 'Times');
    const centre = (await arm.positions([m]))[m];
    arm.check(m, centre + amp);
    arm.check(m, centre - amp);
    io.say(`Answering “${v.answer === 'no' ? 'no' : 'yes'}” with ${NICE(m)}, ${times}×`);
    for (let i = 0; i < times; i++) {
      await arm.move({ [m]: centre + amp }, speedOf(v.speed), io.signal);
      await arm.move({ [m]: centre - amp }, speedOf(v.speed), io.signal);
    }
    await arm.move({ [m]: centre }, speedOf(v.speed), io.signal);
    io.say('Done ✓');
  },

  'task-reach': async (arm, v, io) => {
    const d = (AMOUNTS[v.amount] ?? 10) * (v.reach_dir === 'down' ? -1 : 1);
    const now = await arm.positions(['shoulder_lift', 'elbow_flex']);
    io.say(`Reaching ${v.reach_dir === 'down' ? 'down' : 'up'}: shoulder ${fmt(-d)} and elbow ${fmt(d)} together`);
    const r = await arm.move({ shoulder_lift: now.shoulder_lift - d, elbow_flex: now.elbow_flex + d }, speedOf(v.speed), io.signal);
    io.say(`shoulder_lift ${fmt(r.positions.shoulder_lift)}, elbow_flex ${fmt(r.positions.elbow_flex)} ✓`);
  },

  'task-pose-save': async (arm, v, io) => {
    const name = v.pose_name;
    io.say('Hold the arm with one hand, then press “Switch the motors off”.');
    await io.enter('Switch the motors off');
    await arm.relax();
    io.say(`Motors are off. Move the arm to the pose you want, then press “Save as ${name}”.`);
    await io.enter(`Save as ${name}`);
    const pos = await arm.positions();
    await arm.stiffen();
    savePose(name, Object.fromEntries(MOTORS.map((m) => [m, arm.keep(m, pos[m])])));
    io.say(table(pos));
    io.say(`Saved as “${name}” ✓  (motors are on again and holding)`);
  },

  'task-pose-go': async (arm, v, io) => {
    const target = near(arm, getPose(v.pose_name));
    io.say(`Going to “${v.pose_name}”`);
    const r = await arm.move(target, speedOf(v.speed), io.signal);
    io.say(`Arrived in ${r.seconds.toFixed(1)} s ✓`);
  },

  'task-dance': async (arm, v, io) => {
    const steps = DANCES[v.dance] ?? DANCES.robot;
    const base = await arm.positions();
    const planned = steps.map((s) => {
      const t: Partial<Record<Motor, number>> = {};
      for (const m of Object.keys(s) as Motor[]) t[m] = m === 'gripper' ? s[m]! : base[m] + s[m]!;
      for (const m of Object.keys(t) as Motor[]) arm.check(m, t[m]!);
      return t;
    });
    io.say(`Dance “${v.dance}”: ${planned.length} moves at ${v.speed} tempo 💃`);
    for (const [i, t] of planned.entries()) {
      await arm.move(t, speedOf(v.speed), io.signal);
      io.say(`  move ${i + 1}/${planned.length}`);
      await sleep(200, io.signal);
    }
    await arm.move(base, speedOf(v.speed), io.signal);
    io.say('Back where we started ✓');
  },

  'task-square': async (arm, v, io) => {
    const s = AMOUNTS[v.square_size] ?? 10;
    const p0 = await arm.positions(['shoulder_pan', 'shoulder_lift']);
    const corners = [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]];
    const targets = corners.map(([x, y]) => ({ shoulder_pan: p0.shoulder_pan + x, shoulder_lift: p0.shoulder_lift + y }));
    for (const t of targets) for (const m of Object.keys(t) as Motor[]) arm.check(m, t[m as 'shoulder_pan']);
    io.say(`Drawing a ${v.square_size} square (${s}° per side) with the base and shoulder`);
    for (const [i, t] of targets.entries()) {
      await arm.move(t, speedOf(v.speed), io.signal);
      io.say(`  corner ${(i % 4) + 1}`);
    }
    await arm.move(p0, speedOf(v.speed), io.signal);
    io.say('Square done ✓');
  },

  'task-pick-place': async (arm, v, io) => {
    const src = near(arm, getPose(v.pick_pose)), dst = near(arm, getPose(v.place_pose));
    const noGrip = (p: Partial<Record<Motor, number>>) => Object.fromEntries(Object.entries(p).filter(([m]) => m !== 'gripper'));
    const plan: [string, Partial<Record<Motor, number>>][] = [
      ['open the gripper', { gripper: 70 }],
      [`go to “${v.pick_pose}”`, noGrip(src)],
      ['close the gripper on the block', { gripper: 5 }],
      ['lift to home', home()],
      [`go to “${v.place_pose}”`, noGrip(dst)],
      ['open the gripper', { gripper: 70 }],
      ['back home', home()],
    ];
    for (const [, t] of plan) for (const m of Object.keys(t) as Motor[]) arm.check(m, t[m]!);
    for (const [i, [what, t]] of plan.entries()) {
      io.say(`  ${i + 1}. ${what}`);
      await arm.move(t, speedOf(v.speed), io.signal);
    }
    io.say('Block moved ✓');
  },

  'task-waypoints-teach': async (arm, v, io) => {
    const name = v.path_name;
    const count = num(v.waypoint_count, 2, 10, 'Waypoints');
    io.say(`Teaching “${name}”: ${count} waypoints`);
    io.say('Hold the arm with one hand, then press “Switch the motors off”.');
    await io.enter('Switch the motors off');
    await arm.relax();
    const points: Pose[] = [];
    try {
      for (let i = 1; i <= count; i++) {
        io.say(`Move the arm to waypoint ${i}, then press “Save waypoint ${i}”.`);
        await io.enter(`Save waypoint ${i} of ${count}`);
        const pos = await arm.positions();
        // Keep every waypoint just inside the limits, so the path can always be played.
        points.push(Object.fromEntries(MOTORS.map((m) => [m, arm.keep(m, pos[m])])));
        io.say(`Waypoint ${i} of ${count} saved ✓  ` + MOTORS.map((m) => `${MOTOR_INFO[m].name} ${fmt(pos[m], m)}`).join(', '));
      }
    } finally {
      await arm.stiffen().catch(() => {});
    }
    savePath(name, points);
    io.say(`Saved “${name}” with ${count} waypoints ✓  (motors are on again and holding)`);
  },

  'task-waypoints-run': async (arm, v, io) => {
    const paths = loadPaths();
    const points = paths[v.path_name]?.map((p) => Object.fromEntries((Object.keys(p) as Motor[]).map((m) => [m, arm.reachable(m, p[m]!)])) as Pose);
    if (!points?.length) {
      const have = Object.keys(paths).sort().join(', ') || 'none yet';
      throw new Fail(`This arm has no path called “${v.path_name}”. Its paths: ${have}. Teach it first (step 1 on this page).`);
    }
    const times = num(v.times, 1, 5, 'Times');
    const pause = Number(v.pause) || 0;
    for (const [i, p] of points.entries())
      for (const m of Object.keys(p) as Motor[]) {
        try {
          arm.check(m, p[m]!);
        } catch (e) {
          throw new Fail(`Waypoint ${i + 1}: ${(e as Error).message.replace(/ Choose .*$/, '')} Teach the path again (step 1).`);
        }
      }
    io.say(`Path “${v.path_name}”: ${points.length} waypoints, ${times} time${times > 1 ? 's' : ''}, ${v.speed}. All waypoints are inside the limits ✓`);
    const t0 = performance.now();
    for (let r = 1; r <= times; r++) {
      if (times > 1) io.say(`Round ${r} of ${times}`);
      for (const [i, p] of points.entries()) {
        io.say(`  → waypoint ${i + 1} of ${points.length}`);
        await arm.move(p, speedOf(v.speed), io.signal);
        if (pause > 0) await sleep(pause * 1000, io.signal);
      }
    }
    io.say(`Path finished in ${((performance.now() - t0) / 1000).toFixed(1)} s ✓`);
  },

  'task-load': async (arm, v, io) => {
    const seconds = num(v.seconds, 1, 600, 'Seconds');
    io.say(`Reading each motor's effort for ${seconds} s. Press gently on the gripper and watch.`);
    io.say('  ' + MOTORS.map((m) => m.slice(0, 11).padStart(11)).join('  '));
    const end = performance.now() + seconds * 1000;
    while (performance.now() < end) {
      const cells: string[] = [];
      for (const m of MOTORS) {
        const id = MOTORS.indexOf(m) + 1;
        const load = Math.abs(await arm.bus.read(id, 'Present_Load')) / 10;
        const temp = await arm.bus.read(id, 'Present_Temperature');
        cells.push(`${load.toFixed(0).padStart(6)}% ${String(temp).padStart(2)}°C`);
      }
      io.write('\r  ' + cells.join('  ') + ' ');
      await sleep(250, io.signal);
    }
    io.say();
    io.say('Done ✓  (load = how hard each motor pushes, 100% = its maximum)');
  },

  'task-copy-me': async (arm, v, io) => {
    const leader = io.leader;
    if (!leader) throw new Fail('Connect the leader arm first: press “Connect leader arm” at the top of this page.');
    const lock = motor(v.lock_joint);
    const locked = (await arm.positions([lock]))[lock];
    const free = MOTORS.filter((m) => m !== lock);
    io.say(`Copying the leader, except ${NICE(lock)} which stays at ${fmt(locked, lock)} 🔒`);
    io.say('Move the leader arm. Press Stop to finish.');
    await leader.relax();
    const follow = async () => {
      const raw = await leader.readRaw(free);
      const t: Partial<Record<Motor, number>> = {};
      for (const m of free) t[m] = arm.clamp(m, leader.toUnits(m, raw[m]));
      return t;
    };
    await arm.move(await follow(), 'slow', io.signal); // glide there first so nothing jumps
    for (;;) {
      const t = await follow();
      await arm.bus.syncWrite('Goal_Position', new Map(free.map((m) => [MOTORS.indexOf(m) + 1, arm.toRaw(m, t[m]!)])));
      await sleep(15, io.signal);
    }
  },

  'task-relax': async (arm, _v, io) => {
    io.say('Switching every motor off. Hold the arm: it will sag.');
    await arm.relax();
    io.say('Motors are off ✓');
  },
};

export const usbTasks = new Set(Object.keys(TASKS));

/** Runs one task; torque comes on holding the current pose first (no jump). */
export async function runUsbTask(id: string, v: V, arm: WebArm, io: TaskIO) {
  const task = TASKS[id];
  if (!task) throw new Fail('This step needs the terminal; it cannot run over USB in the browser.');
  if (id !== 'task-relax' && id !== 'task-positions') await arm.stiffen();
  await task(arm, v, io);
}
