import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Palette, Play, X } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { isWelcomeDismissed, rememberWelcomeDismissed } from './welcomeStorage';

export interface WelcomeCardProps {
  /** The per-project localStorage key the dismissal is remembered under. */
  readonly storageKey: string;
  readonly onThemes: () => void;
  readonly onBrand: () => void;
  readonly onTry: () => void;
}

/**
 * The first-run card: three next steps for a project with no saved layout yet.
 * Dismissal is remembered in localStorage (wrapped, so a private window or a
 * blocked storage simply shows the card again rather than crashing).
 */
export function WelcomeCard({ storageKey, onThemes, onBrand, onTry }: WelcomeCardProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [dismissed, setDismissed] = useState(() => isWelcomeDismissed(storageKey));

  if (dismissed) return null;

  const dismiss = () => {
    rememberWelcomeDismissed(storageKey);
    setDismissed(true);
  };

  return (
    <section className="pbe-float pbe-welcome" role="dialog" aria-labelledby="pbe-welcome-title" data-testid="welcome-card">
      <div className="flex items-start justify-between gap-3">
        <h2 id="pbe-welcome-title" className="text-[15px] font-semibold">
          {t('welcome.title')}
        </h2>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          aria-label={t('welcome.dismiss')}
          title={t('welcome.dismiss')}
          data-testid="welcome-dismiss"
          onClick={dismiss}
        >
          <X aria-hidden />
        </button>
      </div>
      <p className="text-[13px] text-[#5A6267]">{t('welcome.body')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="pbe-btn pbe-btn-secondary" data-testid="welcome-themes" onClick={onThemes}>
          <Palette aria-hidden />
          {t('welcome.chooseTheme')}
        </button>
        <button type="button" className="pbe-btn pbe-btn-secondary" data-testid="welcome-brand" onClick={onBrand}>
          <Image aria-hidden />
          {t('welcome.addLogo')}
        </button>
        <button type="button" className="pbe-btn pbe-btn-primary" data-testid="welcome-try" onClick={onTry}>
          <Play aria-hidden />
          {t('topbar.preview')}
        </button>
      </div>
    </section>
  );
}
