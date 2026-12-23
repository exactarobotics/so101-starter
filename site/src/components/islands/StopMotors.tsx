import { useState } from 'react';
import { bridge, useHelper } from '../../lib/bridge';

/** The red safety bar on every task page. Stop ends the running task; the tool then holds the arm still. */
export default function StopMotors() {
  const { status } = useHelper();
  const [sent, setSent] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#F3D3CF] bg-[#FFF5F4] px-4.5 py-3.5">
      <span className="text-[22px]" aria-hidden="true">
        ✋
      </span>
      <p className="min-w-[240px] flex-1 text-[15px] leading-normal text-[#5A2B27]">
        <b>Hands away while it moves.</b> The follower arm moves by itself when you press Run. If anything looks wrong, press <b>Stop motors</b>: the move stops at once and the arm holds still where it is.
        {sent && <span className="block font-semibold">Stop sent ✓</span>}
      </p>
      <button
        type="button"
        onClick={() => {
          if (bridge.stopAll()) {
            setSent(true);
            setTimeout(() => setSent(false), 2500);
          }
        }}
        disabled={status !== 'online'}
        title={status !== 'online' ? 'Run is off: start the website on this computer (npm start)' : 'Stop the running task'}
        className="flex items-center gap-2 rounded-full bg-[#C9413A] px-5 py-3 text-[15px] font-bold whitespace-nowrap text-white shadow-[0_4px_14px_rgba(201,65,58,0.25)] hover:bg-[#B1352F] disabled:opacity-60"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2" />
        </svg>
        Stop motors
      </button>
    </div>
  );
}
