import { useEffect, useState } from 'react';
import { HardDrive } from 'lucide-react';

import { agoText, callBackup } from '../../lib/backups';
import { reasonOf } from '../../lib/stockWork';
import { Button } from '../ui/button';
import { tr } from '@/lib/i18n';

const SNOOZE_KEY = 'backup-reminder-until';
const CHECK_MS = 30 * 60 * 1000;
/** Never over a sale in progress. */
const SELLING = /^#\/(sales|payment-advanced)/;

/**
 * Tells an admin that nothing has left this PC for a week, and saves in one touch. Also
 * the only place that says the till had to go back to a copy by itself.
 */
export default function BackupReminder({ user }) {
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';
  const [status, setStatus] = useState(null);
  const [page, setPage] = useState(window.location.hash);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');

  useEffect(() => {
    if (!isAdmin || !window.electronAPI?.backupStatus) { setStatus(null); return undefined; }
    let gone = false;
    const check = () => callBackup('backupStatus').then((result) => { if (!gone) setStatus(result); }).catch(() => {});
    const turn = () => setPage(window.location.hash);
    check();
    const timer = setInterval(check, CHECK_MS);
    window.addEventListener('hashchange', turn);
    return () => { gone = true; clearInterval(timer); window.removeEventListener('hashchange', turn); };
  }, [isAdmin, user?.id]);

  const damaged = status?.notice && status.notice.kind !== 'restored';
  const snoozed = Number(localStorage.getItem(SNOOZE_KEY)) > Date.now();
  if (!status || SELLING.test(page) || page.startsWith('#/settings') || !(damaged || (status.late && !snoozed))) return null;

  const later = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    setStatus(null);
  };
  const save = async () => {
    setBusy(true);
    setAnswer('');
    try {
      if (await callBackup('backupSave')) setStatus(null);
    } catch (error) {
      setAnswer(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed left-1/2 top-4 z-[90] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border bg-card p-4 text-card-foreground shadow-xl" role="status" data-testid="backup-reminder">
      <div className="flex gap-3">
        <HardDrive className="mt-0.5 h-6 w-6 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{damaged ? tr('La caisse a retrouvé une copie de ses données') : tr('Pensez à sauvegarder votre caisse')}</p>
          <p className="text-sm text-muted-foreground">
            {damaged ? tr('Les données étaient abîmées. Ouvrez Paramètres, Sauvegardes pour savoir de quand date la copie.')
              : tr('{v} Branchez votre clé USB, puis touchez Sauvegarder.', { v: status.lastOutside ? tr('Dernière sauvegarde {v}.', { v: agoText(status.lastOutside.at) }) : tr('Vos ventes ne sont que sur ce PC.') })}
          </p>
          {answer ? <p className="mt-1 text-sm text-destructive" role="alert">{answer}</p> : null}
          <div className="mt-3 flex gap-2">
            {damaged ? <Button className="h-10" onClick={() => { window.location.hash = '#/settings?section=backup'; }}>{tr('Voir')}</Button>
              : <Button className="h-10" disabled={busy} onClick={save}>{busy ? tr('Sauvegarde en cours…') : tr('Sauvegarder')}</Button>}
            {damaged ? null : <Button variant="ghost" className="h-10" disabled={busy} onClick={later}>{tr('Demain')}</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}
