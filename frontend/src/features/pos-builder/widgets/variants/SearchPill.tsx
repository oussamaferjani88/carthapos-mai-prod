import { useTranslation } from 'react-i18next';
import { Search, ScanBarcode } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import type { SearchBarcodeProps } from '../SearchBarcode';

/**
 * `search-barcode` / `pill`: one large rounded search field with a scan button at
 * its end. Same `catalog/setSearch` as the classic bar (status chip omitted: the
 * Tuiles design shows the till state elsewhere).
 */
export function SearchPill({ placeholder, showScanButton }: SearchBarcodeProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const label = placeholder || t('widgets.searchBarcode.placeholder');

  return (
    <form
      aria-label={t('widgets.searchBarcode.name')}
      aria-disabled={sales ? undefined : 'true'}
      data-pb-variant="pill"
      onSubmit={(event) => event.preventDefault()}
      className="flex h-full min-w-0 items-center"
      style={{
        gap: 10,
        padding: '0 8px 0 20px',
        borderRadius: 9999,
        background: 'var(--pb-surface)',
        border: '2px solid var(--pb-border)',
        minHeight: 48,
      }}
    >
      <Search aria-hidden style={{ width: 20, height: 20, flexShrink: 0, color: 'var(--pb-muted)' }} />
      {sales ? (
        <input
          type="search"
          data-testid="search-input"
          value={sales.searchQuery}
          placeholder={label}
          aria-label={label}
          onChange={(event) => sales.dispatch({ type: 'catalog/setSearch', query: event.target.value })}
          className="min-w-0 flex-1 bg-transparent outline-none"
          style={{ color: 'var(--pb-text)', font: 'inherit', fontSize: 16, border: 'none' }}
        />
      ) : (
        <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--pb-muted)', fontSize: 16 }}>
          {label}
        </span>
      )}
      {showScanButton ? (
        <span
          role="img"
          aria-label={t('widgets.searchBarcode.scan')}
          className="inline-flex shrink-0 items-center justify-center"
          style={{
            width: 40,
            height: 40,
            borderRadius: 999,
            background: 'var(--pb-primary)',
            color: 'var(--pb-on-primary, #FFFFFF)',
          }}
        >
          <ScanBarcode aria-hidden style={{ width: 18, height: 18 }} />
        </span>
      ) : null}
    </form>
  );
}
