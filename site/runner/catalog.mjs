// The list of runnable commands: runner/commands.json, the same file the pages
// show. The website asks for a command by id with values; nothing else runs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const placeholder = /\{([a-z_]+)\}/g;
export const TASK_TOKEN = '@SO101_TASK@';

export const OS = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'darwin' : 'linux';

export function loadCatalog(file = fileURLToPath(new URL('./commands.json', import.meta.url))) {
  const c = JSON.parse(readFileSync(file, 'utf8'));
  for (const [name, v] of Object.entries(c.variables)) {
    if (OS === 'windows' && v.default_windows) v.default = v.default_windows; // e.g. COM3
    v.re = new RegExp(v.pattern);
    if (!v.re.test(v.default)) throw new Error(`variable ${name}: default does not match its pattern`);
  }
  for (const [id, base] of Object.entries(c.commands)) {
    // Windows wording of a command, if it has one ("windows": {display, run, example}).
    const cmd = OS === 'windows' && base.windows ? { ...base, ...base.windows } : base;
    c.commands[id] = cmd;
    if (!cmd.run) cmd.run = cmd.display.join(' && ');
    if (!['', undefined, 'none', 'base', 'lerobot'].includes(cmd.conda)) throw new Error(`command ${id}: unknown conda mode`);
    for (const [, name] of cmd.run.matchAll(placeholder)) {
      if (!c.variables[name]) throw new Error(`command ${id}: unknown variable {${name}}`);
    }
  }
  return c;
}

/** The exact command line for this computer, after every check. Throws a friendly Error. */
export function render(catalog, id, vars = {}, taskInvocation) {
  const cmd = Object.hasOwn(catalog.commands, id) ? catalog.commands[id] : undefined;
  if (!cmd) throw new Error(`Unknown command "${id}".`);
  if (cmd.platforms?.length && !cmd.platforms.includes(OS)) throw new Error(`"${cmd.title}" is not needed on this computer (${OS}).`);
  let bad = null;
  let line = cmd.run.replace(placeholder, (m, name) => {
    const v = catalog.variables[name];
    let val = typeof vars[name] === 'string' ? vars[name] : '';
    if (!val) val = v.default;
    if (!v.re.test(val)) {
      bad ??= new Error(`${v.label} "${val}" is not valid. ${v.help}`);
      return m;
    }
    return val;
  });
  if (bad) throw bad;
  if (line.includes(TASK_TOKEN)) line = line.split(TASK_TOKEN).join(taskInvocation());
  return { cmd, line };
}
