import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FolderOpen, HardDrive, History, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';

import { agoText, callBackup, dateText, sizeText } from '../../lib/backups';
import { reasonOf } from '../../lib/stockWork';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import RestoreDialog from './RestoreDialog';
import { tr } from '@/lib/i18n';

const NOTICES = {
  restored: (notice) => tr('La sauvegarde du {v} a été restaurée.', { v: dateText(notice.from) }),
  recovered: (notice) => tr('Les données de la caisse étaient abîmées. La copie du {v} a pris leur place : vérifiez les ventes faites depuis.', { v: dateText(notice.from) }),
  lost: () => tr('Les données de la caisse étaient abîmées et aucune copie n\'a été trouvée sur ce PC. Si vous avez une sauvegarde sur une clé USB, restaurez-la.'),
};
const KINDS = { auto: tr('Copie du jour'), 'before-restore': tr('Avant une restauration') };

/** Settings > Sauvegardes: save, where the copies go, and going back to one. */
export default function BackupPanel() {
  const [status, setStatus] = useState(null);
  const [refusal, setRefusal] = useState('');
  const [busy, setBusy] = useState('');
  const [found, setFound] = useState(null);

  const load = useCallback(async () => {
    try { setStatus(await callBackup('backupStatus')); setRefusal(''); } catch (error) { setRefusal(reasonOf(error)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  /** One thing at a time; `done(result)` only when the owner did not close the window. */
  const act = async (name, options, done) => {
    setBusy(name);
    try {
      const result = await callBackup(name, options);
      if (result) done?.(result);
    } catch (error) {
      toast.error(reasonOf(error), { duration: 10000 });
    } finally {
      setBusy('');
      load();
    }
  };
  const save = (options) => act('backupSave', options, (saved) => toast.success(tr('Sauvegarde faite et vérifiée'), { description: saved.path, duration: 8000 }));
  const lookAt = (options) => act('backupLookAt', options, setFound);

  if (refusal) return <p className="rounded-xl border border-destructive/40 p-4 text-destructive" role="alert">{refusal}</p>;
  if (!status) return <div className="flex justify-center py-12"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /></div>;
  const { folder, lastOutside, late } = status;
  const safe = lastOutside && !late;

  return (
    <div className="space-y-4" data-testid="backup-panel">
      {status.notice ? (
        <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4" data-testid="backup-notice">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <p className="flex-1">{NOTICES[status.notice.kind]?.(status.notice)}</p>
          <Button variant="outline" size="sm" onClick={() => act('backupClearNotice')}>{tr('Compris')}</Button>
        </div>
      ) : null}

      <Card><CardContent className="space-y-4 px-6">
        <div className="flex items-start gap-3">
          {safe ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-warning" />}
          <div>
            <p className="text-lg font-semibold">{lastOutside ? tr('Dernière sauvegarde : {v}', { v: agoText(lastOutside.at) }) : tr('Aucune sauvegarde en dehors de la caisse')}</p>
            <p className="text-muted-foreground">{lastOutside ? tr('{v}, dans {where}', { v: dateText(lastOutside.at), where: lastOutside.where }) : tr('Si ce PC tombe en panne ou est volé, tout est perdu. Branchez une clé USB et sauvegardez.')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="h-12 px-6" disabled={Boolean(busy)} onClick={() => save()}><Save className="me-2 h-5 w-5" /> {busy === 'backupSave' ? tr('Sauvegarde en cours…') : tr('Sauvegarder maintenant')}</Button>
          {folder?.ready ? <Button variant="outline" className="h-12" disabled={Boolean(busy)} onClick={() => save({ elsewhere: true })}>{tr('Sauvegarder ailleurs')}</Button> : null}
        </div>
        <p className="text-sm text-muted-foreground">{tr('Un seul fichier contient tout : ventes, produits, photos, stock, clients, comptes et réglages. Gardez-le en lieu sûr.')}</p>
      </CardContent></Card>

      <Card><CardContent className="space-y-3 px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{tr('Sauvegarde automatique')}</p>
            <p className="text-sm text-muted-foreground">{folder ? tr('Une copie y est faite chaque jour, tenue à jour toutes les heures et à la fermeture.') : tr('Choisissez une clé USB ou un dossier OneDrive : la caisse y copiera tout, chaque jour, sans rien vous demander.')}</p>
          </div>
          <div className="flex gap-2">
            {folder ? <Button variant="ghost" disabled={Boolean(busy)} onClick={() => act('backupForgetFolder')}>{tr('Arrêter')}</Button> : null}
            <Button variant="outline" className="h-11" disabled={Boolean(busy)} onClick={() => act('backupChooseFolder', undefined, () => toast.success(tr('Les copies iront dans ce dossier')))}><FolderOpen className="me-2 h-4 w-4" /> {busy === 'backupChooseFolder' ? tr('Première copie…') : folder ? tr('Changer') : tr('Choisir où')}</Button>
          </div>
        </div>
        {folder ? (
          <p className="flex items-center gap-2 break-all rounded-lg border px-3 py-2 text-sm"><HardDrive className="h-4 w-4 shrink-0 text-muted-foreground" /> {folder.path}</p>
        ) : null}
        {folder && !folder.ready ? <p className="text-sm text-warning">{tr('Cet endroit n\'est pas accessible. Branchez la clé : la copie se fera toute seule.')}</p> : null}
        {folder?.samePc ? <p className="text-sm text-warning">{tr('Ce dossier est sur ce PC. S\'il tombe en panne, les copies partent avec lui : préférez une clé USB.')}</p> : null}
        {status.problem ? <p className="text-sm text-destructive">{tr('La dernière copie a échoué, {v} : {message}', { v: agoText(status.problem.at), message: status.problem.message })}</p> : null}
      </CardContent></Card>

      <Card><CardContent className="space-y-3 px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-base font-semibold">{tr('Restaurer')}</p>
            <p className="text-sm text-muted-foreground">{tr('Revenez à un fichier sauvegardé, ou à une des copies gardées sur ce PC.')}</p>
          </div>
          <Button variant="outline" className="h-11" disabled={Boolean(busy)} onClick={() => lookAt({})}><RotateCcw className="me-2 h-4 w-4" /> {busy === 'backupLookAt' ? tr('Vérification…') : tr('Choisir un fichier')}</Button>
        </div>
        {status.copies.length > 0 ? (
          <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border">
            {status.copies.map((copy) => (
              <li key={copy.id} className="flex items-center gap-3 px-3 py-2 text-sm" data-testid="backup-copy">
                <History className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1"><span className="block font-medium">{dateText(copy.at)}</span><span className="text-muted-foreground">{KINDS[copy.kind]}, {sizeText(copy.sizeBytes)}</span></span>
                <Button variant="ghost" size="sm" className="h-10" disabled={Boolean(busy)} aria-label={tr('Restaurer la copie du {v}', { v: dateText(copy.at) })} onClick={() => lookAt({ copyId: copy.id })}>{tr('Restaurer')}</Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{tr('La première copie se fera dans un instant.')}</p>}
      </CardContent></Card>

      <RestoreDialog found={found} onClose={() => setFound(null)} />
    </div>
  );
}
