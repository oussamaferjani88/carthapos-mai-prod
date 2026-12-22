import { useTranslation } from 'react-i18next';
import { ScanLine, Search } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { truncateStyle } from '../styles';
import type { SearchBarcodeProps } from '../SearchBarcode';

/**
 * `search-barcode` / `minimal`: one quiet 40px field with a 1px border, the search
 * icon and, when asked, a scan icon at the end. No status chip. In Preview it is
 * the same live `catalog/setSearch` field as the classic one.
 */
export function SearchMinimal({ placeholder, showScanButton }: SearchBarcodeProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const label = placeholder || t('widgets.searchBarcode.placeholder');

  return (
    <form
      aria-label={t('widgets.searchBarcode.name')}
      aria-disabled={sales ? undefined : 'true'}
      data-pb-variant="minimal"
      onSubmit={(event) => event.preventDefault()}
      className="flex h-full items-center"
      style={{ fontFamily: 'var(--pb-font)', color: 'var(--pb-text)' }}
    >
      <div
        className="flex min-w-0 flex-1 items-center"
        style={{
          gap: 8,
          height: 40,
          padding: '0 16px',
          borderRadius: 8,
          border: '1px solid var(--pb-border)',
          background: 'var(--pb-surface)',
        }}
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
          <span className="flex-1" style={{ ...truncateStyle, color: 'var(--pb-muted)' }}>
            {label}
          </span>
        )}
        {showScanButton ? (
          <ScanLine aria-label={t('widgets.searchBarcode.scan')} role="img" style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-muted)' }} />
        ) : null}
      </div>
    </form>
  );
}
