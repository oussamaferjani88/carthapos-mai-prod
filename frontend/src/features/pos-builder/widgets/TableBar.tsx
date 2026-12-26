import { Utensils } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { TICKET_BAR_WIDTH } from './CustomerBar';
import { useSales } from './salesData';
import { truncateStyle } from './styles';
import { TableDialog } from './variants/ServiceDialogs';

/**
 * The table the order is for, above the ticket of every design whose ticket does not show it
 * itself (shops with tables). One touch opens the till's plan; in the editor, a small form.
 */
export function TableBar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const [open, setOpen] = useState(false);
  const table = sales?.table;
  // On the editing canvas it is only a picture, like the rest of the block.
  const Tag = sales ? 'button' : 'div';
  return (
    <>
      <Tag
        {...(sales ? { type: 'button' as const, onClick: () => (sales.onPickTable ? sales.onPickTable() : setOpen(true)) } : {})}
        data-testid="ticket-table"
        className="inline-flex min-w-0 items-center text-start"
        style={{
          gap: 8,
          flex: `1 1 ${TICKET_BAR_WIDTH}px`,
          height: 48,
          padding: '0 12px',
          borderRadius: 'var(--pb-radius)',
          border: `1px ${table?.number ? 'solid' : 'dashed'} var(--pb-border)`,
          background: 'var(--pb-surface)',
          color: 'var(--pb-text)',
          fontFamily: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          cursor: sales ? 'pointer' : 'default',
        }}
      >
        <Utensils aria-hidden style={{ width: 16, height: 16, flexShrink: 0 }} />
        <span style={truncateStyle}>
          {table?.number
            ? table.covers
              ? t('widgets.variants.tableCovers', { table: table.number, count: table.covers })
              : t('widgets.variants.comptoirTable', { table: table.number })
            : t('widgets.variants.chooseTable')}
        </span>
      </Tag>
      {sales && !sales.onPickTable ? (
        <TableDialog
          open={open}
          onOpenChange={setOpen}
          table={sales.table}
          onSave={(number, covers) => sales.dispatch({ type: 'order/setTable', table: number, covers })}
        />
      ) : null}
    </>
  );
}
