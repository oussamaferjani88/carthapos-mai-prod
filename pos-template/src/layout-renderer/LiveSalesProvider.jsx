/**
 * The POS's Sales provider (SHIP_PLAN.md §9, M5): publishes the vendored widgets'
 * `SalesView` (frontend .../widgets/salesData.ts) from the generated POS's own data.
 *
 * - The CART lives here, in the renderer: the same reducer as the editor's demo
 *   (`demoReducer`) handles the pure cart moves (add, +/-, remove, clear, discount,
 *   note, table, keypad, payment method), over the LIVE products, so the stock limit
 *   and the notices behave as in the Preview.
 * - Every READ goes through checked IPC (`pos:catalog`, `pos:find-products`,
 *   `pos:register`, `pos:held-tickets`: session + Lecture on sales).
 * - Every WRITE goes through checked IPC: hold / recall (`pos:hold-ticket`,
 *   `pos:recall-ticket`) and payment (`pos:checkout`). Only { productId, quantity }
 *   lines, the discount, the method and the total the cashier saw cross over; the main
 *   process prices from SQLite, refuses a total that does not match, checks the till and
 *   the stock, and records the sale with the template's own sale logic.
 * - What the POS cannot do is refused with a notice, never faked: a split bill and a
 *   kitchen send before payment (`capabilities` false; kitchen items go to the kitchen
 *   at payment, as the template's own Sales page does).
 * - Refusals are translated, non-blocking toasts.
 * - After a sale, as the template's Sales page: the receipt prints by itself when the
 *   shop's "print receipts" setting is on, else a toast offers to print it; a cash sale
 *   opens the drawer when the drawer is enabled (and its auto-open is not turned off).
 *
 * `api` is window.electronAPI (injectable for tests); `canWrite` is the session's sales
 * Écriture as the renderer knows it (the main process decides anyway).
 */
import { Delete } from 'lucide-react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';

import {
  POS_BUILDER_NAMESPACE,
  SalesContext,
  createInitialDemoState,
  demoReducer,
  selectKeypadDisplay,
  rewardCents,
  formatCents,
  i18n,
  ticketTotals,
  toCents,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../vendor/pos-ui';
import { printSaleReceipt, settingOn } from '../lib/receiptPrint';
import { SALE_REFUNDED, openRefund } from '../lib/refund';
import { baseId, configuredLine, lineWith } from '../lib/productOptions';
import ProductOptionsDialog from '../components/ProductOptionsDialog';
import WeightDialog from '../components/WeightDialog';
import { measureOf, quantityText, roundQuantity } from '../lib/units';
import { useScanner } from '../hooks/useScanner';
import VariantPickerDialog from '../components/VariantPickerDialog';
import { groupCatalogue, withItemPhotos } from '../lib/productVariants';
import TablePickerDialog from '../components/TablePickerDialog';
import OrderContactDialog from '../components/OrderContactDialog';
import CustomerPickerDialog from '../components/CustomerPickerDialog';
import RewardPickerDialog from '../components/RewardPickerDialog';
import CouponDialog from '../components/CouponDialog';
import { promotionOffers } from '../lib/promotionRules';
import { offerTag } from '../lib/promotions';
import { tr } from '@/lib/i18n';

const NO_OFFERS = Object.freeze([]);
/** Promotions start and end by the clock: how often the screen looks at it. */
const OFFER_CLOCK_MS = 15000;
/** Unmanaged products (manage_stock = 0) never run out. */
export const UNLIMITED_STOCK = 99999;
const SEARCH_DEBOUNCE_MS = 150;

/** No table on the ticket. */
const NO_TABLE = Object.freeze({ number: 0, covers: 0 });
const NO_ORDER = Object.freeze({ type: 'dine_in', name: '', phone: '', address: '' });
const CAPABILITIES = Object.freeze({ splitBill: false });
/** The actions that change the ticket: refused up front without sales Écriture. */
const WRITE_ACTIONS = new Set([
  'cart/add', 'cart/inc', 'cart/dec', 'cart/remove', 'cart/clear', 'cart/setDiscount', 'cart/hold', 'cart/recall',
  'cart/setNote', 'order/sendToKitchen', 'order/setTable', 'order/setType', 'pay/checkout', 'pay/split',
]);
/** The demo reducer's own notices, by the editor's translation keys. */
const DEMO_NOTICE_KEYS = {
  'out-of-stock': 'demo.noticeOutOfStock',
  'stock-limit': 'demo.noticeStockLimit',
  'invalid-quantity': 'demo.noticeInvalidQuantity',
  'empty-cart': 'demo.noticeEmptyCart',
  'hold-limit': 'demo.noticeHoldLimit',
  'no-held': 'demo.noticeNoHeld',
};
/** A main-process refusal code -> its translation. */
const REFUSAL_KEYS = {
  'register-closed': 'widgets.sales.notices.registerClosed',
  'total-mismatch': 'widgets.sales.notices.totalMismatch',
  'insufficient-payment': 'widgets.sales.notices.insufficientPayment',
  'no-held': 'demo.noticeNoHeld',
  'empty-cart': 'demo.noticeEmptyCart',
};

const t = (key, options) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

/** The after-sale messages (not in the editor's dictionaries: the POS's own). */
const AFTER_SALE_TEXT = { drawerFailed: tr('Le tiroir-caisse ne s\'est pas ouvert'), printFailed: tr('Le ticket n\'est pas sorti'), again: tr('Réessayer') };
/** Opening the till from the sale screen (the POS's own words too). */
const REGISTER_TEXT = { title: tr('La caisse est fermée'), hint: tr('Comptez l\'argent du tiroir et ouvrez la caisse : le paiement continue ensuite.'), float: tr('Argent dans le tiroir (fond de caisse)'), open: tr('Ouvrir la caisse'), later: tr('Plus tard'), invalid: tr('Montant incorrect'), failed: tr('La caisse n\'a pas pu être ouverte') };
const registerText = (key) => REGISTER_TEXT[key];
const afterSaleText = (key) => AFTER_SALE_TEXT[key];
const kitchenText = (names) => tr('Pas envoyé en cuisine : {names}. Dans Produits, bouton « Cuisine », dites quelles familles se préparent.', { names });
const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clock = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const unknownLabel = ({ number }) => tr('Étiquette de balance : aucun produit au kilo n\'a le numéro {number}', { number });

/** What each promotion took off a paid ticket, added up. */
function offersOn(receipt) {
  const sums = new Map();
  for (const offer of [...receipt.lines.map((line) => line.offer), receipt.ticketOffer]) if (offer) sums.set(offer.name, (sums.get(offer.name) ?? 0) + offer.cents);
  return [...sums].map(([name, cents]) => ({ name, cents }));
}

/** A live catalogue row -> the widgets' product (stock never limits an unmanaged one). */
function toWidgetProduct(product) {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    priceCents: product.priceCents,
    emoji: '',
    stock: product.manageStock ? Math.max(0, product.stock) : UNLIMITED_STOCK,
    lowStockThreshold: product.manageStock ? product.lowStockThreshold : 0,
    // Unknown when nobody said whether its family is cooked: the send button stays available.
    ...(product.kitchenUnsaid ? { kitchenUnsaid: true } : { kitchen: Boolean(product.kitchen) }),
    ...(product.unit ? { unit: product.unit } : {}),
    ...(product.optionGroups ? { optionGroups: product.optionGroups } : {}),
    ...(product.parentId ? { parentId: product.parentId, itemName: product.itemName, size: product.size, color: product.color } : {}),
    ...(product.variants ? { variants: product.variants } : {}),
  };
}

/** The demo state shape, emptied of every demo figure: the live data fills it. */
function initialLiveState() {
  const base = createInitialDemoState('sales');
  return {
    ...base,
    products: [],
    sales: [],
    register: { status: 'closed', openingFloatCents: 0, cardCents: 0, cashCents: 0 },
    heldCarts: [],
    lastReceipt: null,
    receiptOpen: false,
    notice: null,
  };
}

/** More of a configured line, within the product's stock (every line of it counted); `set`: exactly that much. */
function addUnits(state, line, quantity, set = false) {
  const product = state.products.find((candidate) => candidate.id === baseId(line.productId));
  if (!product) return state;
  const taken = state.cart.reduce((sum, other) => (baseId(other.productId) === product.id && !(set && other.productId === line.productId) ? sum + other.quantity : sum), 0);
  if (roundQuantity(taken + quantity) > product.stock) {
    return { ...state, notice: { code: product.stock <= 0 ? 'out-of-stock' : 'stock-limit', seq: (state.notice?.seq ?? 0) + 1 } };
  }
  const known = state.cart.some((other) => other.productId === line.productId);
  return {
    ...state,
    cart: known
      ? state.cart.map((other) => (other.productId === line.productId ? { ...other, quantity: set ? quantity : roundQuantity(other.quantity + quantity) } : other))
      : [...state.cart, { ...line, quantity }],
  };
}

/** The demo reducer for the cart, plus the live provider's own `live/*` updates. */
function liveReducer(state, action) {
  switch (action.type) {
    case 'live/catalog': {
      // Lines whose product vanished are dropped; quantities above the new stock are kept
      // (the main process refuses the sale and says why).
      const ids = new Set(action.products.map((product) => product.id));
      return { ...state, products: action.products, cart: state.cart.filter((line) => ids.has(baseId(line.productId))) };
    }
    // A line with choices is one product with several prices: the demo's cart knows products only.
    case 'live/addLine':
      return addUnits(state, action.line, action.quantity ?? 1);
    case 'live/setQuantity':
      return addUnits(state, action.line, action.quantity, true);
    case 'cart/inc':
    {
      const line = state.cart.find((candidate) => candidate.productId === action.productId);
      return line && baseId(line.productId) !== line.productId ? addUnits(state, line, 1) : demoReducer(state, action);
    }
    case 'live/register':
      return { ...state, register: action.register, sales: action.sales };
    case 'live/cart':
      return { ...state, cart: action.cart, discount: action.discount ?? null };
    case 'live/receipt':
      return { ...state, cart: [], discount: null, keypad: initialLiveState().keypad, lastReceipt: action.receipt, receiptOpen: true };
    default:
      return demoReducer(state, action);
  }
}

/** A ticket line as the main process reads it: its id carries the choices. */
const toWireLine = (line) => ({ productId: baseId(line.productId) === line.productId ? Number(line.productId) : line.productId, quantity: line.quantity, ...(line.note ? { note: line.note } : {}) });

async function call(api, name, ...args) {
  if (!api || typeof api[name] !== 'function') throw new Error(tr('{name} indisponible', { name }));
  return api[name](...args);
}

/** A thrown IPC error (the guard) -> a notice. */
function noticeForError(error) {
  const message = String(error?.message || error);
  if (message.includes(tr('Non authentifié'))) return t('widgets.sales.notices.notSignedIn');
  if (message.includes(tr('Accès refusé'))) return t('widgets.sales.notices.notAuthorised');
  return t('widgets.sales.notices.failed', { reason: message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
}

const noticeForOpening = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const CASH_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

/** The cash received, typed on large keys or in one touch, and the change to give back. */
function CashDialog({ open, totalCents, currency, currencyPosition, busy, onConfirm, onCancel }) {
  const [text, setText] = useState('');
  useEffect(() => { if (open) setText(''); }, [open]);
  const received = text.trim() === '' ? totalCents : toCents(text);
  const short = received < totalCents;
  const money = (cents) => formatCents(cents, currency, currencyPosition);
  const quick = [...new Set([totalCents, ...[500, 1000, 2000, 5000].map((step) => Math.ceil(totalCents / step) * step)])].filter((v) => v >= totalCents).slice(0, 4);
  const press = (key) => setText((now) => {
    if (key === 'back') return now.slice(0, -1);
    if (key === '.') return /[.,]/.test(now) ? now : `${now || '0'}.`;
    return /[.,]\d\d$/.test(now) || now.length >= 9 ? now : now + key;
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent data-testid="cash-dialog" className="max-h-[calc(100vh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-[820px] sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4 p-7">
          <DialogHeader>
            <DialogTitle className="text-xl">{t('widgets.sales.cash.title')}</DialogTitle>
            <DialogDescription className="text-base">
              {t('widgets.sales.cash.due')}
              <strong data-testid="cash-due" className="block text-4xl font-bold leading-tight tracking-tight text-foreground tabular-nums">{money(totalCents)}</strong>
            </DialogDescription>
          </DialogHeader>
          <label className="block text-sm font-medium">
            {t('widgets.sales.cash.received')}
            <input
              data-testid="cash-received"
              inputMode="decimal"
              autoFocus
              value={text}
              placeholder={(totalCents / 100).toFixed(2)}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !short && !busy) onConfirm(received); }}
              className="mt-1 h-14 w-full rounded-xl border bg-background px-4 text-2xl font-bold tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {quick.map((value, index) => (
              <button key={value} type="button" data-testid={`cash-quick-${index}`} className="min-h-12 rounded-xl border px-3 text-base font-semibold tabular-nums hover:bg-muted" onClick={() => setText((value / 100).toFixed(2))}>
                {index === 0 ? t('widgets.sales.cash.exact') : money(value)}
              </button>
            ))}
          </div>
          <p className={`mt-auto rounded-xl px-4 py-3 text-xl font-bold tabular-nums ${short ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`} data-testid="cash-change">
            {short ? t('widgets.sales.cash.short') : `${t('widgets.sales.cash.change')} ${money(received - totalCents)}`}
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-2 bg-muted/60 p-7 pt-14">
          <div dir="ltr" className="grid flex-1 grid-cols-3 gap-2">
            {CASH_KEYS.map((key) => (
              <button key={key} type="button" data-testid={`cash-key-${key}`} aria-label={key === 'back' ? tr('Effacer') : undefined} className="flex min-h-[60px] items-center justify-center rounded-xl border bg-card text-2xl font-semibold hover:bg-muted" onClick={() => press(key)}>
                {key === 'back' ? <Delete className="h-6 w-6" /> : key}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-1">
            <button type="button" className="min-h-[60px] rounded-xl border bg-card px-5 text-base font-semibold hover:bg-muted" onClick={onCancel}>{t('widgets.sales.cash.cancel')}</button>
            <button
              type="button"
              data-testid="cash-confirm"
              disabled={short || busy}
              className="min-h-[60px] rounded-xl px-3 text-xl font-bold"
              style={{ background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #fff)', opacity: short || busy ? 0.5 : 1 }}
              onClick={() => onConfirm(received)}
            >
              {t('widgets.sales.cash.confirm')}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Paying with the till closed: open it here, then the payment goes on. */
function OpenRegisterDialog({ open, busy, onConfirm, onCancel }) {
  const [text, setText] = useState('');
  useEffect(() => { if (open) setText(''); }, [open]);
  const typed = text.trim().replace(',', '.');
  const float = typed === '' ? 0 : Number(typed);
  const invalid = !Number.isFinite(float) || float < 0;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent data-testid="open-register-dialog">
        <DialogHeader>
          <DialogTitle>{registerText('title')}</DialogTitle>
          <DialogDescription>{registerText('hint')}</DialogDescription>
        </DialogHeader>
        <label className="block text-sm">
          {registerText('float')}
          <input
            data-testid="open-register-float"
            inputMode="decimal"
            autoFocus
            value={text}
            placeholder="0.00"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !invalid && !busy) onConfirm(float); }}
            className="mt-1 w-full rounded-md border px-3 py-2 text-base"
          />
        </label>
        {invalid ? <p className="text-sm" role="alert">{registerText('invalid')}</p> : null}
        <DialogFooter>
          <button type="button" data-testid="open-register-later" className="rounded-md border px-4 py-3 text-sm" onClick={onCancel}>{registerText('later')}</button>
          <button
            type="button"
            data-testid="open-register-confirm"
            disabled={invalid || busy}
            className="rounded-md px-4 py-3 text-sm font-semibold"
            style={{ background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #fff)', opacity: invalid || busy ? 0.5 : 1 }}
            onClick={() => onConfirm(float)}
          >
            {registerText('open')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** New lines put on a saved order: the same dish adds up, what the kitchen has stays known. */
function addLines(saved, added) {
  const lines = saved.map((line) => {
    const more = added.find((other) => other.productId === line.productId);
    return more ? { ...line, quantity: roundQuantity(line.quantity + more.quantity), ...(line.note || more.note ? { note: line.note || more.note } : {}) } : line;
  });
  return [...lines, ...added.filter((line) => !saved.some((other) => other.productId === line.productId))];
}

/** What a table's order contains, to know whether it changed since it was opened. */
const signature = (cart, discount, table, order, customer) => JSON.stringify([cart.map((line) => [line.productId, line.quantity, line.note ?? '']), discount ?? null, String(table), order ?? null, customer?.id ?? null]);

/** The live view's data and actions; exported for tests. */
export function useLiveSales({ api, canWrite = true, canRefund = false, currency = 'EUR', currencyPosition = 'before', print = printSaleReceipt, tables = true, printByDefault = false, openTable = null, onTableSaved, takeaway = false, kitchen = false, customers = false, loyalty = false, promotions = false, scale = false }) {
  const [state, base] = useReducer(liveReducer, undefined, initialLiveState);
  const [catalog, setCatalog] = useState({ products: [], categories: [], promotions: NO_OFFERS, loaded: false });
  const [held, setHeld] = useState([]);
  const [nextTicketNumber, setNextTicketNumber] = useState(1);
  const [search, setSearch] = useState({ query: '', ids: null });
  const [busy, setBusy] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  // The payment waiting for the till to be opened ({ method, receivedCents? }), else null.
  const [waitingPayment, setWaitingPayment] = useState(null);
  const [opening, setOpening] = useState(false);
  // True only once the main process said this user's till is closed.
  const closedRef = useRef(false);
  // The ticket's table ({ number, covers }), null when nobody chose one.
  const [table, setTableState] = useState(null);
  // `opened`: the table whose saved order is on screen (it is updated or closed, not added
  // twice); `split`: only a part of it is being paid; `saved`: what the order looked like.
  // `heldId`: a takeaway order, or any the kitchen has, reopened: saved until it is paid.
  const orderRef = useRef({ table: null, opened: null, split: false, saved: '', heldId: null });
  // How the order leaves the shop, and for whom (shops with the takeaway module).
  const [orderType, setTypeState] = useState(NO_ORDER);
  const typeRef = useRef(NO_ORDER);
  const [contactOpen, setContactOpen] = useState(false);
  // Who the ticket is for (customers module) and the reward they use on it (loyalty module).
  const [customer, setCustomerState] = useState(null);
  const customerRef = useRef(null);
  const [reward, setRewardState] = useState(null);
  const rewardRef = useRef(null);
  const [customersOpen, setCustomersOpen] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [rewards, setRewards] = useState([]);
  // The code typed on this ticket (promotions module): its promotion as the shop defines it.
  const [coupon, setCouponState] = useState(null);
  const couponRef = useRef(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const setCoupon = useCallback((next) => { couponRef.current = next; setCouponState(next); }, []);
  const [offerClock, setOfferClock] = useState(() => new Date());
  const setReward = useCallback((next) => { rewardRef.current = next; setRewardState(next); }, []);
  const setCustomer = useCallback((next) => { customerRef.current = next; setCustomerState(next); setReward(null); }, [setReward]);
  const [tablesOpen, setTablesOpen] = useState(false);
  const [choosing, setChoosing] = useState(null);
  // The scale plugged into the till (module weight-scale): how it talks, or null.
  const [scaleDevice, setScaleDevice] = useState(null);
  useEffect(() => { if (scale) call(api, 'scaleSetup').then((setup) => setScaleDevice(setup.device ?? null), () => {}); }, [api, scale]);
  const [weighing, setWeighing] = useState(null); // { line, quantity? }: sold by weight
  const [picking, setPicking] = useState(null); // an item whose size or colour is asked
  const setOrder = useCallback((next) => {
    const { type = NO_ORDER, customer: who = null, ...rest } = next;
    orderRef.current = { table: null, opened: null, split: false, saved: '', heldId: null, appointmentId: null, ...rest };
    setTableState(orderRef.current.table);
    typeRef.current = type;
    setTypeState(type);
    setCustomer(who);
    setCoupon(null);
  }, [setCoupon, setCustomer]);
  const stateRef = useRef(state);
  stateRef.current = state;
  // The shop's print and drawer settings, read when the screen opens (Settings → Matériel).
  const hardwareRef = useRef({ printReceipts: false, drawer: false });
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const settings = api?.getAllSettings ? await api.getAllSettings() : null;
        if (!alive || !settings) return;
        hardwareRef.current = {
          // The shop's own setting wins; until it is touched, the design's « Impression automatique ».
          printReceipts: settingOn(settings.printReceipts, printByDefault),
          drawer: settingOn(settings.cashDrawerEnabled, false) && settingOn(settings.cashDrawerAutoOpen, true),
        };
      } catch { /* no settings: no automatic print or drawer */ }
    })();
    return () => { alive = false; };
  }, [api]);

  /** Receipt and drawer once a sale is recorded; never blocks or undoes the sale. */
  const printLastRef = useRef(null);
  const afterSale = useCallback(async (receipt, tableNumber) => {
    const options = { currency, currencyPosition, tableNumber };
    const printIt = () => Promise.resolve(print(api, receipt, options)).catch((error) => {
      toast.error(afterSaleText('printFailed'), {
        id: 'pos-sales-print', duration: 15000, description: error?.message,
        action: { label: afterSaleText('again'), onClick: () => { printIt(); } },
      });
    });
    if (receipt.method === 'cash' && hardwareRef.current.drawer && api?.openCashDrawer) {
      try {
        const result = await api.openCashDrawer();
        if (result && result.success === false) toast.error(afterSaleText('drawerFailed'), { id: 'pos-sales-drawer', description: result.message || result.error });
      } catch (error) {
        toast.error(afterSaleText('drawerFailed'), { id: 'pos-sales-drawer', description: error?.message });
      }
    }
    // Otherwise « Imprimer le reçu » is on the window shown after the payment.
    printLastRef.current = printIt;
    if (hardwareRef.current.printReceipts) await printIt();
  }, [api, currency, currencyPosition, print]);

  const refreshCatalog = useCallback(async () => {
    try {
      const result = await call(api, 'posCatalog');
      const { all } = groupCatalogue(result.products);
      setCatalog({ products: all, categories: result.categories, promotions: result.promotions ?? NO_OFFERS, loaded: true });
      setOfferClock(new Date());
      base({ type: 'live/catalog', products: all.map(toWidgetProduct) });
    } catch (error) {
      setCatalog((previous) => ({ ...previous, loaded: true }));
      toast.error(t('widgets.sales.notices.catalogUnavailable', { reason: noticeForError(error) }), { id: 'pos-sales-catalog' });
    }
  }, [api]);

  // The product photos, once per visit: the till sells without waiting for them.
  const [images, setImages] = useState(undefined);
  useEffect(() => {
    let cancelled = false;
    if (!api?.posProductImages) return undefined;
    call(api, 'posProductImages').then((result) => { if (!cancelled) setImages(result.images); }, () => {});
    return () => { cancelled = true; };
  }, [api]);

  const refreshRegister = useCallback(async () => {
    try {
      const result = await call(api, 'posRegister');
      closedRef.current = result.status === 'closed';
      base({
        type: 'live/register',
        register: { status: result.status, openingFloatCents: result.openingFloatCents ?? 0, cashCents: result.cashCents ?? 0, cardCents: result.cardCents ?? 0 },
        sales: result.recentSales ?? [],
      });
      setNextTicketNumber(result.nextReceiptNumber ?? 1);
    } catch {
      // No sales Lecture: the till shows closed.
    }
  }, [api]);

  const refreshHeld = useCallback(async () => {
    try {
      setHeld(await call(api, 'posHeldTickets'));
    } catch {
      setHeld([]);
    }
  }, [api]);

  useEffect(() => {
    refreshCatalog();
    refreshRegister();
    refreshHeld();
  }, [refreshCatalog, refreshRegister, refreshHeld]);

  const refreshRewards = useCallback(async () => {
    if (!loyalty || !api?.posLoyalty) return;
    try {
      setRewards(((await api.posLoyalty()).rewards || []).filter((candidate) => candidate.active));
    } catch {
      setRewards([]); // the sale goes on without rewards
    }
  }, [api, loyalty]);
  useEffect(() => { refreshRewards(); }, [refreshRewards]);

  // A return puts stock back and takes money out of the till: show both.
  useEffect(() => {
    const refresh = () => { refreshCatalog(); refreshRegister(); };
    window.addEventListener(SALE_REFUNDED, refresh);
    return () => window.removeEventListener(SALE_REFUNDED, refresh);
  }, [refreshCatalog, refreshRegister]);

  // The demo reducer's notices (stock limit, empty cart...), shown once each.
  const lastNotice = useRef(null);
  useEffect(() => {
    const notice = state.notice;
    if (!notice || notice.seq === lastNotice.current) return;
    lastNotice.current = notice.seq;
    const key = DEMO_NOTICE_KEYS[notice.code];
    if (key) toast(t(key), { id: 'pos-sales-notice' });
  }, [state.notice]);

  // Search: the main process answers (name, accents folded, or an exact barcode). An
  // exact barcode puts the product on the ticket and clears the box, as a scanner expects.
  useEffect(() => {
    const query = state.searchQuery.trim();
    if (query === '') { setSearch({ query: '', ids: null }); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await call(api, 'posFindProducts', query);
        if (cancelled) return;
        if (result.match === 'barcode' && result.products.length === 1) {
          base({ type: 'catalog/setSearch', query: '' });
          if (canWrite) takeRef.current(result);
          else toast.error(t('widgets.sales.notices.notAuthorised'), { id: 'pos-sales-notice' });
          return;
        }
        if (result.match === 'label') {
          base({ type: 'catalog/setSearch', query: '' });
          toast.error(unknownLabel(result), { id: 'pos-sales-notice' });
          return;
        }
        setSearch({ query, ids: new Set(result.products.map((product) => product.parentId ?? product.id)) });
      } catch {
        if (!cancelled) setSearch({ query, ids: null });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [api, state.searchQuery, canWrite]);

  /** Puts a coupon on the ticket; { ok, message }. */
  const applyCode = async (code) => {
    const result = await call(api, 'posCoupon', String(code).trim());
    if (result.ok) { setCoupon(result.promotion); setCouponOpen(false); setOfferClock(new Date()); }
    return result;
  };

  useScanner(async (code) => {
    if (!canWrite) { toast.error(t('widgets.sales.notices.notAuthorised'), { id: 'pos-sales-notice' }); return; }
    try {
      const result = await call(api, 'posFindProducts', code);
      if (result.match === 'barcode' && result.products.length === 1) takeRef.current(result);
      else if (result.match === 'label') toast.error(unknownLabel(result), { id: 'pos-sales-notice' });
      else if (promotions && (await applyCode(code).catch(() => null))?.ok) return; // a printed coupon
      else toast.error(tr('Code-barres inconnu : {code}', { code }), { id: 'pos-sales-notice' });
    } catch (error) {
      toast.error(error.message, { id: 'pos-sales-notice' });
    }
  });

  const pricedLines = useCallback((cart) => {
    const byId = new Map(catalog.products.map((product) => [product.id, product]));
    return cart.map((line) => {
      const product = byId.get(baseId(line.productId));
      return { unitPriceCents: line.unitPriceCents, quantity: line.quantity, unit: line.unit, vatRate: product?.vatRate ?? 0, priceType: product?.priceType ?? 'ttc', productId: product?.id, parentId: product?.parentId, family: product?.category ?? '', ownPriceCents: product?.priceCents ?? 0 };
    });
  }, [catalog.products]);

  // Offers with an hour or a day come and go while the screen stays open.
  const offers = useMemo(() => (coupon ? [...catalog.promotions, coupon] : catalog.promotions), [catalog.promotions, coupon]);
  const offersRef = useRef(offers);
  offersRef.current = offers;
  const timed = offers.some((offer) => offer.fromTime || offer.toTime || offer.startsOn || offer.endsOn || offer.days.length > 0);
  useEffect(() => {
    if (!timed) return undefined;
    const timer = setInterval(() => setOfferClock(new Date()), OFFER_CLOCK_MS);
    return () => clearInterval(timer);
  }, [timed]);
  /** The ticket's figures, its promotions included, as the main process will price it. */
  const priceCart = useCallback((cart, discount, used, now) => {
    const lines = pricedLines(cart);
    const { lines: perLine, ticket, applied } = promotionOffers(lines, offersRef.current, now);
    const priced = perLine.some(Boolean) ? lines.map((line, index) => (perLine[index] ? { ...line, offerCents: perLine[index].cents } : line)) : lines;
    return { ...ticketTotals(priced, discount, used, ticket?.cents ?? 0), applied };
  }, [pricedLines]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `offers` is read through its ref
  const totals = useMemo(() => priceCart(state.cart, state.discount, reward, offerClock), [priceCart, offers, state.cart, state.discount, reward, offerClock]);
  // Every reward for this customer: what it takes off this ticket, the points it lacks.
  const choices = useMemo(() => {
    if (!customer) return [];
    const lines = pricedLines(state.cart);
    const { totalCents } = priceCart(state.cart, state.discount, null, offerClock);
    return rewards.map((candidate) => ({ reward: candidate, cents: rewardCents(candidate, lines, totalCents), missing: Math.max(0, candidate.cost - customer.points) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `offers` is read through its ref
  }, [customer, pricedLines, priceCart, offers, offerClock, rewards, state.cart, state.discount]);
  // The free coffee was taken off the ticket: its reward goes with it.
  useEffect(() => {
    if (!reward || totals.rewardCents > 0) return;
    setReward(null);
    toast(tr('Récompense retirée : plus rien sur ce ticket pour « {name} »', { name: reward.name }), { id: 'pos-sales-notice' });
  }, [reward, setReward, totals.rewardCents]);

  /** Sold, and never told to the kitchen because nobody said whether their family is cooked. */
  const toldRef = useRef(false);
  const warnUnsaid = useCallback((cart, once = false) => {
    if (!kitchen || (once && toldRef.current)) return;
    const names = [...new Set(cart.filter((line) => stateRef.current.products.find((product) => product.id === baseId(line.productId))?.kitchenUnsaid).map((line) => line.name))];
    if (names.length === 0) return;
    toldRef.current = true;
    toast.warning(kitchenText(names.join(', ')), { id: 'pos-sales-unsaid', duration: 12000 });
  }, [kitchen]);

  const checkout = useCallback(async (method, receivedCents) => {
    const current = stateRef.current;
    if (current.cart.length === 0) { toast(t('demo.noticeEmptyCart'), { id: 'pos-sales-notice' }); return; }
    setBusy(true);
    const order = orderRef.current;
    const expected = priceCart(current.cart, current.discount, rewardRef.current, new Date()).totalCents;
    const notes = current.cart.filter((line) => line.note).map((line) => `${line.name}: ${line.note}`).join('; ');
    try {
      const result = await call(api, 'posCheckout', {
        lines: current.cart.map(toWireLine),
        discount: current.discount,
        method,
        receivedCents: method === 'cash' ? receivedCents : undefined,
        expectedTotalCents: expected,
        notes,
        tableNumber: order.table ? order.table.number : undefined,
        openedTable: order.opened ?? undefined,
        split: order.split || undefined,
        openedHeld: order.heldId ?? undefined,
        order: takeaway ? typeRef.current : undefined,
        customerId: customerRef.current?.id,
        rewardId: rewardRef.current?.id,
        coupon: couponRef.current?.code,
        appointmentId: order.appointmentId ?? undefined,
      });
      if (result?.ok) {
        const receipt = result.receipt;
        setCashOpen(false);
        setOrder({});
        base({
          type: 'live/receipt',
          receipt: {
            id: receipt.receiptNumber,
            receiptNumber: receipt.receiptNumber,
            time: clock(),
            method: receipt.method,
            totalCents: receipt.totalCents,
            lines: receipt.lines.map((line) => ({ productId: line.productId, name: line.name, detail: line.detail, ...(line.unit ? { unit: line.unit } : {}), emoji: '', unitPriceCents: line.unitPriceCents, quantity: line.quantity })),
            lineTotalsCents: receipt.lines.map((line) => line.lineTotalCents),
            discountCents: receipt.discountCents,
            ...(receipt.offerCents ? { offers: offersOn(receipt) } : {}),
            taxCents: receipt.taxCents,
            receivedCents: receipt.receivedCents,
            changeCents: receipt.changeCents,
            cashier: receipt.cashier,
            ...(receipt.loyalty ? { points: { name: receipt.customer, gained: receipt.loyalty.gained, balance: receipt.loyalty.balance } } : {}),
          },
        });
        window.dispatchEvent(new CustomEvent('sale-completed', { detail: { saleId: receipt.saleId } }));
        afterSale(receipt, order.table ? order.table.number : undefined);
        warnUnsaid(current.cart, true);
        refreshHeld();
      } else {
        const code = result?.code;
        if (code === 'register-closed') {
          setWaitingPayment({ method, receivedCents });
        } else if (code === 'insufficient-stock') {
          const products = (result.details?.products ?? []).map((product) => `${product.name} (${quantityText(product.available, stateRef.current.products.find((known) => known.id === product.productId)?.unit)})`).join(', ');
          toast.error(t('widgets.sales.notices.insufficientStock', { products }), { id: 'pos-sales-refusal' });
        } else {
          toast.error(REFUSAL_KEYS[code] ? t(REFUSAL_KEYS[code]) : t('widgets.sales.notices.refused', { reason: result?.message ?? code }), { id: 'pos-sales-refusal' });
        }
        if (code === 'insufficient-payment') return;
        // The rewards or the points changed since: offer what the shop really gives.
        if (code === 'no-reward' || code === 'not-enough-points') { setReward(null); refreshRewards(); }
        if (code === 'no-customer') setCustomer(null);
        // Paid from another till meanwhile: the ticket is an ordinary one from here.
        if (code === 'appointment-paid') orderRef.current = { ...orderRef.current, appointmentId: null };
        if (String(code).startsWith('coupon-') || code === 'no-coupon') setCoupon(null);
        setCashOpen(false);
      }
    } catch (error) {
      setCashOpen(false);
      toast.error(noticeForError(error), { id: 'pos-sales-refusal' });
    } finally {
      setBusy(false);
      refreshCatalog();
      refreshRegister();
    }
  }, [afterSale, api, priceCart, refreshCatalog, refreshHeld, refreshRegister, refreshRewards, setCoupon, setCustomer, setOrder, setReward, takeaway, warnUnsaid]);

  /** Opens this user's till, then goes on with the payment that was waiting for it. */
  const openRegister = useCallback(async (openingFloat) => {
    setOpening(true);
    try {
      // Opening closes the till this user already has: never do it twice.
      const now = await call(api, 'posRegister');
      if (now.status !== 'open') await call(api, 'openShift', { opening_float: openingFloat });
    } catch (error) {
      toast.error(registerText('failed'), { id: 'pos-sales-refusal', description: noticeForOpening(error) });
      return;
    } finally {
      setOpening(false);
    }
    await refreshRegister();
    const payment = waitingPayment;
    setWaitingPayment(null);
    if (!payment) return;
    if (payment.method === 'cash' && payment.receivedCents === undefined) setCashOpen(true);
    else checkout(payment.method, payment.receivedCents ?? null);
  }, [api, checkout, refreshRegister, waitingPayment]);

  const ticketPayload = () => {
    const { cart, discount } = stateRef.current;
    const order = orderRef.current;
    return {
      lines: cart.map(toWireLine),
      discount,
      ...(order.table ? { tableNumber: order.table.number, guests: order.table.covers } : {}),
      ...(order.opened ? { openedTable: order.opened } : {}),
      ...(order.heldId ? { openedHeld: order.heldId } : {}),
      ...(takeaway ? { order: typeRef.current } : {}),
      ...(customerRef.current ? { customerId: customerRef.current.id } : {}),
      ...(order.appointmentId ? { appointmentId: order.appointmentId } : {}),
    };
  };
  const payloadRef = useRef(ticketPayload);
  payloadRef.current = ticketPayload;

  /** Dishes taken off the order while the kitchen was already preparing them. */
  const warnCooking = (result) => {
    if (result?.cooking?.length > 0) toast.warning(t('widgets.sales.notices.stillCooking', { dishes: result.cooking.join(', ') }), { id: 'pos-sales-cooking', duration: 10000 });
  };

  /** Saves the order; `send` gives the kitchen what it does not have yet, before any payment. */
  const hold = useCallback(async (send = false) => {
    const order = orderRef.current;
    if (stateRef.current.cart.length === 0 && !order.opened && !order.heldId) return true;
    const { cart } = stateRef.current;
    // A split bill in progress is only a part of the table's order, which stays saved.
    if (order.split) { base({ type: 'live/cart', cart: [], discount: null }); setOrder({}); return true; }
    try {
      const result = await call(api, 'posHoldTicket', { ...payloadRef.current(), ...(send ? { send: true } : {}) });
      if (!result?.ok) {
        // The shop's own limit: the message says how many and where to change it.
        if (result?.code === 'hold-limit') toast.error(result.message, { id: 'pos-sales-refusal', duration: 10000 });
        else toast.error(REFUSAL_KEYS[result?.code] ? t(REFUSAL_KEYS[result.code]) : t('widgets.sales.notices.refused', { reason: result?.message }), { id: 'pos-sales-refusal' });
        return false;
      }
      base({ type: 'live/cart', cart: [], discount: null });
      setOrder({});
      toast(send ? t(result.sent > 0 ? 'demo.noticeSentToKitchen' : 'demo.noticeNothingToSend')
        : t(order.table ? 'widgets.sales.notices.tableSaved' : 'widgets.sales.notices.held', { table: order.table?.number }), { id: 'pos-sales-notice' });
      warnCooking(result);
      if (send) warnUnsaid(cart);
      return true;
    } catch (error) {
      toast.error(noticeForError(error), { id: 'pos-sales-refusal' });
      return false;
    } finally {
      refreshHeld();
    }
  }, [api, refreshHeld, setOrder, warnUnsaid]);

  /** Put a held ticket on screen; a table's order keeps its table (and stays saved). */
  const showTicket = useCallback(async (ticket, part, added = []) => {
    const result = await call(api, 'posRecallTicket', ticket.id);
    if (!result?.ok) { toast(t('demo.noticeNoHeld'), { id: 'pos-sales-notice' }); return false; }
    const byId = new Map(stateRef.current.products.map((product) => [product.id, product]));
    const cart = [];
    const gone = [];
    for (const line of part ?? result.lines) {
      const found = configuredLine(byId.get(baseId(line.productId)), String(line.productId));
      const saved = result.lines.find((other) => other.productId === line.productId);
      if (found) cart.push({ ...found, quantity: line.quantity, ...(saved?.sent ? { sent: Math.min(saved.sent, line.quantity) } : {}), ...(saved?.note ? { note: saved.note } : {}) });
      else gone.push(line.name || result.lines.find((other) => other.productId === line.productId)?.name || '');
    }
    if (gone.length > 0) toast.error(t('widgets.sales.notices.lineDropped', { products: gone.filter(Boolean).join(', ') }), { id: 'pos-sales-dropped', duration: 10000 });
    const type = result.order?.type ? result.order : NO_ORDER;
    const discount = part && result.discount?.type === 'amount' ? null : result.discount;
    const saved = result.customer ?? null;
    // Who was on screen joins an order that has nobody; not saved yet, so leaving saves it.
    const who = saved ?? (added.length > 0 ? customerRef.current : null);
    // `added`: what was on screen joins the order; it is not saved yet, so leaving saves it.
    base({ type: 'live/cart', cart: addLines(cart, added), discount: discount ?? (added.length > 0 ? stateRef.current.discount : null) });
    setOrder(result.tableNumber
      ? { table: { number: result.tableNumber, covers: result.guests || 0 }, opened: result.tableNumber, split: Boolean(part), saved: signature(cart, discount, result.tableNumber, type, saved), type, customer: who, appointmentId: result.appointmentId ?? null }
      : { heldId: result.heldId ?? null, saved: signature(cart, discount, 0, type, saved), type, customer: who, appointmentId: result.appointmentId ?? null });
    return true;
  }, [api, setOrder]);

  const recall = useCallback(async () => {
    const tickets = (await call(api, 'posHeldTickets').catch(() => [])).filter((ticket) => (!ticket.tableNumber || ticket.tableNumber !== orderRef.current.opened) && ticket.id !== orderRef.current.heldId);
    const newest = tickets[tickets.length - 1];
    if (!newest) { toast(t('demo.noticeNoHeld'), { id: 'pos-sales-notice' }); return; }
    // A ticket in progress is parked first, so recalling never loses work.
    if ((stateRef.current.cart.length > 0 || orderRef.current.opened || orderRef.current.heldId) && !(await hold())) return;
    try {
      if (await showTicket(newest)) toast(t('widgets.sales.notices.recalled'), { id: 'pos-sales-notice' });
    } catch (error) {
      toast.error(noticeForError(error), { id: 'pos-sales-refusal' });
    } finally {
      refreshHeld();
    }
  }, [api, hold, refreshHeld, showTicket]);

  /** A table touched in the picker; `ticket` is its open order, if it has one. */
  const pickTable = useCallback(async (number, ticket, covers) => {
    setTablesOpen(false);
    const order = orderRef.current;
    if (!ticket || order.table?.number === number) {
      // The order on screen goes to this table (saved there, or moved, when it is held).
      orderRef.current = { ...order, table: { number, covers } };
      setTableState(orderRef.current.table);
      return;
    }
    const { cart, discount } = stateRef.current;
    const isSaved = Boolean(order.opened || order.heldId);
    try {
      // Another saved order is on screen: it is put back first, then this table's is opened.
      if (order.split || (isSaved && signature(cart, discount, order.table?.number ?? 0, typeRef.current, customerRef.current) !== order.saved)) {
        if (!(await hold())) return;
      }
      const added = isSaved || order.split ? [] : cart;
      if (await showTicket(ticket, undefined, added) && added.length > 0) toast(tr('Articles ajoutés à la commande de {number}', { number }), { id: 'pos-sales-notice' });
    } catch (error) {
      toast.error(noticeForError(error), { id: 'pos-sales-refusal' });
    } finally {
      refreshHeld();
    }
  }, [hold, refreshHeld, showTicket]);

  // Opened from Rendez-vous: its service and its customer, or the ticket it was saved on.
  const payAppointment = async (id) => {
    const asked = await call(api, 'posAppointmentTicket', id);
    if (!asked?.ok) { toast.error(asked?.message, { id: 'pos-sales-refusal', duration: 10000 }); return; }
    if (asked.ticketId) { await showTicket({ id: asked.ticketId }); return; }
    setOrder({ customer: asked.customer ?? null, appointmentId: asked.appointmentId });
    addRef.current(asked.productId);
  };
  const payAppointmentRef = useRef(payAppointment);
  payAppointmentRef.current = payAppointment;

  // Opened from the floor plan: the table's order, the part of it to pay, or a new ticket.
  const openedFor = useRef(null);
  useEffect(() => {
    if (!(openTable?.number || openTable?.ticketId || openTable?.appointmentId) || !catalog.loaded || openedFor.current === openTable) return;
    openedFor.current = openTable;
    (async () => {
      try {
        if (openTable.appointmentId) { await payAppointmentRef.current(openTable.appointmentId); return; }
        const tickets = await call(api, 'posHeldTickets');
        const ticket = tickets.find((candidate) => (openTable.ticketId ? candidate.id === openTable.ticketId : candidate.tableNumber === openTable.number));
        if (ticket) await showTicket(ticket, openTable.split);
        else if (openTable.ticketId) toast(t('demo.noticeNoHeld'), { id: 'pos-sales-notice' });
        else {
          setOrder({ table: { number: openTable.number, covers: openTable.guests || 0 } });
          // The table was reserved by a client of the shop: the ticket is theirs.
          if (openTable.customer && customers) {
            const found = await call(api, 'posSaleCustomers', openTable.customer.name);
            const known = found.find((one) => String(one.id) === String(openTable.customer.id));
            if (known) setCustomer(known);
          }
        }
      } catch (error) {
        toast.error(noticeForError(error), { id: 'pos-sales-refusal' });
      } finally {
        refreshHeld();
      }
    })();
  }, [api, catalog.loaded, customers, openTable, refreshHeld, setCustomer, setOrder, showTicket]);

  // Leaving the screen with a table's ticket saves it on its table: an order taken at the
  // table is never lost because someone opened another page.
  useEffect(() => () => {
    const order = orderRef.current;
    const { cart, discount } = stateRef.current;
    if (!canWrite || !(order.table || order.heldId) || order.split || (cart.length === 0 && !order.opened && !order.heldId)) return;
    if ((order.opened || order.heldId) && signature(cart, discount, order.table?.number ?? 0, typeRef.current, customerRef.current) === order.saved) return;
    call(api, 'posHoldTicket', payloadRef.current()).then((result) => {
      if (!result?.ok) toast.error(t('widgets.sales.notices.refused', { reason: result?.message }), { id: 'pos-sales-refusal' });
      warnCooking(result);
      window.dispatchEvent(new CustomEvent('table-orders-changed'));
    }, (error) => toast.error(noticeForError(error), { id: 'pos-sales-refusal' }));
  }, [api, canWrite]);

  /** A product put on the ticket: at once, or after its choices. */
  const add = useCallback((productId) => {
    const product = stateRef.current.products.find((candidate) => candidate.id === String(productId));
    if (product?.variants && product.stock > 0) setPicking(product);
    else if (product?.optionGroups?.length && product.stock > 0) setChoosing(product);
    else if (measureOf(product?.unit) && product.stock > 0) setWeighing({ line: lineWith(product, []) });
    else if (product?.parentId) base({ type: 'live/addLine', line: lineWith(product, []) });
    else base({ type: 'cart/add', productId: String(productId) });
  }, []);
  const addRef = useRef(add);
  addRef.current = add;
  /** What a product may still take: the stock, less its lines on the ticket (`except`: one of them). */
  const leftOf = (productId, except) => roundQuantity((stateRef.current.products.find((product) => product.id === productId)?.stock ?? 0)
    - stateRef.current.cart.reduce((sum, line) => (baseId(line.productId) === productId && line.productId !== except ? sum + line.quantity : sum), 0));
  /** A scanned code: the product, with its weight when it is a label of the scale. */
  const take = ({ products: [found], quantity }) => {
    const product = quantity === undefined ? null : stateRef.current.products.find((candidate) => candidate.id === found.id);
    if (!product || product.optionGroups?.length) add(found.id);
    else if (quantity > leftOf(product.id)) toast.error(t('widgets.sales.notices.insufficientStock', { products: `${product.name} (${quantityText(leftOf(product.id), product.unit)})` }), { id: 'pos-sales-refusal' });
    else base({ type: 'live/addLine', line: lineWith(product, []), quantity });
  };
  const takeRef = useRef(take);
  takeRef.current = take;
  /** An order that leaves the shop carries its customer's name and phone, unless some were typed. */
  const setType = useCallback((next) => {
    const who = customerRef.current;
    const named = next.type !== 'dine_in' && who && !next.name ? { ...next, name: who.name, phone: next.phone || who.phone, address: next.address || (next.type === 'delivery' ? who.address : '') } : next;
    typeRef.current = named;
    setTypeState(named);
  }, []);
  const pickCustomer = useCallback((next) => {
    setCustomersOpen(false);
    const before = customerRef.current;
    const order = typeRef.current;
    setCustomer(next);
    // The name on the order was the other customer's: it changes with them.
    setType(before && order.name === before.name ? { ...NO_ORDER, type: order.type } : order);
  }, [setCustomer, setType]);

  const dispatch = useCallback((action) => {
    if (WRITE_ACTIONS.has(action.type) && !canWrite) {
      toast.error(t('widgets.sales.notices.notAuthorised'), { id: 'pos-sales-notice' });
      return;
    }
    switch (action.type) {
      case 'pay/checkout':
        if (stateRef.current.cart.length === 0) { toast(t('demo.noticeEmptyCart'), { id: 'pos-sales-notice' }); return; }
      {
        // A « Espèces » / « Carte » button carries its method (the state's method may not
        // have re-rendered yet when both arrive together).
        const method = action.method ?? stateRef.current.paymentMethod;
        if (action.method) base({ type: 'pay/setMethod', method });
        // The amount given, when the design's own pad took it: no window asks for it again.
        const received = method === 'cash' ? action.receivedCents : undefined;
        if (closedRef.current) setWaitingPayment({ method, receivedCents: received });
        else if (method === 'cash' && received === undefined) setCashOpen(true);
        else if (method === 'cash') checkout('cash', received);
        else checkout(method, null);
        return;
      }
      case 'pay/split':
        toast(t('widgets.sales.notices.splitUnavailable'), { id: 'pos-sales-notice' });
        return;
      case 'order/sendToKitchen':
      case 'cart/hold':
      {
        const send = action.type === 'order/sendToKitchen';
        if (send && stateRef.current.cart.length === 0) { toast(t('demo.noticeEmptyCart'), { id: 'pos-sales-notice' }); return; }
        // Part of a split bill: the rest of the order is not on screen, so it cannot be saved from here.
        if (send && orderRef.current.split) { toast(t('demo.noticeNothingToSend'), { id: 'pos-sales-notice' }); return; }
        const fromTable = Boolean((orderRef.current.table || orderRef.current.heldId) && openTable);
        hold(send).then((saved) => { if (saved && fromTable) onTableSaved?.(); });
        return;
      }
      case 'cart/recall':
        recall();
        return;
      case 'cart/add':
        add(action.productId);
        return;
      case 'cart/inc':
      case 'cart/dec':
      {
        // A weight is typed again, never one kilo more or less.
        const line = stateRef.current.cart.find((candidate) => candidate.productId === action.productId);
        if (measureOf(line?.unit)) setWeighing({ line, quantity: line.quantity });
        else base(action);
        return;
      }
      case 'cart/clear':
        base(action);
        setCoupon(null);
        // A new order for another customer; the saved one it was opened from is untouched until held.
        if (!orderRef.current.opened && !orderRef.current.heldId) { setCustomer(null); setType(NO_ORDER); orderRef.current = { ...orderRef.current, appointmentId: null }; }
        return;
      case 'order/setType':
      {
        // An order that leaves the shop has no table, unless it was opened from one.
        if (action.orderType !== 'dine_in' && !orderRef.current.opened) { orderRef.current = { ...orderRef.current, table: null }; setTableState(null); }
        setType(action.orderType === 'dine_in' ? NO_ORDER : { ...typeRef.current, type: action.orderType });
        return;
      }
      case 'order/setTable':
        orderRef.current = { ...orderRef.current, table: { number: action.table, covers: action.covers } };
        setTableState(orderRef.current.table);
        return;
      default:
        base(action);
    }
  }, [add, canWrite, checkout, hold, onTableSaved, openTable, recall, setCoupon, setCustomer, setType]);

  // What each product's tile says of its promotion.
  const money = useCallback((cents) => formatCents(cents, currency, currencyPosition), [currency, currencyPosition]);
  const products = useMemo(() => (catalog.promotions.length === 0 ? state.products
    : state.products.map((product) => { const offer = offerTag(product, catalog.promotions, offerClock, money); return offer ? { ...product, offer } : product; })),
  [catalog.promotions, money, offerClock, state.products]);
  const photos = useMemo(() => withItemPhotos(images, state.products), [images, state.products]);
  const view = useMemo(() => {
    const allLabel = initialLiveState().selectedCategory;
    const categories = [allLabel, ...catalog.categories];
    const shown = products.filter((product) => !product.parentId);
    const byCategory = state.selectedCategory === allLabel || state.selectedCategory === ''
      ? shown
      : shown.filter((product) => product.category === state.selectedCategory);
    const query = state.searchQuery.trim();
    let filtered = byCategory;
    if (query !== '') {
      // While the main process answers, a local name filter keeps the grid responsive.
      filtered = search.ids && search.query === query
        ? byCategory.filter((product) => search.ids.has(product.id))
        : byCategory.filter((product) => fold(product.name).includes(fold(query)));
    }
    return {
      source: 'live',
      products,
      filteredProducts: filtered,
      images: photos,
      categories,
      selectedCategory: state.selectedCategory,
      searchQuery: state.searchQuery,
      cart: state.cart,
      totals,
      discount: state.discount,
      // The order on screen is still saved on its table: it is not one to recall.
      heldCount: held.filter((ticket) => (!ticket.tableNumber || ticket.tableNumber !== orderRef.current.opened) && ticket.id !== orderRef.current.heldId).length,
      autoPrint: state.autoPrint,
      // Nobody chose a table: none is shown (the demo's « Table 12 » is not this shop's).
      table: table ?? NO_TABLE,
      paymentMethod: state.paymentMethod,
      keypadDisplay: selectKeypadDisplay(state),
      register: state.register,
      sales: state.sales,
      nextTicketNumber,
      lastReceipt: state.lastReceipt,
      receiptOpen: state.receiptOpen,
      busy,
      capabilities: { ...CAPABILITIES, sendToKitchen: kitchen && canWrite, tables, takeaway, customers, loyalty, promotions },
      offers: promotions ? {
        names: totals.applied.map((offer) => offer.name),
        amount: totals.offerCents ? money(totals.offerCents) : '',
        coupon: coupon ? { code: coupon.code, used: totals.applied.some((offer) => offer.id === coupon.id) } : null,
      } : undefined,
      onCoupon: promotions && canWrite ? () => setCouponOpen(true) : undefined,
      onCouponClear: () => setCoupon(null),
      customer: customers && customer ? {
        name: customer.name,
        points: customer.points,
        rewards: choices.filter((choice) => choice.missing === 0 && choice.cents > 0).length,
        reward: reward && totals.rewardCents > 0 ? { name: reward.name, amount: formatCents(totals.rewardCents, currency, currencyPosition) } : null,
      } : null,
      customerActions: customers && canWrite && api?.posSaleCustomers ? {
        choose: () => setCustomersOpen(true),
        clear: () => setCustomer(null),
        chooseReward: () => { refreshRewards(); setRewardsOpen(true); },
        clearReward: () => setReward(null),
      } : undefined,
      order: takeaway ? orderType : undefined,
      onOrderContact: takeaway && canWrite ? () => setContactOpen(true) : undefined,
      onPickTable: tables && canWrite && api?.getTables ? () => setTablesOpen(true) : undefined,
      onRefund: canRefund ? openRefund : undefined,
      onPrintReceipt: () => { printLastRef.current?.(); },
      dispatch,
    };
  }, [api, state, photos, catalog.categories, search, totals, held, nextTicketNumber, busy, dispatch, table, tables, canRefund, canWrite, orderType, takeaway, kitchen, customers, loyalty, promotions, products, coupon, money, customer, choices, reward, currency, currencyPosition, refreshRewards, setCoupon, setCustomer, setReward]);

  const options = {
    product: choosing,
    close: () => setChoosing(null),
    confirm: (line, quantity) => {
      setChoosing(null);
      if (measureOf(line.unit)) setWeighing({ line });
      else base({ type: 'live/addLine', line, quantity });
    },
  };
  const weight = {
    asked: weighing,
    /** What this line may still take: the stock, less the product's other lines. */
    stock: weighing ? leftOf(baseId(weighing.line.productId), weighing.quantity === undefined ? undefined : weighing.line.productId) : 0,
    scale: scaleDevice,
    close: () => setWeighing(null),
    confirm: (quantity) => { base({ type: weighing.quantity === undefined ? 'live/addLine' : 'live/setQuantity', line: weighing.line, quantity }); setWeighing(null); },
    remove: () => { base({ type: 'cart/remove', productId: weighing.line.productId }); setWeighing(null); },
  };
  const sizes = {
    item: picking,
    close: () => setPicking(null),
    pick: (id) => { setPicking(null); add(id); },
  };
  const contact = {
    open: contactOpen,
    order: orderType,
    close: () => setContactOpen(false),
    save: (values) => { setType({ ...typeRef.current, ...values }); setContactOpen(false); },
  };
  const picker = {
    open: tablesOpen,
    ticket: { table: table?.number ?? null, covers: table?.covers ?? 0, opened: orderRef.current.opened, split: orderRef.current.split, hasLines: state.cart.length > 0 },
    pick: pickTable,
    none: () => { setTablesOpen(false); orderRef.current = { ...orderRef.current, table: null }; setTableState(null); },
    close: () => setTablesOpen(false),
  };
  const people = {
    open: customersOpen, close: () => setCustomersOpen(false), pick: pickCustomer,
    customer, choices, rewardsOpen, closeRewards: () => setRewardsOpen(false), pickReward: (next) => { setReward(next); setRewardsOpen(false); },
  };
  const register = { open: waitingPayment !== null, busy: opening, close: () => setWaitingPayment(null), confirm: openRegister };
  const code = { open: couponOpen, close: () => setCouponOpen(false), use: applyCode };
  return { view, code, options, weight, sizes, contact, register, picker, people, catalogLoaded: catalog.loaded, cash: { open: cashOpen, close: () => setCashOpen(false), confirm: (received) => checkout('cash', received) } };
}

export default function LiveSalesProvider({ api, canWrite, canRefund, currency = 'EUR', currencyPosition = 'before', tables = true, printByDefault = false, openTable = null, onTableSaved, takeaway = false, kitchen = false, customers = false, loyalty = false, promotions = false, scale = false, children }) {
  const { view, code, cash, options, weight, sizes, contact, register, picker, people } = useLiveSales({ api, canWrite, canRefund, currency, currencyPosition, tables, printByDefault, openTable, onTableSaved, takeaway, kitchen, customers, loyalty, promotions, scale });
  return (
    <SalesContext.Provider value={view}>
      <Toaster position="top-center" richColors closeButton />
      {children}
      <CashDialog
        open={cash.open}
        totalCents={view.totals.totalCents}
        currency={currency}
        currencyPosition={currencyPosition}
        busy={view.busy}
        onConfirm={cash.confirm}
        onCancel={cash.close}
      />
      <TablePickerDialog open={picker.open} api={api} ticket={picker.ticket} money={(cents) => formatCents(cents, currency, currencyPosition)} onPick={picker.pick} onNone={picker.none} onClose={picker.close} />
      <OpenRegisterDialog open={register.open} busy={register.busy} onConfirm={register.confirm} onCancel={register.close} />
      <VariantPickerDialog item={sizes.item} money={(cents) => formatCents(cents, currency, currencyPosition)} onPick={sizes.pick} onClose={sizes.close} />
      <ProductOptionsDialog product={options.product} money={(cents) => formatCents(cents, currency, currencyPosition)} onConfirm={options.confirm} onClose={options.close} />
      <WeightDialog asked={weight.asked} stock={weight.stock} money={(cents) => formatCents(cents, currency, currencyPosition)} scale={weight.scale} onConfirm={weight.confirm} onRemove={weight.remove} onClose={weight.close} />
      <CustomerPickerDialog open={people.open} api={api} loyalty={loyalty} onPick={people.pick} onClose={people.close} />
      <RewardPickerDialog open={people.rewardsOpen} customer={people.customer} choices={people.choices} money={(cents) => formatCents(cents, currency, currencyPosition)} onPick={people.pickReward} onClose={people.closeRewards} />
      <CouponDialog open={code.open} onCode={code.use} onClose={code.close} />
      <OrderContactDialog open={contact.open} order={contact.order} onSave={contact.save} onClose={contact.close} />
    </SalesContext.Provider>
  );
}
