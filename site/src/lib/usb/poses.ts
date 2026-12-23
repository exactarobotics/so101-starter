// Poses taught with the arm connected over USB (tasks 10 and 13), kept in
// this browser for each arm. An arm is recognised by the calibration stored in
// its motors, so a second arm on the same computer has its own poses.
import { useEffect, useState } from 'react';
import { MOTORS, type Motor } from '../arm';

export type Pose = Partial<Record<Motor, number>>;
const OLD_KEY = 'so101.poses.v1'; // before poses were kept per arm
const KEY = (arm: string) => `so101.poses.v2:${arm}`;
const EVENT = 'so101-poses';

let current: string | null = null; // the connected follower arm

/** Called by the USB session when the follower connects (its calibration as an id) or disconnects. */
export function setPoseArm(id: string | null) {
  current = id;
  if (id) {
    try {
      // First time this arm is seen: keep poses taught before they were per arm.
      if (!localStorage.getItem(KEY(id)) && localStorage.getItem(OLD_KEY)) localStorage.setItem(KEY(id), localStorage.getItem(OLD_KEY)!);
    } catch {
      /* private mode */
    }
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function loadPoses(): Record<string, Pose> {
  if (!current) return {};
  try {
    const all = JSON.parse(localStorage.getItem(KEY(current)) || '{}') as Record<string, Record<string, unknown>>;
    const out: Record<string, Pose> = {};
    for (const [name, p] of Object.entries(all)) {
      const pose: Pose = {};
      for (const m of MOTORS) if (typeof p?.[m] === 'number') pose[m] = p[m] as number;
      out[name] = pose;
    }
    return out;
  } catch {
    return {};
  }
}

function store(poses: Record<string, Pose>) {
  if (!current) return;
  localStorage.setItem(KEY(current), JSON.stringify(poses));
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function savePose(name: string, pose: Pose) {
  store({ ...loadPoses(), [name]: pose });
}

export function deletePose(name: string) {
  const p = loadPoses();
  delete p[name];
  store(p);
}

/** The connected arm's poses; null while no arm is connected. */
export function usePoses(): Record<string, Pose> | null {
  const [v, set] = useState<Record<string, Pose> | null>(null);
  useEffect(() => {
    const on = () => set(current ? loadPoses() : null);
    on();
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return v;
}

// -- Paths (task 16): a named list of waypoints, kept per arm like poses ------
const PATH_KEY = (arm: string) => `so101.paths.v1:${arm}`;

export function loadPaths(): Record<string, Pose[]> {
  if (!current) return {};
  try {
    const all = JSON.parse(localStorage.getItem(PATH_KEY(current)) || '{}') as Record<string, unknown>;
    const out: Record<string, Pose[]> = {};
    for (const [name, list] of Object.entries(all)) {
      if (!Array.isArray(list)) continue;
      out[name] = list.map((p) => {
        const pose: Pose = {};
        for (const m of MOTORS) if (typeof p?.[m] === 'number') pose[m] = p[m];
        return pose;
      });
    }
    return out;
  } catch {
    return {};
  }
}

function storePaths(paths: Record<string, Pose[]>) {
  if (!current) return;
  localStorage.setItem(PATH_KEY(current), JSON.stringify(paths));
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function savePath(name: string, waypoints: Pose[]) {
  storePaths({ ...loadPaths(), [name]: waypoints });
}

export function deletePath(name: string) {
  const p = loadPaths();
  delete p[name];
  storePaths(p);
}

/** The connected arm's paths; null while no arm is connected. */
export function usePaths(): Record<string, Pose[]> | null {
  const [v, set] = useState<Record<string, Pose[]> | null>(null);
  useEffect(() => {
    const on = () => set(current ? loadPaths() : null);
    on();
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return v;
}
