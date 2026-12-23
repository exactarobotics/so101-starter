// Feetech STS3215 servo protocol (the SO-101's motors), spoken over USB from
// the browser with Web Serial. Same packets as Feetech's SCServo SDK and
// LeRobot's FeetechMotorsBus:
//   instruction: FF FF id len instr params… checksum   (len = params + 2)
//   status:      FF FF id len error params… checksum
//   checksum = ~(id + len + instr/error + params) & 0xFF
// Multi-byte values are little-endian.

export const INSTR = { PING: 0x01, READ: 0x02, WRITE: 0x03, SYNC_WRITE: 0x83 } as const;
export const BROADCAST = 0xfe;
export const BAUD = 1_000_000;

/** Registers used here: [address, size in bytes]. */
export const REG = {
  Min_Position_Limit: [9, 2],
  Max_Position_Limit: [11, 2],
  Homing_Offset: [31, 2],
  Operating_Mode: [33, 1],
  Torque_Enable: [40, 1],
  Acceleration: [41, 1],
  Goal_Position: [42, 2],
  Lock: [55, 1],
  Present_Position: [56, 2],
  Present_Load: [60, 2],
  Present_Voltage: [62, 1],
  Present_Temperature: [63, 1],
} as const satisfies Record<string, readonly [number, number]>;
export type RegName = keyof typeof REG;

/** Some registers keep their sign in one bit (sign-magnitude). */
const SIGN_BIT: Partial<Record<RegName, number>> = { Present_Position: 15, Goal_Position: 15, Homing_Offset: 11, Present_Load: 10 };

export function checksum(bytes: ArrayLike<number>, from = 2, to = bytes.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += bytes[i];
  return ~s & 0xff;
}

export function packet(id: number, instr: number, params: number[] = []) {
  const p = [0xff, 0xff, id, params.length + 2, instr, ...params];
  p.push(checksum(p));
  return new Uint8Array(p);
}

export function encode(reg: RegName, value: number): number[] {
  const [, size] = REG[reg];
  const bit = SIGN_BIT[reg];
  let v = Math.round(value);
  if (bit !== undefined && v < 0) v = (-v & ((1 << bit) - 1)) | (1 << bit);
  return size === 1 ? [v & 0xff] : [v & 0xff, (v >> 8) & 0xff];
}

export function decode(reg: RegName, bytes: ArrayLike<number>, at = 0): number {
  const [, size] = REG[reg];
  const v = size === 1 ? bytes[at] : bytes[at] | (bytes[at + 1] << 8);
  const bit = SIGN_BIT[reg];
  if (bit !== undefined && v & (1 << bit)) return -(v & ((1 << bit) - 1));
  return v;
}

export const readPacket = (id: number, reg: RegName) => packet(id, INSTR.READ, [REG[reg][0], REG[reg][1]]);
export const writePacket = (id: number, reg: RegName, value: number) => packet(id, INSTR.WRITE, [REG[reg][0], ...encode(reg, value)]);

/** One packet that sets the same register on several motors (no reply). */
export function syncWritePacket(reg: RegName, values: Map<number, number>) {
  const [addr, size] = REG[reg];
  const params = [addr, size];
  for (const [id, v] of values) params.push(id, ...encode(reg, v));
  return packet(BROADCAST, INSTR.SYNC_WRITE, params);
}

export interface Status {
  id: number;
  error: number;
  params: Uint8Array;
}

/**
 * Finds the first complete status packet from `id` in `buf`.
 * Returns it and how many bytes were used, or null if more bytes are needed.
 * Bytes that are not a valid packet are skipped.
 */
export function parseStatus(buf: Uint8Array, id: number): { status: Status; used: number } | null {
  let i = 0;
  while (i + 6 <= buf.length) {
    if (buf[i] !== 0xff || buf[i + 1] !== 0xff || buf[i + 2] === 0xff) {
      i++;
      continue;
    }
    const len = buf[i + 3];
    const end = i + 4 + len;
    if (len < 2) {
      i++;
      continue;
    }
    if (end > buf.length) return null; // wait for the rest
    if (checksum(buf, i + 2, end - 1) !== buf[end - 1] || buf[i + 2] !== id) {
      i++;
      continue;
    }
    return { status: { id, error: buf[i + 4], params: buf.slice(i + 5, end - 1) }, used: end };
  }
  return null;
}
