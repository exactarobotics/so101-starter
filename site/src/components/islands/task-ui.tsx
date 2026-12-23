// Small building blocks shared by the Simple tasks builders.
import { useState, type ReactNode } from 'react';
import { readArm, fmt, type ArmState, type Motor, type ReadStatus } from '../../lib/arm';
import { useHelper } from '../../lib/bridge';
import { useUsb } from '../../lib/usb/session';

export const SPEEDS = { slow: 30, medium: 60, fast: 120 } as const; // same as so101_task.py

export function Panel({ n, title, children, accent, className = '' }: { n?: ReactNode; title: ReactNode; children: ReactNode; accent?: string; className?: string }) {
  return (
    <div className={`toy-soft flex flex-col gap-3.5 rounded-[18px] border border-line-2 bg-white px-6 py-5.5 ${className}`} style={accent ? { borderTop: `5px solid ${accent}` } : undefined}>
      <h3 className="flex items-center gap-2.5 font-display text-[19px] font-bold">
        {n !== undefined && (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-sans text-sm font-bold text-white" style={{ background: accent ?? '#237A3F' }}>
            {n}
          </span>
        )}
        {title}
      </h3>
      {children}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`rounded-full border px-4 py-2 text-[15px] font-semibold transition ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted-2 hover:border-brand'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const CW = (c: string) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 12a8 8 0 1 1-3-6.2" />
    <path d="M20 4v5h-5" />
  </svg>
);
const CCW = (c: string) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12a8 8 0 1 0 3-6.2" />
    <path d="M4 4v5h5" />
  </svg>
);
const LOCK = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A988E" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export type Dir = 'clockwise' | 'anticlockwise';
export interface DirInfo {
  locked: boolean;
  note: string;
}

export function DirToggle({ value, onChange, info, compact }: { value: Dir; onChange: (d: Dir) => void; info: Record<Dir, DirInfo>; compact?: boolean }) {
  const opt = (d: Dir, icon: typeof CW, name: string, plain: string) => {
    const { locked, note } = info[d];
    const on = value === d && !locked;
    const color = locked ? '#8A988E' : '#237A3F';
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        aria-disabled={locked}
        onClick={() => !locked && onChange(d)}
        title={locked ? note : undefined}
        className={`flex flex-1 items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left transition ${
          locked ? 'cursor-not-allowed border-dashed border-[#C9D3CC] bg-[#F6F7F6] text-[#8A988E]' : on ? 'border-2 border-brand bg-soft' : 'border-line bg-white hover:border-brand'
        }`}
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${locked ? 'bg-[#ECEFEC]' : 'bg-mint-2'}`}>{icon(color)}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="text-base">{name}</b>
          {!compact && <small className="text-[13px]">{plain}</small>}
          {note && <small className={`text-[13px] font-semibold ${locked ? 'text-[#B03A35]' : 'text-brand-dark'}`}>{note}</small>}
        </span>
        {locked && LOCK}
      </button>
    );
  };
  return (
    <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Direction">
      {opt('clockwise', CW, 'Clockwise', 'like a clock’s hands · angle goes up (+)')}
      {opt('anticlockwise', CCW, 'Anticlockwise', 'the other way · angle goes down (−)')}
    </div>
  );
}

/** "Read where the arm is" bar: the arm's position makes the direction locks exact. */
export function ReadArmBar({ state }: { state: ArmState | null }) {
  const helper = useHelper();
  const u = useUsb();
  const status = helper.status === 'online' || u.follower.status === 'ready' ? 'online' : helper.status;
  const [s, setS] = useState<ReadStatus>('idle');
  const [msg, setMsg] = useState<string>();
  const busy = s === 'waiting' || s === 'reading';
  const age = state ? Math.round((Date.now() - state.at) / 1000) : null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-soft px-4 py-3">
      <span className="text-xl" aria-hidden="true">📍</span>
      <div className="min-w-0 flex-1 text-[14px] leading-normal text-muted-2">
        {state ? (
          <>
            <b className="text-ink">Arm position known</b> (read {age! < 60 ? `${age}s` : `${Math.round(age! / 60)} min`} ago). Directions that would pass a limit are locked.
          </>
        ) : (
          <>
            <b className="text-ink">Where is the arm?</b> Read it once so the page can lock directions that would pass a limit. The tool also checks every move itself.
          </>
        )}
        {s === 'waiting' && <span className="block font-semibold text-brand-dark">Reading the arm…</span>}
        {s === 'error' && <span className="block font-semibold text-[#B03A35]">{msg}</span>}
      </div>
      <button
        type="button"
        disabled={busy || status !== 'online'}
        onClick={() =>
          readArm((st, m) => {
            setS(st);
            setMsg(m);
          })
        }
        title={status !== 'online' ? 'Connect the arm with USB (above) to read it' : undefined}
        className="rounded-full border border-brand bg-white px-4 py-2 text-sm font-semibold text-brand-dark hover:bg-mint-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? 'Reading…' : state ? 'Read again' : 'Read where the arm is'}
      </button>
    </div>
  );
}

// ---- dial (Task 1 preview) ---------------------------------------------------
const pt = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
};
function arc(cx: number, cy: number, r: number, a0: number, a1: number, cw: boolean) {
  const [x0, y0] = pt(cx, cy, r, a0);
  const [x1, y1] = pt(cx, cy, r, a1);
  const span = cw ? (((a1 - a0) % 360) + 360) % 360 : (((a0 - a1) % 360) + 360) % 360;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${span > 180 ? 1 : 0} ${cw ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}
export function arrowhead(cx: number, cy: number, r: number, deg: number, cw: boolean, color: string, size = 10) {
  const [x, y] = pt(cx, cy, r, deg);
  const a = (deg * Math.PI) / 180;
  let tx = Math.cos(a),
    ty = Math.sin(a);
  if (!cw) {
    tx = -tx;
    ty = -ty;
  }
  const nx = -ty,
    ny = tx;
  const d = `M${x + tx * size} ${y + ty * size} L${x + nx * size * 0.7} ${y + ny * size * 0.7} L${x - nx * size * 0.7} ${y - ny * size * 0.7} Z`;
  return <path d={d} fill={color} />;
}
export { arc, pt };

export function Dial({ now, goal, lo, hi, cw, known, motor }: { now: number; goal: number; lo: number; hi: number; cw: boolean; known: boolean; motor: Motor }) {
  const size = 360,
    cx = size / 2,
    cy = size / 2,
    R = size / 2 - 42,
    r2 = R - 52;
  const ticks = [];
  for (let d = -180; d < 180; d += 15) {
    const [x0, y0] = pt(cx, cy, R + 10, d);
    const [x1, y1] = pt(cx, cy, R + (d % 45 === 0 ? 16 : 13), d);
    ticks.push(<line key={d} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#9FB5A6" strokeWidth={d % 45 === 0 ? 2 : 1} />);
  }
  const labels = ([[0, '0°'], [90, '+90°'], [-90, '−90°'], [180, '±180°']] as const).map(([d, t]) => {
    const [x, y] = pt(cx, cy, R + 30, d);
    return (
      <text key={d} x={x} y={y + 4} textAnchor="middle" fontFamily="JetBrains Mono" fontSize="12" fill="#4A5D50">
        {t}
      </text>
    );
  });
  const needle = (d: number, col: string, w: number) => {
    const [x, y] = pt(cx, cy, R, d);
    return (
      <g>
        <line x1={cx} y1={cy} x2={x} y2={y} stroke={col} strokeWidth={w} strokeLinecap="round" />
        <circle cx={x} cy={y} r="9" fill="#fff" stroke={col} strokeWidth="4" />
      </g>
    );
  };
  const travel = Math.abs(goal - now);
  const gripper = motor === 'gripper';
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[360px]" role="img" aria-label={`Dial: from ${fmt(now, motor)} to ${fmt(goal, motor)}`}>
      <circle cx={cx} cy={cy} r={R} stroke="#F3D3CF" strokeWidth="16" fill="none" />
      {!gripper && <path d={arc(cx, cy, R, lo, hi, true)} stroke={known ? '#CFE8D5' : '#E3EFE6'} strokeWidth="16" fill="none" />}
      {ticks}
      {labels}
      {known &&
        !gripper &&
        ([[lo, `limit ${fmt(lo)}`], [hi, `limit ${fmt(hi)}`]] as const).map(([d, t]) => {
          const [x, y] = pt(cx, cy, R - 30, d);
          return (
            <text key={t} x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#B03A35" fontFamily="Inter">
              {t}
            </text>
          );
        })}
      {travel > 0.5 && travel < 359 && (
        <>
          <path d={arc(cx, cy, r2, now, goal, cw)} stroke="#237A3F" strokeWidth="6" strokeLinecap="round" fill="none" />
          {arrowhead(cx, cy, r2, goal, cw, '#237A3F', 11)}
        </>
      )}
      {needle(now, '#9FB5A6', 4)}
      {needle(goal, '#175C2E', 5)}
      <circle cx={cx} cy={cy} r="14" fill="#237A3F" />
      <circle cx={cx} cy={cy} r="5" fill="#fff" />
    </svg>
  );
}
