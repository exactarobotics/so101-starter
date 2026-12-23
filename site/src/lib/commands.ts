// The one list of commands (runner/commands.json), shared with the runner.
// The pages show these and ask the runner to run them by id. They never
// send free text, so only what is in this file can ever run.
import catalog from '../../runner/commands.json';

export type Platform = 'linux' | 'darwin' | 'windows';

export interface Variable {
  label: string;
  default: string;
  /** Used instead of default when the guide is set to Windows (e.g. COM3). */
  default_windows?: string;
  pattern: string;
  help: string;
}

export interface Command {
  title: string;
  display: string[];
  run?: string;
  platforms: Platform[];
  conda: 'none' | 'base' | 'lerobot';
  cwd?: string;
  sudo?: boolean;
  example?: string[];
  /** Windows wording: replaces display / run / example when Windows is chosen. */
  windows?: Partial<Pick<Command, 'display' | 'run' | 'example'>>;
}

export const variables = catalog.variables as Record<string, Variable>;
export const commands = catalog.commands as Record<string, Command>;

const placeholder = /\{([a-z_]+)\}/g;

export function getCommand(id: string): Command {
  const c = commands[id];
  if (!c) throw new Error(`Unknown command "${id}" — add it to runner/commands.json`);
  return c;
}

/** The command as written for this platform (Windows wording if it has one). */
export function forPlatform(c: Command, p: Platform): Command {
  return p === 'windows' && c.windows ? { ...c, ...c.windows } : c;
}

/** A variable's example value on this platform. */
export function defaultFor(name: string, p: Platform): string {
  const v = variables[name];
  return (p === 'windows' && v?.default_windows) || v?.default || '';
}

/**
 * Display lines for this platform. Windows' Command Prompt continues a long
 * command on the next line with ^ instead of \.
 */
export function displayLines(c: Command, p: Platform): string[] {
  const lines = forPlatform(c, p).display;
  return p === 'windows' ? lines.map((l) => l.replace(/ \\$/, ' ^')) : lines;
}

/** Variable names used by a command, in the order they appear. */
export function varsOf(c: Command): string[] {
  const names = new Set<string>();
  for (const line of [...c.display, c.run ?? '']) {
    for (const m of line.matchAll(placeholder)) names.add(m[1]);
  }
  return [...names];
}

export function fill(text: string, values: Record<string, string>): string {
  return text.replace(placeholder, (_, name: string) => values[name] || variables[name]?.default || name);
}

export function isValid(name: string, value: string): boolean {
  const v = variables[name];
  return !!v && new RegExp(v.pattern).test(value);
}
