// Calibration in the browser: the same procedure and result as LeRobot's
// `lerobot-calibrate` for the SO-101 (FeetechMotorsBus):
//   1. torque off, unlock, position mode, offsets and limits reset
//   2. arm in the middle pose: homing offset = present - 2047, so the middle reads 2047
//   3. every joint swept end to end: the lowest and highest positions are recorded
//   4. the limits are written into the motors (EEPROM), then locked again
// The motors keep it, so the tasks page and LeRobot both find it. A LeRobot
// calibration file can also be downloaded for the terminal tools.
import { MOTORS, type Motor } from '../arm';
import type { Bus } from './bus';
import { Fail, idOf, NICE, RESOLUTION } from './robot';

const HALF_TURN = 2047;
const MIN_SWEEP = 100; // steps (~9°): less means the joint was not moved

export type Ranges = Record<Motor, { min: number; max: number; now: number }>;
export type Offsets = Record<Motor, number>;

export async function checkMotors(bus: Bus) {
  const missing: Motor[] = [];
  for (const m of MOTORS) if (!(await bus.ping(idOf(m)))) missing.push(m);
  if (missing.length === MOTORS.length) throw new Fail('No motors answered on this port. Check the power supply and that you picked the arm’s USB port.');
  if (missing.length) throw new Fail(`${missing.map(NICE).join(', ')} did not answer (motor ID ${missing.map(idOf).join(', ')}). Check its cable, and that its ID was set in step 3.`);
}

/** Step 1: motors limp and back to factory offsets/limits (the arm then reads as not calibrated). */
export async function reset(bus: Bus) {
  for (const m of MOTORS) {
    const id = idOf(m);
    await bus.write(id, 'Torque_Enable', 0);
    await bus.write(id, 'Lock', 0);
    await bus.write(id, 'Operating_Mode', 0);
    await bus.write(id, 'Homing_Offset', 0);
    await bus.write(id, 'Min_Position_Limit', 0);
    await bus.write(id, 'Max_Position_Limit', RESOLUTION);
  }
}

/** Step 2: with the arm in the middle pose, make "now" read as the middle (2047). */
export async function setMiddle(bus: Bus): Promise<Offsets> {
  const offsets = {} as Offsets;
  for (const m of MOTORS) {
    const pos = await bus.read(idOf(m), 'Present_Position');
    offsets[m] = Math.max(-2047, Math.min(2047, pos - HALF_TURN));
    await bus.write(idOf(m), 'Homing_Offset', offsets[m]);
  }
  return offsets;
}

export async function readAll(bus: Bus) {
  const out = {} as Record<Motor, number>;
  for (const m of MOTORS) out[m] = await bus.read(idOf(m), 'Present_Position');
  return out;
}

export function grow(r: Ranges | null, now: Record<Motor, number>): Ranges {
  const next = {} as Ranges;
  for (const m of MOTORS) {
    const old = r?.[m];
    next[m] = { now: now[m], min: Math.min(old?.min ?? now[m], now[m]), max: Math.max(old?.max ?? now[m], now[m]) };
  }
  return next;
}

/** Joints not moved enough yet. */
export const unswept = (r: Ranges | null) => MOTORS.filter((m) => !r || r[m].max - r[m].min < MIN_SWEEP);

/** Step 4: write the limits, check them, lock the settings again. */
export async function finish(bus: Bus, r: Ranges) {
  const left = unswept(r);
  if (left.length) throw new Fail(`Move ${left.map(NICE).join(', ')} through its whole range first.`);
  for (const m of MOTORS) {
    const id = idOf(m);
    await bus.write(id, 'Min_Position_Limit', r[m].min);
    await bus.write(id, 'Max_Position_Limit', r[m].max);
    const lo = await bus.read(id, 'Min_Position_Limit');
    const hi = await bus.read(id, 'Max_Position_Limit');
    if (lo !== r[m].min || hi !== r[m].max) throw new Fail(`${NICE(m)} did not keep its limits (wrote ${r[m].min}…${r[m].max}, read ${lo}…${hi}). Try again.`);
    await bus.write(id, 'Lock', 1);
  }
}

/** The file LeRobot keeps for this arm (~/.cache/huggingface/lerobot/calibration/…/<name>.json). */
export function lerobotFile(offsets: Offsets, r: Ranges) {
  const out: Record<string, unknown> = {};
  for (const m of MOTORS) out[m] = { id: idOf(m), drive_mode: 0, homing_offset: offsets[m], range_min: r[m].min, range_max: r[m].max };
  return JSON.stringify(out, null, 4);
}
