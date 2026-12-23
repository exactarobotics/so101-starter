export const nav = [
  { href: '/', label: 'Home', key: 'home' },
  { href: '/install/', label: '1 · Install', key: 'install' },
  { href: '/find-port/', label: '2 · USB port', key: 'port' },
  { href: '/motor-ids/', label: '3 · Motor IDs', key: 'ids' },
  { href: '/assembly/', label: '4 · Assembly', key: 'assembly' },
  { href: '/calibration/', label: '5 · Calibration', key: 'calibration' },
  { href: '/tasks/', label: '6 · Simple tasks', key: 'tasks' },
] as const;

export type NavKey = (typeof nav)[number]['key'] | 'run';

export const OFFICIAL_DOCS = 'https://huggingface.co/docs/lerobot/en/so101';

const mediaBase = (import.meta.env.PUBLIC_MEDIA_BASE || import.meta.env.BASE_URL || '').replace(/\/$/, '');

/** A link inside this site, also when it is hosted in a sub-folder (GitHub Pages). */
export const href = (path: string) => import.meta.env.BASE_URL.replace(/\/?$/, '/') + path.replace(/^\//, '');

/** "02-find-usb-port/01-connect-the-board" → video + poster URLs. */
export function media(name: string) {
  return {
    src: `${mediaBase}/videos/${name}.mp4`,
    poster: `${mediaBase}/posters/${name}.jpg`,
  };
}
