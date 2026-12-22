import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';

export interface AccessDeniedProps {
  /** The landing page's name, for the way back; null when the user has none. */
  readonly landingName: string | null;
  readonly onBack: () => void;
}

/**
 * The page a user may not open, in Preview: the template's "Accès non autorisé"
 * state (`PermissionRoute.jsx`: a lock, a title, a sentence), drawn with the
 * design's tokens, plus a button back to the user's landing page so the preview
 * is never a dead end. With no page allowed at all, there is no way back to offer.
 */
export function AccessDenied({ landingName, onBack }: AccessDeniedProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div
      role="alert"
      data-testid="access-denied"
      className="flex flex-1 flex-col items-center justify-center text-center"
      style={{ gap: 12, padding: 32, fontFamily: 'var(--pb-font)', color: 'var(--pb-text)' }}
    >
      <span
        aria-hidden
        className="inline-flex items-center justify-center"
        style={{
          width: 56,
          height: 56,
          borderRadius: 999,
          background: 'color-mix(in srgb, var(--pb-muted) 14%, var(--pb-surface))',
          color: 'var(--pb-muted)',
        }}
      >
        <Lock style={{ width: 24, height: 24 }} />
      </span>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t('rbac.accessDenied.title')}</h2>
      <p style={{ margin: 0, maxWidth: 360, fontSize: 14, color: 'var(--pb-muted)' }}>
        {landingName ? t('rbac.accessDenied.body') : t('rbac.accessDenied.noPage')}
      </p>
      {landingName ? (
        <button
          type="button"
          data-testid="access-denied-back"
          onClick={onBack}
          style={{
            marginTop: 4,
            height: 40,
            padding: '0 16px',
            borderRadius: 'var(--pb-radius)',
            border: 'none',
            background: 'var(--pb-primary)',
            color: '#FFFFFF',
            fontWeight: 600,
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          {t('rbac.accessDenied.back', { page: landingName })}
        </button>
      ) : null}
    </div>
  );
}
