// The bar fixed to the bottom of every task page: connect, run and stop are
// always within reach. Esc also stops.
import { useEffect } from 'react';
import { bridge, useHelper } from '../../lib/bridge';
import { useRunCard } from '../../lib/runbar';
import { usb, useUsb } from '../../lib/usb/session';
import { PlayIcon, StopIcon } from './icons';

export default function RunBar() {
  const u = useUsb();
  const { status } = useHelper();
  const card = useRunCard();
  const arm = u.follower.status;
  const ready = arm === 'ready' || status === 'online';
  const running = !!card?.running || u.running;

  const stop = () => {
    usb.stop();
    if (status === 'online') bridge.stopAll();
  };
  useEffect(() => {
    if (!running) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && stop();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const run = () => {
    if (!card) return;
    card.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.run();
  };
  const info = !ready
    ? arm === 'connecting'
      ? 'Connecting…'
      : arm === 'error'
        ? 'Couldn’t connect: see “Connect your arm” on this page'
        : u.supported
          ? 'Arm not connected'
          : 'Open in Chrome or Edge to connect the arm'
    : running
      ? card?.ask
        ? 'The arm is waiting for you'
        : 'Running · Esc or Stop to stop'
      : card?.blocked || card?.status || card?.summary || 'Arm connected';

  return (
    <div role="region" aria-label="Arm controls" className="run-bar fixed inset-x-0 bottom-0 z-40 border-t-2 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-2.5 md:px-8">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${arm === 'error' ? 'bg-[#C9413A]' : ready ? 'bg-brand' : 'bg-[#B8C4BC]'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-[14.5px]">{card?.step ?? 'Your arm'}</b>
          <span className="block truncate text-[13px] text-muted">{info}</span>
        </div>
        {!ready && u.supported && (
          <button type="button" disabled={arm === 'connecting'} onClick={() => usb.pick('follower')} className="toy-btn shrink-0 bg-brand px-5 py-2.5 text-[15px] text-white hover:bg-brand-dark disabled:opacity-60">
            Connect arm
          </button>
        )}
        {ready && card?.ask && (
          <button type="button" onClick={card.answer} className="toy-btn ink shrink-0 bg-ink px-4 py-2.5 text-[15px] text-white">
            {card.ask}
          </button>
        )}
        {ready && !running && card && (
          <button type="button" disabled={!!card.blocked} onClick={run} className="toy-btn flex shrink-0 items-center gap-2 bg-brand px-5 py-2.5 text-[15px] text-white hover:bg-brand-dark disabled:opacity-50">
            <PlayIcon /> Run
          </button>
        )}
        {ready && (
          <button type="button" onClick={stop} aria-label="Stop motors" className="toy-btn red flex shrink-0 items-center gap-2 bg-[#C9413A] px-5 py-2.5 text-[15px] text-white hover:bg-[#B1352F]">
            <StopIcon /> Stop
          </button>
        )}
      </div>
    </div>
  );
}
