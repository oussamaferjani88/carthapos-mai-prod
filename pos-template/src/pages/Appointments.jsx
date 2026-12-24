import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Calendar, CheckCircle, Clock, Edit2, MoreHorizontal, Phone, Plus, RotateCcw, UserRound, UserX, Wallet, XCircle } from 'lucide-react';

import CustomerPickerDialog from '../components/CustomerPickerDialog';
import { ListFrame, PageHeader, StatStrip } from '../components/PageKit';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Textarea } from '../components/ui/textarea';
import { usePermissions } from '../contexts/PermissionsContext';
import { useMoney } from '../hooks/useMoney';
import { plainError } from '../lib/loyalty';

/** A day as the date fields write it, in the shop's own time. */
const dayFromToday = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const STATUSES = {
  scheduled: { label: 'Programmé', icon: Calendar, className: 'bg-primary text-primary-foreground', next: { status: 'confirmed', label: 'Confirmer', icon: CheckCircle } },
  confirmed: { label: 'Confirmé', icon: CheckCircle, className: 'bg-success text-success-foreground', next: { status: 'in_progress', label: 'Commencer', icon: Clock } },
  in_progress: { label: 'En cours', icon: Clock, className: 'bg-warning text-warning-foreground', next: { status: 'completed', label: 'Terminer', icon: CheckCircle } },
  completed: { label: 'Terminé', icon: CheckCircle, className: 'bg-muted-foreground text-white' },
  cancelled: { label: 'Annulé', icon: XCircle, className: 'bg-destructive text-destructive-foreground' },
  no_show: { label: 'Absent', icon: UserX, className: 'bg-warning text-warning-foreground' },
};
const isOff = (appointment) => appointment.status === 'cancelled' || appointment.status === 'no_show';

const DEMO = {
  services: [{ id: 1, name: 'Coupe Femme', duration: 45, price: 35, is_active: 1 }, { id: 2, name: 'Coloration', duration: 120, price: 80, is_active: 1 }],
  appointments: [
    { id: 1, customer_id: 1, customer_name: 'Marie Dubois', customer_phone: '0123456789', service_id: 1, service_name: 'Coupe Femme', duration: 45, price: 35, status: 'scheduled', notes: 'Préfère les cheveux courts', time: '10:00' },
    { id: 2, customer_id: 2, customer_name: 'Pierre Martin', customer_phone: '0987654321', service_id: 2, service_name: 'Coloration', duration: 120, price: 80, status: 'confirmed', notes: '', time: '14:30' },
  ],
};

export default function Appointments() {
  const { canCreate, canUpdate } = usePermissions('appointments');
  const { canCreate: canSell } = usePermissions('sales');
  const { moneyCents } = useMoney();
  const navigate = useNavigate();
  const api = window.electronAPI;
  const money = (amount) => moneyCents(Math.round((Number(amount) || 0) * 100));

  const [day, setDay] = useState(() => dayFromToday(0));
  const [appointments, setAppointments] = useState(null); // null: loading
  const [services, setServices] = useState([]);
  const [form, setForm] = useState(null); // { id?, customer, serviceId, date, duration, notes }
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAppointments(api ? await api.getAppointments(day) : DEMO.appointments.map((row) => ({ ...row, appointment_date: `${day}T${row.time}` })));
    } catch (error) {
      setAppointments([]);
      toast.error('Les rendez-vous ne se chargent pas', { description: plainError(error) });
    }
  }, [api, day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!api) { setServices(DEMO.services); return; }
    api.getServices().then(setServices, () => setServices([]));
  }, [api]);

  const openNew = () => setForm({ customer: null, serviceId: '', date: `${day}T09:00`, duration: '', notes: '' });
  const openEdit = (row) => setForm({
    id: row.id,
    customer: { id: row.customer_id, name: row.customer_name, phone: row.customer_phone },
    serviceId: row.service_id && !row.service_gone ? String(row.service_id) : '',
    date: String(row.appointment_date).replace(' ', 'T').slice(0, 16),
    duration: row.duration ? String(row.duration) : '',
    notes: row.notes || '',
  });
  const chosen = services.find((service) => String(service.id) === form?.serviceId);
  const offered = services.filter((service) => Number(service.is_active ?? 1) === 1 || String(service.id) === form?.serviceId);

  const save = async (event) => {
    event.preventDefault();
    if (!form.customer) { toast.error('Choisissez un client'); return; }
    if (!form.serviceId) { toast.error('Choisissez un service'); return; }
    const sent = {
      customerId: form.customer.id, customerName: form.customer.name, customerPhone: form.customer.phone,
      serviceId: Number(form.serviceId), appointmentDate: form.date, duration: Number(form.duration) || undefined, notes: form.notes,
    };
    setBusy(true);
    try {
      if (form.id) await api.updateAppointment(form.id, sent);
      else await api.addAppointment(sent);
      toast.success(form.id ? 'Rendez-vous modifié' : 'Rendez-vous créé');
      setForm(null);
      // Shown on the day it was given, which may not be the one on screen.
      if (form.date.slice(0, 10) !== day) setDay(form.date.slice(0, 10));
      else load();
    } catch (error) {
      toast.error(plainError(error));
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (row, status) => {
    if (status === 'cancelled' && !window.confirm(`Annuler le rendez-vous de ${row.customer_name} ?`)) return;
    try {
      await api.updateAppointmentStatus(row.id, status);
    } catch (error) {
      toast.error(plainError(error));
    }
    load();
  };
  const pay = (row) => navigate('/sales', { state: { table: { appointmentId: row.id } } });

  if (appointments === null) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }
  const countOf = (status) => appointments.filter((row) => row.status === status).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Rendez-vous"
        subtitle={new Date(`${day}T12:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      >
        <div className="flex items-center gap-1 rounded-xl border bg-card p-1">
          {[["Aujourd'hui", 0], ['Demain', 1]].map(([label, days]) => {
            const value = dayFromToday(days);
            return (
              <button key={label} type="button" onClick={() => setDay(value)} aria-pressed={day === value} className={`h-9 rounded-lg px-3 text-sm font-medium ${day === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
            );
          })}
          <Input type="date" aria-label="Date" value={day} onChange={(event) => { if (event.target.value) setDay(event.target.value); }} className="h-9 w-auto border-0 shadow-none" />
        </div>
        {canCreate ? <Button className="h-11" onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> Nouveau rendez-vous</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: 'Programmés', value: countOf('scheduled') },
          { label: 'Confirmés', value: countOf('confirmed'), tone: 'success' },
          { label: 'Terminés', value: countOf('completed') },
          { label: 'À encaisser', value: appointments.filter((row) => row.status === 'completed' && !row.paid).length, tone: 'warning' },
          { label: 'Annulés', value: countOf('cancelled'), tone: 'danger' },
        ]}
      />

      <ListFrame>
        {appointments.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Heure</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Service</TableHead>
                <TableHead>Durée</TableHead>
                <TableHead>Prix</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {appointments.map((row) => {
                const status = STATUSES[row.status] ?? STATUSES.scheduled;
                const StatusIcon = status.icon;
                const NextIcon = status.next?.icon;
                const payable = !row.paid && !isOff(row);
                return (
                  <TableRow key={row.id} data-testid={`appointment-${row.id}`}>
                    <TableCell className="font-medium tabular-nums">{String(row.appointment_date).slice(11, 16)}</TableCell>
                    <TableCell>
                      <div className="font-medium">{row.customer_name}</div>
                      {row.customer_phone ? <div className="flex items-center text-xs text-muted-foreground"><Phone className="mr-1 h-3 w-3" />{row.customer_phone}</div> : null}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{row.service_name || 'Aucun service'}</div>
                      {row.notes ? <div className="text-xs italic text-muted-foreground">{row.notes}</div> : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{row.duration ? `${row.duration} min` : ''}</TableCell>
                    <TableCell className="font-medium tabular-nums">{row.price === null || row.price === undefined ? '' : money(row.price)}</TableCell>
                    <TableCell>
                      <Badge className={status.className}><StatusIcon className="mr-1 h-3.5 w-3.5" />{status.label}</Badge>
                      {row.paid ? <div className="mt-1 text-xs font-medium text-success">Payé{row.receipt_number ? `, ticket ${row.receipt_number}` : ''}</div> : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1.5">
                        {payable && canUpdate && status.next ? (
                          <Button variant="outline" className="h-10" onClick={() => setStatus(row, status.next.status)}><NextIcon className="mr-1 h-4 w-4" />{status.next.label}</Button>
                        ) : null}
                        {payable && canSell && !row.service_gone ? (
                          <Button variant={row.status === 'completed' ? 'default' : 'outline'} className="h-10" onClick={() => pay(row)}><Wallet className="mr-1 h-4 w-4" />Encaisser</Button>
                        ) : null}
                        {canUpdate && !row.paid ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-10 w-10 p-0" aria-label={`Actions pour ${row.customer_name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEdit(row)}><Edit2 className="mr-2 h-4 w-4" />Modifier</DropdownMenuItem>
                              {isOff(row) ? (
                                <DropdownMenuItem onClick={() => setStatus(row, 'scheduled')}><RotateCcw className="mr-2 h-4 w-4" />Remettre au programme</DropdownMenuItem>
                              ) : (
                                <>
                                  <DropdownMenuItem onClick={() => setStatus(row, 'no_show')}><UserX className="mr-2 h-4 w-4" />Client absent</DropdownMenuItem>
                                  <DropdownMenuItem className="text-destructive" onClick={() => setStatus(row, 'cancelled')}><XCircle className="mr-2 h-4 w-4" />Annuler le rendez-vous</DropdownMenuItem>
                                </>
                              )}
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
        ) : (
          <div className="py-12 text-center">
            <Calendar className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-medium">Aucun rendez-vous</h3>
            <p className="mb-4 text-muted-foreground">Rien de prévu ce jour-là</p>
            {canCreate ? <Button className="h-11" onClick={openNew}><Plus className="mr-2 h-4 w-4" />Créer un rendez-vous</Button> : null}
          </div>
        )}
      </ListFrame>

      <Dialog open={form !== null && !picking} onOpenChange={(open) => { if (!open) setForm(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}</DialogTitle>
            <DialogDescription>{chosen ? `${chosen.name} : ${money(chosen.price)}, à encaisser dans Ventes` : 'Le client, le service et l\'heure'}</DialogDescription>
          </DialogHeader>
          {form ? (
            <form onSubmit={save} className="space-y-4">
              <div className="grid gap-2">
                <Label>Client *</Label>
                <Button type="button" variant="outline" className="h-11 justify-start" data-testid="appointment-customer" onClick={() => setPicking(true)}>
                  <UserRound className="mr-2 h-4 w-4" />
                  <span className="truncate">{form.customer ? [form.customer.name, form.customer.phone].filter(Boolean).join(', ') : 'Choisir un client'}</span>
                </Button>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="appointment-service">Service *</Label>
                <Select
                  value={form.serviceId}
                  onValueChange={(serviceId) => setForm((now) => ({ ...now, serviceId, duration: String(services.find((service) => String(service.id) === serviceId)?.duration ?? now.duration) }))}
                >
                  <SelectTrigger id="appointment-service" className="h-11 w-full"><SelectValue placeholder={offered.length > 0 ? 'Choisir un service' : "Créez d'abord un service"} /></SelectTrigger>
                  <SelectContent>
                    {offered.map((service) => <SelectItem key={service.id} value={String(service.id)}>{service.name}, {service.duration} min, {money(service.price)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-[1fr_8rem] gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="appointment-date">Date et heure *</Label>
                  <Input id="appointment-date" className="h-11" type="datetime-local" required value={form.date} onChange={(event) => setForm((now) => ({ ...now, date: event.target.value }))} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="appointment-duration">Durée (min)</Label>
                  <Input id="appointment-duration" className="h-11" type="number" min="5" max="1440" value={form.duration} onChange={(event) => setForm((now) => ({ ...now, duration: event.target.value }))} />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="appointment-notes">Notes</Label>
                <Textarea id="appointment-notes" rows={3} maxLength={500} value={form.notes} onChange={(event) => setForm((now) => ({ ...now, notes: event.target.value }))} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="h-11" onClick={() => setForm(null)}>Fermer</Button>
                <Button type="submit" className="h-11" disabled={busy}>{form.id ? 'Enregistrer' : 'Créer'}</Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
      <CustomerPickerDialog open={picking} api={api} hint="Son nom et son téléphone seront sur le rendez-vous." onPick={(customer) => { setForm((now) => ({ ...now, customer })); setPicking(false); }} onClose={() => setPicking(false)} />
    </div>
  );
}
