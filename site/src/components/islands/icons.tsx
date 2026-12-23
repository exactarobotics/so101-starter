const base = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const PenIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true" {...base}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);

export const CopyIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true" {...base}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const CheckIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth={2.4} aria-hidden="true" {...base}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const PlayIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4v16l13-8z" />
  </svg>
);

export const StopIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="5" y="5" width="14" height="14" rx="2" />
  </svg>
);
