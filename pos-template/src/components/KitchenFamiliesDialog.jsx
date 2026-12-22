import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { reasonOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

const ANY = 'any';

/**
 * Which families go to the kitchen, one line each: « Oui » or « Non », and where. An answer
 * is for every product of the family, those added later included. A family left alone keeps
 * its products as they are.
 */
export default function KitchenFamiliesDialog({ open, families, departments = [], onSaved, onClose }) {
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState('');
  useEffect(() => { if (open) { setAnswers({}); setRefusal(''); } }, [open]);

  const active = departments.filter((department) => department.is_active);
  // The ones nobody answered first: they are why the owner is here.
  const sorted = [...families].sort((a, b) => (b.cooked === null) - (a.cooked === null));
  const answer = (family, change) => setAnswers((now) => ({ ...now, [family.name]: { cooked: family.cooked, ...now[family.name], ...change } }));

  const save = async () => {
    setBusy(true);
    setRefusal('');
    try {
      await window.electronAPI.posKitchenFamiliesSave(Object.entries(answers).map(([name, value]) => ({ name, ...value })));
      toast.success('Cuisine enregistrée');
      onSaved();
      onClose();
    } catch (error) {
      setRefusal(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-2xl" data-testid="kitchen-families">
        <DialogHeader>
          <DialogTitle className="text-xl">Ce qui se prépare en cuisine</DialogTitle>
          <DialogDescription>Le choix vaut pour toute la famille, et pour les produits que vous y ajouterez.</DialogDescription>
        </DialogHeader>
        <ul className="-mx-2 min-h-0 flex-1 divide-y overflow-y-auto px-2">
          {sorted.map((family) => {
            const { cooked, department } = { ...family, ...answers[family.name] };
            const partly = !answers[family.name] && family.inKitchen > 0 && family.inKitchen < family.products;
            return (
              <li key={family.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3" data-testid={`kitchen-family-${family.name}`}>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate font-medium">{family.name || 'Sans famille'}</p>
                  <p className="text-sm text-muted-foreground">
                    {partly ? `${family.inKitchen} sur ${family.products} en cuisine` : `${family.products} produit${family.products > 1 ? 's' : ''}`}
                  </p>
                </div>
                {cooked && active.length > 1 ? (
                  <Select value={active.some((entry) => entry.name === department) ? department : ANY} onValueChange={(value) => answer(family, { cooked: true, department: value === ANY ? '' : value })}>
                    <SelectTrigger aria-label={`Poste pour ${family.name}`} className="w-40 data-[size=default]:h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY}>Cuisine</SelectItem>
                      {active.filter((entry) => entry.name !== 'Cuisine').map((entry) => <SelectItem key={entry.id} value={entry.name}>{entry.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : null}
                <div className="flex gap-1" role="group" aria-label={`${family.name} : en cuisine ?`}>
                  <Button type="button" className="h-11 w-16" variant={cooked === true ? 'default' : 'outline'} aria-pressed={cooked === true} onClick={() => answer(family, { cooked: true })}>Oui</Button>
                  <Button type="button" className="h-11 w-16" variant={cooked === false ? 'default' : 'outline'} aria-pressed={cooked === false} onClick={() => answer(family, { cooked: false })}>Non</Button>
                </div>
              </li>
            );
          })}
        </ul>
        {refusal ? <p role="alert" className="text-sm font-medium text-destructive">{refusal}</p> : null}
        <div className="flex gap-2 border-t pt-4">
          <Button type="button" variant="outline" className="h-12 flex-1" disabled={busy} onClick={onClose}>Annuler</Button>
          <Button type="button" className="h-12 flex-1" disabled={busy || Object.keys(answers).length === 0} onClick={save}>Enregistrer</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
