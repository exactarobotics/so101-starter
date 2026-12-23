// The arms connected to this page over USB (Web Serial, Chrome and Edge).
// Works on the published site: nothing to install. Once the follower arm is
// connected, every Simple task's Run button runs here instead of copying.
import { useEffect, useState } from 'react';
import { publish, setUsbReader } from '../arm';
import type { RunEvent } from '../bridge';
import { fill, getCommand } from '../commands';
import { Bus, BusError, serialTransport } from './bus';
import { Fail, Stopped, WebArm } from './robot';
import { runUsbTask, usbTasks } from './tasks';
import { setPoseArm } from './poses';

export type Role = 'follower' | 'leader';
export type UsbStatus = 'off' | 'connecting' | 'ready' | 'error';
interface Slot {
  status: UsbStatus;
  arm: WebArm | null;
  port: SerialPort | null;
  error?: string;
}

const SAVED = 'so101.usb.v1'; // which granted port was which arm last time
const EVENT = 'so101-usb';

export const usbSupported = () => typeof navigator !== 'undefined' && !!navigator.serial && window.isSecureContext;
export const isUsbTask = (id: string) => usbTasks.has(id);

export function friendly(e: unknown, role: Role): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof Fail || e instanceof BusError) return msg;
  if (/already open|Failed to open/i.test(msg)) {
    return `Could not open that port. Close anything else using the ${role} arm (another tab with this page, LeRobot, a terminal task), then try again. On Ubuntu, also allow access once: sudo chmod 666 /dev/ttyACM* (step 2).`;
  }
  if (/No port selected|NotFoundError/i.test(msg) || (e as Error)?.name === 'NotFoundError') return '';
  if (/Access denied|NetworkError|SecurityError/i.test(msg)) {
    return 'The browser could not open the USB port. On Linux, run step 2’s permission command (sudo chmod 666 /dev/ttyACM*) and try again.';
  }
  return msg;
}

class UsbSession {
  slots: Record<Role, Slot> = { follower: { status: 'off', arm: null, port: null }, leader: { status: 'off', arm: null, port: null } };
  running: AbortController | null = null;
  private autoTried = false;

  private changed() {
    window.dispatchEvent(new CustomEvent(EVENT));
  }

  private set(role: Role, patch: Partial<Slot>) {
    this.slots[role] = { ...this.slots[role], ...patch };
    const f = this.slots.follower.arm;
    if (role === 'follower') setPoseArm(f ? f.calibrationId : null);
    if (role === 'follower') setUsbReader(f ? () => (this.running ? Promise.reject(new Error('A task is running.')) : f.state()) : null);
    this.changed();
  }

  /** Ask the person to pick a port (needs a click), then connect. */
  async pick(role: Role) {
    if (!usbSupported()) return;
    let port: SerialPort;
    try {
      port = await navigator.serial!.requestPort();
    } catch {
      return; // closed the chooser
    }
    await this.open(role, port, true);
  }

  private async open(role: Role, port: SerialPort, remember: boolean) {
    const other = this.slots[role === 'follower' ? 'leader' : 'follower'];
    if (other.port === port) {
      this.set(role, { status: 'error', error: `That port is already connected as the ${role === 'follower' ? 'leader' : 'follower'} arm. Pick the other one.` });
      return;
    }
    await this.disconnect(role);
    this.set(role, { status: 'connecting', error: undefined });
    let bus: Bus | null = null;
    try {
      bus = new Bus(await serialTransport(port));
      const arm = await WebArm.open(bus, role === 'follower' ? 'follower arm' : 'leader arm');
      this.set(role, { status: 'ready', arm, port });
      bus.closedBy(() => {
        if (this.slots[role].arm === arm) this.set(role, { status: 'error', arm: null, port: null, error: 'The USB cable was unplugged or the port closed. Connect again.' });
      });
      if (remember) this.remember(role, port);
      if (role === 'follower') publish(await arm.state());
    } catch (e) {
      await bus?.close().catch(() => undefined);
      const error = friendly(e, role);
      this.set(role, { status: error ? 'error' : 'off', arm: null, port: null, error: error || undefined });
    }
  }

  private async remember(role: Role, port: SerialPort) {
    try {
      const ports = await navigator.serial!.getPorts();
      const saved = JSON.parse(localStorage.getItem(SAVED) || '{}');
      saved[role] = ports.indexOf(port);
      localStorage.setItem(SAVED, JSON.stringify(saved));
    } catch {
      /* not important */
    }
  }

  /** Reconnect quietly to ports the person already allowed (new page, reload). */
  async auto() {
    if (this.autoTried || !usbSupported()) return;
    this.autoTried = true;
    try {
      const ports = await navigator.serial!.getPorts();
      const saved = JSON.parse(localStorage.getItem(SAVED) || '{}') as Partial<Record<Role, number>>;
      for (const role of ['follower', 'leader'] as Role[]) {
        const i = saved[role];
        if (typeof i === 'number' && ports[i] && this.slots[role].status === 'off') await this.open(role, ports[i], false);
      }
    } catch {
      /* stay disconnected */
    }
  }

  async disconnect(role: Role, forget = false) {
    const s = this.slots[role];
    if (role === 'follower') this.stop();
    if (s.arm) await s.arm.bus.close().catch(() => undefined);
    this.set(role, { status: 'off', arm: null, port: null, error: undefined });
    if (forget) {
      try {
        const saved = JSON.parse(localStorage.getItem(SAVED) || '{}');
        delete saved[role];
        localStorage.setItem(SAVED, JSON.stringify(saved));
      } catch {
        /* ignore */
      }
    }
  }

  // -- calibration (step 5 in the browser) ---------------------------------
  private calib: Partial<Record<Role, { bus: Bus; port: SerialPort }>> = {};

  /** A plain connection to the arm's motors for calibrating (also works when it isn't calibrated yet). */
  async calibrationBus(role: Role): Promise<Bus | null> {
    const s = this.slots[role];
    if (this.calib[role]) return this.calib[role]!.bus;
    if (s.arm && s.port) {
      if (role === 'follower') this.stop();
      const c = { bus: s.arm.bus, port: s.port };
      this.calib[role] = c;
      this.set(role, { status: 'off', arm: null, port: null, error: undefined });
      return c.bus;
    }
    let port: SerialPort;
    try {
      port = await navigator.serial!.requestPort();
    } catch {
      return null; // closed the chooser
    }
    if (this.slots[role === 'follower' ? 'leader' : 'follower'].port === port) {
      throw new Fail(`That port is the ${role === 'follower' ? 'leader' : 'follower'} arm. Pick the other one.`);
    }
    await this.disconnect(role);
    try {
      const bus = new Bus(await serialTransport(port));
      this.calib[role] = { bus, port };
      this.remember(role, port);
      return bus;
    } catch (e) {
      throw new Fail(friendly(e, role) || 'No port was chosen.');
    }
  }

  /** After calibrating: connect the arm normally (ready for the tasks), or let go of the port. */
  async endCalibration(role: Role, connect: boolean) {
    const c = this.calib[role];
    delete this.calib[role];
    if (!c) return;
    if (!connect) {
      await c.bus.close().catch(() => undefined);
      return;
    }
    try {
      const arm = await WebArm.open(c.bus, role === 'follower' ? 'follower arm' : 'leader arm');
      this.set(role, { status: 'ready', arm, port: c.port, error: undefined });
      c.bus.closedBy(() => {
        if (this.slots[role].arm === arm) this.set(role, { status: 'error', arm: null, port: null, error: 'The USB cable was unplugged or the port closed. Connect again.' });
      });
      if (role === 'follower') publish(await arm.state());
    } catch (e) {
      await c.bus.close().catch(() => undefined);
      this.set(role, { status: 'error', arm: null, port: null, error: friendly(e, role) });
    }
  }

  get ready() {
    return this.slots.follower.status === 'ready';
  }

  stop() {
    if (!this.running) return false;
    this.running.abort();
    return true;
  }

  /** Same shape as bridge.run(): events for the output box, plus input and stop. */
  run(id: string, values: Record<string, string>, onEvent: (e: RunEvent) => void) {
    const enc = new TextEncoder();
    const out = (s: string) => onEvent({ type: 'output', bytes: enc.encode(s.replace(/\r?\n/g, '\r\n')) });
    const ctl = new AbortController();
    let enterWaiter: (() => void) | null = null;
    const handle = {
      input: (data: string) => {
        if (data.includes('\x03')) ctl.abort();
        else if (/[\r\n]/.test(data) && enterWaiter) enterWaiter();
      },
      resize: (_cols: number, _rows: number) => undefined,
      stop: () => ctl.abort(),
    };
    const arm = this.slots.follower.arm;
    if (!arm || this.running) {
      queueMicrotask(() => onEvent({ type: 'error', message: arm ? 'Another task is still running. Stop it first.' : 'Connect the follower arm first (Connect arm, at the top of the page).' }));
      return handle;
    }
    this.running = ctl;
    this.changed();
    (async () => {
      let code = 0;
      const cmd = getCommand(id);
      const shown = cmd.display
        .map((l) => fill(l, values).replace(/\s*\\$/, '').trim())
        .filter((l) => !/^--(port|id|leader-port|leader-id)=/.test(l))
        .join(' ');
      onEvent({ type: 'started', command: `${shown}   # over USB, in this browser` });
      try {
        await runUsbTask(id, values, arm, {
          say: (l = '') => out(l + '\n'),
          write: out,
          signal: ctl.signal,
          leader: this.slots.leader.arm,
          enter: (label: string) =>
            new Promise<void>((res, rej) => {
              if (ctl.signal.aborted) return rej(new Stopped());
              onEvent({ type: 'ask', label });
              enterWaiter = () => {
                enterWaiter = null;
                onEvent({ type: 'ask', label: null });
                res();
              };
              ctl.signal.addEventListener('abort', () => rej(new Stopped()), { once: true });
            }),
        });
      } catch (e) {
        if (e instanceof Stopped) {
          await arm.hold().catch(() => undefined);
          out('\n■ Stopped. The arm holds still where it is.\n');
          code = 130;
        } else if (e instanceof Fail) {
          out(`✗ ${e.message}\n`);
          code = 1;
        } else if (e instanceof BusError) {
          out(`✗ ${e.message} Check the power supply and the cables, then press Run again.\n`);
          code = 1;
        } else {
          out(`✗ ${e instanceof Error ? e.message : String(e)}\n`);
          code = 1;
        }
      } finally {
        this.running = null;
        try {
          onEvent({ type: 'state', state: await arm.state() });
        } catch {
          /* arm gone: keep the last known state */
        }
        this.changed();
        onEvent({ type: 'exit', code });
      }
    })();
    return handle;
  }
}

export const usb = new UsbSession();

if (typeof window !== 'undefined') {
  // Let the next page reconnect cleanly.
  window.addEventListener('pagehide', () => {
    for (const r of ['follower', 'leader'] as Role[]) usb.slots[r].arm?.bus.close().catch(() => undefined);
  });
}

/** Re-renders when either arm connects, disconnects or a task starts/ends. */
export function useUsb() {
  const [, force] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const on = () => force((n) => n + 1);
    window.addEventListener(EVENT, on);
    usb.auto();
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return {
    supported: mounted && usbSupported(),
    follower: mounted ? usb.slots.follower : ({ status: 'off', arm: null, port: null } as Slot),
    leader: mounted ? usb.slots.leader : ({ status: 'off', arm: null, port: null } as Slot),
    running: mounted && !!usb.running,
  };
}
