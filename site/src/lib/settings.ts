// The person's ports and arm names, kept in this browser only (localStorage).
// Every command box on every page reads from here, so they are typed once.
import { useEffect, useState } from 'react';
import { defaultFor, isValid, variables } from './commands';
import { getOS, platformOf } from './os';

const KEY = 'so101.settings.v1';
const EVENT = 'so101-settings';

export type Values = Record<string, string>;

// Values that differ by computer (ports: /dev/ttyACM0 vs COM3) are saved
// separately for Ubuntu and Windows, so switching the guide keeps both.
const perOS = (k: string) => !!variables[k]?.default_windows;
const keyFor = (k: string) => (perOS(k) && typeof window !== 'undefined' && getOS() === 'windows' ? `${k}@windows` : k);

/** The guide's examples as the server renders them (Ubuntu), for a first paint that matches. */
function serverDefaults(): Values {
  return Object.fromEntries(Object.keys(variables).map((k) => [k, defaultFor(k, 'linux')]));
}

export function defaults(): Values {
  const p = typeof window === 'undefined' ? 'linux' : platformOf(getOS());
  return Object.fromEntries(Object.keys(variables).map((k) => [k, defaultFor(k, p)]));
}

export function load(): Values {
  const out = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Values;
    for (const k of Object.keys(out)) {
      let v = saved[keyFor(k)];
      // A COM port saved before ports were kept per computer still counts on Windows.
      if (v === undefined && keyFor(k) !== k && /^COM/.test(saved[k] ?? '')) v = saved[k];
      if (typeof v === 'string' && isValid(k, v)) out[k] = v;
    }
  } catch {
    /* first visit or private mode */
  }
  return out;
}

export function save(patch: Values) {
  let stored: Values = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || '{}') as Values;
  } catch {
    /* start fresh */
  }
  for (const [k, v] of Object.entries(patch)) stored[keyFor(k)] = v;
  const next = load();
  Object.assign(next, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    /* storage full or blocked: values still apply until reload */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
}

export function reset(names: string[]) {
  const d = defaults();
  save(Object.fromEntries(names.map((n) => [n, d[n]])));
}

/** React hook: current values, updated when any box on the page saves. */
export function useSettings(): Values {
  const [values, setValues] = useState<Values>(serverDefaults);
  useEffect(() => {
    setValues(load());
    const onChange = () => setValues(load());
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onChange);
    window.addEventListener('so101-os', onChange); // Ubuntu ⇄ Windows: other ports
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener('storage', onChange);
      window.removeEventListener('so101-os', onChange);
    };
  }, []);
  return values;
}
