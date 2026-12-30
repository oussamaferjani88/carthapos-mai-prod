import { useTranslation } from 'react-i18next';

import type { WidgetInstance } from '../../contract/layoutDocument';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { useActivePage, useActivePlacements, useDesignTokens } from '../../store/selectors';
import { pageWithTicketSide, ticketSideOf, withTicketSide, type TicketSide } from '../../templates/ticketSide';
import { ticketOptions, type TicketOptions } from '../../widgets/ticketOptions';
import { resolveVariant } from '../../widgets/variants/catalog';

const SIDES: readonly TicketSide[] = ['left', 'right'];
const PAYMENTS = [['payCash', 'cash'], ['payCard', 'card'], ['payOther', 'other']] as const;
/** The Comptoir ticket in all its dresses (`widgets/variants/CartSkins.tsx`), and the bright models' (`CartCheck.tsx`). */
const SETTABLE_TICKETS: ReadonlySet<string> = new Set(['comptoir', 'bill', 'ink', 'dense', 'line', 'check', 'bag', 'register', 'counter']);
const BUTTONS = [['btnDiscount', 'discount'], ['btnHold', 'hold'], ['btnClear', 'clear']] as const;

/**
 * The ticket's settings in plain words, as approved: which side, which payments, which
 * buttons under the total, the VAT line, automatic printing. Every one changes the real
 * till, not only the preview. The payments and buttons belong to the Comptoir ticket
 * in all its dresses; another model's ticket shows its side and printing.
 */
export function TicketSettings({ instance }: { readonly instance: WidgetInstance }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const page = useActivePage();
  const placements = useActivePlacements();
  const tokens = useDesignTokens();
  const options = ticketOptions(instance.props);
  const tables = useBuilderState().ui.enabledModules.includes('tables');
  const style = resolveVariant('cart', instance.props);
  const comptoir = SETTABLE_TICKETS.has(style);
  const side = ticketSideOf(placements, instance.instanceId);
  const lastPayment = [options.payCash, options.payCard, options.payOther].filter(Boolean).length === 1;

  const set = (key: keyof TicketOptions, value: boolean) =>
    dispatch({
      type: 'widget/updateProps',
      pageId: page.pageId,
      instanceId: instance.instanceId,
      props: { ...instance.props, [key]: value },
    });

  return (
    <div className="pbe-simple" data-testid="ticket-settings">
      <div className="pbe-field">
        <span className="pbe-field-label">{t('frame.side')}</span>
        <div className="pbe-seg" role="group" aria-label={t('frame.side')}>
          {SIDES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={side === value}
              // A block across the ticket's column would be overlapped: moved by hand instead.
              disabled={side !== value && withTicketSide(placements, instance.instanceId, value) === placements}
              data-testid={`ticket-side-${value}`}
              onClick={() => {
                if (side !== value) dispatch({ type: 'page/upsert', page: pageWithTicketSide(page, instance.instanceId, value) });
              }}
            >
              {t(`frame.${value}`)}
            </button>
          ))}
        </div>
      </div>

      {comptoir ? (
        <>
          <div className="pbe-field" role="group" aria-label={t('frame.payments')}>
            <span className="pbe-field-label">{t('frame.payments')}</span>
            {PAYMENTS.map(([key, label]) => (
              <Check
                key={key}
                label={t(`frame.${label}`)}
                checked={options[key]}
                disabled={lastPayment && options[key]}
                title={lastPayment && options[key] ? t('frame.lastPayment') : undefined}
                testId={`ticket-${key}`}
                onChange={(value) => set(key, value)}
              />
            ))}
          </div>
          <div className="pbe-field" role="group" aria-label={t('frame.buttons')}>
            <span className="pbe-field-label">{t('frame.buttons')}</span>
            <div className="flex flex-wrap" style={{ gap: 6 }}>
              {BUTTONS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="pbe-option"
                  aria-pressed={options[key]}
                  data-testid={`ticket-${key}`}
                  onClick={() => set(key, !options[key])}
                >
                  {t(`frame.${label}`)}
                  <span aria-hidden>{options[key] ? '×' : '+'}</span>
                </button>
              ))}
            </div>
          </div>
          <Check label={t('frame.vat')} checked={options.showVat} testId="ticket-showVat" onChange={(value) => set('showVat', value)} />
        </>
      ) : null}
      {tables && (comptoir || style === 'order') ? (
        <Check label={t('frame.table')} checked={options.showTable} testId="ticket-showTable" onChange={(value) => set('showTable', value)} />
      ) : null}
      <Check
        label={t('frame.print')}
        checked={tokens.receipt.printAuto}
        testId="ticket-printAuto"
        onChange={(value) => dispatch({ type: 'tokens/set', group: 'receipt', values: { ...tokens.receipt, printAuto: value } })}
      />
    </div>
  );
}

function Check({
  label,
  checked,
  disabled = false,
  title,
  testId,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly testId: string;
  readonly onChange: (value: boolean) => void;
}) {
  return (
    <label className="pbe-check" title={title} data-disabled={disabled ? 'true' : undefined}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} disabled={disabled} data-testid={testId} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}
