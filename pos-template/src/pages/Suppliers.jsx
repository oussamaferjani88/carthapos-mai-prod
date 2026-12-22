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
      toast.error('Les fournisseurs ne se chargent pas', { description: reasonOf(error) });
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
      toast.error('Modification non enregistrée', { description: reasonOf(error) });
    }
  };
  const save = (event) => {
    event.preventDefault();
    const { id, ...values } = form;
    if (!values.name.trim()) return;
    change(() => (id ? window.electronAPI.updateSupplier(id, values) : window.electronAPI.addSupplier(values)), id ? 'Fournisseur modifié' : 'Fournisseur ajouté');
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
      <PageHeader title="Fournisseurs" subtitle="Ce que vous achetez et ce que vous devez">
        {seesStock ? <Button variant="outline" className="h-11" onClick={() => navigate('/inventory', { state: { view: 'deliveries' } })}><PackageCheck className="mr-1.5 h-4 w-4" /> Réceptions</Button> : null}
        {canCreate ? <Button className="h-11" onClick={() => setForm(EMPTY)}><Plus className="mr-1.5 h-4 w-4" /> Nouveau fournisseur</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: 'Reste à payer', value: moneyCents(owed) },
          { label: 'À payer', value: all.filter((supplier) => accountOf(supplier).owedCents > 0).length },
          { label: 'Fournisseurs actifs', value: all.filter((supplier) => supplier.is_active).length },
        ]}
      />

      {all.length > 0 ? <SearchField value={query} onChange={setQuery} placeholder="Rechercher un fournisseur…" /> : null}

      {suppliers && shown.length === 0 ? (
        <div className="rounded-xl border bg-card px-6 py-14 text-center">
          <Truck className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-semibold">{all.length === 0 ? 'Aucun fournisseur' : 'Aucun fournisseur ne correspond'}</p>
          {all.length === 0 ? <p className="mt-1 text-muted-foreground">Ajoutez ceux qui vous livrent, puis enregistrez leurs réceptions.</p> : null}
        </div>
      ) : (
        <ListFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fournisseur</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Dernière réception</TableHead>
                <TableHead className="text-right">Acheté</TableHead>
                <TableHead className="text-right">Reste à payer</TableHead>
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
                      {supplier.is_active ? null : <p className="text-[13px] text-muted-foreground">Désactivé</p>}
                    </TableCell>
                    <TableCell>
                      <p>{supplier.phone || supplier.email || '—'}</p>
                      {supplier.contact ? <p className="text-[13px] text-muted-foreground">{supplier.contact}</p> : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{dayLabel(account.lastDate) || '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{moneyCents(account.boughtCents)}</TableCell>
                    <TableCell className={cn('text-right font-semibold tabular-nums', account.owedCents > 0 && 'text-warning')}>
                      {account.owedCents < 0 ? `Crédit ${moneyCents(-account.owedCents)}` : moneyCents(account.owedCents)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {canUpdate && account.owedCents > 0 ? <Button variant="outline" className="h-10" onClick={() => setDebt({ supplierId: supplier.id, supplierName: supplier.name, dueCents: account.owedCents })}>Payer</Button> : null}
                        {canUpdate || canDelete || canReceive ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild><Button variant="ghost" className="h-10 w-10 p-0" aria-label={`Actions pour ${supplier.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canReceive && supplier.is_active ? <DropdownMenuItem className="h-10" onClick={() => receive(supplier.id)}>Nouvelle réception</DropdownMenuItem> : null}
                              {canUpdate ? <DropdownMenuItem className="h-10" onClick={() => edit(supplier)}>Modifier</DropdownMenuItem> : null}
                              {canUpdate ? (
                                <DropdownMenuItem className="h-10" onClick={() => change(() => window.electronAPI.updateSupplierStatus(supplier.id, !supplier.is_active), supplier.is_active ? 'Fournisseur désactivé' : 'Fournisseur réactivé')}>
                                  {supplier.is_active ? 'Désactiver' : 'Réactiver'}
                                </DropdownMenuItem>
                              ) : null}
                              {canDelete && account.deliveries === 0 ? <DropdownMenuItem className="h-10 text-destructive" onClick={() => setDeleting(supplier)}>Supprimer</DropdownMenuItem> : null}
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
            <DialogTitle>{form?.id ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}</DialogTitle>
            <DialogDescription>Seul le nom est obligatoire.</DialogDescription>
          </DialogHeader>
          {form ? (
            <form className="space-y-4" onSubmit={save}>
              {field('name', 'Nom', { autoFocus: true, maxLength: 80, required: true })}
              <div className="grid grid-cols-2 gap-3">
                {field('phone', 'Téléphone', { inputMode: 'tel' })}
                {field('contact', 'Personne à contacter')}
              </div>
              {field('email', 'E-mail', { type: 'email' })}
              {field('address', 'Adresse')}
              <div className="space-y-1.5">
                <Label htmlFor="supplier-notes">Notes</Label>
                <Textarea id="supplier-notes" rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-12" onClick={() => setForm(null)}>Annuler</Button>
                <Button type="submit" className="h-12">Enregistrer</Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer {deleting?.name} ?</DialogTitle>
            <DialogDescription>Ce fournisseur disparaît de la liste. Vos produits ne changent pas.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-12" onClick={() => setDeleting(null)}>Garder</Button>
            <Button variant="destructive" className="h-12" onClick={() => change(() => window.electronAPI.deleteSupplier(deleting.id), 'Fournisseur supprimé')}>Supprimer</Button>
          </div>
        </DialogContent>
      </Dialog>
      <PaySupplierDialog debt={debt} onClose={() => setDebt(null)} onPaid={() => { setDebt(null); load(); }} />
    </div>
  );
}
