import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { usePersistence } from './persistenceContext';

/**
 * Non-blocking banner after a successful publish.
 *
 * The layout document IS saved into the portal configuration, but the generated
 * POS does not consume it yet (backend delivery is a separate workstream, see
 * `BACKEND_DEPENDENCIES.md`). The wording is deliberately precise so the banner
 * never overclaims: it says "saved in your configuration, delivery pending a
 * backend update" and nothing else.
 */
export function LayoutPendingBanner() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const persistence = usePersistence();
  if (!persistence?.layoutPending) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground"
    >
      <span>{t('persistence.layoutPending')}</span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 px-2"
        onClick={() => persistence.dismissLayoutPending()}
      >
        {t('common.dismiss')}
      </Button>
    </div>
  );
}