// The website's built-in terminal: runs the guide's commands on THIS computer
// and streams them to the page over a WebSocket at /__so101/ws.
//
// Safety:
//  * only commands listed in runner/commands.json, every value checked
//    against its pattern (the page never sends command text);
//  * only this computer: the Host must be localhost/127.0.0.1/[::1] and the
//    Origin must be this same site, so no other website (and no other
//    computer on the network) can start anything;
//  * one command at a time per page; Stop sends Ctrl+C, then ends it.
import { spawn as spawnChild, execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { OS, loadCatalog, render } from './catalog.mjs';
import { installTaskTool, resolveDir, shellInvocation } from './shell.mjs';

export const WS_PATH = '/__so101/ws';
const VERSION = 'built-in';

let pty = null;
try {
  pty = createRequire(import.meta.url)('@lydell/node-pty');
} catch {
  /* no terminal library for this computer: plain pipes still work */
}

const log = (...a) => console.log(`[so101] ${new Date().toLocaleTimeString()}`, ...a);
const clamp = (v, lo, hi, def) => (Number.isFinite(v) && v > 0 ? Math.max(lo, Math.min(hi, Math.round(v))) : def);
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function hostOK(req) {
  const host = req.headers.host || '';
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  if (!LOCAL.has(name)) return false;
  const origin = req.headers.origin || '';
  return origin === `http://${host}` || origin === `https://${host}`;
}

/** Starts one command in a terminal (or plain pipes). Returns a small handle. */
function startProcess(file, args, { cwd, env, cols, rows }) {
  if (pty) {
    const p = pty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env, useConpty: true });
    return {
      pid: p.pid,
      write: (d) => p.write(d),
      resize: (c, r) => p.resize(c, r),
      onData: (f) => p.onData((d) => f(Buffer.from(d, 'utf8'))),
      onExit: (f) => p.onExit(({ exitCode }) => f(exitCode)),
      kill: () => p.kill(),
    };
  }
  const opts = { cwd, env, windowsVerbatimArguments: OS === 'windows', windowsHide: true };
  const c = spawnChild(file, typeof args === 'string' ? [args] : args, opts);
  const handlers = [];
  c.stdout.on('data', (b) => handlers.forEach((f) => f(b)));
  c.stderr.on('data', (b) => handlers.forEach((f) => f(b)));
  return {
    pid: c.pid,
    write: (d) => {
      if (d === '\x03') c.kill('SIGINT');
      else c.stdin.write(d.replace(/\r/g, '\n'));
    },
    resize: () => {},
    onData: (f) => handlers.push(f),
    onExit: (f) => c.on('close', (code, sig) => f(code ?? (sig === 'SIGINT' ? 130 : 1))),
    kill: () => c.kill('SIGKILL'),
  };
}

function killTree(proc) {
  if (OS === 'windows' && proc.pid) execFile('taskkill', ['/pid', String(proc.pid), '/T', '/F'], () => {});
  else proc.kill();
}

export function attachRunner(httpServer) {
  if (!httpServer || httpServer.__so101) return;
  httpServer.__so101 = true;
  let catalog, taskInvocation;
  try {
    catalog = loadCatalog();
    taskInvocation = installTaskTool();
  } catch (e) {
    log('Run buttons are OFF:', e.message);
    return;
  }
  const ids = Object.keys(catalog.commands).sort();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    if ((req.url || '').split('?')[0] !== WS_PATH) return; // not ours (e.g. Vite's live reload)
    if (!hostOK(req)) {
      log(`refused a connection from ${req.headers.origin || 'unknown'} (host ${req.headers.host})`);
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => client(ws));
  });
  log(`Run buttons are ON: commands run on this computer (${OS}${pty ? '' : ', simple output mode'}).`);

  function client(ws) {
    let run = null; // { id, proc, stateFile }
    const send = (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
    send({ type: 'hello', version: VERSION, os: OS, commands: ids });

    const stop = () => {
      if (!run) return;
      const r = run;
      try {
        r.proc.write('\x03'); // Ctrl+C first, like a person would
      } catch {
        /* already gone */
      }
      setTimeout(() => {
        if (run === r) killTree(r.proc);
      }, 1500);
    };

    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (m.type === 'ping') return send({ type: 'pong' });
      if (m.type === 'stop') return stop();
      if (m.type === 'input') {
        if (run && run.id === m.id && typeof m.data === 'string' && m.data.length <= 4096) run.proc.write(m.data);
        return;
      }
      if (m.type === 'resize') {
        if (run && run.id === m.id) run.proc.resize(clamp(m.cols, 20, 400, 100), clamp(m.rows, 5, 200, 24));
        return;
      }
      if (m.type !== 'run' || typeof m.id !== 'string') return;
      if (run) return send({ type: 'error', id: m.id, message: 'Another command is still running. Stop it first.' });

      let line, file, args, cwd;
      try {
        const r = render(catalog, String(m.command), m.vars && typeof m.vars === 'object' ? m.vars : {}, taskInvocation);
        line = r.line;
        cwd = resolveDir(r.cmd.cwd);
        ({ file, args } = shellInvocation(r.cmd, line));
      } catch (e) {
        log('could not run:', e.message);
        return send({ type: 'error', id: m.id, message: e.message });
      }
      const stateDir = mkdtempSync(join(tmpdir(), 'so101-'));
      const stateFile = join(stateDir, 'state.json');
      const env = { ...process.env, TERM: 'xterm-256color', PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', SO101_STATE_FILE: stateFile };
      let proc;
      try {
        proc = startProcess(file, args, { cwd, env, cols: clamp(m.cols, 20, 400, 100), rows: clamp(m.rows, 5, 200, 24) });
      } catch (e) {
        rmSync(stateDir, { recursive: true, force: true });
        return send({ type: 'error', id: m.id, message: 'Could not start the command: ' + e.message });
      }
      run = { id: m.id, proc };
      log(`running [${m.command}]: ${line}`);
      send({ type: 'started', id: m.id, command: line });
      proc.onData((b) => send({ type: 'output', id: m.id, data: b.toString('base64') }));
      proc.onExit((code) => {
        setTimeout(() => {
          // let the last output arrive first
          try {
            const s = readFileSync(stateFile, 'utf8');
            if (s.length < 64 * 1024 && s.startsWith('{')) send({ type: 'state', id: m.id, state: JSON.parse(s) });
          } catch {
            /* no state for this command */
          }
          rmSync(stateDir, { recursive: true, force: true });
          if (run && run.id === m.id) run = null;
          log(`[${m.command}] finished, exit code ${code}`);
          send({ type: 'exit', id: m.id, code });
        }, 150);
      });
    });

    ws.on('close', () => {
      if (run) {
        log('page closed: stopping the running command');
        stop();
      }
    });
  }
}
