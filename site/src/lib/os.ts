// Which computer the guide is written for: Ubuntu or Windows. Chosen with the
// switch at the top of every page, saved in this browser, and guessed from the
// browser the first time. Pages hide text with the classes .only-ubuntu /
// .only-windows (see global.css); command boxes pick their wording from it.
import { useEffect, useState } from 'react';
import type { Platform } from './commands';

export type UiOS = 'ubuntu' | 'windows';

export const OS_KEY = 'so101.os.v1';
const EVENT = 'so101-os';

export const OS_LABEL: Record<UiOS, string> = { ubuntu: 'Ubuntu', windows: 'Windows' };

export function guessOS(): UiOS {
  return typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent) ? 'windows' : 'ubuntu';
}

/** The saved choice, or null if the person never picked one. */
export function chosenOS(): UiOS | null {
  try {
    const v = localStorage.getItem(OS_KEY);
    return v === 'ubuntu' || v === 'windows' ? v : null;
  } catch {
    return null;
  }
}

export function getOS(): UiOS {
  if (typeof window === 'undefined') return 'ubuntu';
  return chosenOS() ?? guessOS();
}

export function setOS(os: UiOS, remember = true) {
  if (remember) {
    try {
      localStorage.setItem(OS_KEY, os);
    } catch {
      /* private mode: still applies until reload */
    }
  }
  document.documentElement.dataset.os = os;
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** The commands.json platform for this choice. */
export const platformOf = (os: UiOS): Platform => (os === 'windows' ? 'windows' : 'linux');

export function useOS(): UiOS {
  const [os, set] = useState<UiOS>('ubuntu');
  useEffect(() => {
    set(getOS());
    const on = () => set(getOS());
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return os;
}
