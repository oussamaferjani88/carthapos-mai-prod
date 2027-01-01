import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Alert, AlertDescription } from './ui/alert';
import { KeyRound, CheckCircle2, AlertTriangle } from 'lucide-react';
import { tr } from '@/lib/i18n';

/**
 * First launch of the generic installer: the client types the activation key shown in
 * the portal (Mes Projets). The main process binds it to this machine, receives the
 * client's licence and design, then restarts the app (ipc-license-handlers.cjs).
 */

const KEY_GROUPS = 4;
const GROUP_LENGTH = 8;

// "abcd1234ef..." or "ABCD1234-EF..." -> "ABCD1234-EF567890-...", hex only.
function formatActivationKey(input) {
  const compact = String(input || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, KEY_GROUPS * GROUP_LENGTH);
  return (compact.match(new RegExp(`.{1,${GROUP_LENGTH}}`, 'g')) || []).join('-');
}

function isCompleteActivationKey(formatted) {
  return formatted.replace(/-/g, '').length === KEY_GROUPS * GROUP_LENGTH;
}

const MESSAGES = {
  INVALID_KEY: tr('Clé d\'activation inconnue. Vérifiez-la dans votre portail (Mes Projets).'),
  ALREADY_BOUND: tr('Cette clé est déjà activée sur un autre poste. Contactez le support pour transférer la licence.'),
  NETWORK_ERROR: tr('Impossible de joindre le serveur. L\'activation nécessite une connexion Internet.'),
  INVALID_SIGNATURE: tr('La réponse du serveur est invalide. Réessayez ou contactez le support.'),
  MACHINE_MISMATCH: tr('La licence reçue ne correspond pas à ce poste. Contactez le support.'),
  LICENSE_CORRUPTED: tr('La licence reçue est illisible. Réessayez.'),
  ACTIVATION_REFUSED: tr('L\'activation a été refusée (licence suspendue, expirée ou révoquée). Contactez le support.')
};

export default function ActivationKeyForm() {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const complete = isCompleteActivationKey(key);

  const submit = async (event) => {
    event.preventDefault();
    if (!complete || busy || !window.electronAPI?.activateWithKey) return;
    setBusy(true);
    setError(null);
    try {
      const result = await window.electronAPI.activateWithKey(key);
      if (result?.isValid) {
        setDone(true); // the main process restarts the app
      } else {
        setError(MESSAGES[result?.reason] || MESSAGES.ACTIVATION_REFUSED);
      }
    } catch {
      setError(MESSAGES.NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Alert>
        <CheckCircle2 className="h-4 w-4" />
        <AlertDescription>{tr('Activation réussie. Votre caisse redémarre avec votre design…')}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="activation-key">{tr('Clé d\'activation')}</Label>
        <Input
          id="activation-key"
          value={key}
          onChange={(e) => setKey(formatActivationKey(e.target.value))}
          placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          className="h-14 text-center font-mono text-[15px] tracking-wide"
          disabled={busy}
        />
        <p className="text-sm text-muted-foreground">
          {tr('Votre clé se trouve dans votre portail, rubrique « Mes Projets ». Une connexion Internet est nécessaire uniquement pour cette première activation.')}
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" className="h-14 w-full text-base" disabled={!complete || busy}>
        <KeyRound className={`me-2 h-4 w-4 ${busy ? 'animate-pulse' : ''}`} />
        {busy ? tr('Activation…') : tr('Activer ma caisse')}
      </Button>
    </form>
  );
}
