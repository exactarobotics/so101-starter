import { useEffect, useState } from 'react';
import { isValid, variables } from '../../lib/commands';
import { save, useSettings } from '../../lib/settings';

/**
 * The "write these down" boxes. Whatever is typed here fills in every
 * command on every page (saved in this browser only).
 */
export default function SetupSettings({ fields }: { fields: string[] }) {
  const values = useSettings();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => setDraft(Object.fromEntries(fields.map((f) => [f, values[f]]))), [values]);

  function commit(name: string) {
    const v = (draft[name] ?? '').trim();
    if (v && isValid(name, v) && v !== values[name]) {
      save({ [name]: v });
      setSaved(name);
      setTimeout(() => setSaved(null), 1800);
    }
  }

  return (
    <div className="flex flex-wrap gap-3">
      {fields.map((name) => {
        const v = variables[name];
        const ok = isValid(name, draft[name] ?? '');
        return (
          <label
            key={name}
            className="flex min-w-[220px] flex-1 flex-col gap-1.5 rounded-[14px] border border-dashed border-[#9FD1AE] bg-soft px-4 py-3"
          >
            <span className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-muted">
              {v.label}
              {saved === name && <span className="normal-case tracking-normal text-brand">Saved ✓</span>}
            </span>
            <input
              value={draft[name] ?? ''}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
              onBlur={() => commit(name)}
              onKeyDown={(e) => e.key === 'Enter' && commit(name)}
              aria-invalid={!ok}
              className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-[17px] font-medium text-brand-dark outline-none focus:ring-2 focus:ring-brand/30 ${
                ok ? 'border-line' : 'border-[#D9534F]'
              }`}
            />
            <span className={`text-[12.5px] ${ok ? 'text-muted' : 'text-[#B03A35]'}`}>{v.help}</span>
          </label>
        );
      })}
    </div>
  );
}
