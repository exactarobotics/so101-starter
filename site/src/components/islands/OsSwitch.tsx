import { useEffect, type ReactElement } from 'react';
import { useHelper } from '../../lib/bridge';
import { chosenOS, OS_LABEL, setOS, useOS, type UiOS } from '../../lib/os';

const ICON: Record<UiOS, ReactElement> = {
  ubuntu: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="3.5" r="1.6" fill="currentColor" />
      <circle cx="4.6" cy="16.3" r="1.6" fill="currentColor" />
      <circle cx="19.4" cy="16.3" r="1.6" fill="currentColor" />
    </svg>
  ),
  windows: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 5.5 10.5 4.5v7H3zM11.5 4.4 21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.4z" />
    </svg>
  ),
};

/** The bar at the very top: which computer the commands are written for. */
export default function OsSwitch() {
  const os = useOS();
  const { status, info } = useHelper();

  // The website runs on this computer and knows what it is: follow it,
  // unless the person picked a side themselves.
  useEffect(() => {
    if (status !== 'online' || !info || chosenOS()) return;
    const real: UiOS | null = info.os === 'windows' ? 'windows' : info.os === 'linux' ? 'ubuntu' : null;
    if (real && real !== os) setOS(real, false);
  }, [status, info, os]);

  const real = status === 'online' && info ? (info.os === 'windows' ? 'Windows' : info.os === 'linux' ? 'Ubuntu' : 'macOS') : null;
  const mismatch = real && real !== OS_LABEL[os];

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
      <span className="text-[13.5px] font-medium text-brand-dark">Show the commands for:</span>
      <div role="radiogroup" aria-label="Your computer" className="flex rounded-full border border-line bg-white p-0.5">
        {(['ubuntu', 'windows'] as UiOS[]).map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={os === o}
            onClick={() => setOS(o)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[13.5px] font-semibold transition ${
              os === o ? 'bg-brand text-white' : 'text-muted-2 hover:text-brand-dark'
            }`}
          >
            {ICON[o]}
            {OS_LABEL[o]}
          </button>
        ))}
      </div>
      {mismatch && (
        <span className="text-[12.5px] text-[#8A5A00]">
          This computer is {real}: Run uses the {real} version.{' '}
          <button type="button" className="underline" onClick={() => setOS(real === 'Windows' ? 'windows' : 'ubuntu')}>
            Show {real}
          </button>
        </span>
      )}
    </div>
  );
}
