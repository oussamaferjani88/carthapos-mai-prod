import { ScanLine, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales } from './salesData';
import { targetStyle, truncateStyle } from './styles';

/**
 * `search-barcode` — the product search field.
 *
 * IN PREVIEW the field is a real controlled input bound to the demo's
 * `searchQuery`, so typing filters the product grid live; the scan button stays a
 * visual affordance (a scan needs hardware the preview does not have) and the
 * status chip follows the demo register's open/closed state.
 *
 * With no demo mounted the field is inert exactly as before: previews are static,
 * and an `aria-disabled` form with no focusable control is what keeps the editor
 * from stealing focus. Both the field and the scan button meet the 44px target
 * floor, so the pair fits inside the 3-row minimum box.
 */
export interface SearchBarcodeProps {
  readonly placeholder: string;
  readonly showScanButton: boolean;
  readonly statusChip: boolean;
  readonly statusLabel: string;
}

export function SearchBarcode({
  placeholder,
  showScanButton,
  statusChip,
  statusLabel,
}: SearchBarcodeProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const label = placeholder || t('widgets.searchBarcode.placeholder');

  const demoStatus =
    sales && sales.register.status === 'closed'
      ? t('widgets.searchBarcode.statusClosed')
      : t('widgets.searchBarcode.status');
  const status = sales ? demoStatus : statusLabel.trim() || t('widgets.searchBarcode.status');

  return (
    <form
      aria-label={t('widgets.searchBarcode.name')}
      aria-disabled={sales ? undefined : 'true'}
      onSubmit={(event) => event.preventDefault()}
      style={{ display: 'flex', height: '100%', gap: 'var(--pb-gap)' }}
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-2"
        style={targetStyle({ justifyContent: 'flex-start', padding: '0 var(--pb-pad)' })}
      >
        <Search aria-hidden style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-muted)' }} />
        {sales ? (
          <input
            type="search"
            data-testid="search-input"
            value={sales.searchQuery}
            placeholder={label}
            aria-label={label}
            onChange={(event) => sales.dispatch({ type: 'catalog/setSearch', query: event.target.value })}
            className="min-w-0 flex-1 bg-transparent outline-none"
            style={{ color: 'var(--pb-text)', font: 'inherit', border: 'none' }}
          />
        ) : (
          <span className="truncate" style={{ color: 'var(--pb-muted)' }}>
            {label}
          </span>
        )}
        {/* The barcode hint only appears once the box is wide enough to hold it
            alongside the placeholder. */}
        <span className="@[32rem]:inline ms-auto hidden shrink-0 text-xs" style={{ color: 'var(--pb-muted)' }}>
          {t('widgets.searchBarcode.hint')}
        </span>
      </div>
      {statusChip ? (
        <span
          data-testid="search-status-chip"
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 'calc(var(--pb-gap) / 2)',
            padding: '0 var(--pb-pad)',
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--pb-success) 15%, var(--pb-surface))',
            border: '1px solid color-mix(in srgb, var(--pb-success) 35%, var(--pb-surface))',
            color: 'var(--pb-success)',
            fontSize: 'calc(var(--pb-font-size) * 0.8)',
            fontWeight: 500,
          }}
        >
          <span
            aria-hidden
            className="inline-block shrink-0"
            style={{ width: 8, height: 8, borderRadius: 9999, background: 'var(--pb-success)' }}
          />
          <span className="truncate" style={truncateStyle}>
            {status}
          </span>
        </span>
      ) : null}
      {showScanButton ? (
        <div className="shrink-0" style={targetStyle({ padding: '0 var(--pb-pad)' })}>
          <ScanLine aria-hidden style={{ width: 16, height: 16 }} />
          <span className="@[30rem]:inline hidden" style={truncateStyle}>
            {t('widgets.searchBarcode.scan')}
          </span>
        </div>
      ) : null}
    </form>
  );
}
