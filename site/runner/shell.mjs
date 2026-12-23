// How a command is started: a fresh shell that first activates conda (and the
// lerobot environment), on Linux/macOS (bash) and Windows (cmd.exe).
import { existsSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OS } from './catalog.mjs';

const NO_CONDA = 'conda was not found. Install Miniforge first (Installation, step 2), then restart the website (npm run dev).';
const DIRS = ['miniforge3', 'mambaforge', 'miniconda3', 'anaconda3'];
const UNSAFE = /['"`$%!&|;<>^]/;

function onPath(name) {
  const exts = OS === 'windows' ? ['.exe', '.bat', '.cmd', ''] : [''];
  for (const d of (process.env.PATH || '').split(OS === 'windows' ? ';' : ':')) {
    for (const e of exts) {
      const p = join(d, name + e);
      if (d && existsSync(p)) return p;
    }
  }
  return null;
}

export function findConda() {
  const exe = process.env.CONDA_EXE;
  if (exe && existsSync(exe)) return exe;
  const home = homedir();
  for (const d of DIRS) {
    const p = join(home, d, 'bin', 'conda');
    if (existsSync(p)) return p;
  }
  for (const p of ['/opt/homebrew/Caskroom/miniforge/base/bin/conda', '/opt/miniforge3/bin/conda', '/opt/conda/bin/conda']) {
    if (existsSync(p)) return p;
  }
  const p = onPath('conda');
  if (p) return p;
  throw new Error(NO_CONDA);
}

export function findCondaBat() {
  const exe = process.env.CONDA_EXE;
  if (exe) {
    const p = join(dirname(dirname(exe)), 'condabin', 'conda.bat');
    if (existsSync(p)) return p;
  }
  for (const root of [homedir(), process.env.LOCALAPPDATA, process.env.ProgramData]) {
    if (!root) continue;
    for (const d of DIRS) {
      const p = join(root, d, 'condabin', 'conda.bat');
      if (existsSync(p)) return p;
    }
  }
  throw new Error(NO_CONDA);
}

export function resolveDir(p) {
  const home = homedir();
  if (!p || p === '~') return home;
  if (p.startsWith('~/')) p = join(home, ...p.slice(2).split('/'));
  if (!existsSync(p) || !statSync(p).isDirectory()) {
    throw new Error(`The folder ${p} does not exist yet. Run the "Download LeRobot" step first.`);
  }
  return p;
}

/**
 * Returns { file, args, verbatim } to start. On Windows `args` is one
 * command-line string for cmd.exe (cmd has its own quoting rules).
 */
export function shellInvocation(cmd, line) {
  const mode = cmd.conda || 'none';
  if (OS === 'windows') {
    let prefix = '';
    if (mode !== 'none') {
      const bat = findCondaBat();
      if (UNSAFE.test(bat.replace(/"/g, ''))) throw new Error('The conda folder path has characters that are unsafe in a command: ' + bat);
      prefix = `call "${bat}" activate ${mode === 'lerobot' ? 'lerobot' : 'base'} && `;
    }
    return { file: process.env.ComSpec || 'cmd.exe', args: `/d /s /c "${prefix}${line}"` };
  }
  let prefix = '';
  if (mode !== 'none') {
    const conda = findConda();
    if (conda.includes("'")) throw new Error('The conda path has a quote in it: ' + conda);
    prefix = `eval "$('${conda}' shell.bash hook)" && `;
    if (mode === 'lerobot') prefix += 'conda activate lerobot && ';
  }
  const shell = existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
  return { file: shell, args: ['-c', prefix + line] };
}

/** Copies tasks/so101_task.py to the cache folder; returns how a shell starts it. */
export function installTaskTool() {
  const src = fileURLToPath(new URL('../../tasks/so101_task.py', import.meta.url));
  if (!existsSync(src)) return () => {
    throw new Error('tasks/so101_task.py is missing from the so101-starter folder.');
  };
  const base =
    OS === 'windows' ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    : OS === 'darwin' ? join(homedir(), 'Library', 'Caches')
    : process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  const dir = join(base, 'so101-starter');
  const dest = join(dir, 'so101_task.py');
  if (UNSAFE.test(dest)) return () => {
    throw new Error('The cache folder path has characters that are unsafe in a command: ' + dest);
  };
  mkdirSync(dir, { recursive: true });
  copyFileSync(src, dest);
  return () => (OS === 'windows' ? `python "${dest}"` : `python '${dest}'`);
}
