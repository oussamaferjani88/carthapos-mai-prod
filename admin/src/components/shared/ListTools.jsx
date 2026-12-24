import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { cn } from '@/lib/utils';

const plain = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Whether every word of the search is in one of the values, accents and case left aside. */
export const matches = (query, values) => {
  const text = plain(values.filter(Boolean).join(' '));
  return plain(query).split(/\s+/).every((word) => text.includes(word));
};

/** One page of a list held in memory. Back to page 1 when `resetOn` changes (the search, a filter). */
export function usePaged(list, size = 25, resetOn = '') {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetOn]);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(page, pages);
  const rows = useMemo(() => list.slice((current - 1) * size, current * size), [list, current, size]);
  return { rows, page: current, pages, setPage, total: list.length };
}

export function SearchBox({ value, onChange, placeholder, className }) {
  return (
    <div className={cn('relative w-full sm:max-w-sm', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" className="pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

/** « 26 à 50 sur 264 », previous, next. Only the count when everything fits on one page. */
export function Pager({ page, pages, total, size = 25, onPage, label = 'résultats', disabled = false }) {
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{pages > 1 ? `${(page - 1) * size + 1} à ${Math.min(page * size, total)} sur ${total}` : `${total} ${label}`}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft />Précédent</Button>
          <span className="tabular-nums">{page} / {pages}</span>
          <Button variant="outline" disabled={disabled || page >= pages} onClick={() => onPage(page + 1)}>Suivant<ChevronRight /></Button>
        </div>
      )}
    </div>
  );
}

export function EmptyList({ icon: Icon, title, text, children }) {
  return (
    <div className="px-6 py-14 text-center">
      {Icon && <Icon className="mx-auto mb-3 size-8 text-muted-foreground/60" />}
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
