// Generic choices for tasks 3–16. Each control writes a saved value that the
// command box under it uses, the same way the pen does.
import { useEffect, useState } from 'react';
import { isValid, variables } from '../../lib/commands';
import { MOTORS, MOTOR_INFO } from '../../lib/arm';
import { save, useSettings } from '../../lib/settings';
import { Seg } from './task-ui';
import { usePaths, usePoses } from '../../lib/usb/poses';

const POSE_VARS = new Set(['pose_name', 'pick_pose', 'place_pose']);

export type Control =
  | { var: string; label?: string; type: 'choice'; options: { value: string; label: string }[] }
  | { var: string; label?: string; type: 'motor'; only?: string[] }
  | { var: string; label?: string; type: 'text'; suggestions?: string[] };

function TextControl({ name, suggestions: fixed = [] }: { name: string; suggestions?: string[] }) {
  const values = useSettings();
  const poses = usePoses();
  const paths = usePaths();
  // Pose names: also offer the poses this arm has already learned.
  const learned = POSE_VARS.has(name) ? poses : name === 'path_name' ? paths : null;
  const suggestions = learned ? [...new Set([...fixed, ...Object.keys(learned).sort()])] : fixed;
  const [draft, setDraft] = useState(values[name]);
  useEffect(() => setDraft(values[name]), [values[name]]);
  const ok = isValid(name, draft);
  const commit = (v: string) => {
    setDraft(v);
    if (isValid(name, v)) save({ [name]: v });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={draft}
          onChange={(e) => commit(e.target.value.trim().toLowerCase())}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={!ok}
          className={`w-56 rounded-lg border px-3 py-2 font-mono text-[15px] outline-none focus:ring-2 focus:ring-brand/30 ${ok ? 'border-line' : 'border-[#D9534F]'}`}
        />
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => commit(s)} className="rounded-full border border-line px-3 py-1.5 font-mono text-[13px] text-muted-2 hover:border-brand">
            {s}
          </button>
        ))}
      </div>
      <span className={`text-[12.5px] ${ok ? 'text-muted' : 'text-[#B03A35]'}`}>{variables[name].help}</span>
    </div>
  );
}

export default function TaskOptions({ controls }: { controls: Control[] }) {
  const values = useSettings();
  return (
    <div className="flex flex-col gap-4 rounded-[16px] border border-line-2 bg-white px-5 py-4.5">
      {controls.map((c) => (
        <div key={c.var} className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-ink">{c.label ?? variables[c.var].label}</span>
          {c.type === 'choice' && <Seg value={values[c.var]} options={c.options} onChange={(v) => save({ [c.var]: v })} label={c.label} />}
          {c.type === 'motor' && (
            <Seg
              value={values[c.var]}
              options={MOTORS.filter((m) => !c.only || c.only.includes(m)).map((m) => ({ value: m, label: `${MOTOR_INFO[m].n} · ${MOTOR_INFO[m].name}` }))}
              onChange={(v) => save({ [c.var]: v })}
              label={c.label}
            />
          )}
          {c.type === 'text' && <TextControl name={c.var} suggestions={c.suggestions} />}
        </div>
      ))}
    </div>
  );
}
