// What the bar at the bottom of a task page shows: every run card on the page
// registers here, and the bar follows the one that runs or is nearest in view.
import { useEffect, useState } from 'react';

export interface RunCard {
  id: string;
  step: string;
  summary: string;
  el: HTMLElement;
  blocked: string;
  running: boolean;
  ask: string | null;
  status: string;
  run(): void;
  answer(): void;
}
const cards = new Map<string, RunCard>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());

export function putCard(c: RunCard) {
  cards.set(c.id, c);
  changed();
}
export function dropCard(id: string) {
  cards.delete(id);
  changed();
}

function pick(): RunCard | null {
  const all = [...cards.values()];
  const live = all.find((c) => c.running);
  if (live) return live;
  const mid = window.innerHeight / 2;
  const far = (c: RunCard) => {
    const r = c.el.getBoundingClientRect();
    return Math.abs((r.top + r.bottom) / 2 - mid);
  };
  return all.sort((a, b) => far(a) - far(b))[0] ?? null;
}

export function useRunCard(): RunCard | null {
  const [card, set] = useState<RunCard | null>(null);
  useEffect(() => {
    let frame = 0;
    const on = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => set(pick()));
    };
    on();
    subs.add(on);
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(frame);
      subs.delete(on);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  return card;
}
