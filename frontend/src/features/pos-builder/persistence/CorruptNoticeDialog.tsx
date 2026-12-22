import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download } from 'lucide-react';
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
 * A rejected source (a corrupt `configuration.layoutDocument` or draft) was
 * replaced by a fallback at mount. The dialog reports WHY it was rejected and
 * lets the operator download the RAW value — which hydration deliberately never
 * mutates — for forensics ("download the broken document").
 */
export function CorruptNoticeDialog() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();
  const notice = persistence?.notice;
  if (!notice || !persistence) return null;

  return (
    <Dialog open onOpenChange={() => persistence.dismissNotice()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden />
            {t('persistence.corruptTitle')}
          </DialogTitle>
          <DialogDescription>{t('persistence.corruptBody')}</DialogDescription>
        </DialogHeader>
        <KeyList label={t('persistence.problemsLabel')} keys={notice.problems} />
        <KeyList label={t('persistence.strippedLabel')} keys={notice.stripped} />
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => persistence.downloadBrokenDocument()}
          >
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
            {t('persistence.downloadBroken')}
          </Button>
          <Button type="button" onClick={() => persistence.dismissNotice()}>
            {t('common.ok')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}