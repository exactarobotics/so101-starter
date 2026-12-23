// Connection to the website's own runner (runner/runner.mjs). It exists when
// the site is started on this computer with `npm run dev` or `npm start`;
// on a hosted copy there is none, and Run copies the command instead.
// Protocol (JSON over WebSocket at /__so101/ws):
//   page → runner: run {id, command, vars, cols, rows} · input {id, data}
//                  resize {id, cols, rows} · stop · ping
//   runner → page: hello {version, os, commands} · started {id, command}
//                  output {id, data(base64)} · state {id, state} · exit {id, code}
//                  error {id, message} · pong
import { useEffect, useState } from 'react';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Only a copy of the site running on this computer can run commands. */
function runnerUrl(): string | null {
  if (typeof location === 'undefined' || !LOCAL_HOSTS.includes(location.hostname)) return null;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/__so101/ws`;
}

export type Status = 'connecting' | 'online' | 'offline';

export interface HelperInfo {
  version: string;
  os: 'linux' | 'darwin' | 'windows';
  commands: string[];
}

export type RunEvent =
  | { type: 'started'; command: string }
  | { type: 'output'; bytes: Uint8Array }
  | { type: 'state'; state: unknown } // where the arm ended up (Simple tasks)
  | { type: 'ask'; label: string | null } // a task waits for a button press (USB tasks); null = answered
  | { type: 'exit'; code: number }
  | { type: 'denied'; message: string }
  | { type: 'error'; message: string };

type Listener = () => void;

class Bridge {
  status: Status = 'connecting';
  info: HelperInfo | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private runs = new Map<string, (e: RunEvent) => void>();
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private started = false;

  start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.connect();
    // Try again straight away when the person comes back to the tab,
    // e.g. after restarting the website.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.status === 'offline') this.reconnectNow();
    });
  }

  reconnectNow() {
    clearTimeout(this.timer);
    this.retry = 0;
    this.connect();
  }

  private set(status: Status) {
    this.status = status;
    this.listeners.forEach((l) => l());
  }

  private connect() {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    if (this.status !== 'offline') this.set('connecting');
    const url = runnerUrl();
    if (!url) {
      this.set('offline'); // a hosted copy: Copy only, no retries
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onclose = () => {
      this.ws = null;
      this.info = null;
      for (const [, cb] of this.runs) cb({ type: 'error', message: 'The connection to this computer was lost. Is the website still running (npm run dev / npm start)?' });
      this.runs.clear();
      this.set('offline');
      this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    // 2s, 4s, 8s … up to 30s, so a stopped server costs almost nothing.
    const wait = Math.min(30_000, 2000 * 2 ** this.retry++);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), wait);
  }

  private onMessage(raw: unknown) {
    if (typeof raw !== 'string') return;
    let m: any;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.type === 'hello') {
      this.info = { version: m.version, os: m.os, commands: m.commands ?? [] };
      this.retry = 0;
      this.set('online');
      return;
    }
    const cb = m.id ? this.runs.get(m.id) : undefined;
    if (!cb) return;
    switch (m.type) {
      case 'started':
        cb({ type: 'started', command: m.command });
        break;
      case 'output':
        cb({ type: 'output', bytes: Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0)) });
        break;
      case 'state':
        cb({ type: 'state', state: m.state });
        break;
      case 'exit':
        this.runs.delete(m.id);
        cb({ type: 'exit', code: m.code ?? 0 });
        break;
      case 'denied':
      case 'error':
        this.runs.delete(m.id);
        cb({ type: m.type, message: m.message });
        break;
    }
  }

  private send(obj: object): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  run(command: string, vars: Record<string, string>, size: { cols: number; rows: number }, on: (e: RunEvent) => void) {
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.runs.set(id, on);
    if (!this.send({ type: 'run', id, command, vars, ...size })) {
      this.runs.delete(id);
      on({ type: 'error', message: 'Run is not available: start the website on this computer with npm start.' });
    }
    return {
      id,
      input: (data: string) => this.send({ type: 'input', id, data }),
      resize: (cols: number, rows: number) => this.send({ type: 'resize', id, cols, rows }),
      stop: () => this.send({ type: 'stop' }),
    };
  }

  /** Stop whatever this page is running (Ctrl+C, then the runner ends it). */
  stopAll(): boolean {
    return this.send({ type: 'stop' });
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export const bridge = new Bridge();

export function useHelper() {
  const [, force] = useState(0);
  // The first render must match the HTML built on the server ('connecting'),
  // or React keeps the server's attributes (e.g. a disabled Run button).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    bridge.start();
    setMounted(true);
    const off = bridge.subscribe(() => force((n) => n + 1));
    force((n) => n + 1);
    return () => {
      off();
    };
  }, []);
  return mounted ? { status: bridge.status, info: bridge.info } : { status: 'connecting' as Status, info: null };
}
