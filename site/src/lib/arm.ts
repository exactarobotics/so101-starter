// What the website knows about the follower arm: where each motor is and its
// limits. After a task command, the runner sends a "state" message
//   {"positions":{...},"limits":{...},"margin":2}
// and every page listening here updates (direction locks, previews, "now at").
import { useEffect, useState } from 'react';
import { bridge } from './bridge';
import { load } from './settings';

export const MOTORS = ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'] as const;
export type Motor = (typeof MOTORS)[number];

export const MOTOR_INFO: Record<Motor, { n: number; name: string }> = {
  shoulder_pan: { n: 1, name: 'Base' },
  shoulder_lift: { n: 2, name: 'Shoulder' },
  elbow_flex: { n: 3, name: 'Elbow' },
  wrist_flex: { n: 4, name: 'Wrist bend' },
  wrist_roll: { n: 5, name: 'Wrist twist' },
  gripper: { n: 6, name: 'Gripper' },
};

export interface ArmState {
  positions: Record<Motor, number>;
  limits: Record<Motor, [number, number]>;
  margin: number;
  at: number; // when it was read (ms)
}

const KEY = 'so101.arm.v1';
const EVENT = 'so101-arm-state';

export function unit(m: Motor) {
  return m === 'gripper' ? '%' : '°';
}

export function fmt(v: number, m?: Motor) {
  if (m === 'gripper') return `${Math.round(v)}%`;
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(Math.abs(v) < 100 ? 1 : 0)}°`;
}

function current(): ArmState | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return s && s.positions && s.limits ? s : null;
  } catch {
    return null;
  }
}

export function publish(raw: Omit<ArmState, 'at'>) {
  const s: ArmState = { ...raw, at: Date.now() };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useArmState(): ArmState | null {
  const [s, set] = useState<ArmState | null>(null);
  useEffect(() => {
    set(current());
    const on = () => set(current());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return s;
}

/** Accepts the runner's "state" message if it has the expected shape. */
export function publishFrom(raw: unknown) {
  const r = raw as Partial<ArmState> | null;
  if (!r || typeof r !== 'object' || typeof r.positions !== 'object' || typeof r.limits !== 'object') return;
  publish({ positions: r.positions, limits: r.limits, margin: typeof r.margin === 'number' ? r.margin : 2 } as Omit<ArmState, 'at'>);
}

/** Set by the USB session while an arm is connected (avoids an import cycle). */
let usbReader: (() => Promise<Omit<ArmState, 'at'>>) | null = null;
export function setUsbReader(f: typeof usbReader) {
  usbReader = f;
}

export type ReadStatus = 'idle' | 'waiting' | 'reading' | 'done' | 'error';

/** Reads where the arm is: over USB if it is connected, else with "so101-task positions" through the runner. */
export function readArm(onStatus: (s: ReadStatus, msg?: string) => void) {
  if (usbReader) {
    onStatus('reading');
    usbReader()
      .then((st) => {
        publish(st);
        onStatus('done');
      })
      .catch((e) => onStatus('error', e instanceof Error ? e.message : String(e)));
    return;
  }
  let text = '';
  const dec = new TextDecoder();
  onStatus('waiting');
  bridge.run('task-positions', load(), { cols: 120, rows: 20 }, (e) => {
    if (e.type === 'started') onStatus('reading');
    if (e.type === 'state') publishFrom(e.state);
    if (e.type === 'output') {
      text += dec.decode(e.bytes, { stream: true });
    }
    if (e.type === 'exit') {
      const err = text.split('\n').find((l) => l.includes('✗'));
      onStatus(e.code === 0 ? 'done' : 'error', e.code === 0 ? undefined : (err ?? `stopped with code ${e.code}`).replace('✗', '').trim());
    }
    if (e.type === 'denied' || e.type === 'error') onStatus('error', e.message);
  });
}

/** Where a move would end, and whether it stays inside the limits. */
export function plan(state: ArmState | null, m: Motor, angle: number, direction: 'clockwise' | 'anticlockwise') {
  if (!state) return { known: false as const };
  const now = state.positions[m];
  const [lo, hi] = state.limits[m];
  const end = direction === 'clockwise' ? now + angle : now - angle;
  const ok = end >= lo + state.margin && end <= hi - state.margin;
  return { known: true as const, now, end, ok, lo, hi };
}
