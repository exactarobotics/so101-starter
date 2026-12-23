// A bus of Feetech motors behind one USB port. One request at a time; each
// read waits for the motor's reply (with a timeout and one retry).
import { BAUD, decode, parseStatus, readPacket, REG, syncWritePacket, writePacket, type RegName } from './protocol';

/** The bytes in and out of a USB serial port (or a simulator in tests). */
export interface Transport {
  write(bytes: Uint8Array): Promise<void>;
  /** Called with every chunk of bytes that arrives. */
  onData(cb: (bytes: Uint8Array) => void): void;
  /** Called once if the port goes away (cable pulled). */
  onClose(cb: () => void): void;
  close(): Promise<void>;
}

export class BusError extends Error {}

const TIMEOUT_MS = 120;
const PEEK_MS = 40;

export class Bus {
  private buf = new Uint8Array(0);
  private wake: (() => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  closed = false;

  constructor(private t: Transport) {
    t.onData((b) => {
      const next = new Uint8Array(this.buf.length + b.length);
      next.set(this.buf);
      next.set(b, this.buf.length);
      this.buf = next;
      this.wake?.();
    });
    t.onClose(() => {
      this.closed = true;
      this.wake?.();
      this.closeListeners.forEach((f) => f());
    });
  }

  private closeListeners: (() => void)[] = [];
  /** Called if the port goes away by itself (cable pulled, board switched off). */
  closedBy(f: () => void) {
    this.closeListeners.push(f);
  }

  /** Run requests one after another, never interleaved. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async send(p: Uint8Array) {
    if (this.closed) throw new BusError('The USB connection to the arm was closed.');
    await this.t.write(p);
  }

  private async request(id: number, p: Uint8Array, wait = TIMEOUT_MS) {
    this.buf = new Uint8Array(0);
    await this.send(p);
    const deadline = performance.now() + wait;
    for (;;) {
      // Some USB adapters echo what was sent: skip our own packet.
      if (this.buf.length >= p.length && p.every((b, i) => this.buf[i] === b)) this.buf = this.buf.slice(p.length);
      const r = parseStatus(this.buf, id);
      if (r) {
        this.buf = this.buf.slice(r.used);
        return r.status;
      }
      const left = deadline - performance.now();
      if (left <= 0 || this.closed) return null;
      await new Promise<void>((res) => {
        const timer = setTimeout(res, left);
        this.wake = () => {
          clearTimeout(timer);
          res();
        };
      });
      this.wake = null;
    }
  }

  /** Read one register of one motor. */
  read(id: number, reg: RegName): Promise<number> {
    return this.exclusive(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const s = await this.request(id, readPacket(id, reg));
        if (s && s.params.length >= REG[reg][1]) return decode(reg, s.params);
      }
      throw new BusError(`Motor ${id} did not answer.`);
    });
  }

  /** One quick look at a register, for the live picture: a short wait and no retry, so it never holds up a move. */
  peek(id: number, reg: RegName): Promise<number | null> {
    return this.exclusive(async () => {
      const s = await this.request(id, readPacket(id, reg), PEEK_MS);
      return s && s.params.length >= REG[reg][1] ? decode(reg, s.params) : null;
    });
  }

  /** Does a motor with this ID answer? */
  async ping(id: number) {
    try {
      await this.read(id, 'Present_Position');
      return true;
    } catch {
      return false;
    }
  }

  /** Write one register of one motor and wait for its OK. */
  write(id: number, reg: RegName, value: number): Promise<void> {
    return this.exclusive(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (await this.request(id, writePacket(id, reg, value))) return;
      }
      throw new BusError(`Motor ${id} did not confirm the change.`);
    });
  }

  /** Set one register on several motors at once (no reply, so it is fast). */
  syncWrite(reg: RegName, values: Map<number, number>): Promise<void> {
    return this.exclusive(() => this.send(syncWritePacket(reg, values)));
  }

  close() {
    this.closed = true;
    this.closeListeners = [];
    return this.t.close();
  }
}

/** Opens a Web Serial port at the motors' speed and wraps it as a Transport. */
export async function serialTransport(port: SerialPort): Promise<Transport> {
  await port.open({ baudRate: BAUD, bufferSize: 4096 });
  let onData: (b: Uint8Array) => void = () => {};
  let onClose: () => void = () => {};
  let open = true;
  const reader = port.readable!.getReader();
  const writer = port.writable!.getWriter();
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) onData(value);
      }
    } catch {
      /* cable pulled or port closed */
    } finally {
      if (open) {
        open = false;
        onClose();
      }
    }
  })();
  return {
    write: (b) => writer.write(b),
    onData: (cb) => (onData = cb),
    onClose: (cb) => (onClose = cb),
    async close() {
      open = false;
      try {
        await reader.cancel();
      } catch {
        /* already gone */
      }
      reader.releaseLock();
      writer.releaseLock();
      try {
        await port.close();
      } catch {
        /* already closed */
      }
    },
  };
}
