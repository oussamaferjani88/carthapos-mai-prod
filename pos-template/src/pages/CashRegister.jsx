import { useState, useEffect } from 'react';
import { PageHeader, PageTabs } from '../components/PageKit';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { POSConfiguration } from '../lib/POSConfiguration';
import { useAppConfig } from '../hooks/useAppConfig';
import { usePermissions } from '../contexts/PermissionsContext';
import { SALE_REFUNDED, openRefund } from '../lib/refund';
import { getCurrencySymbol } from '../utils/currency';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../components/ui/dialog';
import {
  DollarSign, Clock, Play, Square, History, Receipt, Download,
  AlertCircle, CheckCircle, XCircle, FileText, TrendingUp, TrendingDown,
  CreditCard, Smartphone, Coins, Printer, Truck, Undo2
} from 'lucide-react';
import { figures, getLocale, tr } from '@/lib/i18n';
import { trSaved } from '@/lib/savedText';

export default function CashRegister() {
  const { config: electronConfig } = useAppConfig();
  const getConfig = () => {
    if (electronConfig?.theme) return POSConfiguration.createConfig(electronConfig.theme);
    return POSConfiguration.createConfig({});
  };
  const config = getConfig();

  const { canUpdate: canRefund } = usePermissions('sales');
  const [activeShift, setActiveShift] = useState(null);
  const [loading, setLoading] = useState(true);
  const [shifts, setShifts] = useState([]);
  const [activeTab, setActiveTab] = useState('current');
  const [openFloat, setOpenFloat] = useState('100');
  const [openDialog, setOpenDialog] = useState(false);
  const [closeDialog, setCloseDialog] = useState(false);
  const [shiftDetail, setShiftDetail] = useState(null);
  const [detailDialog, setDetailDialog] = useState(false);

  const denominations = [200, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.20, 0.10, 0.05, 0.02, 0.01];
  const [counts, setCounts] = useState({});
  const [closeNote, setCloseNote] = useState('');

  useEffect(() => { loadActiveShift(); loadShiftHistory(); }, []);
  useEffect(() => {
    window.addEventListener(SALE_REFUNDED, loadActiveShift);
    return () => window.removeEventListener(SALE_REFUNDED, loadActiveShift);
  }, []);

  const loadActiveShift = async () => {
    try {
      if (window.electronAPI?.getActiveShift) {
        const shift = await window.electronAPI.getActiveShift();
        setActiveShift(shift);
      }
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const loadShiftHistory = async () => {
    try {
      if (window.electronAPI?.getShiftHistory) {
        const data = await window.electronAPI.getShiftHistory({});
        setShifts(data);
      } else {
        setShifts([]);
      }
    } catch (e) { console.error(e); }
  };

  const handleOpenShift = async () => {
    try {
      const user = JSON.parse(localStorage.getItem('pos_user') || '{}');
      await window.electronAPI.openShift({
        user_id: user.id || 1,
        user_name: user.full_name || user.username || tr('Utilisateur'),
        opening_float: parseFloat(openFloat) || 0
      });
      setOpenDialog(false);
      loadActiveShift();
    } catch (e) { console.error(e); alert(tr('Erreur lors de l\'ouverture de la caisse')); }
  };

  const handleCloseShift = async () => {
    if (!activeShift) return;
    let actualTotal = 0;
    const denomCounts = {};
    denominations.forEach(d => {
      const c = parseInt(counts[d] || 0);
      if (c > 0) { actualTotal += d * c; denomCounts[d] = c; }
    });

    const cashSales = activeShift.cash_sales || 0;
    const expectedTotal = (activeShift.opening_float || 0) + cashSales - (activeShift.paid_out || 0);
    try {
      await window.electronAPI.closeShift({
        shift_id: activeShift.id,
        closing_expected: expectedTotal,
        closing_actual: actualTotal,
        cash_sales: cashSales,
        card_sales: activeShift.card_sales || 0,
        other_sales: 0,
        note: closeNote,
        denominations: denomCounts
      });
      setCloseDialog(false);
      setActiveShift(null);
      setCounts({});
      setCloseNote('');
      loadShiftHistory();
    } catch (e) { console.error(e); alert(tr('Erreur lors de la fermeture')); }
  };

  const openShiftDetail = async (shift) => {
    try {
      if (window.electronAPI?.getShiftDetail) {
        const detail = await window.electronAPI.getShiftDetail(shift.id);
        setShiftDetail(detail);
        setDetailDialog(true);
      }
    } catch (e) { console.error(e); }
  };

  const formatDate = (d) => d ? new Date(d + 'Z').toLocaleString(getLocale()) : '-';
  const formatCurrency = (v) => figures(`${(parseFloat(v) || 0).toFixed(2)} ${getCurrencySymbol(config?.currency || 'TND')}`);

  const getDuration = (opened, closed) => {
    if (!opened) return '-';
    const start = new Date(opened + 'Z');
    const end = closed ? new Date(closed + 'Z') : new Date();
    const diff = Math.floor((end - start) / 60000);
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return `${h}h${m.toString().padStart(2, '0')}`;
  };

  // Another user's till is still open: this user must open their own to sell.
  const notMine = activeShift?.mine === false;

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  return (
    <div className="space-y-4">
      <PageHeader
        title={tr('Caisse')}
        subtitle={activeShift ? tr('Ouverte par {v} le {v2}', { v: activeShift.user_name || tr('Utilisateur'), v2: formatDate(activeShift.opened_at) }) : tr('Le fond de caisse et les journées passées')}
      >
        {activeShift && !notMine && canRefund && <Button className="h-11" variant="outline" onClick={() => openRefund()}><Undo2 className="me-2 h-4 w-4" />{' '}{tr('Retour client')}</Button>}
        {activeShift
          ? <Button className="h-11" variant={notMine ? 'outline' : 'destructive'} onClick={() => setCloseDialog(true)}><Square className="me-2 h-4 w-4" /> {notMine ? tr('Fermer la caisse de {v}', { v: activeShift.user_name || tr('Utilisateur') }) : tr('Fermer la caisse')}</Button>
          : null}
        {!activeShift || notMine
          ? <Button className="h-11" onClick={() => setOpenDialog(true)}><Play className="me-2 h-4 w-4" /> {notMine ? tr('Ouvrir ma caisse') : tr('Ouvrir la caisse')}</Button>
          : null}
      </PageHeader>

      <PageTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'current', label: tr('Aujourd\'hui'), icon: Clock },
          { id: 'history', label: tr('Historique'), icon: History },
        ]}
      />

      {activeTab === 'current' && notMine ? (
        <p className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-[15px]" data-testid="other-user-till">
          {tr('Cette caisse est celle de {v}. Pour encaisser, ouvrez la vôtre.', { v: activeShift.user_name || 'un autre utilisateur' })}
        </p>
      ) : null}

      {activeTab === 'current' ? (activeShift ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div data-pg="box" data-hero className="rounded-xl border bg-card p-6">
            <p className="flex items-center gap-2 text-sm font-medium text-success"><span className="h-2.5 w-2.5 rounded-full bg-success" />{' '}{tr('Caisse ouverte depuis {v}', { v: getDuration(activeShift.opened_at, null) })}</p>
            <p className="mt-5 text-sm text-muted-foreground">{tr('Dans le tiroir')}</p>
            <p className="text-4xl font-bold tabular-nums" data-testid="drawer-total">{formatCurrency((activeShift.opening_float || 0) + (activeShift.cash_sales || 0) - (activeShift.paid_out || 0))}</p>
            <dl className="mt-5 divide-y border-t text-[15px]">
              <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><Coins className="h-4 w-4" />{' '}{tr('Fond de caisse')}</dt><dd className="font-semibold tabular-nums">{formatCurrency(activeShift.opening_float || 0)}</dd></div>
              <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><DollarSign className="h-4 w-4" /> {activeShift.refund_count > 0 ? tr('Espèces, retours déduits') : tr('Ventes en espèces')}</dt><dd className="font-semibold tabular-nums">{figures(`${(activeShift.cash_sales || 0) < 0 ? '' : '+ '}${formatCurrency(activeShift.cash_sales || 0)}`)}</dd></div>
              {activeShift.paid_out > 0 ? <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><Truck className="h-4 w-4" />{' '}{tr('Payé aux fournisseurs')}</dt><dd className="font-semibold tabular-nums">{figures(`− ${formatCurrency(activeShift.paid_out)}`)}</dd></div> : null}
            </dl>
          </div>
          <div data-pg="box" className="rounded-xl border bg-card p-6">
            <p className="text-sm text-muted-foreground">{tr('Ventes depuis l\'ouverture{v}', { v: activeShift.refund_count > 0 ? tr(', retours déduits') : '' })}</p>
            <p className="text-4xl font-bold tabular-nums">{formatCurrency((activeShift.cash_sales || 0) + (activeShift.card_sales || 0) + (activeShift.other_sales || 0))}</p>
            <dl className="mt-5 divide-y border-t text-[15px]">
              {[[tr('Espèces'), activeShift.cash_sales], [tr('Carte'), activeShift.card_sales], [tr('Autres'), activeShift.other_sales]].map(([label, amount]) => {
                const total = (activeShift.cash_sales || 0) + (activeShift.card_sales || 0) + (activeShift.other_sales || 0);
                return (
                  <div key={label} className="py-3">
                    <div className="flex justify-between"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{formatCurrency(amount || 0)}</dd></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${total > 0 ? Math.min(100, Math.max(0, ((amount || 0) / total) * 100)) : 0}%` }} /></div>
                  </div>
                );
              })}
              {activeShift.refund_count > 0 && (
                <div className="flex justify-between py-3" data-testid="shift-refunds"><dt className="flex items-center gap-2 text-muted-foreground"><Undo2 className="h-4 w-4" />{' '}{tr('{refund_count} retour{v}', { refund_count: activeShift.refund_count, v: activeShift.refund_count > 1 ? 's' : '' })}</dt><dd className="font-semibold tabular-nums">{figures(`- ${formatCurrency(activeShift.refund_total)}`)}</dd></div>
              )}
            </dl>
          </div>
        </div>
      ) : (
        <div data-pg="box" className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-16 text-center">
          <AlertCircle className="h-9 w-9 text-muted-foreground" />
          <p className="text-lg font-semibold">{tr('La caisse est fermée')}</p>
          <p className="max-w-sm text-muted-foreground">{tr('Comptez l\'argent du tiroir, puis ouvrez la caisse pour commencer à vendre.')}</p>
        </div>
      )) : null}

      {activeTab === 'history' && (
        <div data-pg="list" className="overflow-hidden rounded-xl border bg-card">
            {shifts.length === 0 ? (
              <p className="text-muted-foreground text-center py-12">{tr('Aucune journée terminée pour le moment')}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tr('Date')}</TableHead>
                    <TableHead>{tr('Utilisateur')}</TableHead>
                    <TableHead>{tr('Durée')}</TableHead>
                    <TableHead>{tr('Fond')}</TableHead>
                    <TableHead>{tr('Attendu')}</TableHead>
                    <TableHead>{tr('Compté')}</TableHead>
                    <TableHead>{tr('Différence')}</TableHead>
                    <TableHead className="text-end">{tr('Actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shifts.map(s => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{formatDate(s.opened_at)}</TableCell>
                      <TableCell>{s.user_name || '-'}</TableCell>
                      <TableCell>{getDuration(s.opened_at, s.closed_at)}</TableCell>
                      <TableCell>{formatCurrency(s.opening_float)}</TableCell>
                      <TableCell>{formatCurrency(s.closing_expected)}</TableCell>
                      <TableCell>{formatCurrency(s.closing_actual)}</TableCell>
                      <TableCell>
                        <span className={`font-medium ${parseFloat(s.difference) > 0 ? 'text-success' : parseFloat(s.difference) < 0 ? 'text-destructive' : ''}`}>
                          {figures(`${parseFloat(s.difference) >= 0 ? '+' : ''}${formatCurrency(s.difference)}`)}
                        </span>
                      </TableCell>
                      <TableCell className="text-end">
                        <Button variant="outline" size="sm" onClick={() => openShiftDetail(s)}>
                          <FileText className="h-3 w-3 me-1" />{tr('Détail')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </div>
      )}
      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>{tr('Ouvrir la caisse')}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label>{tr('Fond de caisse initial')}</Label>
              <Input type="number" step="0.01" value={openFloat} onChange={e => setOpenFloat(e.target.value)} autoFocus inputMode="decimal" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenDialog(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleOpenShift}>{tr('Ouvrir')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closeDialog} onOpenChange={setCloseDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{tr('Fermeture de la caisse')}</DialogTitle></DialogHeader>
          <div className="space-y-4 max-h-96 overflow-y-auto">
            <div className="bg-muted p-3 rounded-lg text-sm space-y-1">
              <p className="flex justify-between"><span>{tr('Fond de caisse:')}</span><span className="font-medium">{formatCurrency(activeShift?.opening_float)}</span></p>
              <p className="flex justify-between"><span>{tr('Ventes espèces:')}</span><span className="font-medium">{formatCurrency(activeShift?.cash_sales)}</span></p>
              {activeShift?.paid_out > 0 ? <p className="flex justify-between"><span>{tr('Payé aux fournisseurs:')}</span><span className="font-medium">{figures(`− ${formatCurrency(activeShift.paid_out)}`)}</span></p> : null}
              <p className="flex justify-between font-bold border-t pt-1 mt-1"><span>{tr('Total attendu:')}</span><span>{formatCurrency((activeShift?.opening_float || 0) + (activeShift?.cash_sales || 0) - (activeShift?.paid_out || 0))}</span></p>
            </div>
            <Label className="text-base font-semibold">{tr('Comptage par dénomination')}</Label>
            <div className="grid grid-cols-2 gap-2">
              {denominations.map(d => (
                <div key={d} className="flex items-center gap-2">
                  <Label className="w-16 text-end text-sm">{d >= 1 ? `${d} ${getCurrencySymbol(config?.currency || 'TND')}` : `${(d * 100).toFixed(0)}c`}</Label>
                  <Input type="number" min="0" placeholder="0" value={counts[d] || ''} onChange={e => setCounts({...counts, [d]: e.target.value})} className="h-8" />
                </div>
              ))}
            </div>
            {Object.entries(counts).filter(([,v]) => parseInt(v) > 0).length > 0 && (
              <div className="bg-primary-soft p-3 rounded-lg text-sm">
                <p className="flex justify-between"><span>{tr('Total compté:')}</span>
                  <span className="font-bold">{formatCurrency(Object.entries(counts).reduce((s, [d, c]) => s + parseFloat(d) * (parseInt(c) || 0), 0))}</span>
                </p>
              </div>
            )}
            <div className="grid gap-2">
              <Label>{tr('Note (optionnelle)')}</Label>
              <Textarea value={closeNote} onChange={e => setCloseNote(e.target.value)} rows={2} placeholder={tr('Raison de la fermeture...')} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseDialog(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleCloseShift}>{tr('Fermer la caisse')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailDialog} onOpenChange={setDetailDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{tr('Détail de la journée')}</DialogTitle></DialogHeader>
          {shiftDetail && (
            <div className="space-y-4">
              <div className="border rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Utilisateur:')}</span><span className="font-medium">{shiftDetail.user_name || '-'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Ouverture:')}</span><span>{formatDate(shiftDetail.opened_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Fermeture:')}</span><span>{formatDate(shiftDetail.closed_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Durée:')}</span><span>{getDuration(shiftDetail.opened_at, shiftDetail.closed_at)}</span></div>
              </div>
              <div className="border rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Fond de caisse:')}</span><span>{formatCurrency(shiftDetail.opening_float)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Ventes espèces:')}</span><span>{formatCurrency(shiftDetail.cash_sales)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{tr('Ventes carte:')}</span><span>{formatCurrency(shiftDetail.card_sales)}</span></div>
                {shiftDetail.paid_out > 0 ? <div className="flex justify-between"><span className="text-muted-foreground">{tr('Payé aux fournisseurs:')}</span><span>{figures(`− ${formatCurrency(shiftDetail.paid_out)}`)}</span></div> : null}
                <div className="flex justify-between font-bold border-t pt-1"><span>{tr('Total attendu:')}</span><span>{formatCurrency(shiftDetail.closing_expected)}</span></div>
                <div className="flex justify-between"><span>{tr('Total compté:')}</span><span>{formatCurrency(shiftDetail.closing_actual)}</span></div>
                <div className={`flex justify-between font-bold ${parseFloat(shiftDetail.difference) >= 0 ? 'text-success' : 'text-destructive'}`}>
                  <span>{tr('Différence:')}</span><span>{figures(`${parseFloat(shiftDetail.difference) >= 0 ? '+' : ''}${formatCurrency(shiftDetail.difference)}`)}</span>
                </div>
              </div>
              {shiftDetail.denomination_breakdown && (
                <div className="border rounded-lg p-4 text-sm">
                  <p className="font-medium mb-2">{tr('Comptage détaillé')}</p>
                  {Object.entries(JSON.parse(shiftDetail.denomination_breakdown)).map(([d, c]) => (
                    <div key={d} className="flex justify-between text-xs">
                      <span>{parseFloat(d) >= 1 ? `${parseFloat(d)} ${getCurrencySymbol(config?.currency || 'TND')}` : `${(parseFloat(d) * 100).toFixed(0)}c`} × {c}</span>
                      <span>{formatCurrency(parseFloat(d) * parseInt(c))}</span>
                    </div>
                  ))}
                </div>
              )}
              {shiftDetail.note && (
                <div className="bg-muted p-3 rounded-lg text-sm">
                  <p className="text-muted-foreground">{tr('Note:')}</p>
                  <p>{trSaved(shiftDetail.note)}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailDialog(false)}>{tr('Fermer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
