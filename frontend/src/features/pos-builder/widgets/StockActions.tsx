import { CalendarClock, ClipboardCheck, PackageCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useShopFeatures } from './shopFeatures';
import { useStock } from './stockData';
import { targetStyle } from './styles';

/**
 * « Réceptions » (shops with the suppliers module only), « Lots et dates » (serial-batch) and « Compter le stock », at the top
 * of the stock blocks. On the till they open the jobs; in the editor they are a picture.
 */
export function StockActions() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const stock = useStock();
  const features = useShopFeatures(null);
  const live = stock?.source === 'live';
  const actions = stock?.actions;
  if (live && !actions) return null;
  const buttons = [
    { id: 'receive', Icon: PackageCheck, label: t('widgets.stock.deliveries'), open: actions?.receive, shown: live ? Boolean(actions?.receive) : features.suppliers !== false },
    { id: 'batches', Icon: CalendarClock, label: t('widgets.stock.batches'), open: actions?.batches, shown: live ? Boolean(actions?.batches) : features.batches === true },
    { id: 'count', Icon: ClipboardCheck, label: t('widgets.stock.countStock'), open: actions?.count, shown: true },
  ].filter((button) => button.shown);

  return (
    <div className="flex shrink-0 items-center" style={{ gap: 8 }} data-testid="stock-actions">
      {buttons.map(({ id, Icon, label, open }) => {
        const Tag = open ? 'button' : 'div';
        return (
          <Tag
            key={id}
            {...(open ? { type: 'button' as const, onClick: open } : {})}
            data-testid={`stock-action-${id}`}
            className="inline-flex items-center"
            style={{
              ...targetStyle({ padding: '0 14px', minHeight: 44 }),
              gap: 8,
              border: '1px solid var(--pb-border)',
              borderRadius: 'var(--pb-radius)',
              background: 'var(--pb-surface)',
              color: 'var(--pb-text)',
              fontFamily: 'inherit',
              fontSize: 14,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              cursor: open ? 'pointer' : 'default',
            }}
          >
            <Icon aria-hidden style={{ width: 18, height: 18, flexShrink: 0 }} />
            {label}
          </Tag>
        );
      })}
    </div>
  );
}
