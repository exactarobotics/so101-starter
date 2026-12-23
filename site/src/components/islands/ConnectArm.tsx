// "Connect your arm" panel: links the arm to this page over USB (Web Serial).
// Once connected, the Simple tasks' Run buttons move the arm from the browser.
import { usb, useUsb, type Role } from '../../lib/usb/session';
import { href } from '../../data/site';

const USB = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 2v14" />
    <path d="m9 5 3-3 3 3" />
    <circle cx="12" cy="19" r="3" />
    <path d="M7 9v2a2 2 0 0 0 2 2h3M17 7v4a2 2 0 0 1-2 2h-3" />
    <rect x="15.5" y="5" width="3" height="3" rx=".5" />
    <circle cx="7" cy="8" r="1.4" />
  </svg>
);

function Row({ role, label, hint }: { role: Role; label: string; hint: string }) {
  const u = useUsb();
  const s = u[role];
  const busy = s.status === 'connecting';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.status === 'ready' ? 'bg-brand' : s.status === 'error' ? 'bg-[#C9413A]' : busy ? 'animate-pulse bg-[#D9A400]' : 'bg-[#B8C4BC]'}`}
        aria-hidden="true"
      />
      <div className="min-w-[220px] flex-1 text-[15px] leading-normal text-muted-2">
        <b className="text-ink">{label}: </b>
        {s.status === 'ready' && <span className="font-semibold text-brand-dark">connected ✓ 6 motors, calibrated</span>}
        {s.status === 'connecting' && <span>connecting…</span>}
        {s.status === 'off' && <span>{hint}</span>}
        {s.status === 'error' && (
          <span className="font-semibold text-[#B03A35]">
            {s.error}
            {/not calibrated|no usable calibration/.test(s.error ?? '') && (
              <>
                {' '}
                <a href={href('/calibration/#browser')}>Calibrate it in the browser →</a>
              </>
            )}
          </span>
        )}
      </div>
      {s.status === 'ready' ? (
        <button
          type="button"
          disabled={u.running && role === 'follower'}
          onClick={() => usb.disconnect(role, true)}
          className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-muted-2 hover:border-brand disabled:opacity-50"
        >
          Disconnect
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => usb.pick(role)}
          className="toy-btn flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[15px] font-semibold text-white shadow-[0_4px_14px_rgba(35,122,63,0.25)] hover:bg-brand-dark disabled:opacity-60"
        >
          {USB}
          {s.status === 'error' ? 'Try again' : `Connect ${label.toLowerCase()}`}
        </button>
      )}
    </div>
  );
}

export default function ConnectArm({ leader = false }: { leader?: boolean }) {
  const u = useUsb();
  if (!u.supported) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-soft px-4.5 py-3.5 text-[15px] leading-normal text-muted-2">
        <span className="text-brand-dark">{USB}</span>
        <p className="min-w-[240px] flex-1">
          <b className="text-ink">Run tasks straight from this page:</b> open it in <b>Chrome</b> or <b>Edge</b> on a computer and plug in the arm. They can talk to the arm over USB, with nothing to install. (Firefox, Safari and phones can't yet; Copy still works everywhere.)
        </p>
      </div>
    );
  }
  return (
    <div className="toy-card flex flex-col gap-3 rounded-2xl border border-line bg-soft px-4.5 py-4">
      <div className="flex items-center gap-2.5 text-brand-dark">
        {USB}
        <h2 className="font-display text-[17px] font-bold text-ink">Connect your arm with USB</h2>
        <span className="rounded-full bg-mint-2 px-2.5 py-0.5 text-[12px] font-semibold">nothing to install</span>
      </div>
      <Row role="follower" label="Follower arm" hint="plug in its USB cable and switch its power on, then press Connect and choose its port (e.g. “USB Single Serial”, ttyACM0 or COM3)." />
      {leader && <Row role="leader" label="Leader arm" hint="only this task needs it: plug it in too, press Connect and choose the other port." />}
      {u.follower.status === 'ready' && (
        <p className="text-[13.5px] text-muted">Every <b>Run</b> button on the task pages now moves the arm from this browser. The arm stays connected when you open the next task.</p>
      )}
    </div>
  );
}
