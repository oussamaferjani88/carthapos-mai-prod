import { useCallback, useEffect, useState } from 'react';
import { Plus, Scale, Tag, Trash2 } from 'lucide-react';

import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { findScale, listPorts, scaleLink, useScaleWeight } from '../lib/scaleLink';
import { reasonOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';

const contentText = { weight: 'poids', price: 'prix' };

/** One label scanned and what is printed on it: the till finds the rest (electron/scale/scaleLabels.cjs). */
function LabelDialog({ api, currency, onSaved, onClose }) {
  const [code, setCode] = useState('');
  const [number, setNumber] = useState('');
  const [content, setContent] = useState('weight');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [found, setFound] = useState(null);
  const submit = async (event) => {
    event.preventDefault();
    if (found) { onClose(); return; }
    setError('');
    try {
      const result = await api.scaleLabelAdd(code.trim(), { number, content, amount });
      if (!result.ok) { setError(result.message); return; }
      setFound(result);
      onSaved();
    } catch (failure) {
      setError(reasonOf(failure));
    }
  };
  const field = (id, label, value, set, props) => (
    <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} className="h-12 text-base" autoComplete="off" value={value} onChange={(event) => { set(event.target.value); setError(''); }} {...props} /></div>
  );
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="label-dialog">
        <DialogHeader>
          <DialogTitle>Reconnaître mes étiquettes</DialogTitle>
          <DialogDescription>Prenez une étiquette sortie de votre balance, scannez-la, puis recopiez ce qui est écrit dessus.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {found ? (
            <p role="status" className="rounded-lg bg-success-soft p-4 text-sm font-medium text-success">
              C'est bon. La caisse lira le numéro et le {contentText[found.layout.content]} des étiquettes qui commencent par {found.layout.prefix}.{' '}
              {found.product ? `Celle-ci est « ${found.product} ».` : `Écrivez maintenant le numéro ${Number(number)} dans la fiche du produit (Produits → Modifier → N° sur la balance).`}
            </p>
          ) : (
            <>
              {/* The scanner ends with Enter: it goes to the next field, it does not send. */}
              {field('label-code', "Code-barres de l'étiquette", code, setCode, { autoFocus: true, inputMode: 'numeric', maxLength: 13, placeholder: 'Scannez ici', onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); document.getElementById('label-number')?.focus(); } } })}
              {field('label-number', 'Numéro du produit sur la balance', number, setNumber, { inputMode: 'numeric', maxLength: 6, placeholder: '12' })}
              <div role="radiogroup" aria-label="Ce qui est écrit" className="grid grid-cols-2 gap-2">
                {[['weight', 'Je recopie le poids'], ['price', 'Je recopie le prix']].map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={content === id} onClick={() => { setContent(id); setAmount(''); setError(''); }} className={`min-h-12 rounded-lg border px-2 text-sm font-medium ${content === id ? 'border-primary bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>{label}</button>
                ))}
              </div>
              {field('label-amount', content === 'price' ? `Prix de l'étiquette (${currency})` : 'Poids en kilos', amount, setAmount, { inputMode: 'decimal', placeholder: content === 'price' ? '4.50' : '0.350' })}
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            </>
          )}
          <DialogFooter>
            {found ? null : <Button type="button" variant="outline" className="h-12" onClick={onClose}>Annuler</Button>}
            <Button type="submit" className="h-12" data-testid="label-save">{found ? 'Terminé' : 'Vérifier'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Which plug the scale is on; how it talks is found by trying. */
function PlugDialog({ api, onSaved, onClose }) {
  const [ports, setPorts] = useState(null);
  const [trying, setTrying] = useState(null); // { port, step, of }
  const [error, setError] = useState('');
  const look = useCallback(async () => {
    setError('');
    setPorts(await listPorts(api).catch(() => []));
  }, [api]);
  useEffect(() => { look(); }, [look]);
  const connect = async (choice) => {
    setError('');
    setTrying({ port: choice.port, step: 1, of: 1 });
    try {
      await scaleLink.close();
      const device = await findScale(api, choice, (step, of) => setTrying({ port: choice.port, step, of }));
      if (!device) { setError(`Rien de lisible sur ${choice.port}. Vérifiez que la balance est allumée, que c'est la bonne prise, et que sa sortie série (RS-232) est activée dans son menu.`); return; }
      const result = await api.scaleDeviceSave(device);
      if (!result.ok) { setError(result.message); return; }
      onSaved();
    } catch (failure) {
      setError(/already open|Failed to open/i.test(failure?.message ?? '') ? `${choice.port} est utilisé par un autre logiciel : fermez-le, puis recommencez.` : reasonOf(failure));
    } finally {
      setTrying(null);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !trying) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="plug-dialog">
        <DialogHeader>
          <DialogTitle>Brancher la balance</DialogTitle>
          <DialogDescription>Allumez-la, reliez-la au PC par son câble série ou USB, puis choisissez sa prise.</DialogDescription>
        </DialogHeader>
        {trying ? (
          <p role="status" className="rounded-lg bg-muted p-4 text-sm">La caisse écoute {trying.port}… essai {trying.step} sur {trying.of}</p>
        ) : ports === null ? null : ports.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Aucune prise trouvée. Branchez le câble (et installez son pilote s'il en a un), puis cherchez encore.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {ports.map((one) => (
              <li key={one.port}><button type="button" data-testid={`plug-${one.port}`} onClick={() => connect(one)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-muted"><span className="font-semibold">{one.port}</span><span className="truncate text-sm text-muted-foreground">{one.label === one.port ? '' : one.label}</span></button></li>
            ))}
          </ul>
        )}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" className="h-12" disabled={Boolean(trying)} onClick={onClose}>Annuler</Button>
          <Button type="button" variant="outline" className="h-12" disabled={Boolean(trying)} onClick={look}>Chercher encore</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Paramètres → Imprimantes et matériel: the scale on the counter, and the labels of the one in the department. */
export default function ScaleSettings({ api = window.electronAPI }) {
  const { canUpdate } = usePermissions('settings');
  const { currency } = useMoney();
  const [setup, setSetup] = useState(null);
  const [dialog, setDialog] = useState(null); // 'label' | 'plug'
  const [error, setError] = useState('');
  const load = useCallback(() => api.scaleSetup().then(setSetup, (failure) => setError(reasonOf(failure))), [api]);
  useEffect(() => { load(); }, [load]);
  const weight = useScaleWeight(Boolean(setup?.device) && dialog !== 'plug', setup?.device ?? null, api);
  const change = async (work) => {
    setError('');
    try { await work(); await load(); } catch (failure) { setError(reasonOf(failure)); }
  };
  if (!setup) return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null;
  const { device, labels } = setup;
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="scale-settings">
      <div className="space-y-3 rounded-xl border bg-card p-5">
        <h3 className="flex items-center gap-2 font-semibold"><Scale className="h-5 w-5 text-primary" /> Balance reliée à la caisse</h3>
        {device ? (
          <>
            <div className="flex items-baseline justify-between gap-4 rounded-lg bg-muted px-4 py-3">
              <span className="text-sm text-muted-foreground">{device.port}{weight.status === 'missing' ? ' : ne répond pas' : ''}</span>
              <span className="text-2xl font-bold tabular-nums" data-testid="scale-live">{weight.kg === null ? '—' : `${weight.kg.toFixed(3)} kg`}</span>
            </div>
            <p className="text-sm text-muted-foreground">{weight.status === 'missing' ? 'Vérifiez le câble et que la balance est allumée, puis revenez sur cette page.' : 'À la caisse, le poids se remplit tout seul quand vous touchez un produit vendu au kilo.'}</p>
            {canUpdate ? <div className="flex gap-2"><Button variant="outline" className="h-11" onClick={() => setDialog('plug')}>Changer</Button><Button variant="outline" className="h-11" onClick={() => change(async () => { await scaleLink.use(null); await api.scaleDeviceSave(null); })}>Retirer</Button></div> : null}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Pour peser à la caisse : le poids arrive tout seul, personne ne le tape.</p>
            {canUpdate ? <Button className="h-11" data-testid="scale-plug" onClick={() => setDialog('plug')}><Plus className="mr-2 h-4 w-4" /> Brancher la balance</Button> : null}
          </>
        )}
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-5">
        <h3 className="flex items-center gap-2 font-semibold"><Tag className="h-5 w-5 text-primary" /> Étiquettes de balance</h3>
        <p className="text-sm text-muted-foreground">Pour les produits pesés au rayon (boucherie, fromage, légumes) : la caisse scanne l'étiquette et connaît le produit et son poids.</p>
        {labels.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {labels.map((layout) => (
              <li key={layout.prefix} data-testid="label-row" className="flex min-h-12 items-center gap-3 px-4 text-sm">
                <span className="flex-1">Étiquettes qui commencent par <b className="tabular-nums">{layout.prefix}</b> : numéro et {contentText[layout.content]}</span>
                {canUpdate ? <Button variant="ghost" size="icon" aria-label={`Oublier les étiquettes ${layout.prefix}`} onClick={() => change(() => api.scaleLabelRemove(layout.prefix))}><Trash2 className="h-4 w-4" /></Button> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canUpdate ? <Button variant={labels.length ? 'outline' : 'default'} className="h-11" data-testid="label-add" onClick={() => setDialog('label')}><Plus className="mr-2 h-4 w-4" /> Reconnaître mes étiquettes</Button> : null}
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {dialog === 'label' ? <LabelDialog api={api} currency={currency} onSaved={load} onClose={() => setDialog(null)} /> : null}
      {dialog === 'plug' ? <PlugDialog api={api} onSaved={() => { setDialog(null); load(); }} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
