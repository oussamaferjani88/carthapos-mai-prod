/** The controls of « Conception du ticket ». */
import { useId } from 'react';

import { cn } from '../../lib/utils';
import { Input } from '../ui/input';
import { Switch } from '../ui/switch';
import { Textarea } from '../ui/textarea';

export function Group({ title, hint, children }) {
  return (
    <section data-pg="box" className="rounded-xl border bg-card p-4">
      <h2 className="text-[15px] font-semibold leading-tight">{title}</h2>
      {hint ? <p className="mt-1 text-[13px] text-muted-foreground">{hint}</p> : null}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

/** One answer among a few, all in sight. */
export function Choice({ label, value, options, onChange, disabled }) {
  const id = useId();
  return (
    <div>
      {label ? <p id={id} className="mb-1.5 text-[13px] font-medium text-muted-foreground">{label}</p> : null}
      <div role="radiogroup" aria-labelledby={label ? id : undefined} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            style={option.font ? { fontFamily: option.font } : undefined}
            className={cn('min-h-10 rounded-lg border px-3 text-sm transition-colors disabled:opacity-60', value === option.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted')}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A line of the ticket: shown or not, and under it what it needs. */
export function Toggle({ label, hint, checked, onChange, disabled, children }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="flex min-h-9 cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0">
          <span className="block text-sm">{label}</span>
          {hint ? <span className="block text-[13px] text-muted-foreground">{hint}</span> : null}
        </span>
        <Switch id={id} aria-label={label} checked={checked} onCheckedChange={onChange} disabled={disabled} />
      </label>
      {checked && children ? <div className="space-y-2 pb-1">{children}</div> : null}
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder, lines = 1, disabled, ltr }) {
  const Field = lines > 1 ? Textarea : Input;
  return (
    <Field
      aria-label={label} value={value} placeholder={placeholder || label} disabled={disabled} dir={ltr && value ? 'ltr' : undefined}
      onChange={(event) => onChange(event.target.value)} maxLength={lines > 1 ? 400 : 200} {...(lines > 1 ? { rows: lines } : { className: 'h-10' })}
    />
  );
}
