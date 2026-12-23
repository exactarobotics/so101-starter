import { useHelper } from '../../lib/bridge';
import { useUsb } from '../../lib/usb/session';
import { href } from '../../data/site';

/** Small pill in the header: is the Run button connected to this computer? */
export default function HelperStatus() {
  const { status, info } = useHelper();
  const usbArm = useUsb().follower.status === 'ready';
  const online = status === 'online' || usbArm;
  return (
    <a
      href={href('/run/')}
      title={online ? `Run buttons work: commands run on this computer (${info?.os})` : 'How to connect the arm and run tasks'}
      className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-semibold text-muted-2 no-underline hover:border-brand hover:text-brand-dark"
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-brand shadow-[0_0_0_3px_#DDF0E2]' : status === 'connecting' ? 'bg-[#E8C65A]' : 'bg-[#C3CFC6]'}`}
      />
      {usbArm ? 'Arm connected (USB)' : online ? 'Run button ready' : 'Arm not connected'}
    </a>
  );
}
