// Task 1: choose a motor, an angle, a direction and a speed. The command box
// below reads the same saved values, so it updates as you choose.
import { useEffect } from 'react';
import { MOTORS, MOTOR_INFO, fmt, plan, unit, useArmState, type Motor } from '../../lib/arm';
import { save, useSettings } from '../../lib/settings';
import { Dial, DirToggle, Panel, ReadArmBar, Seg, SPEEDS, type Dir, type DirInfo } from './task-ui';

const PRESETS = [15, 30, 45, 90, 135, 180];

export function dirInfo(p: ReturnType<typeof plan>, m: Motor): DirInfo {
  if (!p.known) return { locked: false, note: '' };
  return p.ok
    ? { locked: false, note: `Ends at ${fmt(p.end, m)} ✓ inside the range` }
    : { locked: true, note: `Locked: would end at ${fmt(p.end, m)}, past the ${fmt(p.end > p.hi ? p.hi : p.lo, m)} limit` };
}

export default function RotateBuilder() {
  const v = useSettings();
  const arm = useArmState();
  const motor = v.motor as Motor;
  const angle = Number(v.angle) || 45;
  const direction = v.direction as Dir;
  const speed = v.speed as keyof typeof SPEEDS;

  const plans = {
    clockwise: plan(arm, motor, angle, 'clockwise'),
    anticlockwise: plan(arm, motor, angle, 'anticlockwise'),
  };
  const info = { clockwise: dirInfo(plans.clockwise, motor), anticlockwise: dirInfo(plans.anticlockwise, motor) };
  const other: Dir = direction === 'clockwise' ? 'anticlockwise' : 'clockwise';
  const bothLocked = info.clockwise.locked && info.anticlockwise.locked;

  // The directions adjust to the angle: if the chosen one is now locked, switch.
  useEffect(() => {
    if (info[direction].locked && !info[other].locked) save({ direction: other });
  }, [info.clockwise.locked, info.anticlockwise.locked, direction]);

  const p = plans[direction];
  const now = p.known ? p.now : 0;
  const goal = p.known ? p.end : direction === 'clockwise' ? angle : -angle;
  const lo = p.known ? p.lo : -110;
  const hi = p.known ? p.hi : 110;
  const secs = Math.max(0.4, angle / SPEEDS[speed]);

  return (
    <div className="flex flex-col gap-5">
      <ReadArmBar state={arm} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_440px]">
        <div className="flex min-w-0 flex-col gap-4.5">
          <Panel n={1} title="Choose a motor">
            <p className="text-[15px] text-muted">Each motor has a number, a name LeRobot uses, and a safe range.</p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {MOTORS.map((m) => {
                const on = m === motor;
                const lim = arm?.limits[m];
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => save({ motor: m })}
                    aria-pressed={on}
                    className={`flex flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-left transition ${on ? 'border-2 border-brand bg-soft' : 'border-line bg-white hover:border-brand'}`}
                  >
                    <b className="text-sm">
                      {MOTOR_INFO[m].n} · {MOTOR_INFO[m].name}
                    </b>
                    <span className="font-mono text-[12.5px] text-muted">{m}</span>
                    <span className="text-[12.5px] text-muted-2">{lim ? `${fmt(lim[0], m)} … ${fmt(lim[1], m)}` : m === 'gripper' ? '0% … 100% open' : 'range: read the arm'}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel n={2} title="Choose an angle">
            <p className="text-[15px] text-muted">
              How far the motor turns from where it is now. Pick one, or drag the slider.
              {motor === 'gripper' && ' For the gripper this is % of opening.'}
            </p>
            <Seg value={String(angle)} options={PRESETS.map((a) => ({ value: String(a), label: `${a}${unit(motor)}` }))} onChange={(a) => save({ angle: a })} label="Angle" />
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <input type="range" min={1} max={180} value={angle} onChange={(e) => save({ angle: e.target.value })} className="w-full accent-[#237A3F]" aria-label="Angle in degrees" />
                <div className="flex justify-between font-mono text-xs text-muted">
                  <span>0°</span>
                  <span>45°</span>
                  <span>90°</span>
                  <span>135°</span>
                  <span>180°</span>
                </div>
              </div>
              <span className="min-w-[76px] rounded-[10px] border border-line px-3 py-2 text-center font-mono text-lg font-medium text-brand-dark">
                {angle}
                {unit(motor)}
              </span>
            </div>
          </Panel>

          <Panel n={3} title="Choose a direction">
            <p className="text-[15px] text-muted">
              {p.known ? (
                <>
                  {MOTOR_INFO[motor].name} is at <b className="font-mono text-ink">{fmt(p.now, motor)}</b> right now. The page only lets you pick a direction that stays inside its range, so the choices change with the angle.
                </>
              ) : (
                <>Read where the arm is (above) and directions that would pass a limit get locked. Until then, the tool refuses unsafe moves when you press Run.</>
              )}
            </p>
            <DirToggle value={direction} onChange={(d) => save({ direction: d })} info={info} />
            {bothLocked && <div className="rounded-xl border border-[#F0D9A8] bg-[#FFF6E6] px-3.5 py-2.5 text-sm text-[#7A5212]">Both directions pass a limit. Choose a smaller angle.</div>}
            {arm && (
              <details className="mt-0.5" open>
                <summary className="cursor-pointer text-sm font-semibold text-brand">
                  Which directions work for each angle ({MOTOR_INFO[motor].name.toLowerCase()} at {fmt(arm.positions[motor], motor)})
                </summary>
                <table className="mt-2.5 w-full border-collapse overflow-hidden rounded-xl border border-line-2 text-left">
                  <thead>
                    <tr className="bg-soft text-xs font-bold tracking-wide text-muted">
                      <td className="px-2.5 py-2">ANGLE</td>
                      <td className="px-2.5 py-2">↻ CLOCKWISE</td>
                      <td className="px-2.5 py-2">↺ ANTICLOCKWISE</td>
                    </tr>
                  </thead>
                  <tbody>
                    {PRESETS.map((a) => (
                      <tr key={a} className={a === angle ? 'bg-soft font-bold' : ''}>
                        <td className="border-t border-line-2 px-2.5 py-1.5 font-mono text-[13px]">
                          {a}
                          {unit(motor)}
                        </td>
                        {(['clockwise', 'anticlockwise'] as const).map((d) => {
                          const q = plan(arm, motor, a, d);
                          return (
                            <td key={d} className={`border-t border-line-2 px-2.5 py-1.5 font-mono text-[13px] ${q.known && q.ok ? 'text-brand-dark' : 'text-[#B03A35]'}`}>
                              {q.known && (q.ok ? '✓' : '✗')} ends {q.known && fmt(q.end, motor)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </Panel>

          <Panel n={4} title="Choose a speed">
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
            <p className="text-sm text-muted">Start slow. Fast moves are fun, but harder to stop in time.</p>
          </Panel>
        </div>

        <div className="flex flex-col items-center gap-4 toy-card rounded-[18px] border border-line-2 bg-[#FBFDFB] px-6 py-5.5 lg:sticky lg:top-24">
          <h3 className="self-start font-display text-[19px] font-bold">Preview</h3>
          <Dial now={now} goal={goal} lo={lo} hi={hi} cw={direction === 'clockwise'} known={p.known} motor={motor} />
          <div className="flex flex-wrap justify-center gap-4 text-[13px] text-muted">
            <span>
              <span className="text-[#9FB5A6]">●</span> now {p.known ? fmt(now, motor) : '(not read)'}
            </span>
            <span className="text-brand-dark">● goal {p.known ? fmt(goal, motor) : `${direction === 'clockwise' ? '+' : '−'}${angle}${unit(motor)}`}</span>
            <span>
              <span className="text-[#8FCB9F]">■</span> safe range
            </span>
            <span>
              <span className="text-[#E8AFA9]">■</span> past the limits
            </span>
          </div>
          <div className={`w-full rounded-xl px-3.5 py-2.5 text-sm leading-normal ${p.known && !p.ok ? 'bg-[#FFF5F4] text-[#8A2E28]' : 'bg-mint text-brand-dark'}`}>
            <b>
              Motor {MOTOR_INFO[motor].n} · {MOTOR_INFO[motor].name}
            </b>{' '}
            turns{' '}
            <b>
              {angle}
              {unit(motor)} {direction}
            </b>
            {p.known ? (
              <>
                , from {fmt(p.now, motor)} to {fmt(p.end, motor)}.{p.ok ? ` Takes about ${secs.toFixed(1)} seconds.` : ' That is past its limit, so it is not allowed.'}
              </>
            ) : (
              <>. Takes about {secs.toFixed(1)} seconds.</>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
