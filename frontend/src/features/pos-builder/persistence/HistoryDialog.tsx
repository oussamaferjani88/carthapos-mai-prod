import { useTranslation } from 'react-i18next';
import { History, RotateCcw, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { usePersistence } from './persistenceContext';

/**
 * Published-version history.
 *
 * One row per successful publish, newest first. Restore is a single undoable
 * `document/replace`, so pressing Ctrl+Z after a restore brings back the layout
 * the operator chose the snapshot FROM — restoring can never lose the current
 * work behind a destructive edit.
 */

export interface HistoryDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function HistoryDialog({ open, onOpenChange }: HistoryDialogProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();

  if (!persistence) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('persistence.historyTitle')}</DialogTitle>
          <DialogDescription>{t('persistence.historyBody')}</DialogDescription>
        </DialogHeader>

        <HistoryList />
      </DialogContent>
    </Dialog>
  );
}
/**
 * The saved versions, newest first, each with Restore and Delete. Shared by the
 * dialog and the right panel's History tab, so both behave the same.
 */
export function HistoryList() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();
  if (!persistence) return null;
  const entries = [...persistence.history].sort((a, b) => b.publishedAt - a.publishedAt);

  return (
    <div data-testid="history-list">
    {entries.length === 0 ? (
      <div className="py-8 text-center text-sm text-muted-foreground">
        {t('persistence.historyEmpty')}
      </div>
    ) : (
      <ScrollArea className="max-h-80">
        <ul className="space-y-2">
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-md border p-2.5"
            >
              <div className="flex items-center gap-2 text-sm">
                <History className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span>{new Date(entry.publishedAt).toLocaleString()}</span>
                <span className="text-xs text-muted-foreground">
                  {index === 0 ? `· ${t('persistence.historyNewest')}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => persistence.restoreHistory(entry.id)}
                  title={t('persistence.historyRestore')}
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden />
                  {t('persistence.historyRestore')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => persistence.deleteHistory(entry.id)}
                  title={t('persistence.historyDelete')}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  <span className="sr-only">{t('persistence.historyDelete')}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </ScrollArea>
    )}
    </div>
  );
}
