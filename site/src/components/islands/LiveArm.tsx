// The picture on a task page. Once an arm is connected it turns into a live 3D
// copy of it, and stays in view in the corner while you scroll to Run.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createScene, type Scene3D } from '../../lib/arm3d';
import { follow } from '../../lib/usb/live';
import { useUsb } from '../../lib/usb/session';

export default function LiveArm({ children, caption, both = false }: { children?: ReactNode; caption: string; both?: boolean }) {
  const u = useUsb();
  const ready = u.follower.status === 'ready';
  const leader = both && u.leader.status === 'ready';
  const place = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene3D | null>(null);
  const [live, setLive] = useState(false); // the 3D arm is on screen
  const [inView, setInView] = useState(true);
  const [awake, setAwake] = useState(true);
  const [small, setSmall] = useState(true); // the corner window is open

  useEffect(() => {
    if (!ready || !host.current) return;
    const stop = () => {
      setScene(null);
      setLive(false);
    };
    const s = createScene(host.current, () => {
      s!.show('follower', true);
      setScene(s);
    }, () => setLive(true), stop); // no 3D on this computer: the picture stays
    return () => {
      s?.dispose();
      stop();
    };
  }, [ready]);

  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: '-130px 0px -80px 0px', threshold: 0.15 });
    seen.observe(place.current!);
    const wake = () => setAwake(!document.hidden);
    document.addEventListener('visibilitychange', wake);
    return () => {
      seen.disconnect();
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  const corner = live && !inView;
  const watching = awake && (inView || small);
  useEffect(() => (scene && watching ? follow('follower', (m, v) => scene.angle('follower', m, v)) : undefined), [scene, watching]);
  useEffect(() => {
    scene?.show('leader', leader);
    return scene && leader && watching ? follow('leader', (m, v) => scene.angle('leader', m, v)) : undefined;
  }, [scene, leader, watching]);

  return (
    <figure className="flex flex-col gap-2">
      <div ref={place} className="relative aspect-[25/14]">
        <div
          data-live-arm={live ? (corner ? 'corner' : 'page') : 'off'}
          className={
            corner
              ? `fixed right-4 bottom-[84px] z-40 aspect-[25/14] w-[190px] overflow-hidden rounded-[14px] border-[1.5px] border-brand-dark bg-soft shadow-[0_6px_24px_rgba(20,40,28,0.18)] md:w-[270px] ${small ? '' : 'hidden'}`
              : 'absolute inset-0 overflow-hidden rounded-[14px] border border-line bg-soft'
          }
        >
          <div className={live ? 'hidden' : ''}>{children}</div>
          <div ref={host} className={`absolute inset-0 ${live ? '' : 'opacity-0 pointer-events-none'}`} role={live ? 'img' : undefined} aria-label={live ? 'Live 3D copy of your arm' : undefined} />
          {live && (
            <span className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[12.5px] font-semibold text-brand-dark">
              <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
              Live
            </span>
          )}
          {corner && (
            <button type="button" onClick={() => setSmall(false)} className="absolute top-2 right-2 rounded-full bg-white/90 px-2.5 py-1 text-[12.5px] font-semibold text-muted-2 hover:text-ink">
              Hide
            </button>
          )}
        </div>
        {corner && !small && (
          <button type="button" onClick={() => setSmall(true)} className="fixed right-4 bottom-[84px] z-40 rounded-full border-[1.5px] border-brand-dark bg-white px-3.5 py-2 text-[13.5px] font-semibold text-brand-dark">
            Show live arm
          </button>
        )}
      </div>
      <figcaption className="text-[13.5px] text-muted">
        {live ? 'This copies your arm as it moves. Motors turn green while they are turning. Drag to look around.' : caption}
      </figcaption>
    </figure>
  );
}
