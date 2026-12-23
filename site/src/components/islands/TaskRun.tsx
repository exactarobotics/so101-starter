// One step of a Simple task, made for the published website: your choices,
// a big "Run on arm" button (the arm connected over USB), Stop, and what the
// arm reports. The terminal command is still there, folded away, for anyone
// who prefers LeRobot in a terminal.
import { useEffect, useId, useRef, useState } from 'react';
import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import { MOTOR_INFO, publishFrom, type Motor } from '../../lib/arm';
import { bridge, useHelper, type RunEvent } from '../../lib/bridge';
import { getCommand, isValid, variables, varsOf } from '../../lib/commands';
import { load, useSettings } from '../../lib/settings';
import { usePaths, usePoses } from '../../lib/usb/poses';
import { usb, useUsb } from '../../lib/usb/session';
import { dropCard, putCard } from '../../lib/runbar';
import CommandBlock from './CommandBlock';
import { PlayIcon, StopIcon } from './icons';

type Phase = 'idle' | 'running' | 'done' | 'failed' | 'stopped';
const HIDDEN = new Set(['follower_port', 'follower_id', 'leader_port', 'leader_id']);
const POSES_NEEDED: Record<string, string[]> = { 'task-pose-go': ['pose_name'], 'task-pick-place': ['pick_pose', 'place_pose'] };

function nice(name: string, v: string) {
  if (v in MOTOR_INFO) return `${MOTOR_INFO[v as Motor].n} · ${MOTOR_INFO[v as Motor].name}`;
  if (/angle/.test(name)) return `${v}°`;
  if (name === 'gripper_open') return `${v}% open`;
  if (name === 'seconds') return `${v} s`;
  if (name === 'times') return `${v}×`;
  return v.replace(/-/g, ' ');
}

export default function TaskRun({ command, title, step }: { command: string; title: string; step: string }) {
  const cmd = getCommand(command);
  const values = useSettings();
  const u = useUsb();
  const helper = useHelper();
  const poses = usePoses();
  const paths = usePaths();
  const [phase, setPhase] = useState<Phase>('idle');
  const [ask, setAsk] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const session = useRef<{ input(d: string): void; stop(): void } | null>(null);

  const viaUsb = u.follower.status === 'ready';
  const viaRunner = !viaUsb && helper.status === 'online';
  const running = phase === 'running';
  const choices = varsOf(cmd).filter((n) => !HIDDEN.has(n));
  const bad = choices.filter((n) => !isValid(n, values[n]));
  const missing = poses ? (POSES_NEEDED[command] ?? []).map((n) => values[n]).filter((p) => !poses[p]) : [];

  let blocked = '';
  if (!viaUsb && !viaRunner) blocked = u.supported ? 'Connect the follower arm first.' : 'Open this page in Chrome or Edge and connect the arm to run it.';
  else if (u.running && !running) blocked = 'Another task is running. Stop it first.';
  else if (bad.length) blocked = `Fix the ${variables[bad[0]].label.toLowerCase()} above first.`;
  else if (missing.length) blocked = `This arm has no pose called “${missing.join('” or “')}” yet. Teach it in step 1 above.`;
  else if (command === 'task-waypoints-run' && paths && !paths[values.path_name]?.length) blocked = `This arm has no path called “${values.path_name}” yet. Teach its waypoints in step 1 above.`;

  useEffect(() => () => term.current?.dispose(), []);
  useEffect(() => {
    if (!shown || !host.current) return;
    const ro = new ResizeObserver(() => fit.current?.fit());
    ro.observe(host.current);
    return () => ro.disconnect();
  }, [shown]);

  async function terminal() {
    if (term.current) {
      term.current.reset();
      return term.current;
    }
    const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/xterm/css/xterm.css')]);
    const t = new Terminal({
      convertEol: false,
      cursorBlink: false,
      disableStdin: false,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.35,
      scrollback: 3000,
      theme: { background: '#16241B', foreground: '#E6F4E9', cursor: '#16241B', green: '#7FD49A', brightGreen: '#A6E6B8' },
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current!);
    f.fit();
    t.onData((d) => session.current?.input(d));
    term.current = t;
    fit.current = f;
    return t;
  }

  async function run() {
    if (blocked) return;
    setShown(true);
    setPhase('running');
    setAsk(null);
    await new Promise((r) => requestAnimationFrame(r));
    const t = await terminal();
    const on = (e: RunEvent) => {
      switch (e.type) {
        case 'started':
          t.write('\x1bc');
          break;
        case 'output':
          t.write(e.bytes);
          break;
        case 'state':
          publishFrom(e.state);
          break;
        case 'ask':
          setAsk(e.label);
          break;
        case 'exit':
          session.current = null;
          setAsk(null);
          setPhase(e.code === 0 ? 'done' : e.code === 130 ? 'stopped' : 'failed');
          break;
        case 'denied':
        case 'error':
          session.current = null;
          setAsk(null);
          setPhase('failed');
          t.write(`\r\n\x1b[33m${e.message}\x1b[0m\r\n`);
          break;
      }
    };
    session.current = viaUsb ? usb.run(command, load(), on) : bridge.run(command, load(), { cols: t.cols, rows: t.rows }, on);
  }

  const status = { idle: '', running: 'Running…', done: 'Finished ✓', failed: 'Didn’t finish: read the lines above', stopped: 'Stopped: the arm holds still' }[phase];

  // The bar at the bottom of the page runs this card too.
  const latest = useRef(run);
  latest.current = run;
  const summary = choices.map((n) => nice(n, values[n])).join(' · ');
  useEffect(() => {
    if (!box.current) return;
    putCard({ id, step, summary, el: box.current, blocked, running, ask, status, run: () => void latest.current(), answer: () => session.current?.input('\r') });
  }, [id, step, summary, blocked, running, ask, status]);
  useEffect(() => () => dropCard(id), [id]);

  return (
    <div ref={box} className="toy-card task-run overflow-hidden rounded-[16px] border border-line-2 bg-white">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</span>
          <div className="flex flex-wrap gap-1.5">
            {choices.length === 0 && <span className="text-[14.5px] text-muted-2">No choices needed.</span>}
            {choices.map((n) => (
              <span key={n} className={`rounded-full border px-2.5 py-1 text-[13.5px] ${bad.includes(n) ? 'border-[#D9534F] text-[#B03A35]' : 'border-line bg-soft text-ink'}`}>
                <span className="text-muted">{variables[n].label}:</span> <b>{nice(n, values[n])}</b>
              </span>
            ))}
          </div>
        </div>
        {running ? (
          <button type="button" onClick={() => session.current?.stop()} className="toy-btn red flex items-center gap-2 rounded-full bg-[#C9413A] px-6 py-3 text-[15px] font-bold text-white hover:bg-[#B1352F]">
            <StopIcon /> Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={run}
            disabled={!!blocked}
            title={blocked || undefined}
            className="toy-btn flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-bold text-white shadow-[0_4px_14px_rgba(35,122,63,0.25)] hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlayIcon /> Run on arm
          </button>
        )}
      </div>
      {blocked && !running && <p className="border-t border-line-2 bg-soft px-5 py-2.5 text-[14px] text-muted-2">{blocked}</p>}

      {ask && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line-2 bg-[#FFF8E6] px-5 py-3">
          <span className="text-[14.5px] font-semibold text-[#6B4E00]">The arm is waiting for you:</span>
          <button type="button" onClick={() => session.current?.input('\r')} className="toy-btn ink rounded-full bg-ink px-5 py-2.5 text-[15px] font-bold text-white hover:bg-black">
            {ask}
          </button>
        </div>
      )}

      <div className={shown ? 'bg-ink' : 'hidden'}>
        <div className="flex items-center gap-2 px-4 pt-2.5 pb-1">
          <span className="text-[12px] font-semibold tracking-wide text-[#A9C2B0]">What the arm reports</span>
          <span className="ml-auto text-[12px] text-[#A9C2B0]" aria-live="polite">
            {status}
          </span>
        </div>
        <div ref={host} className="term-host h-[200px] px-2 pb-2" />
      </div>

      <details className="border-t border-line-2 px-5 py-3 text-[14px] text-muted-2">
        <summary className="cursor-pointer font-semibold text-brand-dark">Prefer the terminal? Show the command</summary>
        <div className="mt-3 flex flex-col gap-2">
          <p>
            With LeRobot and the task tool installed on the arm’s computer (<code>pip install ./tasks</code> in the project folder), paste this into the terminal. The pen sets your ports and arm names.
          </p>
          <CommandBlock command={command} />
        </div>
      </details>
    </div>
  );
}
