import { useState, useEffect } from 'react';
import { Shield, Lock, CheckCircle, AlertCircle, Eye, EyeOff, Globe, Banknote, MapPin, RotateCcw } from 'lucide-react';
import { useAppConfig } from '../hooks/useAppConfig';
import { callBackup } from '../lib/backups';
import RestoreDialog from './backup/RestoreDialog';
import LanguageSwitch from './LanguageSwitch';
import { getLanguage, LANGUAGES, tr } from '@/lib/i18n';

export default function SetupWizard({ onComplete }) {
  const { config } = useAppConfig();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [admin, setAdmin] = useState({
    fullName: '',
    username: 'admin',
    email: '',
    password: '',
    confirmPassword: '',
  });

  // A shop coming back on a new PC: its accounts are in the backup.
  const [found, setFound] = useState(null);
  const chooseBackup = async () => {
    setError('');
    setLoading(true);
    try {
      setFound(await callBackup('backupLookAt', {}));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const [showPassword, setShowPassword] = useState(false);
  const [passwordChecks, setPasswordChecks] = useState({});

  const theme = config?.theme || {};
  const businessName = theme.businessName || tr('Mon Commerce');
  const currency = theme.currency || 'TND';
  const language = LANGUAGES.find((one) => one.id === getLanguage()).name;
  const timezone = theme.timezone || 'Africa/Tunis';
  const countryMap = {
    'Europe/Paris': tr('France'),
    'Africa/Tunis': tr('Tunisie'),
    'Africa/Casablanca': tr('Maroc'),
    'Africa/Algiers': tr('Algérie'),
    'Africa/Dakar': tr('Sénégal'),
  };
  const country = countryMap[timezone] || timezone.split('/')[0];

  useEffect(() => {
    if (window.electronAPI?.validatePasswordDetailed && admin.password) {
      window.electronAPI.validatePasswordDetailed(admin.password)
        .then(setPasswordChecks)
        .catch(() => setPasswordChecks({}));
    } else if (admin.password) {
      setPasswordChecks({
        valid: admin.password.length >= 6,
        checks: { length: admin.password.length >= 6 },
      });
    } else {
      setPasswordChecks({});
    }
  }, [admin.password]);

  const updateAdmin = (key, value) => setAdmin(prev => ({ ...prev, [key]: value }));

  const canSubmit = () =>
    admin.fullName.trim().length > 0 &&
    admin.username.trim().length > 0 &&
    admin.password.length >= 6 &&
    admin.password === admin.confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit()) return;
    setError('');
    setLoading(true);
    try {
      if (!window.electronAPI) throw new Error(tr('Electron API not available'));

      let adminUser = null;
      try {
        adminUser = await window.electronAPI.createAdminUser({
          username: admin.username,
          password: admin.password,
          fullName: admin.fullName,
          email: admin.email || undefined,
        });
      } catch (createErr) {
        const msg = (createErr?.message || '').toLowerCase();
        if (msg.includes('already exists')) {
          await window.electronAPI.updateAdminPassword(admin.password);
          adminUser = await window.electronAPI.authenticateUser(admin.username, admin.password);
        } else {
          throw createErr;
        }
      }

      onComplete(adminUser);
    } catch (err) {
      setError(tr('Erreur: ') + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/5 via-background to-accent/5 p-4">
      <LanguageSwitch />
      <div className="w-full max-w-lg">
        {/* Logo & Title */}
        <div className="text-center mb-4">
          <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-md shadow-primary/10">
            <Shield size={28} className="text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground">{tr('CarthaPos Bienvenue')}</h1>
          <p className="mt-1 text-lg font-semibold text-primary">{businessName}</p>
          <p className="text-muted-foreground text-xs mt-1">{tr('Configurez votre compte Super admin — accès complet, unique au premier compte.')}</p>
        </div>

        {/* Business Info strip */}
        <div className="bg-card border border-border/50 rounded-xl px-4 py-2.5 mb-3 shadow-sm flex items-center justify-center gap-5 flex-wrap">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><MapPin size={12} />{country}</span>
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Banknote size={12} />{currency}</span>
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Globe size={12} />{language}</span>
        </div>

        {/* Admin Account Card */}
        <form onSubmit={handleSubmit}>
          <div className="bg-card border border-border/50 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Lock size={14} className="text-primary" />
              <h2 className="text-sm font-semibold text-foreground">{tr('Compte administrateur')}</h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-foreground">{tr('Nom complet *')}</label>
                <input
                  autoFocus
                  value={admin.fullName}
                  onChange={(e) => updateAdmin('fullName', e.target.value)}
                  placeholder={tr('Ex: Ahmed Ben Ali')}
                  className="w-full h-9 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50 transition-all"
                />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-foreground">{tr('Nom d\'utilisateur')}</label>
                <input
                  value={admin.username}
                  onChange={(e) => updateAdmin('username', e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5 mt-3">
              <label className="text-xs font-medium text-foreground">{tr('Email (optionnel)')}</label>
              <input
                type="email"
                value={admin.email}
                onChange={(e) => updateAdmin('email', e.target.value)}
                placeholder="admin@example.com"
                className="w-full h-9 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 mt-3">
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-foreground">{tr('Mot de passe *')}</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={admin.password}
                    onChange={(e) => updateAdmin('password', e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-9 px-3 pe-9 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-xs font-medium text-foreground">{tr('Confirmer le mot de passe *')}</label>
                <input
                  type="password"
                  value={admin.confirmPassword}
                  onChange={(e) => updateAdmin('confirmPassword', e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-9 px-3 rounded-lg bg-background border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                />
              </div>
            </div>

            {admin.password && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-2">
                {[
                  { key: 'length', label: tr('6+ caractères') },
                  { key: 'uppercase', label: tr('Majuscule') },
                  { key: 'lowercase', label: tr('Minuscule') },
                  { key: 'number', label: tr('Chiffre') },
                  { key: 'special', label: tr('Spécial') },
                ].map(({ key, label }) => {
                  const passed = passwordChecks?.checks?.[key] || passwordChecks?.[key];
                  return (
                    <div key={key} className="flex items-center gap-1 text-[10px]">
                      <div className={`w-1 h-1 rounded-full ${passed ? 'bg-success' : 'bg-muted-foreground/30'}`} />
                      <span className={passed ? 'text-success' : 'text-muted-foreground'}>{label}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {admin.confirmPassword && admin.password !== admin.confirmPassword && (
              <p className="text-[11px] text-destructive mt-2">{tr('Les mots de passe ne correspondent pas')}</p>
            )}
          </div>

          {error && (
            <div className="mt-3 flex items-start gap-2 text-sm text-destructive bg-destructive/5 p-3 rounded-xl">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !canSubmit()}
            className="w-full mt-3 h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-40 shadow-lg shadow-primary/20"
          >
            {loading ? (
              <div className="animate-spin rounded-full h-5 w-5 border-2 border-primary-foreground border-t-transparent" />
            ) : (
              <>
                <CheckCircle size={18} />
                {tr('Créer et démarrer')}
              </>
            )}
          </button>
        </form>

        <button
          type="button"
          disabled={loading}
          onClick={chooseBackup}
          className="w-full mt-3 h-11 rounded-xl border bg-card text-foreground font-medium text-sm flex items-center justify-center gap-2 hover:bg-muted transition-all disabled:opacity-40"
        >
          <RotateCcw size={16} />{' '}{tr('J\'ai déjà une sauvegarde')}
        </button>
        <RestoreDialog found={found} empty onClose={() => setFound(null)} />

        <p className="text-center text-[11px] text-muted-foreground mt-3">
          {tr('Configuration sécurisée — vos données restent locales')}
        </p>
      </div>
    </div>
  );
}
