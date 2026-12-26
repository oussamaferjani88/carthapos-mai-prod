import { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

import { callBackup, dateText, sizeText } from '../../lib/backups';
import { fromDb } from '../../lib/dbTime';
import { reasonOf } from '../../lib/stockWork';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { tr } from '@/lib/i18n';

const Line = ({ label, children }) => (
  <div className="flex justify-between gap-4 border-b px-4 py-2.5 last:border-b-0"><dt className="text-muted-foreground">{label}</dt><dd className="text-end font-medium">{children}</dd></div>
);

/**
 * The last look before a restore: what the file holds, what will be replaced. `found` is
 * what `backup:look-at` answered; `empty`: a new till, with nothing to lose.
 */
export default function RestoreDialog({ found, empty = false, onClose }) {
  const [busy, setBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [refusal, setRefusal] = useState('');
  if (!found) return null;

  const restore = async () => {
    setBusy(true);
    setRefusal('');
    try {
      await callBackup('backupRestore', { ticket: found.ticket });
      setRestarting(true);
    } catch (error) {
      setRefusal(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  if (restarting) {
    return (
      <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-background text-center" role="status" data-testid="restore-restarting">
        <RotateCcw className="h-10 w-10 animate-spin text-primary" style={{ animationDirection: 'reverse' }} />
        <p className="text-xl font-semibold">{tr('La caisse redémarre avec votre sauvegarde')}</p>
        <p className="text-muted-foreground">{tr('Connectez-vous avec les comptes et les mots de passe du {v}.', { v: dateText(found.createdAt) })}</p>
      </div>
    );
  }

  const close = () => { if (!busy) { setRefusal(''); onClose(); } };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-lg" data-testid="restore-dialog" onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-xl">{tr('Restaurer cette sauvegarde ?')}</DialogTitle>
          <DialogDescription>{tr('Elle a été vérifiée : le fichier est complet.')}</DialogDescription>
        </DialogHeader>
        <dl className="rounded-xl border text-sm">
          <Line label={tr('Faite le')}>{dateText(found.createdAt)}</Line>
          {found.shop ? <Line label={tr('Commerce')}>{found.shop}</Line> : null}
          <Line label={tr('Ventes')}>{found.sales}{found.lastSaleAt ? tr(', la dernière le {v}', { v: dateText(fromDb(found.lastSaleAt)) }) : ''}</Line>
          <Line label={tr('Produits et clients')}>{tr('{products} et {customers}', { products: found.products, customers: found.customers })}</Line>
          <Line label={tr('Taille')}>{sizeText(found.sizeBytes)}</Line>
        </dl>
        {found.otherShop ? (
          <p className="flex gap-2 rounded-xl border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" />{' '}{tr('Cette sauvegarde vient d\'un autre commerce : « {shop} ».', { shop: found.shop })}</p>
        ) : null}
        {empty ? null : (
          <p className="rounded-xl border bg-muted/40 p-3 text-sm">{tr('Tout ce qui a été fait dans la caisse depuis cette date sera remplacé. Vos données actuelles sont d\'abord gardées de côté : vous pourrez y revenir.')}</p>
        )}
        {refusal ? <p className="text-sm text-destructive" role="alert">{refusal}</p> : null}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-12 flex-1" disabled={busy} onClick={close}>{tr('Annuler')}</Button>
          <Button type="button" className="h-12 flex-1" disabled={busy} onClick={restore}>{busy ? tr('Préparation…') : tr('Restaurer et redémarrer')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
