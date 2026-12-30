import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Calendar, CheckCircle, Clock, Edit2, MoreHorizontal, Phone, Plus, RotateCcw, UserRound, UserX, Wallet, XCircle } from 'lucide-react';

import CustomerPickerDialog from '../components/CustomerPickerDialog';
import DayAgenda from '../components/DayAgenda';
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
import { tr, getLocale } from '@/lib/i18n';

/** A day as the date fields write it, in the shop's own time. */
const dayFromToday = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const STATUSES = {
  scheduled: { label: tr('Programmé'), icon: Calendar, className: 'bg-primary text-primary-foreground', next: { status: 'confirmed', label: tr('Confirmer'), icon: CheckCircle } },
  confirmed: { label: tr('Confirmé'), icon: CheckCircle, className: 'bg-success text-success-foreground', next: { status: 'in_progress', label: tr('Commencer'), icon: Clock } },
  in_progress: { label: tr('En cours'), icon: Clock, className: 'bg-warning text-warning-foreground', next: { status: 'completed', label: tr('Terminer'), icon: CheckCircle } },
  completed: { label: tr('Terminé'), icon: CheckCircle, className: 'bg-muted-foreground text-white' },
  cancelled: { label: tr('Annulé'), icon: XCircle, className: 'bg-destructive text-destructive-foreground' },
  no_show: { label: tr('Absent'), icon: UserX, className: 'bg-warning text-warning-foreground' },
};
const isOff = (appointment) => appointment.status === 'cancelled' || appointment.status === 'no_show';

const DEMO = {
  services: [{ id: 1, name: 'Coupe Femme', duration: 45, price: 35, is_active: 1 }, { id: 2, name: 'Coloration', duration: 120, price: 80, is_active: 1 }],
  appointments: [
    { id: 1, customer_id: 1, customer_name: tr('Marie Dubois'), customer_phone: '0123456789', service_id: 1, service_name: tr('Coupe Femme'), duration: 45, price: 35, status: 'scheduled', notes: tr('Préfère les cheveux courts'), time: '10:00' },
    { id: 2, customer_id: 2, customer_name: tr('Pierre Martin'), customer_phone: '0987654321', service_id: 2, service_name: tr('Coloration'), duration: 120, price: 80, status: 'confirmed', notes: '', time: '14:30' },
  ],
};

const VIEW_KEY = 'appointments_view';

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
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || 'agenda');
  const chooseView = (next) => { setView(next); localStorage.setItem(VIEW_KEY, next); };
  const [openedId, setOpenedId] = useState(null); // the appointment touched on the agenda

  const load = useCallback(async () => {
    try {
      setAppointments(api ? await api.getAppointments(day) : DEMO.appointments.map((row) => ({ ...row, appointment_date: `${day}T${row.time}` })));
    } catch (error) {
      setAppointments([]);
      toast.error(tr('Les rendez-vous ne se chargent pas'), { description: plainError(error) });
    }
  }, [api, day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!api) { setServices(DEMO.services); return; }
    api.getServices().then(setServices, () => setServices([]));
  }, [api]);

  const openNew = (time = '09:00') => setForm({ customer: null, serviceId: '', date: `${day}T${time}`, duration: '', notes: '' });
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
    if (!form.customer) { toast.error(tr('Choisissez un client')); return; }
    if (!form.serviceId) { toast.error(tr('Choisissez un service')); return; }
    const sent = {
      customerId: form.customer.id, customerName: form.customer.name, customerPhone: form.customer.phone,
      serviceId: Number(form.serviceId), appointmentDate: form.date, duration: Number(form.duration) || undefined, notes: form.notes,
    };
    setBusy(true);
    try {
      if (form.id) await api.updateAppointment(form.id, sent);
      else await api.addAppointment(sent);
      toast.success(form.id ? tr('Rendez-vous modifié') : tr('Rendez-vous créé'));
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
    if (status === 'cancelled' && !window.confirm(tr('Annuler le rendez-vous de {customer_name} ?', { customer_name: row.customer_name }))) return;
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
  const opened = appointments.find((row) => row.id === openedId) ?? null;

  /** What can be done with an appointment: the same in the list and on the agenda. */
  const actionsOf = (row) => {
    const status = STATUSES[row.status] ?? STATUSES.scheduled;
    const NextIcon = status.next?.icon;
    const payable = !row.paid && !isOff(row);
    return (
      <div className="flex items-center justify-end gap-1.5">
        {payable && canUpdate && status.next ? (
          <Button variant="outline" className="h-10" onClick={() => setStatus(row, status.next.status)}><NextIcon className="me-1 h-4 w-4" />{status.next.label}</Button>
        ) : null}
        {payable && canSell && !row.service_gone ? (
          <Button variant={row.status === 'completed' ? 'default' : 'outline'} className="h-10" onClick={() => pay(row)}><Wallet className="me-1 h-4 w-4" />{tr('Encaisser')}</Button>
        ) : null}
        {canUpdate && !row.paid ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-10 w-10 p-0" aria-label={tr('Actions pour {customer_name}', { customer_name: row.customer_name })}><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => openEdit(row)}><Edit2 className="me-2 h-4 w-4" />{tr('Modifier')}</DropdownMenuItem>
              {isOff(row) ? (
                <DropdownMenuItem onClick={() => setStatus(row, 'scheduled')}><RotateCcw className="me-2 h-4 w-4" />{tr('Remettre au programme')}</DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem onClick={() => setStatus(row, 'no_show')}><UserX className="me-2 h-4 w-4" />{tr('Client absent')}</DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive" onClick={() => setStatus(row, 'cancelled')}><XCircle className="me-2 h-4 w-4" />{tr('Annuler le rendez-vous')}</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    );
  };

  const countOf = (status) => appointments.filter((row) => row.status === status).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={tr('Rendez-vous')}
        subtitle={new Date(`${day}T12:00`).toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      >
        <div data-pg="tabs" className="flex items-center gap-1 rounded-xl border bg-card p-1">
          {[[tr('Aujourd\'hui'), 0], [tr('Demain'), 1]].map(([label, days]) => {
            const value = dayFromToday(days);
            return (
              <button key={label} type="button" onClick={() => setDay(value)} aria-pressed={day === value} className={`h-9 rounded-lg px-3 text-sm font-medium ${day === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
            );
          })}
          <Input type="date" aria-label={tr('Date')} value={day} onChange={(event) => { if (event.target.value) setDay(event.target.value); }} className="h-9 w-auto border-0 shadow-none" />
        </div>
        <div data-pg="tabs" role="group" aria-label={tr('Affichage')} className="flex rounded-xl border bg-card p-1">
          {[['agenda', tr('Agenda')], ['list', tr('Liste')]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} data-testid={`appointments-${id}`} onClick={() => chooseView(id)} className={`h-9 rounded-lg px-3 text-sm font-medium ${view === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
          ))}
        </div>
        {canCreate ? <Button className="h-11" onClick={() => openNew()}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Nouveau rendez-vous')}</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Programmés'), value: countOf('scheduled') },
          { label: tr('Confirmés'), value: countOf('confirmed'), tone: 'success' },
          { label: tr('Terminés'), value: countOf('completed') },
          { label: tr('À encaisser'), value: appointments.filter((row) => row.status === 'completed' && !row.paid).length, tone: 'warning' },
          { label: tr('Annulés'), value: countOf('cancelled'), tone: 'danger' },
        ]}
      />

      {view === 'agenda' ? (
        <DayAgenda rows={appointments} isToday={day === dayFromToday(0)} onOpen={(row) => setOpenedId(row.id)} onSlot={canCreate ? openNew : undefined} />
      ) : (
      <ListFrame>
        {appointments.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Heure')}</TableHead>
                <TableHead>{tr('Client')}</TableHead>
                <TableHead>{tr('Service')}</TableHead>
                <TableHead>{tr('Durée')}</TableHead>
                <TableHead>{tr('Prix')}</TableHead>
                <TableHead>{tr('Statut')}</TableHead>
                <TableHead className="text-end">{tr('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {appointments.map((row) => {
                const status = STATUSES[row.status] ?? STATUSES.scheduled;
                const StatusIcon = status.icon;
                return (
                  <TableRow key={row.id} data-testid={`appointment-${row.id}`}>
                    <TableCell className="font-medium tabular-nums">{String(row.appointment_date).slice(11, 16)}</TableCell>
                    <TableCell>
                      <div className="font-medium">{row.customer_name}</div>
                      {row.customer_phone ? <div className="flex items-center text-xs text-muted-foreground"><Phone className="me-1 h-3 w-3" /><bdi dir="ltr">{row.customer_phone}</bdi></div> : null}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{row.service_name || tr('Aucun service')}</div>
                      {row.notes ? <div className="text-xs italic text-muted-foreground">{row.notes}</div> : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{row.duration ? tr('{duration} min', { duration: row.duration }) : ''}</TableCell>
                    <TableCell className="font-medium tabular-nums">{row.price === null || row.price === undefined ? '' : money(row.price)}</TableCell>
                    <TableCell>
                      <Badge className={status.className}><StatusIcon className="me-1 h-3.5 w-3.5" />{status.label}</Badge>
                      {row.paid ? <div className="mt-1 text-xs font-medium text-success">{tr('Payé{v}', { v: row.receipt_number ? tr(', ticket {receipt_number}', { receipt_number: row.receipt_number }) : '' })}</div> : null}
                    </TableCell>
                    <TableCell>
                      {actionsOf(row)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="py-12 text-center">
            <Calendar className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-medium">{tr('Aucun rendez-vous')}</h3>
            <p className="mb-4 text-muted-foreground">{tr('Rien de prévu ce jour-là')}</p>
            {canCreate ? <Button className="h-11" onClick={() => openNew()}><Plus className="me-2 h-4 w-4" />{tr('Créer un rendez-vous')}</Button> : null}
          </div>
        )}
      </ListFrame>
      )}

      <Dialog open={opened !== null && form === null} onOpenChange={(open) => { if (!open) setOpenedId(null); }}>
        <DialogContent className="max-w-md" data-testid="appointment-opened">
          {opened ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl">{opened.customer_name}</DialogTitle>
                <DialogDescription className="text-base">
                  {String(opened.appointment_date).slice(11, 16)}, {opened.service_name || tr('Aucun service')}{opened.duration ? `, ${tr('{duration} min', { duration: opened.duration })}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={(STATUSES[opened.status] ?? STATUSES.scheduled).className}>{(STATUSES[opened.status] ?? STATUSES.scheduled).label}</Badge>
                {opened.paid ? <span className="text-sm font-medium text-success">{tr('Payé')}</span> : null}
                {opened.customer_phone ? <span className="flex items-center text-sm text-muted-foreground"><Phone className="me-1 h-3.5 w-3.5" /><bdi dir="ltr">{opened.customer_phone}</bdi></span> : null}
                {opened.price === null || opened.price === undefined ? null : <span className="ms-auto text-xl font-bold tabular-nums">{money(opened.price)}</span>}
              </div>
              {opened.notes ? <p className="rounded-lg bg-muted px-3 py-2 text-sm">{opened.notes}</p> : null}
              {actionsOf(opened)}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={form !== null && !picking} onOpenChange={(open) => { if (!open) setForm(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? tr('Modifier le rendez-vous') : tr('Nouveau rendez-vous')}</DialogTitle>
            <DialogDescription>{chosen ? tr('{name} : {v}, à encaisser dans Ventes', { name: chosen.name, v: money(chosen.price) }) : tr('Le client, le service et l\'heure')}</DialogDescription>
          </DialogHeader>
          {form ? (
            <form onSubmit={save} className="space-y-4">
              <div className="grid gap-2">
                <Label>{tr('Client *')}</Label>
                <Button type="button" variant="outline" className="h-11 justify-start" data-testid="appointment-customer" onClick={() => setPicking(true)}>
                  <UserRound className="me-2 h-4 w-4" />
                  <span className="truncate">{form.customer ? [form.customer.name, form.customer.phone].filter(Boolean).join(', ') : tr('Choisir un client')}</span>
                </Button>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="appointment-service">{tr('Service *')}</Label>
                <Select
                  value={form.serviceId}
                  onValueChange={(serviceId) => setForm((now) => ({ ...now, serviceId, duration: String(services.find((service) => String(service.id) === serviceId)?.duration ?? now.duration) }))}
                >
                  <SelectTrigger id="appointment-service" className="h-11 w-full"><SelectValue placeholder={offered.length > 0 ? tr('Choisir un service') : tr('Créez d\'abord un service')} /></SelectTrigger>
                  <SelectContent>
                    {offered.map((service) => <SelectItem key={service.id} value={String(service.id)}>{tr('{name}, {duration} min, {v}', { name: service.name, duration: service.duration, v: money(service.price) })}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-[1fr_8rem] gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="appointment-date">{tr('Date et heure *')}</Label>
                  <Input id="appointment-date" className="h-11" type="datetime-local" required value={form.date} onChange={(event) => setForm((now) => ({ ...now, date: event.target.value }))} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="appointment-duration">{tr('Durée (min)')}</Label>
                  <Input id="appointment-duration" className="h-11" type="number" min="5" max="1440" value={form.duration} onChange={(event) => setForm((now) => ({ ...now, duration: event.target.value }))} />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="appointment-notes">{tr('Notes')}</Label>
                <Textarea id="appointment-notes" rows={3} maxLength={500} value={form.notes} onChange={(event) => setForm((now) => ({ ...now, notes: event.target.value }))} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="h-11" onClick={() => setForm(null)}>{tr('Fermer')}</Button>
                <Button type="submit" className="h-11" disabled={busy}>{form.id ? tr('Enregistrer') : tr('Créer')}</Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
      <CustomerPickerDialog open={picking} api={api} hint={tr('Son nom et son téléphone seront sur le rendez-vous.')} onPick={(customer) => { setForm((now) => ({ ...now, customer })); setPicking(false); }} onClose={() => setPicking(false)} />
    </div>
  );
}
