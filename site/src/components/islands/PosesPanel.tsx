// "This arm's saved poses": what tasks 10 and 13 can go to, checked against
// the connected arm's limits.
import { MOTORS, MOTOR_INFO, fmt, useArmState, type Motor } from '../../lib/arm';
import { deletePose, usePoses } from '../../lib/usb/poses';
import { MARGIN } from '../../lib/usb/robot';

export default function PosesPanel({ needed = [] }: { needed?: string[] }) {
  const poses = usePoses();
  const arm = useArmState();
  if (!poses) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-soft px-4.5 py-3 text-[14.5px] text-muted-2">
        <b className="text-ink">Saved poses:</b> connect the follower arm (top of the page) to see the poses this arm has learned.
      </div>
    );
  }
  const names = Object.keys(poses).sort();
  const outside = (m: Motor, v: number) => {
    const l = arm?.limits[m];
    // Up to 1° past the safe range is fine: the arm stops just inside it.
    return !!l && (v < l[0] + MARGIN - 1 || v > l[1] - MARGIN + 1);
  };
  return (
    <div className="toy-soft flex flex-col gap-3 rounded-2xl border border-line bg-white px-4.5 py-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-display text-[17px] font-bold">This arm’s saved poses</h3>
        <span className="text-[13px] text-muted">kept in this browser, for this arm</span>
      </div>
      {needed.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {needed.map((n) => (
            <span key={n} className={`rounded-full px-3 py-1 text-[13.5px] font-semibold ${poses[n] ? 'bg-mint-2 text-brand-dark' : 'bg-[#FFF1E0] text-[#8A5A00]'}`}>
              {poses[n] ? `✓ “${n}” taught` : `“${n}” not taught yet`}
            </span>
          ))}
        </div>
      )}
      {names.length === 0 ? (
        <p className="text-[14.5px] text-muted-2">None yet. Teach one with step 1 below.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-2">
          {names.map((n) => {
            const p = poses[n];
            const bad = MOTORS.filter((m) => p[m] !== undefined && outside(m, p[m]!));
            return (
              <li key={n} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5">
                <b className="min-w-[90px] font-mono text-[15px] text-ink">{n}</b>
                <span className="flex flex-1 flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-muted-2">
                  {MOTORS.filter((m) => p[m] !== undefined).map((m) => (
                    <span key={m} className={outside(m, p[m]!) ? 'font-semibold text-[#B03A35]' : ''}>
                      {MOTOR_INFO[m].name} {fmt(p[m]!, m)}
                    </span>
                  ))}
                </span>
                <span className={`text-[13px] font-semibold ${bad.length ? 'text-[#B03A35]' : 'text-brand-dark'}`}>
                  {bad.length ? `⚠ ${bad.map((m) => MOTOR_INFO[m].name).join(', ')} past the limit` : '✓ fits this arm'}
                </span>
                <button type="button" onClick={() => deletePose(n)} className="text-[13px] text-muted underline underline-offset-2 hover:text-[#B03A35]" aria-label={`Delete pose ${n}`}>
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
