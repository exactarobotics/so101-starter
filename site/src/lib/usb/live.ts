// Follows a connected arm for the live picture: reads one motor after another,
// also while a task runs. The bus takes one request at a time, so a move only
// ever waits for a single short read.
import { MOTORS, type Motor } from '../arm';
import { usb, type Role } from './session';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls onAngle with every new angle (° or %) until the returned function is called. */
export function follow(role: Role, onAngle: (m: Motor, v: number) => void) {
  let on = true;
  (async () => {
    const last: Partial<Record<Motor, number>> = {};
    while (on) {
      const arm = usb.slots[role].arm;
      let moved = false;
      let missed = !arm;
      for (const m of MOTORS) {
        if (!on || !arm || missed) break;
        const v = await arm.peek(m).catch(() => null);
        if (v === null) missed = true;
        else if (on) {
          moved ||= Math.abs(v - (last[m] ?? Infinity)) > 0.15;
          last[m] = v;
          onAngle(m, v);
        }
      }
      // Not answering: leave the bus to the task for a while.
      await pause(missed ? 1000 : moved ? 20 : 80);
    }
  })();
  return () => {
    on = false;
  };
}
