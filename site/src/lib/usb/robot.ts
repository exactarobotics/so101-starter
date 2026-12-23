// The SO-101 arm over USB, in the browser. A port of tasks/so101_task.py's
// Arm and Joints: same angle maths, limits, margin, speeds and eased moves.
//
// Calibration: LeRobot's calibration (step 5) writes each motor's homing
// offset and position limits into the motor itself, so the browser reads them
// straight from the arm. No file, no install.
import { MOTORS, MOTOR_INFO, fmt, type Motor } from '../arm';
import { Bus } from './bus';

export const RESOLUTION = 4095; // STS3215: 4096 steps per turn
export const MARGIN = 2; // stay this far inside the calibrated limits (° or %)
export const SPEEDS = { slow: 30, medium: 60, fast: 120 } as const; // ° (or %) per second
export type Speed = keyof typeof SPEEDS;
const HZ = 50; // goal updates per second while moving

export const idOf = (m: Motor) => MOTORS.indexOf(m) + 1;
export const NICE = (m: Motor) => `Motor ${MOTOR_INFO[m].n} · ${MOTOR_INFO[m].name}`;

/** A problem explained in plain words. */
export class Fail extends Error {}
/** The person pressed Stop. */
export class Stopped extends Error {}

export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((res, rej) => {
    if (signal?.aborted) return rej(new Stopped());
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new Stopped());
    }, { once: true });
  });
}

export class WebArm {
  private ranges = {} as Record<Motor, [number, number]>;

  private constructor(readonly bus: Bus, readonly who: string) {}

  /** Checks all six motors answer and reads their calibration. */
  static async open(bus: Bus, who: string) {
    const arm = new WebArm(bus, who);
    const missing: Motor[] = [];
    for (const m of MOTORS) if (!(await bus.ping(idOf(m)))) missing.push(m);
    if (missing.length === MOTORS.length) {
      throw new Fail(`No motors answered on this port. Check that the ${who}'s power supply is on and that you picked its USB port.`);
    }
    if (missing.length) {
      throw new Fail(`${missing.map(NICE).join(', ')} did not answer (motor ID ${missing.map(idOf).join(', ')}). Check its cable, and that its ID was set in step 3.`);
    }
    let blank = 0;
    for (const m of MOTORS) {
      const lo = await bus.read(idOf(m), 'Min_Position_Limit');
      const hi = await bus.read(idOf(m), 'Max_Position_Limit');
      if (hi <= lo) throw new Fail(`${NICE(m)} has no usable calibration (limits ${lo}…${hi}). Calibrate the arm (step 5) first.`);
      if (lo === 0 && hi === RESOLUTION) blank++;
      arm.ranges[m] = [lo, hi];
    }
    if (blank === MOTORS.length) {
      throw new Fail(`The ${who} is not calibrated yet: its motors still have the factory limits. Calibrate it once (step 5), then connect again.`);
    }
    return arm;
  }

  /** Recognises this arm: the calibration stored in its motors. */
  get calibrationId() {
    return MOTORS.map((m) => this.ranges[m].join('-')).join('.');
  }

  // -- joint maths: raw steps <-> degrees (or % for the gripper) -------------
  limits(m: Motor): [number, number] {
    const [lo, hi] = this.ranges[m];
    if (m === 'gripper') return [0, 100];
    const mid = (lo + hi) / 2;
    return [((lo - mid) * 360) / RESOLUTION, ((hi - mid) * 360) / RESOLUTION];
  }
  toUnits(m: Motor, raw: number) {
    const [lo, hi] = this.ranges[m];
    if (m === 'gripper') return ((raw - lo) / Math.max(1, hi - lo)) * 100;
    return ((raw - (lo + hi) / 2) * 360) / RESOLUTION;
  }
  toRaw(m: Motor, v: number) {
    const [lo, hi] = this.ranges[m];
    const raw = m === 'gripper' ? lo + (v / 100) * (hi - lo) : (lo + hi) / 2 + (v * RESOLUTION) / 360;
    return Math.round(Math.min(hi, Math.max(lo, raw)));
  }

  // -- reading and writing ------------------------------------------------------
  async readRaw(motors: readonly Motor[] = MOTORS) {
    const out = {} as Record<Motor, number>;
    for (const m of motors) out[m] = await this.bus.read(idOf(m), 'Present_Position');
    return out;
  }
  async positions(motors: readonly Motor[] = MOTORS) {
    const raw = await this.readRaw(motors);
    const out = {} as Record<Motor, number>;
    for (const m of motors) out[m] = this.toUnits(m, raw[m]);
    return out;
  }
  /** Where one motor is right now, or null if it didn't answer quickly. */
  async peek(m: Motor) {
    const raw = await this.bus.peek(idOf(m), 'Present_Position');
    return raw === null ? null : this.toUnits(m, raw);
  }
  private writeRaw(raw: Partial<Record<Motor, number>>) {
    return this.bus.syncWrite('Goal_Position', new Map(Object.entries(raw).map(([m, v]) => [idOf(m as Motor), v!])));
  }
  /** Goal = where it is now, so nothing jumps. */
  async hold(motors: readonly Motor[] = MOTORS) {
    await this.writeRaw(await this.readRaw(motors));
  }
  async relax(motors: readonly Motor[] = MOTORS) {
    for (const m of motors) await this.bus.write(idOf(m), 'Torque_Enable', 0);
  }
  /** Torque on, holding the current pose (no jump). */
  async stiffen(motors: readonly Motor[] = MOTORS) {
    await this.hold(motors);
    for (const m of motors) await this.bus.write(idOf(m), 'Torque_Enable', 1);
  }

  // -- safety -----------------------------------------------------------------
  check(m: Motor, target: number) {
    const [lo, hi] = this.limits(m);
    if (target < lo + MARGIN || target > hi - MARGIN) {
      throw new Fail(`${NICE(m)} would end at ${fmt(target, m)}, past its limit (${fmt(lo, m)} … ${fmt(hi, m)}). Choose a smaller angle or the other direction.`);
    }
  }
  clamp(m: Motor, v: number) {
    const [lo, hi] = this.limits(m);
    return Math.min(hi - MARGIN, Math.max(lo + MARGIN, v));
  }
  /** A taught angle to store: inside the safe range and rounded to 0.1 towards the middle, so it always passes check(). */
  keep(m: Motor, v: number) {
    const [lo, hi] = this.limits(m);
    const c = this.clamp(m, v);
    let r = Math.round(c * 10) / 10;
    if (r < lo + MARGIN) r = Math.ceil(c * 10) / 10;
    if (r > hi - MARGIN) r = Math.floor(c * 10) / 10;
    return r;
  }
  /** A stored angle to go to: one taught right at the end of a joint (up to 1° past the safe range) is moved just inside. */
  reachable(m: Motor, v: number) {
    const [lo, hi] = this.limits(m);
    return v >= lo + MARGIN - 1 && v <= hi - MARGIN + 1 ? this.clamp(m, v) : v;
  }

  // -- moving -----------------------------------------------------------------
  /** Smooth, speed-limited move of several motors. Stop (signal) holds the arm where it is. */
  async move(targets: Partial<Record<Motor, number>>, speed: Speed, signal: AbortSignal, together: 'finish' | 'start' = 'finish') {
    const ms = Object.keys(targets) as Motor[];
    for (const m of ms) this.check(m, targets[m]!);
    const start = await this.positions(ms);
    const rate = SPEEDS[speed];
    const dur = {} as Record<Motor, number>;
    for (const m of ms) dur[m] = Math.max(0.4, Math.abs(targets[m]! - start[m]) / rate);
    const longest = Math.max(...ms.map((m) => dur[m]));
    if (together === 'finish') for (const m of ms) dur[m] = longest;
    const t0 = performance.now();
    try {
      for (;;) {
        if (signal.aborted) throw new Stopped();
        const t = (performance.now() - t0) / 1000;
        const goal: Partial<Record<Motor, number>> = {};
        for (const m of ms) {
          const frac = Math.min(1, t / dur[m]);
          const eased = 0.5 - 0.5 * Math.cos(Math.PI * frac);
          goal[m] = this.toRaw(m, start[m] + (targets[m]! - start[m]) * eased);
        }
        await this.writeRaw(goal);
        if (t >= longest) break;
        await sleep(1000 / HZ, signal);
      }
      await this.settle(targets, signal);
    } catch (e) {
      if (e instanceof Stopped) await this.hold().catch(() => undefined);
      throw e;
    }
    return { positions: await this.positions(ms), seconds: longest };
  }

  private async settle(targets: Partial<Record<Motor, number>>, signal: AbortSignal) {
    const ms = Object.keys(targets) as Motor[];
    const end = performance.now() + 1200;
    while (performance.now() < end) {
      const now = await this.positions(ms);
      if (ms.every((m) => Math.abs(now[m] - targets[m]!) < 1.5)) return;
      await sleep(50, signal);
    }
  }

  /** What the task pages need: where every motor is and its limits. */
  async state() {
    const p = await this.positions();
    const positions = {} as Record<Motor, number>;
    const limits = {} as Record<Motor, [number, number]>;
    for (const m of MOTORS) {
      positions[m] = Math.round(p[m] * 10) / 10;
      limits[m] = this.limits(m).map((x) => Math.round(x * 10) / 10) as [number, number];
    }
    return { positions, limits, margin: MARGIN };
  }
}
