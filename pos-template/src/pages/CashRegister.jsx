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
        user_name: user.full_name || user.username || 'Utilisateur',
        opening_float: parseFloat(openFloat) || 0
      });
      setOpenDialog(false);
      loadActiveShift();
    } catch (e) { console.error(e); alert('Erreur lors de l\'ouverture de la caisse'); }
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
    } catch (e) { console.error(e); alert('Erreur lors de la fermeture'); }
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

  const formatDate = (d) => d ? new Date(d + 'Z').toLocaleString() : '-';
  const formatCurrency = (v) => `${(parseFloat(v) || 0).toFixed(2)} ${getCurrencySymbol(config?.currency || 'TND')}`;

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
        title="Caisse"
        subtitle={activeShift ? `Ouverte par ${activeShift.user_name || 'Utilisateur'} le ${formatDate(activeShift.opened_at)}` : 'Le fond de caisse et les journées passées'}
      >
        {activeShift && !notMine && canRefund && <Button className="h-11" variant="outline" onClick={() => openRefund()}><Undo2 className="mr-2 h-4 w-4" /> Retour client</Button>}
        {activeShift
          ? <Button className="h-11" variant={notMine ? 'outline' : 'destructive'} onClick={() => setCloseDialog(true)}><Square className="mr-2 h-4 w-4" /> {notMine ? `Fermer la caisse de ${activeShift.user_name || 'Utilisateur'}` : 'Fermer la caisse'}</Button>
          : null}
        {!activeShift || notMine
          ? <Button className="h-11" onClick={() => setOpenDialog(true)}><Play className="mr-2 h-4 w-4" /> {notMine ? 'Ouvrir ma caisse' : 'Ouvrir la caisse'}</Button>
          : null}
      </PageHeader>

      <PageTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'current', label: 'Aujourd\'hui', icon: Clock },
          { id: 'history', label: 'Historique', icon: History },
        ]}
      />

      {activeTab === 'current' && notMine ? (
        <p className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-[15px]" data-testid="other-user-till">
          Cette caisse est celle de {activeShift.user_name || 'un autre utilisateur'}. Pour encaisser, ouvrez la vôtre.
        </p>
      ) : null}

      {activeTab === 'current' ? (activeShift ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="rounded-xl border bg-card p-6">
            <p className="flex items-center gap-2 text-sm font-medium text-success"><span className="h-2.5 w-2.5 rounded-full bg-success" /> Caisse ouverte depuis {getDuration(activeShift.opened_at, null)}</p>
            <p className="mt-5 text-sm text-muted-foreground">Dans le tiroir</p>
            <p className="text-4xl font-bold tabular-nums" data-testid="drawer-total">{formatCurrency((activeShift.opening_float || 0) + (activeShift.cash_sales || 0) - (activeShift.paid_out || 0))}</p>
            <dl className="mt-5 divide-y border-t text-[15px]">
              <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><Coins className="h-4 w-4" /> Fond de caisse</dt><dd className="font-semibold tabular-nums">{formatCurrency(activeShift.opening_float || 0)}</dd></div>
              <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><DollarSign className="h-4 w-4" /> {activeShift.refund_count > 0 ? 'Espèces, retours déduits' : 'Ventes en espèces'}</dt><dd className="font-semibold tabular-nums">{(activeShift.cash_sales || 0) < 0 ? '' : '+ '}{formatCurrency(activeShift.cash_sales || 0)}</dd></div>
              {activeShift.paid_out > 0 ? <div className="flex justify-between py-3"><dt className="flex items-center gap-2 text-muted-foreground"><Truck className="h-4 w-4" /> Payé aux fournisseurs</dt><dd className="font-semibold tabular-nums">− {formatCurrency(activeShift.paid_out)}</dd></div> : null}
            </dl>
          </div>
          <div className="rounded-xl border bg-card p-6">
            <p className="text-sm text-muted-foreground">Ventes depuis l'ouverture{activeShift.refund_count > 0 ? ', retours déduits' : ''}</p>
            <p className="text-4xl font-bold tabular-nums">{formatCurrency((activeShift.cash_sales || 0) + (activeShift.card_sales || 0) + (activeShift.other_sales || 0))}</p>
            <dl className="mt-5 divide-y border-t text-[15px]">
              {[['Espèces', activeShift.cash_sales], ['Carte', activeShift.card_sales], ['Autres', activeShift.other_sales]].map(([label, amount]) => {
                const total = (activeShift.cash_sales || 0) + (activeShift.card_sales || 0) + (activeShift.other_sales || 0);
                return (
                  <div key={label} className="py-3">
                    <div className="flex justify-between"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{formatCurrency(amount || 0)}</dd></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${total > 0 ? Math.min(100, Math.max(0, ((amount || 0) / total) * 100)) : 0}%` }} /></div>
                  </div>
                );
              })}
              {activeShift.refund_count > 0 && (
                <div className="flex justify-between py-3" data-testid="shift-refunds"><dt className="flex items-center gap-2 text-muted-foreground"><Undo2 className="h-4 w-4" /> {activeShift.refund_count} retour{activeShift.refund_count > 1 ? 's' : ''}</dt><dd className="font-semibold tabular-nums">- {formatCurrency(activeShift.refund_total)}</dd></div>
              )}
            </dl>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-16 text-center">
          <AlertCircle className="h-9 w-9 text-muted-foreground" />
          <p className="text-lg font-semibold">La caisse est fermée</p>
          <p className="max-w-sm text-muted-foreground">Comptez l'argent du tiroir, puis ouvrez la caisse pour commencer à vendre.</p>
        </div>
      )) : null}

      {activeTab === 'history' && (
        <div className="overflow-hidden rounded-xl border bg-card">
            {shifts.length === 0 ? (
              <p className="text-muted-foreground text-center py-12">Aucune journée terminée pour le moment</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Utilisateur</TableHead>
                    <TableHead>Durée</TableHead>
                    <TableHead>Fond</TableHead>
                    <TableHead>Attendu</TableHead>
                    <TableHead>Compté</TableHead>
                    <TableHead>Différence</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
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
                          {parseFloat(s.difference) >= 0 ? '+' : ''}{formatCurrency(s.difference)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => openShiftDetail(s)}>
                          <FileText className="h-3 w-3 mr-1" />Détail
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
          <DialogHeader><DialogTitle>Ouvrir la caisse</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label>Fond de caisse initial</Label>
              <Input type="number" step="0.01" value={openFloat} onChange={e => setOpenFloat(e.target.value)} autoFocus inputMode="decimal" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenDialog(false)}>Annuler</Button>
            <Button onClick={handleOpenShift}>Ouvrir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closeDialog} onOpenChange={setCloseDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Fermeture de la caisse</DialogTitle></DialogHeader>
          <div className="space-y-4 max-h-96 overflow-y-auto">
            <div className="bg-muted p-3 rounded-lg text-sm space-y-1">
              <p className="flex justify-between"><span>Fond de caisse:</span><span className="font-medium">{formatCurrency(activeShift?.opening_float)}</span></p>
              <p className="flex justify-between"><span>Ventes espèces:</span><span className="font-medium">{formatCurrency(activeShift?.cash_sales)}</span></p>
              {activeShift?.paid_out > 0 ? <p className="flex justify-between"><span>Payé aux fournisseurs:</span><span className="font-medium">− {formatCurrency(activeShift.paid_out)}</span></p> : null}
              <p className="flex justify-between font-bold border-t pt-1 mt-1"><span>Total attendu:</span><span>{formatCurrency((activeShift?.opening_float || 0) + (activeShift?.cash_sales || 0) - (activeShift?.paid_out || 0))}</span></p>
            </div>
            <Label className="text-base font-semibold">Comptage par dénomination</Label>
            <div className="grid grid-cols-2 gap-2">
              {denominations.map(d => (
                <div key={d} className="flex items-center gap-2">
                  <Label className="w-16 text-right text-sm">{d >= 1 ? `${d} ${getCurrencySymbol(config?.currency || 'TND')}` : `${(d * 100).toFixed(0)}c`}</Label>
                  <Input type="number" min="0" placeholder="0" value={counts[d] || ''} onChange={e => setCounts({...counts, [d]: e.target.value})} className="h-8" />
                </div>
              ))}
            </div>
            {Object.entries(counts).filter(([,v]) => parseInt(v) > 0).length > 0 && (
              <div className="bg-primary-soft p-3 rounded-lg text-sm">
                <p className="flex justify-between"><span>Total compté:</span>
                  <span className="font-bold">{formatCurrency(Object.entries(counts).reduce((s, [d, c]) => s + parseFloat(d) * (parseInt(c) || 0), 0))}</span>
                </p>
              </div>
            )}
            <div className="grid gap-2">
              <Label>Note (optionnelle)</Label>
              <Textarea value={closeNote} onChange={e => setCloseNote(e.target.value)} rows={2} placeholder="Raison de la fermeture..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseDialog(false)}>Annuler</Button>
            <Button onClick={handleCloseShift}>Fermer la caisse</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailDialog} onOpenChange={setDetailDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Détail de la journée</DialogTitle></DialogHeader>
          {shiftDetail && (
            <div className="space-y-4">
              <div className="border rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Utilisateur:</span><span className="font-medium">{shiftDetail.user_name || '-'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Ouverture:</span><span>{formatDate(shiftDetail.opened_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Fermeture:</span><span>{formatDate(shiftDetail.closed_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Durée:</span><span>{getDuration(shiftDetail.opened_at, shiftDetail.closed_at)}</span></div>
              </div>
              <div className="border rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Fond de caisse:</span><span>{formatCurrency(shiftDetail.opening_float)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Ventes espèces:</span><span>{formatCurrency(shiftDetail.cash_sales)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Ventes carte:</span><span>{formatCurrency(shiftDetail.card_sales)}</span></div>
                {shiftDetail.paid_out > 0 ? <div className="flex justify-between"><span className="text-muted-foreground">Payé aux fournisseurs:</span><span>− {formatCurrency(shiftDetail.paid_out)}</span></div> : null}
                <div className="flex justify-between font-bold border-t pt-1"><span>Total attendu:</span><span>{formatCurrency(shiftDetail.closing_expected)}</span></div>
                <div className="flex justify-between"><span>Total compté:</span><span>{formatCurrency(shiftDetail.closing_actual)}</span></div>
                <div className={`flex justify-between font-bold ${parseFloat(shiftDetail.difference) >= 0 ? 'text-success' : 'text-destructive'}`}>
                  <span>Différence:</span><span>{parseFloat(shiftDetail.difference) >= 0 ? '+' : ''}{formatCurrency(shiftDetail.difference)}</span>
                </div>
              </div>
              {shiftDetail.denomination_breakdown && (
                <div className="border rounded-lg p-4 text-sm">
                  <p className="font-medium mb-2">Comptage détaillé</p>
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
                  <p className="text-muted-foreground">Note:</p>
                  <p>{shiftDetail.note}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailDialog(false)}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
