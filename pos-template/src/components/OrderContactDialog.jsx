import { useEffect, useState } from 'react';

import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';

/** Who a takeaway or delivery order is for. Nothing is required: a name is enough to call it out. */
export default function OrderContactDialog({ open, order, onSave, onClose }) {
  const [values, setValues] = useState({ name: '', phone: '', address: '' });
  useEffect(() => { if (open) setValues({ name: order.name, phone: order.phone, address: order.address }); }, [open, order]);
  const delivery = order?.type === 'delivery';
  const field = (id, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`contact-${id}`}>{label}</Label>
      <Input id={`contact-${id}`} className="h-12 text-base" value={values[id]} onChange={(event) => setValues((now) => ({ ...now, [id]: event.target.value }))} {...props} />
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="contact-dialog">
        <DialogHeader>
          <DialogTitle>{delivery ? 'Livrer à' : 'Commande au nom de'}</DialogTitle>
          <DialogDescription>Imprimé sur le reçu et affiché avec la commande.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); onSave({ name: values.name.trim(), phone: values.phone.trim(), address: delivery ? values.address.trim() : '' }); }}>
          {field('name', 'Nom', { autoFocus: true, maxLength: 80 })}
          {field('phone', 'Téléphone', { inputMode: 'tel', maxLength: 30 })}
          {delivery ? field('address', 'Adresse', { maxLength: 200 }) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>Annuler</Button>
            <Button type="submit" className="h-12">Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
