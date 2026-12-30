import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ClipboardCheck, ScanLine } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader, PageTabs, StatStrip } from '../../components/PageKit';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useMoney } from '../../hooks/useMoney';
import { fromDb } from '../../lib/dbTime';
import { countSummary, fold, quantityOf, reasonOf } from '../../lib/stockWork';
import { cn } from '../../lib/utils';
import { quantityText, roundQuantity } from '../../lib/units';
import { figures, tr, getLocale } from '@/lib/i18n';

const WHOLE_SHOP = '__all__';
/** Rows drawn at once: a shop of thousands stays quick to type in. */
const PAGE = 100;

const when = (stamp) => fromDb(stamp).toLocaleString(getLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const plural = (count) => tr('{length} produit{v}', { length: count, v: count > 1 ? 's' : '' });

/** « 2 manquants, 18.00 DT de moins ». */
function gapText({ missing, surplus, valueCents }, moneyCents) {
  if (missing === 0 && surplus === 0) return tr('Aucun écart');
  const parts = [missing > 0 ? tr('{missing} manquant{v}', { missing, v: missing > 1 ? 's' : '' }) : null, surplus > 0 ? tr('{surplus} en trop', { surplus }) : null].filter(Boolean);
  if (valueCents !== 0) parts.push(`${moneyCents(Math.abs(valueCents))} ${valueCents < 0 ? tr('de moins') : tr('de plus')}`);
  return parts.join(', ');
}

/** Counting what is on the shelf, then correcting the till's stock in one go. */
export default function StockCount({ onBack }) {
  const { canUpdate } = usePermissions('inventory');
  const { moneyCents } = useMoney();
  const [count, setCount] = useState(undefined);
  const [history, setHistory] = useState([]);
  const [families, setFamilies] = useState([]);
  const [family, setFamily] = useState(WHOLE_SHOP);

  const load = useCallback(async () => {
    try {
      const [current, done, products] = await Promise.all([window.electronAPI.posCountCurrent(), window.electronAPI.posCountHistory(), window.electronAPI.posStockList()]);
      setHistory(done);
      setFamilies([...new Set(products.filter((product) => product.manageStock).map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
      setCount(current);
    } catch (error) {
      setCount((now) => now ?? null);
      toast.error(tr('L\'inventaire ne se charge pas'), { description: reasonOf(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const start = async () => {
    try {
      const result = await window.electronAPI.posCountStart(family === WHOLE_SHOP ? '' : family);
      if (!result.ok) toast.error(result.message);
      await load();
    } catch (error) {
      toast.error(tr('L\'inventaire ne démarre pas'), { description: reasonOf(error) });
    }
  };

  if (count === undefined) return null;
  if (count && canUpdate) return <OpenCount key={count.id} count={count} onBack={onBack} onFinished={load} />;

  return (
    <div className="space-y-4" data-testid="stock-count">
      <PageHeader title={tr('Compter le stock')} subtitle={tr('Comparez ce qu\'il y a en rayon avec ce que dit la caisse')}>
        <Button variant="outline" className="h-11" onClick={onBack}><ArrowLeft className="me-1.5 h-4 w-4" />{' '}{tr('Stock')}</Button>
      </PageHeader>

      {canUpdate ? (
        <div data-pg="box" className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-5">
          <ClipboardCheck className="h-9 w-9 shrink-0 text-primary-text" />
          <div className="min-w-[240px] flex-1">
            <p className="text-lg font-semibold">{tr('Nouveau comptage')}</p>
            <p className="text-sm text-muted-foreground">{tr('Le stock ne change qu\'à la fin. Vous pouvez vous arrêter et reprendre plus tard, et continuer à vendre pendant ce temps.')}</p>
          </div>
          <Select value={family} onValueChange={setFamily}>
            <SelectTrigger className="w-56 data-[size=default]:h-11" aria-label={tr('Que compter')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={WHOLE_SHOP}>{tr('Tout le magasin')}</SelectItem>
              {families.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="h-11 px-6" onClick={start}>{tr('Commencer')}</Button>
        </div>
      ) : <p data-pg="box" className="rounded-xl border bg-card p-5 text-muted-foreground">{count ? tr('Un comptage est en cours.') : tr('Vous pouvez consulter les comptages, pas en faire.')}</p>}

      {history.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold">{tr('Comptages terminés')}</h2>
          <div data-pg="list" className="overflow-hidden rounded-xl border bg-card">
            {history.map((done) => (
              <details key={done.id} className="border-b last:border-b-0" data-testid="count-done">
                <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 hover:bg-muted/60">
                  <span className="font-semibold tabular-nums">{when(done.closedAt)}</span>
                  <span className="text-muted-foreground">{done.family || tr('Tout le magasin')}, {plural(done.counted)}{done.by ? tr(', par {by}', { by: done.by }) : ''}</span>
                  <span className={cn('ms-auto font-semibold', done.missing > 0 ? 'text-destructive' : 'text-success')}>{gapText(done, moneyCents)}</span>
                </summary>
                {done.differences.length > 0 ? (
                  <div className="border-t bg-muted/30 px-4 py-2 text-sm">
                    {done.differences.map((line) => (
                      <p key={line.productId} className="flex justify-between gap-4 py-1">
                        <span className="truncate">{line.name}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{tr('{v} attendus, {v2} trouvés', { v: quantityText(line.expected, line.unit), v2: quantityText(line.counted, line.unit) })}</span>
                      </p>
                    ))}
                  </div>
                ) : null}
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function OpenCount({ count, onBack, onFinished }) {
  const { moneyCents } = useMoney();
  const [products, setProducts] = useState(count.products);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const [last, setLast] = useState(null);
  const [ending, setEnding] = useState(null);
  const [busy, setBusy] = useState(false);
  const search = useRef(null);
  // One at a time: a scanner is quicker than the database.
  const queue = useRef(Promise.resolve());

  const send = (line) => {
    queue.current = queue.current.then(async () => {
      try {
        const result = await window.electronAPI.posCountSet(line);
        if (!result.ok) { toast.error(result.message, { id: 'count' }); return; }
        setProducts((now) => now.map((product) => (product.id === result.productId ? { ...product, counted: result.counted, expected: result.expected } : product)));
      } catch (error) {
        toast.error(tr('Quantité non enregistrée'), { id: 'count', description: reasonOf(error) });
      }
    });
    return queue.current;
  };

  const summary = useMemo(() => countSummary(products), [products]);
  const needle = fold(query);
  const shown = useMemo(() => products.filter((product) => (
    (show === 'all' || (show === 'left' ? product.counted === null : product.counted !== null && product.counted !== product.expected))
    && (needle === '' || product.barcode === query.trim() || fold(`${product.name} ${product.family}`).includes(needle))
  )), [products, show, needle, query]);

  const onScan = async (event) => {
    if (event.key !== 'Enter') return;
    const code = query.trim();
    const product = products.find((item) => item.barcode && item.barcode === code);
    if (product?.unit) {
      // Weighed, not scanned one by one: its field asks for the figure.
      setShow('all');
      setTimeout(() => document.getElementById(`count-${product.id}`)?.focus(), 0);
    } else if (product) {
      send({ productId: Number(product.id), add: 1 });
      setLast(product.id);
      setQuery('');
    } else if (shown.length === 1) {
      document.getElementById(`count-${shown[0].id}`)?.focus();
    } else if (code && shown.length === 0) {
      // A label of the scale: its weight is added to what was counted.
      const label = /^2\d{12}$/.test(code) ? await window.electronAPI.posFindProducts(code).catch(() => null) : null;
      const weighed = label?.quantity !== undefined && products.find((item) => String(item.id) === label.products[0].id);
      if (weighed) {
        send({ productId: Number(weighed.id), add: label.quantity });
        setLast(weighed.id);
        setQuery('');
        return;
      }
      toast.error(tr('Aucun produit à compter pour « {code} »', { code }), { id: 'count' });
    }
  };
  // A product found by name is counted: straight to the next one.
  const backToSearch = () => { setQuery(''); search.current?.focus(); };
  const lastProduct = products.find((product) => product.id === last);

  const finish = async (zeroMissing) => {
    setBusy(true);
    await queue.current;
    try {
      const result = await window.electronAPI.posCountClose({ zeroMissing });
      if (!result.ok) { toast.error(result.message); return; }
      toast.success(tr('Inventaire terminé, le stock est à jour'), { description: gapText(result, moneyCents) });
      onFinished();
    } catch (error) {
      toast.error(tr('Le stock n\'a pas été corrigé'), { description: reasonOf(error) });
    } finally {
      setBusy(false);
      setEnding(null);
    }
  };
  const abandon = async () => {
    await queue.current;
    try {
      await window.electronAPI.posCountCancel();
      onFinished();
    } catch (error) {
      toast.error(tr('Comptage non abandonné'), { description: reasonOf(error) });
    }
  };

  return (
    <div className="space-y-4" data-testid="count-open">
      <PageHeader title={count.family ? tr('Comptage : {family}', { family: count.family }) : tr('Comptage du magasin')} subtitle={tr('Commencé le {v}{v2}. Chaque quantité est enregistrée tout de suite.', { v: when(count.startedAt), v2: count.by ? tr(' par {by}', { by: count.by }) : '' })}>
        <Button variant="outline" className="h-11" onClick={onBack}>{tr('Continuer plus tard')}</Button>
        <Button variant="outline" className="h-11" onClick={() => setEnding('abandon')}>{tr('Abandonner')}</Button>
        <Button className="h-11" disabled={summary.counted === 0} onClick={() => setEnding('finish')}>{tr('Terminer')}</Button>
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Comptés'), value: `${summary.counted} / ${products.length}` },
          { label: tr('Manquants'), value: summary.missing, tone: 'danger' },
          { label: tr('En trop'), value: summary.surplus, tone: 'warning' },
          { label: tr('Écart au prix d\'achat'), value: moneyCents(summary.valueCents) },
        ]}
      />

      <div className="sticky top-0 z-10 -my-2 bg-background py-2">
      <PageTabs
        value={show}
        onChange={(id) => { setShow(id); setLimit(PAGE); }}
        tabs={[{ id: 'all', label: tr('Tous'), count: products.length }, { id: 'left', label: tr('À compter'), count: summary.left }, { id: 'gaps', label: tr('Écarts'), count: summary.gaps }]}
      >
        <div className="relative min-w-[260px] flex-1">
          <ScanLine className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input ref={search} autoFocus aria-label={tr('Scanner ou chercher')} className="h-12 bg-card ps-11 text-base" placeholder={tr('Scanner un article (+1) ou chercher un nom')} value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} onKeyDown={onScan} />
        </div>
      </PageTabs>
      </div>

      {lastProduct ? (
        <p className="flex items-center gap-3 rounded-xl border border-primary bg-primary-soft px-4 py-3" data-testid="count-last">
          <span className="min-w-0 flex-1 truncate font-semibold">{lastProduct.name}</span>
          <span className="text-xl font-bold tabular-nums">{lastProduct.counted ?? 0}</span>
        </p>
      ) : null}

      <div data-pg="list" className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-3 border-b bg-muted/50 px-4 py-2 text-[13px] font-medium text-muted-foreground">
          <span className="min-w-0 flex-1">{tr('Produit')}</span>
          <span className="w-24 text-end">{tr('Dans la caisse')}</span>
          <span className="w-28 text-center">{tr('En rayon')}</span>
          <span className="w-24 text-end">{tr('Écart')}</span>
        </div>
        {shown.slice(0, limit).map((product) => <CountRow key={product.id} product={product} onCount={(quantity) => send({ productId: Number(product.id), quantity })} onNext={needle ? backToSearch : null} />)}
        {shown.length === 0 ? <p className="px-6 py-12 text-center text-muted-foreground">{show === 'left' && needle === '' ? tr('Tout est compté.') : show === 'gaps' && needle === '' ? tr('Aucun écart pour le moment.') : tr('Aucun produit ne correspond.')}</p> : null}
        {shown.length > limit ? <button type="button" className="h-12 w-full text-sm font-medium text-primary-text hover:bg-muted" onClick={() => setLimit(limit + PAGE)}>{tr('Afficher la suite ({v})', { v: shown.length - limit })}</button> : null}
      </div>

      <Dialog open={ending !== null} onOpenChange={(open) => { if (!open) setEnding(null); }}>
        <DialogContent className="sm:max-w-md" data-testid="count-end">
          <DialogHeader>
            <DialogTitle>{ending === 'abandon' ? tr('Abandonner ce comptage ?') : tr('Corriger le stock ?')}</DialogTitle>
            <DialogDescription>
              {ending === 'abandon' ? tr('Les quantités saisies seront perdues. Le stock ne change pas.') : tr('{v} compté{v2}. {summary}.', { v: plural(summary.counted), v2: summary.counted > 1 ? 's' : '', summary: gapText(summary, moneyCents) })}
            </DialogDescription>
          </DialogHeader>
          {ending === 'abandon' ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-12" onClick={() => setEnding(null)}>{tr('Garder')}</Button>
              <Button variant="destructive" className="h-12" onClick={abandon}>{tr('Abandonner')}</Button>
            </div>
          ) : (
            <div className="space-y-2">
              {summary.left > 0 ? <p className="text-sm">{plural(summary.left)} {summary.left > 1 ? tr('n\'ont pas été comptés') : tr('n\'a pas été compté')}.</p> : null}
              <Button className="h-12 w-full" disabled={busy} onClick={() => finish(false)}>{summary.left > 0 ? tr('Corriger seulement ce qui est compté') : tr('Corriger le stock')}</Button>
              {summary.left > 0 ? <Button variant="outline" className="h-12 w-full" disabled={busy} onClick={() => finish(true)}>{tr('Corriger et mettre le reste à zéro')}</Button> : null}
              <Button variant="ghost" className="h-11 w-full" onClick={() => setEnding(null)}>{tr('Continuer à compter')}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CountRow({ product, onCount, onNext }) {
  const [text, setText] = useState(product.counted === null ? '' : String(product.counted));
  useEffect(() => { setText(product.counted === null ? '' : String(product.counted)); }, [product.counted]);
  const gap = product.counted === null ? null : roundQuantity(product.counted - product.expected);

  const commit = (event) => {
    const typed = event.target.value.trim();
    const quantity = typed === '' ? null : quantityOf(typed, product.unit);
    if (typed !== '' && quantity === null) { setText(product.counted === null ? '' : String(product.counted)); return; }
    if (quantity !== product.counted) onCount(quantity);
  };
  const onKey = (event) => {
    if (event.key !== 'Enter') return;
    if (onNext) { onNext(); return; }
    const fields = [...document.querySelectorAll('[data-count-field]')];
    const next = fields[fields.indexOf(event.target) + 1];
    if (next) next.focus(); else event.target.blur();
  };

  return (
    <div className="flex min-h-14 items-center gap-3 border-b px-4 py-1.5 last:border-b-0" data-testid="count-row">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{product.name}</p>
        {product.family ? <p className="truncate text-[13px] text-muted-foreground">{product.family}</p> : null}
      </div>
      <span className="w-24 text-end tabular-nums text-muted-foreground">{quantityText(product.expected, product.unit)}</span>
      <Input id={`count-${product.id}`} data-count-field="" aria-label={tr('En rayon : {name}', { name: product.name })} inputMode="decimal" className="h-11 w-28 text-center text-base font-semibold" placeholder={product.unit ?? '—'} value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} onKeyDown={onKey} onFocus={(event) => event.target.select()} />
      <span className={cn('w-24 text-end font-semibold tabular-nums', gap === null || gap === 0 ? 'text-muted-foreground' : gap < 0 ? 'text-destructive' : 'text-warning')}>{gap === null ? '' : gap === 0 ? tr('Juste') : figures(gap > 0 ? `+${gap}` : `−${-gap}`)}</span>
    </div>
  );
}
