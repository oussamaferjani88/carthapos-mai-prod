/**
 * Conception du ticket (Paramètres → Tickets).
 *
 * The paper on the right is drawn by the code that prints (lib/receiptPrint.js, lib/ticketPage.js):
 * an option that does not change the paper does not exist here. Every change is saved by itself
 * and can be taken back. Models change the look, never the shop's texts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Check, FileText, Heading, LayoutTemplate, ListChecks, Plus, Printer, RotateCcw, Trash2, Undo2, Upload } from 'lucide-react';

import { PageHeader, PageTabs } from '../components/PageKit';
import TicketPaper from '../components/receipt/TicketPaper';
import { Choice, Group, TextField, Toggle } from '../components/receipt/TicketFields';
import { Button } from '../components/ui/button';
import { usePermissions } from '../contexts/PermissionsContext';
import { useAppConfig } from '../hooks/useAppConfig';
import { useEnabledModules } from '../hooks/useEnabledModules';
import { useMoney } from '../hooks/useMoney';
import { useToast } from '../hooks/use-toast';
import { cn } from '../lib/utils';
import { TICKET_MODELS, normalizeReceiptConfig, qrContent } from '../lib/receiptConfig';
import { loadReceiptConfig, printReceiptWith, receiptLines, ticketShop } from '../lib/receiptPrint';
import { logoFromFile } from '../lib/ticketLogo';
import { FONTS } from '../lib/ticketPage';
import { tr } from '@/lib/i18n';

const TABS = [
  { id: 'look', label: tr('Modèle'), icon: LayoutTemplate },
  { id: 'header', label: tr('En-tête'), icon: Heading },
  { id: 'content', label: tr('Contenu'), icon: ListChecks },
  { id: 'footer', label: tr('Bas du ticket'), icon: FileText },
  { id: 'print', label: tr('Ordre et impression'), icon: Printer },
];
const TAB_OF_PART = { header: 'header', transaction: 'content', items: 'content', totals: 'content', footer: 'footer' };
const PART_NAMES = { header: tr('En-tête'), transaction: tr('Date et numéro'), items: tr('Articles'), totals: tr('Totaux'), footer: tr('Bas du ticket') };

const LOOKS = [
  ['font', tr('Police'), { printer: tr('Imprimante'), modern: tr('Moderne'), elegant: tr('Élégante'), typewriter: tr('Machine à écrire'), condensed: tr('Étroite'), strong: tr('Épaisse') }],
  ['size', tr('Taille du texte'), { small: tr('Petite'), normal: tr('Normale'), large: tr('Grande') }],
  ['spacing', tr('Espace entre les lignes'), { compact: tr('Serré'), normal: tr('Normal'), relaxed: tr('Aéré') }],
  ['rule', tr('Traits de séparation'), { dashed: tr('Tirets'), dotted: tr('Points'), line: tr('Trait plein'), double: tr('Double trait'), stars: tr('Étoiles'), none: tr('Aucun') }],
  ['title', tr('Nom de l\'établissement'), { plain: tr('Simple'), big: tr('Grand'), band: tr('Blanc sur noir'), frame: tr('Encadré') }],
  ['align', tr('Position de l\'en-tête'), { left: tr('Au début'), center: tr('Au centre') }],
  ['infos', tr('Date, numéro, caissier'), { centered: tr('Au centre'), rows: tr('Sur deux colonnes') }],
  ['items', tr('Articles'), { lines: tr('Prix sous le nom'), short: tr('Prix sur la même ligne'), columns: tr('Tableau') }],
  ['total', tr('Total'), { plain: tr('Simple'), big: tr('Grand'), band: tr('Blanc sur noir'), frame: tr('Encadré') }],
];

const SAMPLE_LINES = [
  { name: tr('Café crème'), quantity: 2, unitPriceCents: 350, lineTotalCents: 700, vatRate: 7 },
  { name: tr('Panini poulet'), quantity: 1, unitPriceCents: 950, lineTotalCents: 950, vatRate: 7, detail: tr('Fromage, sans oignon') },
  { name: tr('Jus d\'orange'), quantity: 3, unitPriceCents: 500, lineTotalCents: 1500, vatRate: 19 },
];
const SALE = { receiptNumber: 'R000128', cashier: 'Amine', method: 'cash', lines: SAMPLE_LINES, itemCount: 6, grossCents: 3150, discountCents: 0, taxCents: 347, totalCents: 3150, receivedCents: 4000, changeCents: 850 };
/** Tickets to look at: what a shop prints is not always the same. */
const SAMPLES = {
  sale: { label: tr('Vente'), receipt: SALE, table: true },
  discount: { label: tr('Remise'), receipt: { ...SALE, customer: 'Salma Béji', method: 'card', receivedCents: null, changeCents: null, discountCents: 315, taxCents: 312, totalCents: 2835 } },
  takeaway: { label: tr('Livraison'), module: 'takeaway', receipt: { ...SALE, order: { type: 'delivery', name: 'Salma Béji', phone: '20 123 456', address: '12 rue de Marseille' } } },
  loyalty: { label: tr('Fidélité'), module: 'loyalty', receipt: { ...SALE, customer: 'Salma Béji', loyalty: { gained: 31, used: 0, balance: 154 } } },
  refund: { label: tr('Retour'), receipt: { receiptNumber: 'A000129', refundOf: 'R000128', cashier: 'Amine', method: 'cash', lines: [{ name: tr('Jus d\'orange'), quantity: 1, lineTotalCents: 500, vatRate: 19 }], grossCents: 500, discountCents: 0, taxCents: 80, totalCents: 500 } },
};

const SAVE_AFTER_MS = 500;
const HISTORY = 40;

/** The configuration, saved by itself a moment after the last change, and its undo. */
function useTicketConfig(api, onFailed) {
  const [config, setConfig] = useState(null);
  const [state, setState] = useState('saved');
  const [past, setPast] = useState([]);
  const waiting = useRef(null);
  const timer = useRef(null);
  const lastChange = useRef(0);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const next = waiting.current;
    waiting.current = null;
    if (!next) return;
    try {
      const result = await api?.saveReceiptConfig?.(JSON.stringify(next));
      if (result?.success === false) throw new Error(result.error);
      setState(waiting.current ? 'waiting' : 'saved');
    } catch (error) {
      setState('failed');
      onFailed(error);
    }
  }, [api, onFailed]);

  useEffect(() => {
    let gone = false;
    loadReceiptConfig(api).then((saved) => { if (!gone) setConfig(normalizeReceiptConfig(saved)); });
    return () => { gone = true; };
  }, [api]);
  // Leaving the page keeps the last change too.
  useEffect(() => () => { flush(); }, [flush]);

  const write = useCallback((next) => {
    setConfig(next);
    setState('waiting');
    waiting.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  }, [flush]);

  const change = useCallback((next) => {
    const now = Date.now();
    // A word typed is one step back, not one per letter.
    if (now - lastChange.current > 900) setPast((list) => [...list.slice(1 - HISTORY), config]);
    lastChange.current = now;
    write(next);
  }, [config, write]);

  const undo = useCallback(() => {
    if (past.length === 0) return;
    lastChange.current = 0;
    write(past.at(-1));
    setPast(past.slice(0, -1));
  }, [past, write]);

  return { config, state, change, undo, canUndo: past.length > 0 };
}

export default function ReceiptDesigner() {
  const api = typeof window === 'undefined' ? undefined : window.electronAPI;
  const { toast } = useToast();
  const { canUpdate } = usePermissions('settings');
  const locked = !canUpdate;
  const { config: appConfig } = useAppConfig();
  const { modules } = useEnabledModules(appConfig);
  const { currency, position } = useMoney();
  const has = useCallback((name) => modules.includes(name), [modules]);

  const onFailed = useCallback((error) => toast({ title: tr('Le ticket n\'est pas enregistré'), description: error.message, variant: 'destructive' }), [toast]);
  const { config, state, change, undo, canUndo } = useTicketConfig(api, onFailed);
  const [tab, setTab] = useState('look');
  const [sample, setSample] = useState('sale');
  const [extras, setExtras] = useState({ shop: {}, logo: null });
  const [printer, setPrinter] = useState(null);
  const [printing, setPrinting] = useState(false);
  const file = useRef(null);

  // The paper is the one in the shop's receipt printer, when there is one.
  useEffect(() => {
    Promise.resolve(api?.getPrinters?.()).then((list) => {
      const receipts = (Array.isArray(list) ? list : []).filter((one) => one.printer_type === 'receipt' && Number(one.is_enabled) !== 0);
      setPrinter(receipts.find((one) => Number(one.is_default) === 1) || receipts[0] || null);
    }).catch(() => {});
  }, [api]);

  const { showLogo, logoUrl, logoSize, logoDrawing } = config?.header ?? {};
  useEffect(() => {
    if (showLogo === undefined) return undefined;
    let gone = false;
    ticketShop(api, { header: { showLogo, logoUrl, logoSize, logoDrawing } }).then((found) => { if (!gone) setExtras(found); });
    return () => { gone = true; };
  }, [api, showLogo, logoUrl, logoSize, logoDrawing]);

  const paperWidth = Number(printer?.paper_width ?? config?.paperWidth) === 58 ? 58 : 80;
  const shown = SAMPLES[sample];
  const options = useMemo(() => ({ currency, currencyPosition: position, ...extras, ...(shown.table && has('tables') ? { tableNumber: 5 } : {}) }), [currency, position, extras, shown, has]);
  const lines = useMemo(() => (config ? receiptLines(shown.receipt, config, options) : []), [config, shown, options]);
  const thumbnails = useMemo(() => (config && tab === 'look' ? TICKET_MODELS.map((model) => ({
    ...model, lines: receiptLines({ ...SALE, lines: SAMPLE_LINES.slice(0, 2).map((line) => ({ ...line, detail: '', vatRate: 0 })) }, { ...config, style: model.style, layout: undefined, footer: {}, header: { ...config.header, showLogo: false, showAddress: false, showPhone: false, showEmail: false, showWebsite: false, showTaxId: false } }, { currency, currencyPosition: position, ...extras }),
  })) : []), [config, tab, currency, position, extras]);

  const openPart = useCallback((part) => setTab(TAB_OF_PART[part]), []);

  if (!config) return <div className="p-8 text-sm text-muted-foreground">{tr('Chargement...')}</div>;

  const { style, header, footer, layout } = config;
  const set = (section, field) => (value) => change({ ...config, [section]: { ...config[section], [field]: value } });
  const toggle = (section, field, label, more = {}) => <Toggle key={field} label={label} checked={config[section][field]} onChange={set(section, field)} disabled={locked} {...more} />;
  const field = (section, name, label, more = {}) => <TextField key={name} label={label} value={config[section][name]} onChange={set(section, name)} disabled={locked} {...more} />;

  const choosePaper = async (width) => {
    change({ ...config, paperWidth: width });
    if (!printer) return;
    try {
      await api.updatePrinter(printer.id, { paper_width: width });
      setPrinter({ ...printer, paper_width: width });
    } catch (error) {
      toast({ title: tr('Le papier de l\'imprimante n\'a pas changé'), description: error.message, variant: 'destructive' });
    }
  };
  const chooseLogo = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    try {
      change({ ...config, header: { ...header, showLogo: true, logoUrl: await logoFromFile(chosen) } });
    } catch {
      toast({ title: tr('Cette image ne peut pas être lue'), description: tr('Essayez un fichier PNG ou JPG.'), variant: 'destructive' });
    }
  };
  const move = (index, by) => {
    const sections = [...layout.sections];
    [sections[index], sections[index + by]] = [sections[index + by], sections[index]];
    change({ ...config, layout: { sections } });
  };
  const messages = footer.customMessages;
  const setMessage = (index, patch) => set('footer', 'customMessages')(messages.map((message, at) => (at === index ? { ...message, ...patch } : message)));
  const printTest = async () => {
    setPrinting(true);
    try {
      await printReceiptWith(api, shown.receipt, { ...config, print: { copies: 1 } }, options);
      if (printer) toast({ title: tr('Ticket d\'essai imprimé'), description: printer.name });
    } catch (error) {
      toast({ title: tr('Le ticket n\'est pas sorti'), description: error.message, variant: 'destructive' });
    } finally {
      setPrinting(false);
    }
  };

  const qrHints = {
    website: tr('L\'adresse du site est dans « En-tête ».'), instagram: tr('Écrivez votre compte Instagram plus haut.'), facebook: tr('Écrivez votre page Facebook plus haut.'),
    whatsapp: tr('Écrivez votre numéro WhatsApp plus haut, avec l\'indicatif du pays.'), wifi: tr('Écrivez le nom du Wi-Fi plus haut.'), review: tr('Collez le lien de votre page d\'avis.'), other: tr('Écrivez un lien ou un texte.'),
  };
  const qrMissing = footer.showQr && !qrContent(config, { shop: extras.shop, receiptNumber: SALE.receiptNumber });

  return (
    <div className="space-y-5" data-testid="ticket-designer">
      <PageHeader title={tr('Conception du ticket')} subtitle={tr('Ce que vous voyez à droite est ce qui s\'imprime')}>
        <span role="status" className={cn('flex items-center gap-1.5 text-[13px]', state === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>
          {state === 'saved' ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
          {state === 'saved' ? tr('Enregistré') : state === 'failed' ? tr('Pas enregistré') : tr('Enregistrement...')}
        </span>
        <Button variant="outline" onClick={undo} disabled={!canUndo || locked}><Undo2 className="h-4 w-4 me-2" />{tr('Annuler')}</Button>
        <Button onClick={printTest} disabled={printing}><Printer className="h-4 w-4 me-2" />{tr('Imprimer un essai')}</Button>
      </PageHeader>
      {locked ? <p className="rounded-lg border bg-muted px-4 py-2.5 text-sm">{tr('Accès en lecture seule : vous pouvez consulter les paramètres mais pas les modifier.')}</p> : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_344px]">
        <div className="min-w-0 space-y-4">
          <PageTabs tabs={TABS} value={tab} onChange={setTab} />

          {tab === 'look' ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" role="radiogroup" aria-label={tr('Modèle')}>
                {thumbnails.map((model) => (
                  <button
                    key={model.id} type="button" role="radio" aria-checked={config.model === model.id} disabled={locked} title={model.hint}
                    onClick={() => change({ ...config, model: model.id, style: model.style })}
                    className={cn('flex flex-col overflow-hidden rounded-xl border bg-card text-start transition-shadow hover:shadow-md', config.model === model.id && 'border-primary ring-2 ring-primary')}
                  >
                    <span className="flex h-44 w-full shrink-0 justify-center overflow-hidden border-b bg-muted pt-3" aria-hidden="true">
                      <TicketPaper lines={model.lines} style={model.style} paperWidth={58} zoom={0.46} className="h-fit shadow-sm" />
                    </span>
                    <span className="block px-3 py-2 text-sm font-medium">{model.name}</span>
                  </button>
                ))}
              </div>
              <Group title={tr('Ajuster le modèle')} hint={tr('La police « Imprimante » sort le plus vite ; les autres sont dessinées par la caisse.')}>
                {LOOKS.map(([key, label, names]) => (
                  <Choice key={key} label={label} value={style[key]} disabled={locked} onChange={set('style', key)} options={Object.entries(names).map(([value, name]) => ({ value, label: name, ...(key === 'font' ? { font: FONTS[value] } : {}) }))} />
                ))}
                {toggle('style', 'upper', tr('Nom de l\'établissement en majuscules'))}
              </Group>
            </>
          ) : null}

          {tab === 'header' ? (
            <>
              <Group title={tr('Logo')}>
                <Toggle label={tr('Afficher le logo')} checked={header.showLogo} onChange={set('header', 'showLogo')} disabled={locked}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input ref={file} type="file" accept="image/*" className="hidden" onChange={chooseLogo} aria-label={tr('Logo')} />
                    <Button variant="outline" onClick={() => file.current.click()} disabled={locked}><Upload className="h-4 w-4 me-2" />{tr('Choisir une image')}</Button>
                    {header.logoUrl ? <Button variant="ghost" onClick={() => set('header', 'logoUrl')('')} disabled={locked}>{extras.shop.logoUrl ? tr('Reprendre le logo de l\'entreprise') : tr('Retirer')}</Button> : null}
                    {!header.logoUrl ? <span className="text-[13px] text-muted-foreground">{extras.shop.logoUrl ? tr('C\'est le logo de Paramètres, Général.') : tr('Aucun logo pour l\'instant.')}</span> : null}
                  </div>
                  <Choice label={tr('Taille')} value={header.logoSize} onChange={set('header', 'logoSize')} disabled={locked} options={[{ value: 'small', label: tr('Petit') }, { value: 'medium', label: tr('Moyen') }, { value: 'large', label: tr('Grand') }]} />
                  <Choice label={tr('Rendu en noir et blanc')} value={header.logoDrawing} onChange={set('header', 'logoDrawing')} disabled={locked} options={[{ value: 'photo', label: tr('Avec les nuances') }, { value: 'sharp', label: tr('Net') }, { value: 'inverted', label: tr('Inversé (logo clair)') }]} />
                </Toggle>
              </Group>
              <Group title={tr('Coordonnées')} hint={tr('Un champ vide reprend celui de Paramètres, Général.')}>
                {toggle('header', 'showBusinessName', tr('Nom de l\'établissement'), { children: <>{field('header', 'businessName', tr('Nom de l\'établissement'), { placeholder: extras.shop.businessName })}{field('header', 'slogan', tr('Une phrase sous le nom (facultatif)'))}</> })}
                {toggle('header', 'showAddress', tr('Adresse'), { children: field('header', 'address', tr('Adresse'), { placeholder: extras.shop.address, lines: 2 }) })}
                {toggle('header', 'showPhone', tr('Téléphone'), { children: field('header', 'phone', tr('Téléphone'), { placeholder: extras.shop.phone, ltr: true }) })}
                {toggle('header', 'showEmail', tr('Email'), { children: field('header', 'email', tr('Email'), { placeholder: extras.shop.email, ltr: true }) })}
                {toggle('header', 'showWebsite', tr('Site web'), { children: field('header', 'website', tr('Site web'), { placeholder: extras.shop.website, ltr: true }) })}
                {toggle('header', 'showTaxId', tr('Matricule fiscal'), { children: field('header', 'taxId', tr('Matricule fiscal'), { placeholder: extras.shop.taxId, ltr: true }) })}
              </Group>
            </>
          ) : null}

          {tab === 'content' ? (
            <>
              <Group title={tr('Informations de la vente')}>
                {toggle('content', 'showReceiptNumber', tr('Numéro du ticket'))}
                {toggle('content', 'showDate', tr('Date'))}
                {toggle('content', 'showTime', tr('Heure'))}
                {toggle('content', 'showCashier', tr('Caissier'))}
                {has('tables') ? toggle('content', 'showTable', tr('Table')) : null}
                {has('customer-management') ? toggle('content', 'showCustomer', tr('Client')) : null}
                {toggle('content', 'showCount', tr('Nombre d\'articles'))}
              </Group>
              <Group title={tr('Articles')}>
                {toggle('content', 'showUnitPrice', tr('Prix à l\'unité'))}
                {toggle('content', 'showVat', tr('Taux de TVA de chaque article'))}
                {toggle('content', 'showDetail', tr('Choix et suppléments'))}
              </Group>
              <Group title={tr('Totaux')} hint={tr('Le total est toujours imprimé.')}>
                {toggle('footer', 'showSubtotal', tr('Sous-total'))}
                {toggle('footer', 'showDiscount', tr('Réduction'))}
                {toggle('footer', 'showSavings', tr('« Vous avez économisé »'), { hint: tr('Quand la vente a une remise ou une promotion') })}
                {toggle('footer', 'showTax', tr('Montant de la TVA'))}
                {toggle('footer', 'showPaymentMethod', tr('Moyen de paiement'))}
                {toggle('footer', 'showChange', tr('Montant reçu et monnaie rendue'))}
              </Group>
            </>
          ) : null}

          {tab === 'footer' ? (
            <>
              <Group title={tr('Messages')}>
                {messages.map((message, index) => (
                  <div key={index} className="flex flex-wrap items-center gap-1.5">
                    <div className="min-w-48 flex-1"><TextField label={tr('Message {number}', { number: index + 1 })} value={message.text} onChange={(text) => setMessage(index, { text })} disabled={locked} /></div>
                    {[['left', AlignLeft, tr('Au début')], ['center', AlignCenter, tr('Au centre')], ['right', AlignRight, tr('À la fin')]].map((side) => {
                      const [align, Icon, name] = side;
                      return (
                      <Button key={align} variant={message.align === align ? 'default' : 'outline'} size="icon" className="h-10 w-10" aria-label={name} aria-pressed={message.align === align} disabled={locked} onClick={() => setMessage(index, { align })}><Icon className="h-4 w-4 rtl:-scale-x-100" /></Button>
                      );
                    })}
                    <Button variant={message.bold ? 'default' : 'outline'} size="icon" className="h-10 w-10" aria-label={tr('Gras')} aria-pressed={message.bold} disabled={locked} onClick={() => setMessage(index, { bold: !message.bold })}><Bold className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={tr('Supprimer')} disabled={locked} onClick={() => set('footer', 'customMessages')(messages.filter((_, at) => at !== index))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button variant="outline" disabled={locked || messages.length >= 8} onClick={() => set('footer', 'customMessages')([...messages, { enabled: true, text: '', align: 'center', bold: false }])}><Plus className="h-4 w-4 me-2" />{tr('Ajouter un message')}</Button>
              </Group>
              <Group title={tr('Pour garder le contact')}>
                {toggle('footer', 'showSocialMedia', tr('Réseaux sociaux'), { children: <div className="grid gap-2 sm:grid-cols-2">{field('footer', 'instagram', 'Instagram', { ltr: true })}{field('footer', 'facebook', 'Facebook', { ltr: true })}{field('footer', 'tiktok', 'TikTok', { ltr: true })}{field('footer', 'whatsapp', 'WhatsApp', { ltr: true })}</div> })}
                {toggle('footer', 'showWifi', tr('Wi-Fi des clients'), { children: <div className="grid gap-2 sm:grid-cols-2">{field('footer', 'wifiName', tr('Nom du Wi-Fi'))}{field('footer', 'wifiPassword', tr('Mot de passe du Wi-Fi'), { ltr: true })}</div> })}
              </Group>
              <Group title={tr('Codes')}>
                {toggle('footer', 'showQr', tr('QR code'), {
                  hint: tr('Le client le scanne avec son téléphone'),
                  children: (
                    <>
                      <Choice label={tr('Il ouvre')} value={footer.qrKind} onChange={set('footer', 'qrKind')} disabled={locked} options={[['website', tr('Le site web')], ['review', tr('La page d\'avis')], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['whatsapp', 'WhatsApp'], ['wifi', tr('Le Wi-Fi')], ['ticket', tr('Le numéro du ticket')], ['other', tr('Autre chose')]].map(([value, label]) => ({ value, label }))} />
                      {['review', 'other'].includes(footer.qrKind) ? field('footer', 'qrText', footer.qrKind === 'review' ? tr('Lien de la page d\'avis') : tr('Lien ou texte'), { ltr: true }) : null}
                      {qrMissing ? <p className="text-[13px] text-warning">{qrHints[footer.qrKind]}</p> : null}
                      {field('footer', 'qrLabel', tr('Texte sous le code, par exemple « Donnez-nous votre avis »'))}
                      <Choice label={tr('Taille')} value={footer.qrSize} onChange={set('footer', 'qrSize')} disabled={locked} options={[{ value: 'small', label: tr('Petit') }, { value: 'medium', label: tr('Moyen') }, { value: 'large', label: tr('Grand') }]} />
                    </>
                  ),
                })}
                {toggle('footer', 'showBarcode', tr('Code-barres du ticket'), { hint: tr('Scannez-le dans « Retour » pour retrouver la vente') })}
              </Group>
              <Group title={tr('Conditions')}>
                {toggle('footer', 'showReturnPolicy', tr('Échanges et retours'), { children: field('footer', 'returnPolicyText', tr('Par exemple : échange sous 7 jours avec le ticket'), { lines: 3 }) })}
              </Group>
            </>
          ) : null}

          {tab === 'print' ? (
            <>
              <Group title={tr('Ordre des parties')}>
                <ol className="space-y-1.5">
                  {layout.sections.map((id, index) => (
                    <li key={id} className="flex items-center gap-2 rounded-lg border bg-background py-1 pe-1 ps-3">
                      <span className="flex-1 text-sm">{PART_NAMES[id]}</span>
                      <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={tr('Monter {name}', { name: PART_NAMES[id] })} disabled={locked || index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={tr('Descendre {name}', { name: PART_NAMES[id] })} disabled={locked || index === layout.sections.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                    </li>
                  ))}
                </ol>
              </Group>
              <Group title={tr('Papier')} hint={printer ? tr('Le papier de l\'imprimante « {name} »', { name: printer.name }) : tr('Aucune imprimante de tickets : ajoutez-la dans « Imprimantes et matériel ».')}>
                <Choice label={tr('Largeur du papier')} value={paperWidth} onChange={choosePaper} disabled={locked} options={[{ value: 80, label: '80 mm' }, { value: 58, label: '58 mm' }]} />
                <Choice label={tr('Nombre de tickets par vente')} value={config.print.copies} onChange={set('print', 'copies')} disabled={locked} options={[1, 2, 3].map((value) => ({ value, label: String(value) }))} />
              </Group>
              <Button variant="outline" disabled={locked} onClick={() => { change(normalizeReceiptConfig({})); toast({ title: tr('Le ticket de départ est revenu'), description: tr('« Annuler » rend le vôtre.') }); }}><RotateCcw className="h-4 w-4 me-2" />{tr('Revenir au ticket de départ')}</Button>
            </>
          ) : null}
        </div>

        <aside data-pg="box" className="rounded-xl border bg-muted lg:sticky lg:top-0" aria-label={tr('Aperçu du ticket')}>
          <div className="flex flex-wrap gap-1 border-b p-2" role="tablist" aria-label={tr('Ticket montré')}>
            {Object.entries(SAMPLES).filter(([, one]) => !one.module || has(one.module)).map(([id, one]) => (
              <button key={id} type="button" role="tab" aria-selected={sample === id} onClick={() => setSample(id)} className={cn('min-h-9 rounded-md px-2 text-[13px]', sample === id ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground hover:bg-card')}>{one.label}</button>
            ))}
          </div>
          <div className="max-h-[calc(100vh-19.5rem)] min-h-72 overflow-auto px-3 py-5">
            <TicketPaper lines={lines} style={style} paperWidth={paperWidth} zoom={1} onPart={openPart} className="mx-auto w-fit bg-white py-5 shadow-md" />
          </div>
          <p className="border-t px-3 py-2 text-[13px] text-muted-foreground">{tr('Touchez une partie du ticket pour la modifier.')}</p>
        </aside>
      </div>
    </div>
  );
}
