/**
 * The parts every section of the till is built from, so Clients, Fournisseurs, Services…
 * read as one application: a one-line header with the main action on the right, a slim
 * strip of figures (never a wall of cards above the list), pill tabs, and a search row.
 * Colours come from the model's theme through the Tailwind tokens.
 */
import { Search, X } from 'lucide-react';

import { cn } from '../lib/utils';
import { Input } from './ui/input';
import { tr } from '@/lib/i18n';

export function PageHeader({ title, subtitle, children }) {
  return (
    <header data-pg="head" className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <span data-pg="initial" aria-hidden="true" className="hidden">{String(title ?? '').trim().charAt(0)}</span>
      <div data-pg="titles" className="me-auto min-w-0">
        <h1 data-pg="title" className="text-2xl font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle ? <p data-pg="subtitle" className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {children ? <div data-pg="actions" className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

const TONES = { success: 'text-success', warning: 'text-warning', danger: 'text-destructive', primary: 'text-primary-text' };

/**
 * @param {{ items: Array<{ label: string, value: import('react').ReactNode, tone?: 'success'|'warning'|'danger'|'primary',
 *   onClick?: () => void, active?: boolean }> }} props
 *   A tone only colours a figure that is not zero: a red « 0 » would cry wolf.
 */
export function StatStrip({ items }) {
  return (
    <div data-pg="stats" className="flex flex-wrap overflow-hidden rounded-xl border bg-card" data-testid="stat-strip">
      {items.map(({ label, value, tone, onClick, active }) => {
        const Cell = onClick ? 'button' : 'div';
        const zero = value === 0 || value === '0';
        return (
          <Cell
            key={label}
            data-pg="stat"
            {...(onClick ? { type: 'button', onClick, 'aria-pressed': Boolean(active) } : {})}
            className={cn(
              '-mb-px -me-px min-w-[130px] flex-1 border-b border-e px-4 py-3 text-start',
              onClick && 'transition-colors hover:bg-muted/60',
              active && 'bg-primary-soft',
            )}
          >
            <span data-pg="stat-label" className="block truncate text-[13px] text-muted-foreground">{label}</span>
            <span data-pg="stat-value" className={cn('mt-0.5 block truncate text-xl font-bold tabular-nums', !zero && TONES[tone])}>{value}</span>
          </Cell>
        );
      })}
    </div>
  );
}

/** @param {{ tabs: Array<{ id: string, label: string, icon?: Function, count?: number }>, value: string, onChange: (id: string) => void }} props */
export function PageTabs({ tabs, value, onChange, children }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div data-pg="tabs" className="flex flex-wrap gap-1 rounded-xl border bg-card p-1" role="tablist">
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={value === id}
            onClick={() => onChange(id)}
            className={cn(
              'flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors',
              value === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
            )}
          >
            {Icon ? <Icon className="h-4 w-4" /> : null}
            {label}
            {count !== undefined ? <span className="tabular-nums opacity-75">{count}</span> : null}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder, className }) {
  return (
    <div data-pg="search" className={cn('relative min-w-[220px] max-w-md flex-1', className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-11 bg-card ps-9 pe-10" />
      {value ? (
        <button type="button" aria-label={tr('Effacer')} onClick={() => onChange('')} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

/** A list with its own frame: the table starts at the top, without a title repeating the page's. */
export function ListFrame({ children, className }) {
  return <div data-pg="list" className={cn('overflow-hidden rounded-xl border bg-card', className)}>{children}</div>;
}
