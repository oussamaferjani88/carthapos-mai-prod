import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { usePersistence } from './persistenceContext';
import { KeyList } from './dialogShared';

/**
 * Result of the last import.
 *
 * Success -> confirm replacing the document (a single undoable step).
 * Failure -> the translated reason plus the stripped-key list, so a hostile or
 * unreadable file is refused in plain language instead of silently half-loading.
 */
export function ImportResultDialog() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();
  const pending = persistence?.importPending;
  if (!pending) return null;
  if (!persistence) return null;

  const close = () => persistence.cancelImport();

  if (pending.status === 'error') {
    return (
      <Dialog open onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('persistence.importFailedTitle')}</DialogTitle>
            <DialogDescription>
              {t(`persistence.importFailed.${pending.reason}`)}
            </DialogDescription>
          </DialogHeader>
          <KeyList label={t('persistence.strippedLabel')} keys={pending.stripped} />
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={close}>
              {t('common.ok')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('persistence.importConfirmTitle')}</DialogTitle>
          <DialogDescription>{t('persistence.importConfirmBody')}</DialogDescription>
        </DialogHeader>
        {pending.stripped.length > 0 ? (
          <KeyList label={t('persistence.strippedLabel')} keys={pending.stripped} />
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={() => persistence.confirmImport()}>
            {t('persistence.importReplace')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}