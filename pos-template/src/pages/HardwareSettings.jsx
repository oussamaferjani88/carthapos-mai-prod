import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Label } from '../components/ui/label';
import { Switch } from '../components/ui/switch';
import { Separator } from '../components/ui/separator';
import { useAppConfig } from '../hooks/useAppConfig';
import { useToast } from '../hooks/use-toast';
import { useAuth } from '../contexts/AuthContext';
import { fromDb } from '../lib/dbTime';
import { settingOn } from '../lib/receiptPrint';
import PrinterSettings from '../components/PrinterSettings';
import ScaleSettings from '../components/ScaleSettings';
import { Printer, Wallet, Keyboard, Bell, Monitor, Shield, TestTube, CheckCircle, XCircle, AlertTriangle, Info, RefreshCw, Scale, Zap } from 'lucide-react';
import { tr, getLocale } from '@/lib/i18n';

function SkeletonBlock({ className = '' }) {
  return <div className={`animate-pulse rounded-md bg-muted ${className}`} />;
}

function SkeletonHardware() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-8 w-48" />
      <SkeletonBlock className="h-4 w-64" />
      <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
        {[1,2,3,4,5,6].map(i => (
          <div data-pg="box" key={i} className="p-4 rounded-xl border space-y-3">
            <SkeletonBlock className="h-10 w-10 rounded-lg" />
            <SkeletonBlock className="h-4 w-20" />
            <SkeletonBlock className="h-5 w-16" />
          </div>
        ))}
      </div>
      {[1,2].map(i => (
        <Card key={i}><CardContent className="p-6 space-y-4">
          <SkeletonBlock className="h-5 w-32" />
          <SkeletonBlock className="h-4 w-48" />
          <SkeletonBlock className="h-10 w-full" />
          <SkeletonBlock className="h-10 w-full" />
        </CardContent></Card>
      ))}
    </div>
  );
}

const StatusIcon = ({ status }) => {
  switch (status) {
    case 'connected': case 'ready': return <CheckCircle className="w-4 h-4 text-success" />;
    case 'error': case 'disconnected': return <XCircle className="w-4 h-4 text-destructive" />;
    case 'warning': case 'testing': return <AlertTriangle className="w-4 h-4 text-warning" />;
    default: return <Info className="w-4 h-4 text-muted-foreground" />;
  }
};

const StatusBadge = ({ status, children }) => {
  const variants = { connected: 'default', ready: 'default', error: 'destructive', disconnected: 'destructive', warning: 'outline', testing: 'secondary', unknown: 'secondary' };
  const labels = { connected: tr('Connecté'), ready: tr('Prêt'), error: tr('Erreur'), disconnected: tr('Déconnecté'), warning: tr('Attention'), testing: tr('Test...'), unknown: tr('Inconnu') };
  return <Badge variant={variants[status] || 'secondary'} className="gap-1"><StatusIcon status={status} /><span className="ms-1">{children || labels[status] || status}</span></Badge>;
};

function SectionHeader({ icon: Icon, title, description }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0"><Icon className="h-4 w-4 text-primary" /></div>
      <div><h2 className="text-lg font-semibold">{title}</h2><p className="text-sm text-muted-foreground">{description}</p></div>
    </div>
  );
}

export default function HardwareSettings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { config } = useAppConfig();
  const hasKitchen = Boolean(config?.modules?.some((module) => (module.name || module) === 'kitchen' && module.isEnabled !== false));
  const hasScale = Boolean(config?.modules?.some((module) => (module.name || module) === 'weight-scale' && module.isEnabled !== false));
  const isAdminOrManager = user?.role === 'admin' || user?.role === 'superadmin' || user?.role === 'manager';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [drawerOnSale, setDrawerOnSale] = useState(false);
  const [cashDrawerStatus, setCashDrawerStatus] = useState({ status: 'unknown', lastOpened: null, openCount: 0 });
  const [notifSettings, setNotifSettings] = useState({ notificationEnabled: true, notificationSoundEnabled: true, notificationPersistentAlerts: true, notificationLowStockAlerts: true });
  const [kioskSettings, setKioskSettings] = useState({ kioskEnabled: false, kioskFullscreen: false, kioskEmergencyExit: true, kioskHideCursor: true });
  const [kbSettings, setKbSettings] = useState({ keyboardEnabled: true, keyboardSoundEnabled: true });

  /** The tiles and the drawer, after a printer changed; the page stays as it is. */
  const refreshStatus = useCallback(async () => {
    const [dash, drawer] = await Promise.all([window.electronAPI.getHardwareDashboard(), window.electronAPI.getCashDrawerStatusHw()]).catch(() => []);
    if (dash) setDashboard(dash);
    if (drawer) setCashDrawerStatus(drawer);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, all, cd, ns, ks, kb] = await Promise.all([
        window.electronAPI.getHardwareDashboard().catch(() => null),
        window.electronAPI.getAllSettings().catch(() => ({})),
        window.electronAPI.getCashDrawerStatusHw().catch(() => ({ status: 'unknown' })),
        window.electronAPI.getNotificationSettingsHw().catch(() => ({})),
        window.electronAPI.getKioskSettingsHw().catch(() => ({})),
        window.electronAPI.getKeyboardSettingsHw().catch(() => ({}))
      ]);
      if (dash) setDashboard(dash);
      setDrawerOnSale(settingOn(all?.cashDrawerEnabled, false) && settingOn(all?.cashDrawerAutoOpen, true));
      setCashDrawerStatus(cd || { status: 'unknown' });
      setNotifSettings(ns || {});
      setKioskSettings(ks || {});
      setKbSettings(kb || {});
    } catch (e) {
      toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' });
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const saveSetting = async (key, value) => {
    setSaving(true);
    try {
      await window.electronAPI.setSetting(key, value);
      window.dispatchEvent(new Event('pos:settings-changed'));
    }
    catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const testCash = async () => {
    try { const r = await window.electronAPI.testCashDrawer(); toast({ title: r.success ? tr('Test réussi') : tr('Erreur'), description: r.message, variant: r.success ? 'default' : 'destructive' }); }
    catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
  };
  const openCash = async () => {
    try { const r = await window.electronAPI.openCashDrawer(); toast({ title: r.success ? tr('Tiroir ouvert') : tr('Erreur'), description: r.message, variant: r.success ? 'default' : 'destructive' }); await loadAll(); }
    catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
  };

  /** One switch for the till's two drawer settings. */
  const toggleDrawer = async (on) => { setDrawerOnSale(on); await saveSetting('cashDrawerEnabled', on); await saveSetting('cashDrawerAutoOpen', true); };
  const toggleNotif = async (key, val) => { const s = { ...notifSettings, [key]: val }; setNotifSettings(s); await saveSetting(key, val); };
  const toggleKiosk = async (key, val) => { const s = { ...kioskSettings, [key]: val }; setKioskSettings(s); await saveSetting(key, val); };
  const toggleKb = async (key, val) => { const s = { ...kbSettings, [key]: val }; setKbSettings(s); await saveSetting(key, val); };
  const toggleKioskMode = async () => {
    try { const r = await window.electronAPI.toggleKioskModeHw(); setKioskSettings(p => ({ ...p, kioskEnabled: r.enabled })); toast({ title: r.enabled ? tr('Mode kiosque activé') : tr('Mode kiosque désactivé') }); }
    catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
  };

  if (loading) return <SkeletonHardware />;

  const dashItems = [
    { icon: Printer, label: tr('Imprimantes'), sub: tr('{v}/{v2} connectées', { v: dashboard?.printers?.connected || 0, v2: dashboard?.printers?.enabled || 0 }), color: (dashboard?.printers?.connected || 0) > 0 ? 'bg-gradient-to-br from-success-soft to-success-soft border-success/30 text-success' : 'bg-gradient-to-br from-destructive-soft to-destructive-soft border-destructive/30 text-destructive', iconBg: (dashboard?.printers?.connected || 0) > 0 ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive', ring: (dashboard?.printers?.connected || 0) > 0 ? 'ring-success/20' : 'ring-destructive/20' },
    hasKitchen && { icon: Printer, label: tr('Cuisine'), sub: tr('{v} active(s)', { v: dashboard?.printers?.kitchen || 0 }), color: (dashboard?.printers?.kitchen || 0) > 0 ? 'bg-gradient-to-br from-success-soft to-success-soft border-success/30 text-success' : 'bg-gradient-to-br from-warning-soft to-warning-soft border-warning/30 text-warning', iconBg: (dashboard?.printers?.kitchen || 0) > 0 ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning', ring: (dashboard?.printers?.kitchen || 0) > 0 ? 'ring-success/20' : 'ring-warning/20' },
    { icon: Wallet, label: tr('Tiroir-Caisse'), sub: cashDrawerStatus.isConnected ? tr('Connecté') : tr('Déconnecté'), color: cashDrawerStatus.isConnected ? 'bg-gradient-to-br from-success-soft to-success-soft border-success/30 text-success' : 'bg-gradient-to-br from-destructive-soft to-destructive-soft border-destructive/30 text-destructive', iconBg: cashDrawerStatus.isConnected ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive', ring: cashDrawerStatus.isConnected ? 'ring-success/20' : 'ring-destructive/20' },
    { icon: Shield, label: tr('Kiosque'), sub: dashboard?.kiosk?.enabled ? tr('Actif') : tr('Inactif'), color: dashboard?.kiosk?.enabled ? 'bg-gradient-to-br from-success-soft to-success-soft border-success/30 text-success' : 'bg-gradient-to-br from-muted to-muted border-border text-muted-foreground', iconBg: dashboard?.kiosk?.enabled ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground', ring: dashboard?.kiosk?.enabled ? 'ring-success/20' : 'ring-border' },
    { icon: Bell, label: tr('Notifications'), sub: dashboard?.notifications?.enabled ? tr('Actives') : tr('Inactives'), color: dashboard?.notifications?.enabled ? 'bg-gradient-to-br from-success-soft to-success-soft border-success/30 text-success' : 'bg-gradient-to-br from-warning-soft to-warning-soft border-warning/30 text-warning', iconBg: dashboard?.notifications?.enabled ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning', ring: dashboard?.notifications?.enabled ? 'ring-success/20' : 'ring-warning/20' },
  ].filter(Boolean);

  return (
    <div className="space-y-10">
      {/* ═══════════════ DASHBOARD ═══════════════ */}
      {dashboard && (
        <section>
          <SectionHeader icon={Monitor} title={tr('Tableau de bord')} description={tr('État global du matériel')} />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mt-4">
            {dashItems.map(item => (
              <div
                key={item.label}
                className={`relative overflow-hidden flex flex-col items-center gap-3 p-5 rounded-xl border transition-all duration-200 hover:shadow-md hover:scale-[1.02] ring-1 ${item.ring} ${item.color}`}
              >
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${item.iconBg}`}>
                  <item.icon className="h-6 w-6" />
                </div>
                <div className="text-center">
                  <div className="text-sm font-semibold">{item.label}</div>
                  <span className="text-xs opacity-80 mt-0.5 block">{item.sub}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end mt-3">
            <Button variant="outline" size="sm" onClick={loadAll} disabled={loading} className="gap-2 transition-colors">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{' '}{tr('Actualiser')}
            </Button>
          </div>
        </section>
      )}

      <PrinterSettings onChange={refreshStatus} />

      {hasScale ? (
        <section className="space-y-4">
          <SectionHeader icon={Scale} title={tr('Balance')} description={tr('Peser à la caisse, scanner les étiquettes du rayon')} />
          <ScaleSettings />
        </section>
      ) : null}

      {/* ═══════════════ CASH DRAWER ═══════════════ */}
      <section>
        <SectionHeader icon={Wallet} title={tr('Tiroir-Caisse')} description={tr('Il se branche sur l\'imprimante de reçus, qui l\'ouvre')} />
        <Card className="transition-all duration-200 hover:shadow-md">
          <CardContent className="p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {/* Status visual */}
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                cashDrawerStatus.isConnected
                  ? 'bg-gradient-to-br from-success-soft to-success-soft text-success'
                  : 'bg-gradient-to-br from-destructive-soft to-destructive-soft text-destructive'
              }`}>
                <Wallet className="h-8 w-8" />
              </div>

              {/* Info */}
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-3">
                  <StatusBadge status={cashDrawerStatus.isConnected ? 'connected' : 'disconnected'} />
                  {cashDrawerStatus.isConnected && (
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success/70 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-success" />
                    </span>
                  )}
                </div>
                {cashDrawerStatus.lastOpened && (
                  <p className="text-xs text-muted-foreground">
                    {tr('Dernière ouverture : {v}', { v: fromDb(cashDrawerStatus.lastOpened).toLocaleString(getLocale()) })}
                  </p>
                )}
                <div className="flex items-center gap-4">
                  <Badge variant="secondary" className="font-mono text-xs">
                    {tr('{v} ouverture(s)', { v: cashDrawerStatus.openCount || 0 })}
                  </Badge>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 shrink-0 w-full sm:w-auto">
                <Button variant="outline" onClick={testCash} className="gap-2 transition-colors flex-1 sm:flex-none">
                  <TestTube className="h-4 w-4" />{' '}{tr('Tester')}
                </Button>
                <Button onClick={openCash} disabled={!cashDrawerStatus.isConnected} className="gap-2 transition-colors flex-1 sm:flex-none">
                  <Wallet className="h-4 w-4" />{' '}{tr('Ouvrir')}
                </Button>
              </div>
            </div>
            <div data-pg="box" className="mt-5 flex items-center justify-between gap-4 rounded-xl border p-3">
              <div>
                <Label className="text-sm font-medium">{tr('Ouvrir à chaque vente en espèces')}</Label>
                <p className="text-xs text-muted-foreground">{tr('Imprimante USB : cochez aussi l\'ouverture du tiroir dans son pilote Windows.')}</p>
              </div>
              <Switch aria-label={tr('Ouvrir à chaque vente en espèces')} checked={drawerOnSale} onCheckedChange={toggleDrawer} />
            </div>
          </CardContent>
        </Card>
      </section>

      {/* ═══════════════ NOTIFICATIONS ═══════════════ */}
      <section>
        <SectionHeader icon={Bell} title={tr('Notifications')} description={tr('Paramètres de notification système')} />
        <Card className="transition-all duration-200 hover:shadow-md">
          <CardContent className="p-6 space-y-3">
            {[
              { key: 'notificationEnabled', label: tr('Notifications activées'), helper: tr('Activer les notifications du système'), icon: Bell },
              { key: 'notificationSoundEnabled', label: tr('Sons des notifications'), helper: tr('Jouer un son lors des alertes'), icon: Zap },
              { key: 'notificationPersistentAlerts', label: tr('Alertes persistantes'), helper: tr('Les alertes restent visibles jusqu\'à confirmation'), icon: AlertTriangle },
              { key: 'notificationLowStockAlerts', label: tr('Alertes stock faible'), helper: tr('Notification quand le stock est bas'), icon: Info },
            ].map(item => (
              <div key={item.key} className="flex items-center justify-between p-4 border rounded-xl hover:bg-muted/30 transition-colors group">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-muted/60 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                    <item.icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">{item.label}</Label>
                    <p className="text-xs text-muted-foreground">{item.helper}</p>
                  </div>
                </div>
                <Switch checked={notifSettings[item.key] || false} onCheckedChange={(v) => toggleNotif(item.key, v)} />
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* ═══════════════ KIOSK ═══════════════ */}
      <section>
        <SectionHeader icon={Shield} title={tr('Mode Kiosque')} description={tr('Mode sécurisé pour utilisation publique')} />
        <Card className="transition-all duration-200 hover:shadow-md">
          <CardContent className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'kioskFullscreen', label: tr('Plein écran'), helper: tr('Afficher en plein écran sans barre de titre'), icon: Monitor },
                { key: 'kioskEmergencyExit', label: tr('Sortie d\'urgence (Ctrl+Q)'), helper: tr('Permettre la fermeture via Ctrl+Q'), icon: Zap },
                { key: 'kioskHideCursor', label: tr('Masquer le curseur'), helper: tr('Masquer le curseur de la souris'), icon: Info },
              ].map(item => (
                <div key={item.key} className="flex items-center justify-between p-4 border rounded-xl hover:bg-muted/30 transition-colors group">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-muted/60 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                      <item.icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>
                    <div>
                      <Label className="text-sm font-medium">{item.label}</Label>
                      <p className="text-xs text-muted-foreground">{item.helper}</p>
                    </div>
                  </div>
                  <Switch checked={kioskSettings[item.key] || false} onCheckedChange={(v) => toggleKiosk(item.key, v)} />
                </div>
              ))}
            </div>

            <Separator />

            {isAdminOrManager ? (
              <Button
                onClick={toggleKioskMode}
                variant={kioskSettings.kioskEnabled ? 'destructive' : 'default'}
                className="w-full sm:w-auto gap-2 transition-colors"
              >
                <Shield className="h-4 w-4" />
                {kioskSettings.kioskEnabled ? tr('Désactiver le mode kiosque') : tr('Activer le mode kiosque')}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">{tr('Le mode kiosque nécessite un compte admin ou manager.')}</p>
            )}
          </CardContent>
        </Card>
      </section>

      {/* ═══════════════ KEYBOARD ═══════════════ */}
      <section>
        <SectionHeader icon={Keyboard} title={tr('Raccourcis Clavier')} description={tr('Configuration des raccourcis clavier globaux')} />
        <Card className="transition-all duration-200 hover:shadow-md">
          <CardContent className="p-6 space-y-3">
            {[
              { key: 'keyboardEnabled', label: tr('Raccourcis activés'), helper: tr('Activer les raccourcis clavier globaux'), icon: Keyboard },
              { key: 'keyboardSoundEnabled', label: tr('Son des raccourcis'), helper: tr('Jouer un son lors de l\'utilisation des raccourcis'), icon: Zap },
            ].map(item => (
              <div key={item.key} className="flex items-center justify-between p-4 border rounded-xl hover:bg-muted/30 transition-colors group">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-muted/60 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                    <item.icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">{item.label}</Label>
                    <p className="text-xs text-muted-foreground">{item.helper}</p>
                  </div>
                </div>
                <Switch checked={kbSettings[item.key] || false} onCheckedChange={(v) => toggleKb(item.key, v)} />
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

    </div>
  );
}
