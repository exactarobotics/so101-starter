import { useEffect, useId, useRef, useState } from 'react';
import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import { displayLines, fill, forPlatform, getCommand, isValid, variables, varsOf } from '../../lib/commands';
import { OS_LABEL, platformOf, useOS } from '../../lib/os';
import { load, reset, save, useSettings } from '../../lib/settings';
import { bridge, useHelper, type RunEvent } from '../../lib/bridge';
import { publishFrom } from '../../lib/arm';
import { isUsbTask, usb, useUsb } from '../../lib/usb/session';
import { CheckIcon, CopyIcon, PenIcon, PlayIcon, StopIcon } from './icons';
import { href } from '../../data/site';

type Phase = 'example' | 'waiting' | 'running' | 'done' | 'failed' | 'cancelled';

interface Props {
  /** Id from runner/commands.json */
  command: string;
  /** Hide the output panel (rare, e.g. very short commands). */
  noOutput?: boolean;
}

const OS_NAMES = { linux: 'Linux', darwin: 'macOS', windows: 'Windows' } as const;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export default function CommandBlock({ command, noOutput }: Props) {
  const cmd = getCommand(command);
  const names = varsOf(cmd);
  const values = useSettings();
  const { status, info } = useHelper();
  const u = useUsb();
  // A Simple task with the arm connected over USB runs right here in the browser.
  const viaUsb = isUsbTask(command) && u.follower.status === 'ready';
  const os = useOS(); // Ubuntu or Windows, from the switch at the top
  const plat = platformOf(os);
  const shown = forPlatform(cmd, plat);
  const text = displayLines(cmd, plat).map((l) => fill(l, values)).join('\n');
  // What Copy puts on the clipboard: continued lines (ending in \ or ^)
  // joined into one, so it pastes correctly into any terminal.
  const copyable = text.replace(/ *[\\^]\n\s*/g, ' ');

  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<React.ReactNode>(null);
  const [phase, setPhase] = useState<Phase>('example');
  const [exitCode, setExitCode] = useState<number | null>(null);

  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const session = useRef<{ input(d: string): void; resize(c: number, r: number): void; stop(): void } | null>(null);
  const live = phase !== 'example';
  const busy = phase === 'waiting' || phase === 'running';

  async function onCopy() {
    if (await copyText(copyable)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  }

  async function ensureTerminal(): Promise<Terminal> {
    if (term.current) {
      term.current.reset();
      return term.current;
    }
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
      import('@xterm/xterm/css/xterm.css'),
    ]);
    const t = new Terminal({
      convertEol: false,
      cursorBlink: true,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.35,
      scrollback: 5000,
      theme: {
        background: '#16241B',
        foreground: '#E6F4E9',
        cursor: '#7FD49A',
        selectionBackground: '#237A3F88',
        green: '#7FD49A',
        brightGreen: '#A6E6B8',
      },
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current!);
    f.fit();
    // Keys typed into the box go to the running program (answers like "yes",
    // Enter for the port finder, the sudo password, Ctrl+C).
    t.onData((d) => session.current?.input(d));
    term.current = t;
    fit.current = f;
    return t;
  }

  useEffect(() => {
    if (!live || !host.current) return;
    const ro = new ResizeObserver(() => {
      if (!fit.current || !term.current) return;
      fit.current.fit();
      session.current?.resize(term.current.cols, term.current.rows);
    });
    ro.observe(host.current);
    return () => ro.disconnect();
  }, [live]);

  useEffect(() => () => term.current?.dispose(), []);

  async function onRun() {
    setNotice(null);
    if (!viaUsb && isUsbTask(command) && u.supported && (status !== 'online' || !info)) {
      setNotice(
        <>
          <strong>Connect the arm first:</strong> press <strong>Connect follower arm</strong> at the top of this page and choose its USB port. Then press Run again.
        </>,
      );
      return;
    }
    if (!viaUsb && (status !== 'online' || !info)) {
      await copyText(copyable);
      setNotice(
        <>
          Run works when this website is started on the computer the arm is plugged into (<a href={href('/run/')}>how</a>). It isn't
          right now, so we <strong>copied the command</strong> for you instead: paste it into your Terminal and press Enter.
        </>,
      );
      return;
    }
    if (!viaUsb && info && !cmd.platforms.includes(info.os)) {
      setNotice(<>This step isn't needed on {OS_NAMES[info.os]}. Read the note above for what to do instead.</>);
      return;
    }
    for (const n of names) {
      if (!isValid(n, values[n])) {
        setEditing(true);
        setNotice(<>Please fix the {variables[n].label.toLowerCase()} first.</>);
        return;
      }
    }
    setPhase('waiting');
    setExitCode(null);
    // Wait one frame so the terminal panel exists before xterm opens in it.
    await new Promise((r) => requestAnimationFrame(r));
    const t = await ensureTerminal();
    t.write('\x1b[2m⏳ Starting…\x1b[0m\r\n');
    const onEvent = (e: RunEvent) => {
      switch (e.type) {
        case 'started':
          setPhase('running');
          t.write('\x1bc'); // clear, in order with what was written before
          t.write(`\x1b[32m$\x1b[0m ${e.command.replace(/\n/g, '\r\n')}\r\n`);
          t.focus();
          break;
        case 'output':
          t.write(e.bytes);
          break;
        case 'state': // task commands report where the arm ended up
          publishFrom(e.state);
          break;
        case 'exit':
          session.current = null;
          setExitCode(e.code);
          setPhase(e.code === 0 ? 'done' : 'failed');
          t.write(
            e.code === 0
              ? '\r\n\x1b[32m✓ Finished\x1b[0m\r\n'
              : e.code === 130 // Ctrl+C or the Stop motors button
                ? '\r\n\x1b[33m■ Stopped by you.\x1b[0m\r\n'
                : `\r\n\x1b[33m✗ Stopped with code ${e.code}. Read the lines above, or see "Something went wrong?" below.\x1b[0m\r\n`,
          );
          break;
        case 'denied':
        case 'error':
          session.current = null;
          setPhase(e.type === 'denied' ? 'cancelled' : 'failed');
          t.write(`\r\n\x1b[33m${e.message}\x1b[0m\r\n`);
          break;
      }
    };
    session.current = viaUsb ? usb.run(command, load(), onEvent) : bridge.run(command, load(), { cols: t.cols, rows: t.rows }, onEvent);
  }

  // Back to the example output. The terminal is disposed because its box
  // leaves the page; the next Run makes a fresh one.
  function clearOutput() {
    term.current?.dispose();
    term.current = null;
    fit.current = null;
    setPhase('example');
  }

  const statusLabel =
    phase === 'example'
      ? 'Example'
      : phase === 'waiting'
        ? 'Starting…'
        : phase === 'running'
          ? 'Running'
          : phase === 'done'
            ? 'Finished ✓'
            : phase === 'cancelled'
              ? 'Cancelled'
              : exitCode === 130
                ? 'Stopped'
                : exitCode !== null
                  ? `Exit code ${exitCode}`
                : 'Not run';

  if (!cmd.platforms.includes(plat)) {
    return (
      <div className="rounded-[14px] border border-dashed border-line bg-soft px-4 py-3 text-[14.5px] text-muted-2">
        <b className="text-ink">{cmd.title}:</b> not needed on {OS_LABEL[os]}. Skip this command.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[14px] border border-code-line bg-white">
      <div className="flex items-stretch gap-3 bg-code py-3.5 pl-3 pr-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            aria-expanded={editing}
            aria-label="Edit the ports and names in this command"
            title="Edit ports and names"
            className="self-start rounded-md p-1 text-brand transition hover:bg-mint-2 hover:text-brand-dark"
          >
            <PenIcon />
          </button>
          <pre className="m-0 overflow-x-auto whitespace-pre pl-1 font-mono text-[13px] leading-[1.75] text-ink md:whitespace-pre-wrap md:break-words md:text-sm">{text}</pre>
        </div>
        <div className="flex shrink-0 flex-col items-center justify-center gap-3">
          <button
            type="button"
            onClick={onCopy}
            aria-label={copied ? 'Copied' : 'Copy command'}
            title={copied ? 'Copied' : 'Copy'}
            className="p-1 text-brand transition hover:text-brand-dark"
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </button>
          {busy ? (
            <button
              type="button"
              onClick={() => session.current?.stop()}
              className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-black"
            >
              <StopIcon /> Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onRun}
              title={status === 'online' ? 'Run it on this computer' : 'Run is off here: it will copy the command'}
              className="flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(35,122,63,0.25)] transition hover:bg-brand-dark"
            >
              <PlayIcon /> {viaUsb ? 'Run on arm' : 'Run'}
            </button>
          )}
        </div>
      </div>

      {editing && <EditPanel names={names} onClose={() => setEditing(false)} />}

      {notice && (
        <div role="status" className="border-t border-code-line bg-soft px-4 py-3 text-[14px] leading-normal text-muted-2">
          {notice}
        </div>
      )}

      {!noOutput && (
        <div className="bg-ink text-mint">
          <div className="flex items-center gap-2 px-4 pt-2.5 pb-1.5">
            <span className="h-2 w-2 rounded-full bg-[#E5786D]" />
            <span className="h-2 w-2 rounded-full bg-[#E8C65A]" />
            <span className="h-2 w-2 rounded-full bg-[#7FD49A]" />
            <span className="ml-1.5 text-[12px] font-semibold tracking-wide text-[#A9C2B0]">Terminal output</span>
            <span className="ml-auto text-[12px] text-[#A9C2B0]" aria-live="polite">
              {statusLabel}
            </span>
            {live && !busy && (
              <button
                type="button"
                onClick={clearOutput}
                className="ml-2 rounded px-1.5 text-[12px] text-[#A9C2B0] underline-offset-2 hover:text-white hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          {live ? (
            <div ref={host} className="term-host h-[240px] px-2 pb-2" />
          ) : (
            <pre className="m-0 max-h-[112px] overflow-auto whitespace-pre-wrap px-4 pb-3 font-mono text-[12.5px] leading-[1.6] text-[#CFE8D5]">
              {(shown.example ?? []).map((l) => fill(l, values)).join('\n')}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function EditPanel({ names, onClose }: { names: string[]; onClose: () => void }) {
  const values = useSettings();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const idBase = useId();
  useEffect(() => setDraft(Object.fromEntries(names.map((n) => [n, values[n]]))), [values]);

  if (names.length === 0) {
    return (
      <div className="border-t border-code-line bg-white px-4 py-3 text-[14px] text-muted">
        This command is the same for everyone, so there is nothing to change. Use the copy icon if you'd rather paste it
        yourself.
      </div>
    );
  }
  const allValid = names.every((n) => isValid(n, draft[n] ?? ''));
  return (
    <form
      className="flex flex-col gap-3 border-t border-code-line bg-white px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!allValid) return;
        save(draft);
        onClose();
      }}
    >
      <p className="text-[14px] text-muted">
        Change these to match <strong>your</strong> arms. They are saved in this browser and used in every command on the
        site.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {names.map((n) => {
          const v = variables[n];
          const ok = isValid(n, draft[n] ?? '');
          return (
            <label key={n} htmlFor={idBase + n} className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold text-ink">{v.label}</span>
              <input
                id={idBase + n}
                value={draft[n] ?? ''}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                onChange={(e) => setDraft({ ...draft, [n]: e.target.value.trim() })}
                aria-invalid={!ok}
                className={`rounded-lg border px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-brand/30 ${
                  ok ? 'border-line' : 'border-[#D9534F]'
                }`}
              />
              <span className={`text-[12.5px] ${ok ? 'text-muted' : 'text-[#B03A35]'}`}>{v.help}</span>
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!allValid}
          className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          Save
        </button>
        <button type="button" onClick={onClose} className="text-sm font-semibold text-muted hover:text-ink">
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            reset(names);
            onClose();
          }}
          className="ml-auto text-sm text-muted underline underline-offset-2 hover:text-ink"
        >
          Reset to the guide's examples
        </button>
      </div>
    </form>
  );
}
