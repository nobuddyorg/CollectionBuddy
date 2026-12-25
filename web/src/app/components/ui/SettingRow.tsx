'use client';

import { useId, useState, type ReactNode } from 'react';

import { CHECKBOX } from './checkboxClasses';
import { InfoToggle } from './InfoToggle';

/** An opt-in of the account menu: its checkbox, a control of its own where it has one, and its hint behind the "i". */
export function SettingRow({
  testIdPrefix,
  label,
  infoLabel,
  hint,
  checked,
  disabled = false,
  onChange,
  control,
  children,
}: {
  /** Of `<prefix>-toggle`, `<prefix>-info` and `<prefix>-hint`. */
  testIdPrefix: string;
  label: string;
  infoLabel: string;
  hint: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  control?: ReactNode;
  /** What stands under the row: an error, a count. */
  children?: ReactNode;
}) {
  const hintId = useId();
  const [hintOpen, setHintOpen] = useState(false);
  return (
    <div className="px-3 py-0.5">
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 min-h-9 text-sm cursor-pointer">
          <input
            type="checkbox"
            data-testid={`${testIdPrefix}-toggle`}
            checked={checked}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
            aria-describedby={hintId}
            className={CHECKBOX}
          />
          {label}
        </label>
        {control}
        <InfoToggle
          testId={`${testIdPrefix}-info`}
          label={infoLabel}
          hintId={hintId}
          open={hintOpen}
          onToggle={() => setHintOpen((open) => !open)}
        />
      </div>
      <div
        id={hintId}
        hidden={!hintOpen}
        data-testid={`${testIdPrefix}-hint`}
        className="space-y-1 pb-1 text-xs text-muted-foreground"
      >
        {hint}
      </div>
      {children}
    </div>
  );
}
