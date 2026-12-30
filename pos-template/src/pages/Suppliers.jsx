import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MoreHorizontal, PackageCheck, Plus, Truck } from 'lucide-react';
import { toast } from 'sonner';

import { ListFrame, PageHeader, SearchField, StatStrip } from '../components/PageKit';
import PaySupplierDialog from '../components/PaySupplierDialog';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Textarea } from '../components/ui/textarea';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { dayLabel, fold, reasonOf } from '../lib/stockWork';
import { cn } from '../lib/utils';
import { tr } from '@/lib/i18n';

const EMPTY = { name: '', contact: '', phone: '', email: '', address: '', notes: '' };
const NO_ACCOUNT = { owedCents: 0, boughtCents: 0, deliveries: 0, lastDate: null };

/** The suppliers, what was bought from each and what is still owed. */
export default function Suppliers() {
  const { canCreate, canUpdate, canDelete } = usePermissions('suppliers');
  const { canRead: seesStock, canUpdate: canReceive } = usePermissions('inventory');
  const { moneyCents } = useMoney();
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState(null);
  const [accounts, setAccounts] = useState({});
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(null);
  const [debt, setDebt] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, owed] = await Promise.all([window.electronAPI.getSuppliers(), window.electronAPI.posSupplierAccounts()]);
      setSuppliers(list);
      setAccounts(owed);
    } catch (error) {
      setSuppliers((now) => now ?? []);
      toast.error(tr('Les fournisseurs ne se chargent pas'), { description: reasonOf(error) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  /** Runs a change, says what happened and reads the list again. */
  const change = async (work, done) => {
    try {
      const result = await work();
      if (result?.success === false) { toast.error(result.error); return; }
      toast.success(done);
      setForm(null);
      setDeleting(null);
      load();
    } catch (error) {
      toast.error(tr('Modification non enregistrée'), { description: reasonOf(error) });
    }
  };
  const save = (event) => {
    event.preventDefault();
    const { id, ...values } = form;
    if (!values.name.trim()) return;
    change(() => (id ? window.electronAPI.updateSupplier(id, values) : window.electronAPI.addSupplier(values)), id ? tr('Fournisseur modifié') : tr('Fournisseur ajouté'));
  };
  const edit = (supplier) => setForm({ id: supplier.id, ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, supplier[key] || ''])) });
  const receive = (supplierId) => navigate('/inventory', { state: { view: 'deliveries', startNew: true, supplierId } });

  const all = suppliers ?? [];
  const accountOf = (supplier) => accounts[supplier.id] ?? NO_ACCOUNT;
  const needle = fold(query);
  const shown = all.filter((supplier) => needle === '' || fold(`${supplier.name} ${supplier.contact} ${supplier.phone} ${supplier.email}`).includes(needle));
  const owed = all.reduce((sum, supplier) => sum + Math.max(0, accountOf(supplier).owedCents), 0);
  const field = (id, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`supplier-${id}`}>{label}</Label>
      <Input id={`supplier-${id}`} className="h-11" value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value })} {...props} />
    </div>
  );

  return (
    <div className="space-y-4" data-testid="suppliers">
      <PageHeader title={tr('Fournisseurs')} subtitle={tr('Ce que vous achetez et ce que vous devez')}>
        {seesStock ? <Button variant="outline" className="h-11" onClick={() => navigate('/inventory', { state: { view: 'deliveries' } })}><PackageCheck className="me-1.5 h-4 w-4" />{' '}{tr('Réceptions')}</Button> : null}
        {canCreate ? <Button className="h-11" onClick={() => setForm(EMPTY)}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Nouveau fournisseur')}</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Reste à payer'), value: moneyCents(owed) },
          { label: tr('À payer'), value: all.filter((supplier) => accountOf(supplier).owedCents > 0).length },
          { label: tr('Fournisseurs actifs'), value: all.filter((supplier) => supplier.is_active).length },
        ]}
      />

      {all.length > 0 ? <SearchField value={query} onChange={setQuery} placeholder={tr('Rechercher un fournisseur…')} /> : null}

      {suppliers && shown.length === 0 ? (
        <div data-pg="box" className="rounded-xl border bg-card px-6 py-14 text-center">
          <Truck className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-semibold">{all.length === 0 ? tr('Aucun fournisseur') : tr('Aucun fournisseur ne correspond')}</p>
          {all.length === 0 ? <p className="mt-1 text-muted-foreground">{tr('Ajoutez ceux qui vous livrent, puis enregistrez leurs réceptions.')}</p> : null}
        </div>
      ) : (
        <ListFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Fournisseur')}</TableHead>
                <TableHead>{tr('Contact')}</TableHead>
                <TableHead>{tr('Dernière réception')}</TableHead>
                <TableHead className="text-end">{tr('Acheté')}</TableHead>
                <TableHead className="text-end">{tr('Reste à payer')}</TableHead>
                <TableHead className="w-[190px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((supplier) => {
                const account = accountOf(supplier);
                return (
                  <TableRow key={supplier.id} className={cn('h-16', !supplier.is_active && 'opacity-60')} data-testid="supplier-row">
                    <TableCell>
                      <p className="font-semibold">{supplier.name}</p>
                      {supplier.is_active ? null : <p className="text-[13px] text-muted-foreground">{tr('Désactivé')}</p>}
                    </TableCell>
                    <TableCell>
                      <p>{supplier.phone || supplier.email || '—'}</p>
                      {supplier.contact ? <p className="text-[13px] text-muted-foreground">{supplier.contact}</p> : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{dayLabel(account.lastDate) || '—'}</TableCell>
                    <TableCell className="text-end tabular-nums">{moneyCents(account.boughtCents)}</TableCell>
                    <TableCell className={cn('text-end font-semibold tabular-nums', account.owedCents > 0 && 'text-warning')}>
                      {account.owedCents < 0 ? tr('Crédit {v}', { v: moneyCents(-account.owedCents) }) : moneyCents(account.owedCents)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {canUpdate && account.owedCents > 0 ? <Button variant="outline" className="h-10" onClick={() => setDebt({ supplierId: supplier.id, supplierName: supplier.name, dueCents: account.owedCents })}>{tr('Payer')}</Button> : null}
                        {canUpdate || canDelete || canReceive ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild><Button variant="ghost" className="h-10 w-10 p-0" aria-label={tr('Actions pour {name}', { name: supplier.name })}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canReceive && supplier.is_active ? <DropdownMenuItem className="h-10" onClick={() => receive(supplier.id)}>{tr('Nouvelle réception')}</DropdownMenuItem> : null}
                              {canUpdate ? <DropdownMenuItem className="h-10" onClick={() => edit(supplier)}>{tr('Modifier')}</DropdownMenuItem> : null}
                              {canUpdate ? (
                                <DropdownMenuItem className="h-10" onClick={() => change(() => window.electronAPI.updateSupplierStatus(supplier.id, !supplier.is_active), supplier.is_active ? tr('Fournisseur désactivé') : tr('Fournisseur réactivé'))}>
                                  {supplier.is_active ? tr('Désactiver') : tr('Réactiver')}
                                </DropdownMenuItem>
                              ) : null}
                              {canDelete && account.deliveries === 0 ? <DropdownMenuItem className="h-10 text-destructive" onClick={() => setDeleting(supplier)}>{tr('Supprimer')}</DropdownMenuItem> : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ListFrame>
      )}

      <Dialog open={form !== null} onOpenChange={(open) => { if (!open) setForm(null); }}>
        <DialogContent className="sm:max-w-md" data-testid="supplier-form">
          <DialogHeader>
            <DialogTitle>{form?.id ? tr('Modifier le fournisseur') : tr('Nouveau fournisseur')}</DialogTitle>
            <DialogDescription>{tr('Seul le nom est obligatoire.')}</DialogDescription>
          </DialogHeader>
          {form ? (
            <form className="space-y-4" onSubmit={save}>
              {field('name', tr('Nom'), { autoFocus: true, maxLength: 80, required: true })}
              <div className="grid grid-cols-2 gap-3">
                {field('phone', tr('Téléphone'), { inputMode: 'tel' })}
                {field('contact', tr('Personne à contacter'))}
              </div>
              {field('email', 'E-mail', { type: 'email' })}
              {field('address', tr('Adresse'))}
              <div className="space-y-1.5">
                <Label htmlFor="supplier-notes">{tr('Notes')}</Label>
                <Textarea id="supplier-notes" rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-12" onClick={() => setForm(null)}>{tr('Annuler')}</Button>
                <Button type="submit" className="h-12">{tr('Enregistrer')}</Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Supprimer {name} ?', { name: deleting?.name })}</DialogTitle>
            <DialogDescription>{tr('Ce fournisseur disparaît de la liste. Vos produits ne changent pas.')}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-12" onClick={() => setDeleting(null)}>{tr('Garder')}</Button>
            <Button variant="destructive" className="h-12" onClick={() => change(() => window.electronAPI.deleteSupplier(deleting.id), tr('Fournisseur supprimé'))}>{tr('Supprimer')}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <PaySupplierDialog debt={debt} onClose={() => setDebt(null)} onPaid={() => { setDebt(null); load(); }} />
    </div>
  );
}
