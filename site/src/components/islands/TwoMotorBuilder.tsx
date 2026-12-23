// Task 2: two motors, each with its own angle and direction, moving together.
import { useEffect } from 'react';
import { MOTORS, MOTOR_INFO, fmt, plan, unit, useArmState, type Motor } from '../../lib/arm';
import { save, useSettings } from '../../lib/settings';
import { dirInfo } from './RotateBuilder';
import { arc, arrowhead, DirToggle, Panel, ReadArmBar, Seg, SPEEDS, type Dir } from './task-ui';

const PRESETS = ['15', '30', '45', '60', '90'];
const COLORS = { a: '#2C7DA0', b: '#D17A22' } as const;

function MotorCard({ k, label }: { k: 'a' | 'b'; label: string }) {
  const v = useSettings();
  const arm = useArmState();
  const motor = v[`motor_${k}`] as Motor;
  const angle = Number(v[`angle_${k}`]) || 30;
  const direction = v[`direction_${k}`] as Dir;
  const otherMotor = v[`motor_${k === 'a' ? 'b' : 'a'}`];
  const plans = { clockwise: plan(arm, motor, angle, 'clockwise'), anticlockwise: plan(arm, motor, angle, 'anticlockwise') };
  const info = { clockwise: dirInfo(plans.clockwise, motor), anticlockwise: dirInfo(plans.anticlockwise, motor) };
  const flip: Dir = direction === 'clockwise' ? 'anticlockwise' : 'clockwise';
  useEffect(() => {
    if (info[direction].locked && !info[flip].locked) save({ [`direction_${k}`]: flip });
  }, [info.clockwise.locked, info.anticlockwise.locked, direction]);
  const p = plans[direction];

  return (
    <Panel n={label} title={`Motor ${label}`} accent={COLORS[k]}>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">Motor</span>
        <select
          value={motor}
          onChange={(e) => save({ [`motor_${k}`]: e.target.value })}
          className="rounded-xl border-2 border-brand bg-soft px-3.5 py-2.5 font-semibold outline-none focus:ring-2 focus:ring-brand/30"
        >
          {MOTORS.map((m) => (
            <option key={m} value={m} disabled={m === otherMotor}>
              {MOTOR_INFO[m].n} · {MOTOR_INFO[m].name} ({m}){m === otherMotor ? ' — used by the other card' : ''}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">
          Angle{p.known && <> · now at <span className="font-mono">{fmt(p.now, motor)}</span></>}
        </span>
        <Seg value={String(angle)} options={PRESETS.map((a) => ({ value: a, label: `${a}${unit(motor)}` }))} onChange={(a) => save({ [`angle_${k}`]: a })} label={`Angle ${label}`} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Direction</span>
        <DirToggle value={direction} onChange={(d) => save({ [`direction_${k}`]: d })} info={info} compact />
      </div>
      <div className={`rounded-xl px-3.5 py-2.5 text-sm ${p.known && !p.ok ? 'bg-[#FFF5F4] text-[#8A2E28]' : 'bg-mint text-brand-dark'}`}>
        <b>{MOTOR_INFO[motor].name}</b> turns {angle}
        {unit(motor)} {direction}
        {p.known && (
          <>
            : {fmt(p.now, motor)} → {fmt(p.end, motor)}
            {!p.ok && ' (past its limit)'}
          </>
        )}
      </div>
    </Panel>
  );
}

function ArmSketch({ angA, dirA, angB, dirB }: { angA: number; dirA: Dir; angB: number; dirB: Dir }) {
  const sx = 200,
    sy = 250,
    L1 = 120,
    L2 = 110,
    L3 = 50;
  const rad = (d: number) => (d * Math.PI) / 180;
  const pose = (a1: number, a2: number) => {
    const e = [sx + L1 * Math.sin(rad(a1)), sy - L1 * Math.cos(rad(a1))];
    const w = [e[0] + L2 * Math.sin(rad(a2)), e[1] - L2 * Math.cos(rad(a2))];
    const g = [w[0] + L3 * Math.sin(rad(a2 + 30)), w[1] - L3 * Math.cos(rad(a2 + 30))];
    return { e, w, g };
  };
  // A simple drawing: joint A sits at the shoulder, joint B at the elbow.
  const a0 = 0,
    b0 = 100;
  const da = Math.min(angA, 60) * (dirA === 'clockwise' ? 1 : -1);
  const db = Math.min(angB, 60) * (dirB === 'clockwise' ? 1 : -1);
  const s = pose(a0, b0);
  const t = pose(a0 + da, b0 + da + db);
  const path = (p: ReturnType<typeof pose>) => `M${sx} ${sy} L${p.e[0]} ${p.e[1]} L${p.w[0]} ${p.w[1]} L${p.g[0]} ${p.g[1]}`;
  const joints = (p: ReturnType<typeof pose>, c: string) =>
    [[sx, sy], p.e, p.w].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="9" fill="#fff" stroke={c} strokeWidth="4" />);
  return (
    <svg viewBox="0 0 440 330" className="h-auto w-full max-w-[440px]" role="img" aria-label="Side view of the arm before and after the move">
      <rect x="20" y="300" width="400" height="10" rx="5" fill="#E3EFE6" />
      <rect x="160" y="270" width="80" height="32" rx="8" fill="#B9DEC2" />
      <path d={path(s)} stroke="#C9D3CC" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {joints(s, '#C9D3CC')}
      <path d={path(t)} stroke="#237A3F" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {joints(t, '#237A3F')}
      {Math.abs(da) > 0 && (
        <>
          <path d={arc(sx, sy, 50, a0, a0 + da, da > 0)} stroke={COLORS.a} strokeWidth="5" strokeLinecap="round" fill="none" />
          {arrowhead(sx, sy, 50, a0 + da, da > 0, COLORS.a, 9)}
        </>
      )}
      <text x={sx + 58} y={sy - 40} fontFamily="Inter" fontSize="14" fontWeight="700" fill={COLORS.a}>
        A · {angA}° {dirA === 'clockwise' ? '↻' : '↺'}
      </text>
      {Math.abs(db) > 0 && (
        <>
          <path d={arc(t.e[0], t.e[1], 42, b0 + da, b0 + da + db, db > 0)} stroke={COLORS.b} strokeWidth="5" strokeLinecap="round" fill="none" />
          {arrowhead(t.e[0], t.e[1], 42, b0 + da + db, db > 0, COLORS.b, 9)}
        </>
      )}
      <text x={t.e[0] + 34} y={t.e[1] + 24} fontFamily="Inter" fontSize="14" fontWeight="700" fill={COLORS.b}>
        B · {angB}° {dirB === 'clockwise' ? '↻' : '↺'}
      </text>
      <text x="40" y="40" fontFamily="Inter" fontSize="13" fill="#8A988E">
        grey = now
      </text>
      <text x="40" y="60" fontFamily="Inter" fontSize="13" fill="#175C2E" fontWeight="600">
        green = after the move
      </text>
    </svg>
  );
}

export default function TwoMotorBuilder() {
  const v = useSettings();
  const arm = useArmState();
  const speed = v.speed as keyof typeof SPEEDS;
  const timing = v.timing as 'start-together' | 'finish-together';
  const angA = Number(v.angle_a) || 30,
    angB = Number(v.angle_b) || 45;
  const rate = SPEEDS[speed];
  let dA = Math.max(0.4, angA / rate),
    dB = Math.max(0.4, angB / rate);
  if (timing === 'finish-together') dA = dB = Math.max(dA, dB);
  const total = Math.max(dA, dB);
  const same = v.motor_a === v.motor_b;

  const bar = (label: string, color: string, d: number) => (
    <div className="flex items-center gap-3">
      <span className="w-[120px] text-[13px] font-bold" style={{ color }}>
        {label}
      </span>
      <div className="relative h-[22px] flex-1 rounded-md bg-[#F1F5F2]">
        <div className="absolute inset-y-0 left-0 rounded-md opacity-85" style={{ width: `${(d / total) * 100}%`, background: color }} />
      </div>
      <span className="w-[54px] font-mono text-[13px] text-muted">{d.toFixed(1)} s</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <ReadArmBar state={arm} />
      {same && <div className="rounded-xl border border-[#F0D9A8] bg-[#FFF6E6] px-4 py-3 text-sm text-[#7A5212]">Motor A and motor B are the same. Choose two different motors.</div>}
      <div className="grid items-start gap-5 md:grid-cols-2">
        <MotorCard k="a" label="A" />
        <MotorCard k="b" label="B" />
      </div>
      <div className="grid items-stretch gap-5 md:grid-cols-2">
        <div className="flex flex-col items-center gap-3 toy-card rounded-[18px] border border-line-2 bg-[#FBFDFB] px-6 py-5.5">
          <h3 className="self-start font-display text-[19px] font-bold">Preview · side view</h3>
          <ArmSketch angA={angA} dirA={v.direction_a as Dir} angB={angB} dirB={v.direction_b as Dir} />
          <p className="text-[13px] text-muted">A simple drawing: joint A at the shoulder, joint B at the elbow.</p>
        </div>
        <Panel n={3} title="How should they move together?">
          {(
            [
              ['start-together', '⇉', 'Start together', 'Both start at once. The smaller turn finishes first.'],
              ['finish-together', '⇶', 'Finish together', 'The smaller turn goes slower so both arrive at the same moment.'],
            ] as const
          ).map(([val, icon, name, text]) => {
            const on = timing === val;
            return (
              <button
                key={val}
                type="button"
                aria-pressed={on}
                onClick={() => save({ timing: val })}
                className={`flex items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left ${on ? 'border-2 border-brand bg-soft' : 'border-line bg-white hover:border-brand'}`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint-2 text-lg">{icon}</span>
                <span className="flex flex-col">
                  <b>{name}</b>
                  {val === 'finish-together' && <small className="text-[13px] font-semibold text-brand-dark">Recommended · smooth</small>}
                  <small className="text-[13px] text-muted-2">{text}</small>
                </span>
              </button>
            );
          })}
          <div className="flex flex-col gap-2.5 rounded-[14px] border border-line-2 px-4 py-3.5">
            <b className="text-[13px] tracking-[0.06em] text-muted">TIMELINE</b>
            {bar(`A ${MOTOR_INFO[v.motor_a as Motor]?.name.toLowerCase() ?? ''}`, COLORS.a, dA)}
            {bar(`B ${MOTOR_INFO[v.motor_b as Motor]?.name.toLowerCase() ?? ''}`, COLORS.b, dB)}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-semibold">Speed</span>
            <Seg
              value={speed}
              options={[
                { value: 'slow', label: '🐢 Slow' },
                { value: 'medium', label: 'Medium' },
                { value: 'fast', label: '🐇 Fast' },
              ]}
              onChange={(s) => save({ speed: s })}
              label="Speed"
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}
