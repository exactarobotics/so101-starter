// Page side of the live 3D arm: owns the canvas and talks to the drawing thread.
import type { Motor } from './arm';
import type { ToScene } from './arm3d.worker';
import type { Role } from './usb/session';

export interface Scene3D {
  angle(role: Role, m: Motor, v: number): void;
  show(role: Role, on: boolean): void;
  dispose(): void;
}

/** Starts the drawing thread in `host`. onReady: send it angles. onDrawn: the arm is on screen. onFail: this computer can't show 3D. */
export function createScene(host: HTMLElement, onReady: () => void, onDrawn: () => void, onFail: () => void): Scene3D | null {
  const canvas = document.createElement('canvas');
  if (!canvas.transferControlToOffscreen) return null;
  canvas.className = 'block h-full w-full cursor-grab';
  canvas.style.touchAction = 'pan-y';
  host.append(canvas);
  const worker = new Worker(new URL('./arm3d.worker.ts', import.meta.url), { type: 'module' });
  const send = (msg: ToScene, move: Transferable[] = []) => worker.postMessage(msg, move);
  const dispose = () => {
    size.disconnect();
    worker.terminate();
    canvas.remove();
  };
  const fail = () => {
    dispose();
    onFail();
  };
  worker.onmessage = (e) => (e.data === 'ready' ? onReady() : e.data === 'drawn' ? onDrawn() : fail());
  worker.onerror = fail;
  const off = canvas.transferControlToOffscreen();
  send({ type: 'start', canvas: off, ratio: Math.min(2, window.devicePixelRatio) }, [off]);

  const size = new ResizeObserver(() => {
    if (host.clientWidth && host.clientHeight) send({ type: 'size', w: host.clientWidth, h: host.clientHeight });
  });
  size.observe(host);
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) send({ type: 'turn', dx: e.movementX, dy: e.movementY });
  };
  return {
    angle: (role, m, v) => send({ type: 'angle', role, m, v }),
    show: (role, on) => send({ type: 'show', role, on }),
    dispose,
  };
}
