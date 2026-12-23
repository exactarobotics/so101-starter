// "This arm's paths" (task 16): each taught path, its waypoints, and whether
// every waypoint fits the connected arm's limits.
import { MOTORS, MOTOR_INFO, fmt, useArmState, type Motor } from '../../lib/arm';
import { deletePath, usePaths } from '../../lib/usb/poses';
import { MARGIN } from '../../lib/usb/robot';

export default function PathsPanel() {
  const paths = usePaths();
  const arm = useArmState();
  if (!paths) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-soft px-4.5 py-3 text-[14.5px] text-muted-2">
        <b className="text-ink">Paths:</b> connect the follower arm (top of the page) to see the paths this arm has learned.
      </div>
    );
  }
  const outside = (m: Motor, v: number) => {
    const l = arm?.limits[m];
    // Up to 1° past the safe range is fine: the arm stops just inside it.
    return !!l && (v < l[0] + MARGIN - 1 || v > l[1] - MARGIN + 1);
  };
  const names = Object.keys(paths).sort();
  return (
    <div className="toy-soft flex flex-col gap-3 rounded-2xl border border-line bg-white px-4.5 py-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-display text-[17px] font-bold">This arm’s paths</h3>
        <span className="text-[13px] text-muted">kept in this browser, for this arm</span>
      </div>
      {names.length === 0 ? (
        <p className="text-[14.5px] text-muted-2">None yet. Teach one with step 1 below.</p>
      ) : (
        names.map((n) => {
          const pts = paths[n];
          const bad = pts.findIndex((p) => MOTORS.some((m) => p[m] !== undefined && outside(m, p[m]!)));
          return (
            <div key={n} className="rounded-xl border border-line-2 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <b className="font-mono text-[15px] text-ink">{n}</b>
                <span className="text-[13.5px] text-muted-2">{pts.length} waypoints</span>
                <span className={`text-[13px] font-semibold ${bad >= 0 ? 'text-[#B03A35]' : 'text-brand-dark'}`}>
                  {bad >= 0 ? `⚠ waypoint ${bad + 1} is past a limit` : '✓ fits this arm'}
                </span>
                <button type="button" onClick={() => deletePath(n)} className="ml-auto text-[13px] text-muted underline underline-offset-2 hover:text-[#B03A35]" aria-label={`Delete path ${n}`}>
                  Delete
                </button>
              </div>
              <ol className="mt-1.5 flex flex-col gap-0.5 text-[12.5px] text-muted-2">
                {pts.map((p, i) => (
                  <li key={i} className="flex flex-wrap gap-x-3">
                    <span className="w-6 font-semibold text-ink">{i + 1}.</span>
                    {MOTORS.filter((m) => p[m] !== undefined).map((m) => (
                      <span key={m} className={outside(m, p[m]!) ? 'font-semibold text-[#B03A35]' : ''}>
                        {MOTOR_INFO[m].name} {fmt(p[m]!, m)}
                      </span>
                    ))}
                  </li>
                ))}
              </ol>
            </div>
          );
        })
      )}
    </div>
  );
}
