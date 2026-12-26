import React from 'react';
import { tr } from '@/lib/i18n';

const DIGITS = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
];

const OPS = ['×', '+', '-', '÷'];

const BTN = 'rounded-xl font-bold transition-all active:scale-95 flex items-center justify-center';

const btnH = { height: '44px' };

const displayBarH = { height: '32px' };

export default function NumericKeypad({
  onKey,
  onConfirm,
  onClear,
  onOperator,
  highlight = false,
  displayValue,
}) {
  return (
    <div dir="ltr" className="select-none touch-manipulation" style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}>
      {displayValue != null && (
        <div
          className={`${BTN} mb-1.5 px-3 text-end font-mono text-sm tracking-wide text-foreground bg-muted border border-border overflow-hidden`}
          style={{ ...displayBarH, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {displayValue || '\u00A0'}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5">
        {OPS.map((op) => (
          <button
            key={op}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onOperator?.(op);
            }}
            className={`${BTN} text-lg bg-primary hover:bg-primary/90 active:bg-primary/90 text-primary-foreground border border-primary`}
            style={btnH}
          >
            {op}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-1.5 mt-1.5">
        {DIGITS.flat().map((key) => (
          <button
            key={key}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onKey?.(key);
            }}
            className={`${BTN} text-xl bg-muted hover:bg-muted text-foreground border border-border`}
            style={btnH}
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onKey?.('0');
          }}
          className={`${BTN} text-xl bg-muted hover:bg-muted text-foreground border border-border`}
          style={btnH}
        >
          0
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onKey?.('.');
          }}
          className={`${BTN} text-xl bg-muted hover:bg-muted text-foreground border border-border`}
          style={btnH}
        >
          .
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onKey?.('⌫');
          }}
          className={`${BTN} text-xl bg-muted hover:bg-muted text-foreground border border-border`}
          style={btnH}
        >
          ⌫
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 mt-1.5">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onClear?.();
          }}
          className={`${BTN} text-sm bg-destructive hover:bg-destructive/90 active:bg-destructive/90 text-destructive-foreground border border-destructive`}
          style={btnH}
        >
          C
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onKey?.('DEL');
          }}
          className={`${BTN} text-sm bg-warning hover:bg-warning/90 active:bg-warning/90 text-warning-foreground border border-warning`}
          style={btnH}
        >
          {tr('DEL')}
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onConfirm?.();
          }}
          className={`${BTN} text-lg text-white border transition-all shadow-sm hover:shadow-md`}
          style={{ ...btnH, backgroundColor: highlight ? '#2563eb' : '#10b981' }}
        >
          ✓
        </button>
      </div>
    </div>
  );
}
