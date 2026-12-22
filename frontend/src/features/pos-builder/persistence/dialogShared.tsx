import { ScrollArea } from '@/components/ui/scroll-area';

/** Shared, non-layout helper for the persistence dialogs' key lists. */
export function KeyList({ label, keys }: { label: string; keys: readonly string[] }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {keys.length === 0 ? (
        <p className="text-xs text-muted-foreground">—</p>
      ) : (
        <ScrollArea className="max-h-28">
          <ul className="mt-1 space-y-0.5 break-all">
            {keys.slice(0, 50).map((key) => (
              <li key={key} className="font-mono text-[11px] leading-4">
                {key}
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  );
}