/**
 * Paramètres → Imprimantes et matériel: find the printers, say what each one is for, test it, and choose
 * where the kitchen's orders come out (electron/printing/).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChefHat, Edit, Loader2, Printer, Plus, Search, Trash2, Usb, Wifi, Zap } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useToast } from '../hooks/use-toast';
import { useAppConfig } from '../hooks/useAppConfig';
import { settingOn } from '../lib/receiptPrint';
import { tr } from '@/lib/i18n';

const USES = [
  { value: 'receipt', label: tr('Tickets des clients') },
  { value: 'kitchen', label: tr('Cuisine'), kitchen: true },
  { value: 'bar', label: tr('Bar'), kitchen: true },
  { value: 'bakery', label: tr('Boulangerie'), kitchen: true },
  { value: 'grill', label: tr('Grill'), kitchen: true },
  { value: 'dessert', label: tr('Pâtisserie et desserts'), kitchen: true },
  { value: 'other', label: tr('Autre') },
];
const LETTERS = [
  { value: 'PC437', label: tr('Standard') },
  { value: 'PC858', label: tr('Europe (€, À, É)') },
  { value: 'ISO-8859-1', label: tr('Windows (1252)') },
];
const EMPTY = { name: '', printer_type: 'receipt', connection_type: 'windows', device_name: '', ip_address: '', port: '9100', paper_width: 80, character_encoding: 'PC437', auto_cut: true, is_default: false };
const STATUS = { connected: ['default', tr('Répond')], error: ['destructive', tr('Ne répond pas')] };

const isNetwork = (printer) => printer.connection_type === 'ethernet' || printer.connection_type === 'network_ip';
const plain = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

function Row({ label, helper, children }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
      <div><Label className="text-sm font-medium">{label}</Label>{helper && <p className="text-xs text-muted-foreground">{helper}</p>}</div>
      {children}
    </div>
  );
}
function Field({ label, helper, children }) {
  return <div className="space-y-1.5"><Label className="text-sm font-medium">{label}</Label>{children}{helper && <p className="text-xs text-muted-foreground">{helper}</p>}</div>;
}
function Pick({ value, onChange, options, label }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}><SelectValue placeholder={tr('Choisir…')} /></SelectTrigger>
      <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export default function PrinterSettings({ api = window.electronAPI, onChange }) {
  const { toast } = useToast();
  const { config } = useAppConfig();
  const hasKitchen = Boolean(config?.modules?.some((module) => (module.name || module) === 'kitchen' && module.isEnabled !== false));
  const [printers, setPrinters] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [settings, setSettings] = useState({});
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [finding, setFinding] = useState(null); // { windows, network }: null while closed, undefined values while searching
  const [windows, setWindows] = useState([]);
  const [busy, setBusy] = useState('');

  const say = useCallback((title, description, bad) => toast({ title, description, variant: bad ? 'destructive' : 'default' }), [toast]);
  const load = useCallback(async () => {
    const [list, departments, all] = await Promise.all([
      api.getPrinters(), hasKitchen ? api.getDepartmentRoutes() : [], api.getAllSettings?.(),
    ]).catch((error) => { say(tr('Erreur'), plain(error), true); return [[], [], {}]; });
    setPrinters(list || []);
    setRoutes(departments || []);
    setSettings(all || {});
  }, [api, hasKitchen, say]);
  useEffect(() => { load(); }, [load]);

  /** Runs `work`; its failure is told, and the list is read again. */
  const run = async (key, work) => {
    setBusy(key);
    try { await work(); await load(); onChange?.(); return true; } catch (error) { say(tr('Erreur'), plain(error), true); return false; } finally { setBusy(''); }
  };
  const setSetting = (key, value) => run(key, async () => { await api.setSetting(key, value); window.dispatchEvent(new Event('pos:settings-changed')); });

  const edit = async (printer) => {
    setForm({ ...EMPTY, is_default: printers.length === 0, ...printer, connection_type: isNetwork(printer) ? 'network_ip' : 'windows' });
    const found = await api.detectWindowsPrinters().catch(() => null);
    setWindows(found?.printers || []);
  };
  const save = async () => {
    const network = isNetwork(form);
    if (network && !form.ip_address) return say(tr('Adresse manquante'), tr('Écrivez l\'adresse IP de l\'imprimante'), true);
    if (!network && !form.device_name) return say(tr('Imprimante manquante'), tr('Choisissez l\'imprimante dans la liste de Windows'), true);
    if (await run('save', () => (form.id ? api.updatePrinter(form.id, form) : api.addPrinter(form)))) setForm(null);
    return undefined;
  };
  const find = async () => {
    setFinding({});
    api.detectWindowsPrinters().catch(() => ({ printers: [] })).then((result) => setFinding((now) => now && { ...now, windows: result.printers }));
    api.scanNetworkPrinters().catch(() => ({ printers: [] })).then((result) => setFinding((now) => now && { ...now, network: result.printers }));
  };
  const choose = (printer) => { setFinding(null); edit(printer); };
  const test = (printer) => run(`test-${printer.id}`, async () => {
    const result = await api.testPrinterPrint(printer.id);
    say(result.success ? tr('Page envoyée') : tr('L\'impression n\'a pas marché'), result.message, !result.success);
  });
  const saveRoute = (route, change) => run(`route-${route.department}`, () => api.updateDepartmentRoute(route.department, { ...route, ...change }));

  const kitchenPrinters = printers.filter((printer) => printer.is_enabled && USES.find((use) => use.value === printer.printer_type)?.kitchen);
  const uses = USES.filter((use) => hasKitchen || !use.kitchen || use.value === form?.printer_type);
  const known = (one) => printers.some((printer) => (one.deviceName ? printer.device_name === one.deviceName : isNetwork(printer) && printer.ip_address === one.ip_address));

  const foundList = (title, Icon, list, empty, toPrinter) => (
    <div className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4" /> {title}</h3>
      {list === undefined ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{' '}{tr('Recherche…')}</p>
        : list.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p>
          : list.map((one) => (
            <button key={one.deviceName || one.ip_address} type="button" data-testid="found-printer" onClick={() => choose(toPrinter(one))}
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start text-sm hover:bg-muted/50">
              <span className="truncate">{one.name || one.ip_address}</span>
              {known(one) ? <Badge variant="secondary">{tr('Déjà ajoutée')}</Badge> : one.virtual ? <Badge variant="outline">{tr('Pas une vraie imprimante')}</Badge> : <Plus className="h-4 w-4 shrink-0" />}
            </button>
          ))}
    </div>
  );

  return (
    <section data-testid="printer-settings">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{tr('Imprimantes')}</h2><p className="text-sm text-muted-foreground">{tr('Ajoutez-les, testez-les : les tickets sortent sans aucune fenêtre.')}</p></div>
        <div className="flex gap-2">
          <Button onClick={find} className="h-11 gap-2"><Search className="h-4 w-4" />{' '}{tr('Chercher les imprimantes')}</Button>
          <Button variant="outline" onClick={() => edit({})} className="h-11 gap-2"><Plus className="h-4 w-4" />{' '}{tr('Ajouter à la main')}</Button>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Row label={tr('Imprimer le ticket après chaque vente')} helper={tr('Sinon, un bouton « Imprimer le reçu » s\'affiche après la vente.')}>
          <Switch aria-label={tr('Imprimer le ticket après chaque vente')} disabled={busy === 'printReceipts'} onCheckedChange={(on) => setSetting('printReceipts', on)}
            checked={settingOn(settings.printReceipts, config?.layout?.document?.tokens?.receipt?.printAuto === true)} />
        </Row>
        {printers.length === 0 && (
          <Card className="border-dashed"><CardContent className="p-8 text-center text-sm text-muted-foreground">
            <Printer className="mx-auto mb-2 h-8 w-8 opacity-40" />
            {tr('Aucune imprimante. En attendant, Windows ouvre sa fenêtre d\'impression à chaque ticket.')}
          </CardContent></Card>
        )}
        <div className="grid gap-3 lg:grid-cols-2">
          {printers.map((printer) => {
            const [variant, status] = STATUS[printer.status] || ['secondary', tr('Pas encore testée')];
            return (
              <Card key={printer.id} data-testid="printer-card" className={printer.is_enabled ? '' : 'opacity-60'}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">{printer.name}</h3>
                      <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        {isNetwork(printer) ? <Wifi className="h-3 w-3 shrink-0" /> : <Usb className="h-3 w-3 shrink-0" />}
                        {isNetwork(printer) ? `${printer.ip_address || tr('adresse manquante')}:${printer.port || 9100}` : printer.device_name || tr('à choisir dans la liste de Windows')}
                      </p>
                    </div>
                    <Switch aria-label={tr('Utiliser {name}', { name: printer.name })} checked={Boolean(printer.is_enabled)} onCheckedChange={(on) => run(`on-${printer.id}`, () => api.updatePrinter(printer.id, { is_enabled: on }))} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{USES.find((use) => use.value === printer.printer_type)?.label || tr('Autre')}</Badge>
                    <Badge variant="outline">{tr('{paper_width} mm', { paper_width: printer.paper_width })}</Badge>
                    {Boolean(printer.is_default) && <Badge variant="secondary">{tr('Principale')}</Badge>}
                    <Badge variant={variant}>{status}</Badge>
                  </div>
                  <div className="flex gap-2 border-t pt-3">
                    <Button variant="outline" className="h-10 flex-1 gap-2" disabled={!printer.is_enabled || busy === `test-${printer.id}`} onClick={() => test(printer)}>
                      {busy === `test-${printer.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}{' '}{tr('Imprimer une page de test')}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={tr('Modifier {name}', { name: printer.name })} onClick={() => edit(printer)}><Edit className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-10 w-10 text-destructive" aria-label={tr('Supprimer {name}', { name: printer.name })} onClick={() => setRemoving(printer)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {hasKitchen && (
        <div className="mt-8 space-y-3" data-testid="kitchen-printing">
          <div><h2 className="flex items-center gap-2 text-lg font-semibold"><ChefHat className="h-5 w-5" />{' '}{tr('Commandes en cuisine')}</h2>
            <p className="text-sm text-muted-foreground">{tr('Chaque commande sort sur l\'imprimante de cuisine. Vous pouvez en choisir une autre pour un poste.')}</p></div>
          <Row label={tr('Imprimer les commandes automatiquement')} helper={kitchenPrinters.length === 0 ? tr('Ajoutez d\'abord une imprimante qui sert à la cuisine.') : tr('Les plats retirés sont imprimés aussi, pour prévenir la cuisine.')}>
            <Switch aria-label={tr('Imprimer les commandes automatiquement')} checked={settingOn(settings.printKitchen, true)} onCheckedChange={(on) => setSetting('printKitchen', on)} />
          </Row>
          {printers.length > 0 && settingOn(settings.printKitchen, true) && routes.map((route) => (
            <div key={route.department} data-testid="kitchen-route" className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
              <span className="min-w-28 flex-1 text-sm font-medium">{tr(route.department)}</span>
              <div className="w-64">
                <Pick label={tr('Imprimante de {department}', { department: tr(route.department) })} value={route.printer_id ? (route.auto_print ? String(route.printer_id) : 'never') : 'auto'}
                  onChange={(value) => saveRoute(route, value === 'auto' ? { printer_id: null, auto_print: false } : value === 'never' ? { printer_id: route.printer_id || printers[0].id, auto_print: false } : { printer_id: Number(value), auto_print: true })}
                  options={[{ value: 'auto', label: tr('Imprimante de cuisine') }, ...printers.filter((printer) => printer.is_enabled).map((printer) => ({ value: String(printer.id), label: printer.name })), { value: 'never', label: tr('Ne pas imprimer') }]} />
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{tr('Copies')}
                <Input type="number" min="1" max="10" className="h-9 w-16" key={`c${route.copies}`} defaultValue={route.copies} onBlur={(event) => Number(event.target.value) !== route.copies && saveRoute(route, { copies: event.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{tr('Attendre (s)')}
                <Input type="number" min="0" max="30" className="h-9 w-16" key={`d${route.print_delay_ms}`} defaultValue={route.print_delay_ms / 1000} onBlur={(event) => Number(event.target.value) * 1000 !== route.print_delay_ms && saveRoute(route, { print_delay_ms: Number(event.target.value) * 1000 })} />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground" title={tr('Un seul papier par commande pour les postes de la même imprimante')}>{tr('Grouper')}
                <Switch checked={Boolean(route.group_orders)} onCheckedChange={(on) => saveRoute(route, { group_orders: on })} />
              </label>
            </div>
          ))}
        </div>
      )}

      <Dialog open={finding !== null} onOpenChange={(open) => !open && setFinding(null)}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{tr('Imprimantes trouvées')}</DialogTitle><DialogDescription>{tr('Touchez celle que vous voulez utiliser.')}</DialogDescription></DialogHeader>
          {finding && foundList(tr('Réseau'), Wifi, finding.network, tr('Aucune imprimante de tickets sur le réseau du magasin.'), (one) => ({ name: tr('Imprimante {address}', { address: one.ip_address }), connection_type: 'network_ip', ...one }))}
          {finding && foundList(tr('USB et Windows'), Usb, finding.windows, tr('Windows n\'a aucune imprimante. Branchez-la et installez son pilote.'), (one) => ({ name: one.name, device_name: one.deviceName, connection_type: 'windows' }))}
        </DialogContent>
      </Dialog>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? tr('Modifier l\'imprimante') : tr('Ajouter une imprimante')}</DialogTitle><DialogDescription>{tr('Ensuite, imprimez une page de test.')}</DialogDescription></DialogHeader>
          {form && (
            <div className="space-y-4">
              <Field label={tr('Nom')}><Input aria-label={tr('Nom')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={tr('Ex : Imprimante du comptoir')} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label={tr('Elle sert à')}><Pick label={tr('Elle sert à')} value={form.printer_type} onChange={(value) => setForm({ ...form, printer_type: value })} options={uses} /></Field>
                <Field label={tr('Branchement')}><Pick label={tr('Branchement')} value={form.connection_type} onChange={(value) => setForm({ ...form, connection_type: value })} options={[{ value: 'windows', label: 'USB / Windows' }, { value: 'network_ip', label: tr('Réseau (câble, Wi-Fi)') }]} /></Field>
              </div>
              {isNetwork(form) ? (
                <div className="grid grid-cols-2 gap-4">
                  <Field label={tr('Adresse IP')} helper={tr('Imprimée par l\'imprimante quand on l\'allume en tenant son bouton.')}><Input aria-label={tr('Adresse IP')} value={form.ip_address || ''} onChange={(event) => setForm({ ...form, ip_address: event.target.value.trim() })} placeholder="192.168.1.100" /></Field>
                  <Field label={tr('Port')}><Input aria-label={tr('Port')} value={form.port || '9100'} onChange={(event) => setForm({ ...form, port: event.target.value.trim() })} /></Field>
                </div>
              ) : (
                <Field label={tr('Imprimante dans Windows')} helper={tr('Elle doit d\'abord être installée dans Windows, avec son pilote.')}>
                  <Pick label={tr('Imprimante dans Windows')} value={form.device_name || ''} onChange={(value) => setForm({ ...form, device_name: value, name: form.name || value })}
                    options={[...windows.map((one) => ({ value: one.deviceName, label: one.name })), ...(form.device_name && !windows.some((one) => one.deviceName === form.device_name) ? [{ value: form.device_name, label: tr('{device_name} (absente)', { device_name: form.device_name }) }] : [])]} />
                </Field>
              )}
              <div className="grid grid-cols-2 gap-4">
                <Field label={tr('Papier')}><Pick label={tr('Papier')} value={String(form.paper_width || 80)} onChange={(value) => setForm({ ...form, paper_width: Number(value) })} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} /></Field>
                {isNetwork(form) && <Field label={tr('Lettres')} helper={tr('À changer si les accents sortent mal.')}><Pick label={tr('Lettres')} value={LETTERS.some((one) => one.value === form.character_encoding) ? form.character_encoding : 'PC437'} onChange={(value) => setForm({ ...form, character_encoding: value })} options={LETTERS} /></Field>}
              </div>
              {isNetwork(form) && <Row label={tr('Couper le papier')}><Switch aria-label={tr('Couper le papier')} checked={Boolean(form.auto_cut)} onCheckedChange={(on) => setForm({ ...form, auto_cut: on })} /></Row>}
              <Row label={tr('Imprimante principale')} helper={tr('Utilisée s\'il y en a plusieurs du même genre.')}><Switch aria-label={tr('Imprimante principale')} checked={Boolean(form.is_default)} onCheckedChange={(on) => setForm({ ...form, is_default: on })} /></Row>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>{tr('Annuler')}</Button>
            <Button onClick={save} disabled={!form || form.name.trim().length < 2 || busy === 'save'}>{tr('Enregistrer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{tr('Supprimer « {name} » ?', { name: removing?.name })}</DialogTitle><DialogDescription>{tr('Elle n\'imprimera plus rien. Vous pourrez l\'ajouter de nouveau.')}</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>{tr('Annuler')}</Button>
            <Button variant="destructive" onClick={async () => { if (await run('delete', () => api.deletePrinter(removing.id))) setRemoving(null); }}>{tr('Supprimer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
