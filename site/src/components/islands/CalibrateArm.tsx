// Calibrate an arm in the browser (Chrome/Edge, Web Serial): the same steps
// and result as `lerobot-calibrate`, with nothing to install.
import { useEffect, useRef, useState } from 'react';
import { MOTORS, MOTOR_INFO } from '../../lib/arm';
import { useSettings } from '../../lib/settings';
import { checkMotors, finish, grow, lerobotFile, readAll, reset, setMiddle, unswept, type Offsets, type Ranges } from '../../lib/usb/calibrate';
import { sleep } from '../../lib/usb/robot';
import { usb, usbSupported, type Role } from '../../lib/usb/session';
import { href } from '../../data/site';
import { Seg } from './task-ui';

type Phase = 'start' | 'connecting' | 'middle' | 'sweep' | 'saving' | 'done';
const STEPS = ['Connect', 'Middle pose', 'Sweep every joint', 'Save'];
const stepOf: Record<Phase, number> = { start: 0, connecting: 0, middle: 1, sweep: 2, saving: 3, done: 4 };
const FOLDER: Record<Role, string> = { follower: 'robots/so101_follower', leader: 'teleoperators/so101_leader' };

const btn = 'rounded-full bg-brand px-5 py-2.5 text-[15px] font-semibold text-white shadow-[0_4px_14px_rgba(35,122,63,0.25)] hover:bg-brand-dark disabled:opacity-50';
const ghost = 'rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted-2 hover:border-brand';

export default function CalibrateArm() {
  const values = useSettings();
  const [supported, setSupported] = useState(true);
  const [role, setRole] = useState<Role>('follower');
  const [phase, setPhase] = useState<Phase>('start');
  const [error, setError] = useState('');
  const [ranges, setRanges] = useState<Ranges | null>(null);
  const offsets = useRef<Offsets | null>(null);
  const bus = useRef<Awaited<ReturnType<typeof usb.calibrationBus>>>(null);
  const name = role === 'follower' ? values.follower_id : values.leader_id;

  useEffect(() => setSupported(usbSupported()), []);

  // Live positions while sweeping.
  useEffect(() => {
    if (phase !== 'sweep' || !bus.current) return;
    const ctl = new AbortController();
    (async () => {
      let r: Ranges | null = null;
      try {
        while (!ctl.signal.aborted) {
          r = grow(r, await readAll(bus.current!));
          setRanges(r);
          await sleep(60, ctl.signal);
        }
      } catch (e) {
        if (!ctl.signal.aborted) fail(e);
      }
    })();
    return () => ctl.abort();
  }, [phase]);

  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : String(e));
  }

  async function connect() {
    setError('');
    setPhase('connecting');
    try {
      const b = await usb.calibrationBus(role);
      if (!b) return setPhase('start');
      bus.current = b;
      await checkMotors(b);
      await reset(b); // motors go limp here
      setPhase('middle');
    } catch (e) {
      fail(e);
      await cancel(false);
    }
  }

  async function middle() {
    setError('');
    try {
      offsets.current = await setMiddle(bus.current!);
      setRanges(null);
      setPhase('sweep');
    } catch (e) {
      fail(e);
    }
  }

  async function save() {
    setError('');
    setPhase('saving');
    try {
      await finish(bus.current!, ranges!);
      bus.current = null;
      await usb.endCalibration(role, true); // ready for the tasks
      setPhase('done');
    } catch (e) {
      fail(e);
      setPhase('sweep');
    }
  }

  async function cancel(clearError = true) {
    if (clearError) setError('');
    bus.current = null;
    setRanges(null);
    setPhase('start');
    await usb.endCalibration(role, false);
  }

  function download() {
    if (!offsets.current || !ranges) return;
    const url = URL.createObjectURL(new Blob([lerobotFile(offsets.current, ranges)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!supported) {
    return (
      <div className="rounded-2xl border border-line bg-soft px-5 py-4 text-[15px] leading-normal text-muted-2">
        <b className="text-ink">Calibrate in the browser:</b> open this page in <b>Chrome</b> or <b>Edge</b> on a computer, with the arm plugged in. (Firefox, Safari and phones can't talk to USB yet.) Or use the terminal steps below.
      </div>
    );
  }

  const step = stepOf[phase];
  const left = unswept(ranges);
  return (
    <div className="flex flex-col gap-4 rounded-[18px] border border-line-2 bg-white px-5 py-5 md:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-display text-[20px] font-bold">Calibrate in the browser</h3>
        <span className="rounded-full bg-mint-2 px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">Chrome or Edge · nothing to install</span>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            className={`rounded-full px-3 py-1 text-[13px] font-semibold ${i < step ? 'bg-mint-2 text-brand-dark' : i === step ? 'bg-brand text-white' : 'bg-soft text-muted'}`}
          >
            {i < step ? '✓ ' : `${i + 1}. `}
            {s}
          </li>
        ))}
      </ol>

      {(phase === 'start' || phase === 'connecting') && (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-ink">Which arm?</span>
            <Seg value={role} onChange={setRole} label="Which arm" options={[{ value: 'follower', label: 'Follower arm' }, { value: 'leader', label: 'Leader arm' }]} />
          </div>
          <p className="text-[15px] leading-relaxed text-muted-2">
            Plug in the {role} arm and switch its power on. When it connects, <b>its motors switch off and the arm goes limp</b>: hold it with one hand.
          </p>
          <div>
            <button type="button" className={btn} disabled={phase === 'connecting'} onClick={connect}>
              {phase === 'connecting' ? 'Connecting…' : `Connect the ${role} arm`}
            </button>
          </div>
        </>
      )}

      {phase === 'middle' && (
        <>
          <p className="text-[15px] leading-relaxed text-muted-2">
            <b className="text-ink">Move A:</b> the motors are off. By hand, put <b>every joint halfway through its range</b>, the arm standing like an upside-down “L” with the gripper half open. Hold it there and press <b>Set middle</b>.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn} onClick={middle}>
              Set middle
            </button>
            <button type="button" className={ghost} onClick={() => cancel()}>
              Cancel
            </button>
          </div>
        </>
      )}

      {(phase === 'sweep' || phase === 'saving') && (
        <>
          <p className="text-[15px] leading-relaxed text-muted-2">
            <b className="text-ink">Move B:</b> move <b>each joint slowly all the way one way, then all the way back</b>, one at a time, including the gripper. The bars grow as you go. Gently: stop at each end, don't force it.
          </p>
          <div className="flex flex-col gap-2.5" aria-live="polite">
            {MOTORS.map((m) => {
              const r = ranges?.[m];
              const pct = (v: number) => `${(v / 4095) * 100}%`;
              const done = r && r.max - r.min >= 100;
              return (
                <div key={m} className="grid grid-cols-[minmax(130px,170px)_1fr_auto] items-center gap-3">
                  <span className="text-[14px] font-semibold text-ink">
                    {MOTOR_INFO[m].n} · {MOTOR_INFO[m].name}
                  </span>
                  <div className="relative h-3.5 rounded-full bg-soft" title={r ? `${r.min} … ${r.max}` : ''}>
                    {r && <div className={`absolute top-0 h-full rounded-full ${done ? 'bg-brand' : 'bg-[#E8C65A]'}`} style={{ left: pct(r.min), width: `calc(${pct(r.max - r.min)} + 3px)` }} />}
                    {r && <div className="absolute -top-1 h-5.5 w-1 rounded bg-ink" style={{ left: pct(r.now) }} />}
                  </div>
                  <span className={`w-16 text-right text-[13px] font-semibold ${done ? 'text-brand-dark' : 'text-muted'}`}>{done ? '✓ swept' : 'move it'}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btn} disabled={left.length > 0 || phase === 'saving'} onClick={save}>
              {phase === 'saving' ? 'Saving…' : 'Save calibration'}
            </button>
            <button type="button" className={ghost} disabled={phase === 'saving'} onClick={() => cancel()}>
              Cancel
            </button>
            {left.length > 0 && <span className="text-[13.5px] text-muted">Still to move: {left.map((m) => MOTOR_INFO[m].name).join(', ')}</span>}
          </div>
        </>
      )}

      {phase === 'done' && (
        <>
          <p className="text-[15px] leading-relaxed text-muted-2">
            <b className="text-brand-dark">The {role} arm is calibrated ✓</b> The motors keep it, so the Simple tasks (and LeRobot) can use it straight away. The arm is still limp until a task runs.
          </p>
          <div className="flex flex-wrap gap-3">
            {role === 'follower' && (
              <a href={href('/tasks/')} className={`${btn} no-underline hover:text-white`}>
                Go to the Simple tasks →
              </a>
            )}
            <button type="button" className={ghost} onClick={() => { setRole(role === 'follower' ? 'leader' : 'follower'); setPhase('start'); }}>
              Calibrate the {role === 'follower' ? 'leader' : 'follower'} arm
            </button>
            <button type="button" className={ghost} onClick={download}>
              Download the LeRobot file ({name}.json)
            </button>
          </div>
          <p className="text-[13px] text-muted">
            Using LeRobot in the terminal too? Put the file in <code>~/.cache/huggingface/lerobot/calibration/{FOLDER[role]}/</code> so LeRobot doesn't ask to calibrate again.
          </p>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-[#F3D3CF] bg-[#FFF5F4] px-4 py-2.5 text-[14.5px] font-semibold text-[#B03A35]">
          {error}
        </p>
      )}
    </div>
  );
}
