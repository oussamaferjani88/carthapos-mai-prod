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

/**
 * Offer to restore a surviving draft on mount.
 *
 * A draft survives exactly when the operator edited and did NOT publish before
 * the session ended (publish deletes the draft), so its presence means the
 * draft is newer than anything stored — the prompt is honest by construction.
 * "Restore" keeps whatever the hydration already mounted; "Discard" replaces
 * the document with the configuration-derived source as one undoable step and
 * clears the draft.
 */
export function DraftProposalDialog() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();
  if (!persistence?.draftProposal) return null;

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : persistence.discardDraft())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('persistence.draftFoundTitle')}</DialogTitle>
          <DialogDescription>{t('persistence.draftFoundBody')}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => persistence.discardDraft()}>
            {t('persistence.draftDiscard')}
          </Button>
          <Button type="button" onClick={() => persistence.restoreDraft()}>
            {t('persistence.draftRestore')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}