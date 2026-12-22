import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';

/**
 * The quantity of a line sold by weight: « 0.350 kg », touched to weigh it again. It takes
 * the place of the − and + of the other lines, which would add whole kilos.
 */
export function MeasureButton({ text, name, height = 44, onClick }: { readonly text: string; readonly name: string; readonly height?: number; readonly onClick?: () => void }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <button
      type="button"
      data-testid="line-measure"
      aria-label={`${t('widgets.cart.changeQuantity')} — ${name}`}
      onClick={onClick}
      className="shrink-0 tabular-nums"
      style={{
        height,
        padding: '0 10px',
        borderRadius: 'var(--pb-radius)',
        border: '1px solid var(--pb-border)',
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
        fontFamily: 'inherit',
        fontSize: 15,
        fontWeight: 800,
        whiteSpace: 'nowrap',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {text}
    </button>
  );
}
