import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus, Users, Check, X, Edit2, Trash2, Utensils, Merge, Split, FileText, Search, Calendar,
  CalendarPlus, BarChart3, Map, AlertTriangle, Sparkles, LayoutGrid, Loader2, MoreHorizontal, Layers, Move, Receipt, 
  Minus, UserCircle
} from 'lucide-react';
import { useAppConfig } from '../hooks/useAppConfig';
import { useEnabledModules } from '../hooks/useEnabledModules';
import { usePermissions } from '../contexts/PermissionsContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import { Badge } from '../components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { ScrollArea } from '../components/ui/scroll-area';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { toast } from 'sonner';
import CustomerPickerDialog from '../components/CustomerPickerDialog';
import KitchenState from '../components/KitchenState';
import { ALL_ZONES, FloorPanel, FloorPlan, formatCents } from '../vendor/pos-ui';
import { resolveLayoutDocument } from '../layout-renderer/LayoutPage';
import { lineCents, perUnit, quantityText } from '../lib/units';
import { plainError } from '../lib/loyalty';

const VALID_STATUSES = ['available', 'occupied', 'reserved', 'cleaning', 'merged', 'out_of_service'];

const STATUS_LABEL = { available: 'Libre', occupied: 'Occupée', reserved: 'Réservée', cleaning: 'À nettoyer', merged: 'Fusionnée', out_of_service: 'Hors service' };
const STATUS_BADGE = {
  available: 'bg-success-soft text-success',
  occupied: 'bg-primary-soft text-primary-text',
  reserved: 'bg-primary-soft text-primary-text',
  cleaning: 'bg-warning-soft text-warning',
  merged: 'bg-muted text-muted-foreground',
  out_of_service: 'bg-muted text-muted-foreground',
};
/** From an hour before the time booked until the end of it. */
const isDue = (reservation, now = new Date()) => {
  const [hours, minutes] = String(reservation.reservation_time).split(':').map(Number);
  const late = now.getHours() * 60 + now.getMinutes() - (hours * 60 + minutes);
  return late >= -60 && late <= (Number(reservation.duration_minutes) || 120);
};

const RESERVATION = {
  confirmed: { label: 'Confirmée', className: 'bg-primary-soft text-primary-text' },
  seated: { label: 'Arrivée', className: 'bg-success-soft text-success' },
  completed: { label: 'Terminée', className: 'bg-muted text-muted-foreground' },
  cancelled: { label: 'Annulée', className: 'bg-destructive-soft text-destructive' },
};
const VIEWS = [
  { id: 'floor', label: 'Plan', icon: LayoutGrid },
  { id: 'list', label: 'Liste', icon: FileText },
  { id: 'reservations', label: 'Réservations', icon: Calendar },
  { id: 'stats', label: 'Statistiques', icon: BarChart3 },
];
const SHAPES = [
  { value: 'square', label: 'Carrée' }, { value: 'circle', label: 'Ronde' }, { value: 'rectangle', label: 'Rectangle' },
  { value: 'tall', label: 'Longue' }, { value: 'bar', label: 'Bar' }, { value: 'lounge', label: 'Salon' },
];

const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** SQLite writes UTC without saying so. */
const clockOf = (stamp) => {
  const date = new Date(/[TZ]/.test(stamp || '') ? stamp : `${String(stamp).replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};
const titleOf = (name) => (/^table/i.test(name) ? name : `Table ${name}`);

function Stat({ label, value, hint }) {
  return (
    <div className="min-w-[150px] flex-1 rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function Tables({ config: appConfig } = {}) {
  const navigate = useNavigate();
  const { canCreate, canUpdate, canDelete } = usePermissions('tables');
  const permsRef = useRef({ canCreate, canUpdate, canDelete });
  permsRef.current = { canCreate, canUpdate, canDelete };
  const permGuard = useCallback((action) => {
    const p = permsRef.current;
    const ok = action === 'create' ? p.canCreate : action === 'delete' ? p.canDelete : p.canUpdate;
    if (!ok) toast.error('Vous avez un accès en lecture seule sur les tables.');
    return ok;
  }, []);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [zones, setZones] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [users, setUsers] = useState([]);
  const salesPerms = usePermissions('sales');
  // Each table's open order: the held ticket that carries its number.
  const [orders, setOrders] = useState([]);

  const [activeTab, setActiveTab] = useState('floor');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [tableToDelete, setTableToDelete] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [reservationDialogOpen, setReservationDialogOpen] = useState(false);
  const [editingReservation, setEditingReservation] = useState(null);
  const [zoneDialogOpen, setZoneDialogOpen] = useState(false);
  const [editingZone, setEditingZone] = useState(null);
  const [deleteZoneDialogOpen, setDeleteZoneDialogOpen] = useState(false);
  const [zoneToDelete, setZoneToDelete] = useState(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedForMerge, setSelectedForMerge] = useState([]);
  const [transferMode, setTransferMode] = useState(false);
  const [transferSource, setTransferSource] = useState(null);
  const [planMode, setPlanMode] = useState(false);
  const [splitPart, setSplitPart] = useState(null);

  const [formData, setFormData] = useState({ table_number: '', capacity: 2, waiter: '', notes: '', zone: '', shape: 'square' });
  const [bulkFormData, setBulkFormData] = useState({ prefix: 'T', start: 1, end: 10, capacity: 4, zone: '', waiter: '', shape: 'square', notes: '' });
  const [reservationForm, setReservationForm] = useState({ table_id: '', customer_id: null, customer_name: '', customer_phone: '', guests: 2, reservation_date: '', reservation_time: '', duration_minutes: 120, notes: '' });
  const [zoneForm, setZoneForm] = useState({ name: '', color: '#3B82F6', description: '', server_id: '' });

  const { config: electronConfig } = useAppConfig();
  const { modules } = useEnabledModules(electronConfig);
  const withCustomers = modules.includes('customer-management') && Boolean(window.electronAPI);
  const [pickingCustomer, setPickingCustomer] = useState(false);
  // The design's own choices for this page (« places affichées », tables par ligne) and money format.
  const layout = useMemo(() => resolveLayoutDocument(appConfig || electronConfig), [appConfig, electronConfig]);
  const design = layout.status === 'ok' ? layout.document : null;
  const floorProps = design?.pages?.find((page) => page.pageId === 'tables')?.instances?.find((instance) => instance.type === 'table-map')?.props ?? {};
  const theme = (appConfig || electronConfig)?.theme || {};
  const currency = design?.tokens?.locale?.currency ?? theme.currency ?? 'EUR';
  const currencyPosition = design?.tokens?.locale?.currencyPosition ?? theme.currencyPosition ?? 'after';
  const money = (cents) => formatCents(cents, currency, currencyPosition);

  useEffect(() => {
    loadAll();
    // An order saved while this page was opening (leaving Ventes saves it), or taken on
    // another screen of this till.
    const refresh = () => { loadTables(); loadOrders(); };
    window.addEventListener('table-orders-changed', refresh);
    window.addEventListener('focus', refresh);
    // The kitchen moves the orders on while the room is on screen.
    const timer = setInterval(loadOrders, 15000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('table-orders-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const loadAll = async () => {
    try {
      setLoading(true);
      if (window.electronAPI) {
        const [t, z, r, u] = await Promise.all([
          window.electronAPI.getTables(),
          window.electronAPI.getZones().catch(() => []),
          window.electronAPI.getReservations().catch(() => []),
          window.electronAPI.getUsers().catch(() => []),
          loadOrders()
        ]);
        setTables(t || []);
        setZones(z || []);
        setReservations(r || []);
        setUsers(u || []);
      }
    } catch (error) {
      console.error('Error loading tables data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadTables = async () => {
    if (!window.electronAPI) return;
    try {
      setTables(await window.electronAPI.getTables() || []);
    } catch (error) {
      console.error('Error loading tables:', error);
    }
  };

  const loadOrders = async () => {
    try {
      const held = window.electronAPI?.posHeldTickets ? await window.electronAPI.posHeldTickets() : [];
      setOrders((held || []).filter((ticket) => ticket.tableNumber));
    } catch {
      setOrders([]); // no sales Lecture: the plan shows the tables without their orders
    }
  };

  const loadReservations = async () => {
    if (!window.electronAPI) return;
    try {
      const r = await window.electronAPI.getReservations();
      setReservations(r || []);
    } catch (error) {
      console.error('Error loading reservations:', error);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.table_number.trim()) return;
    if (!permGuard(editingTable ? 'update' : 'create')) return;
    try {
      if (editingTable) {
        if (window.electronAPI) await window.electronAPI.updateTable(editingTable.id, formData);
        else setTables(prev => prev.map(t => t.id === editingTable.id ? { ...t, ...formData } : t));
      } else {
        if (window.electronAPI) await window.electronAPI.addTable(formData);
        else {
          const newTable = { id: Date.now(), ...formData, status: 'available', current_order_id: null, x: 50, y: 50 };
          setTables(prev => [...prev, newTable]);
        }
      }
      setDialogOpen(false);
      setEditingTable(null);
      setFormData({ table_number: '', capacity: 2, waiter: '', notes: '', zone: '', shape: 'square' });
      if (window.electronAPI) loadTables();
    } catch (error) {
      toast.error(String(error?.message || '').includes('UNIQUE') ? 'Ce numéro de table existe déjà.' : 'La table n\'a pas pu être enregistrée.');
    }
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    if (!permGuard('create')) return;
    const { prefix, start, end, capacity, zone, waiter, shape, notes } = bulkFormData;
    if (start > end) return;
    const count = end - start + 1;
    if (count > 50) return;
    try {
      if (window.electronAPI) {
        await window.electronAPI.bulkAddTables({ prefix, start, end, capacity, zone, waiter, shape, notes });
      } else {
        const colsPerRow = 5;
        const newTables = Array.from({ length: count }, (_, i) => ({
          id: Date.now() + i, table_number: `${prefix}${start + i}`, capacity, zone: zone || '',
          status: 'available', current_order_id: null, waiter: waiter || '', notes: notes || '', shape: shape || 'square',
          x: 30 + (i % colsPerRow) * 120, y: 30 + Math.floor(i / colsPerRow) * 120
        }));
        setTables(prev => [...prev, ...newTables]);
      }
      setBulkDialogOpen(false);
      setBulkFormData({ prefix: 'T', start: 1, end: 10, capacity: 4, zone: '', waiter: '', shape: 'square', notes: '' });
      if (window.electronAPI) loadTables();
    } catch (error) {
      toast.error(String(error?.message || '').includes('UNIQUE') ? 'Certains numéros existent déjà.' : 'Les tables n\'ont pas pu être créées.');
    }
  };

  const handleDeleteTable = async () => {
    if (!tableToDelete) return;
    if (!permGuard('delete')) return;
    try {
      if (window.electronAPI) await window.electronAPI.deleteTable(tableToDelete.id);
      setTables(prev => prev.filter(t => t.id !== tableToDelete.id));
      setDeleteDialogOpen(false);
      setTableToDelete(null);
      setSelectedId((id) => (id === String(tableToDelete.id) ? null : id));
    } catch (error) {
      toast.error('La table n\'a pas pu être supprimée.');
    }
  };

  const updateTableStatus = async (tableId, newStatus) => {
    if (!VALID_STATUSES.includes(newStatus)) return;
    if (!permGuard('update')) return;
    try {
      if (window.electronAPI) await window.electronAPI.updateTableStatus(tableId, newStatus);
      setTables(prev => prev.map(t => t.id === tableId ? { ...t, status: newStatus } : t));
    } catch (error) {
      toast.error('Le statut n\'a pas pu être changé.');
    }
  };

  const moveTables = async (moves) => {
    if (!permsRef.current.canUpdate) return;
    const byId = new window.Map(moves.map((move) => [move.id, move]));
    setTables(prev => prev.map(t => (byId.has(String(t.id)) ? { ...t, x: byId.get(String(t.id)).x, y: byId.get(String(t.id)).y } : t)));
    try {
      for (const { id, x, y } of moves) await window.electronAPI?.updateTable(Number(id), { x, y });
    } catch {
      toast.error('Le plan n\'a pas pu être enregistré.');
      loadTables();
    }
  };

  const updateTableWaiter = async (tableId, waiter) => {
    if (!permGuard('update')) return;
    try {
      if (window.electronAPI) await window.electronAPI.updateTable(tableId, { waiter });
      setTables(prev => prev.map(t => t.id === tableId ? { ...t, waiter } : t));
    } catch (error) {
      console.error('Error updating waiter:', error);
    }
  };

  const updateTableZone = async (tableId, zone) => {
    if (!permGuard('update')) return;
    try {
      if (window.electronAPI) await window.electronAPI.updateTable(tableId, { zone });
      setTables(prev => prev.map(t => t.id === tableId ? { ...t, zone } : t));
    } catch (error) {
      console.error('Error updating zone:', error);
    }
  };

  const toggleMergeSelect = (tableId) => {
    setSelectedForMerge(prev =>
      prev.includes(tableId) ? prev.filter(id => id !== tableId) : [...prev, tableId]
    );
  };

  const executeMerge = async () => {
    if (selectedForMerge.length < 2) return;
    if (!permGuard('update')) return;
    const primary = tables.find(t => t.id === selectedForMerge[0]);
    const others = tables.filter(t => selectedForMerge.includes(t.id) && t.id !== primary.id);
    const mergedCapacity = tables.filter(t => selectedForMerge.includes(t.id)).reduce((sum, t) => sum + t.capacity, 0);
    const mergedNotes = others.filter(o => o.notes).map(o => `Table ${o.table_number}: ${o.notes}`).join('; ');
    try {
      if (window.electronAPI) {
        await window.electronAPI.updateTable(primary.id, {
          capacity: mergedCapacity,
          notes: [primary.notes, mergedNotes].filter(Boolean).join('; '),
          merged_tables: selectedForMerge.join(',')
        });
        for (const t of others) {
          await window.electronAPI.updateTable(t.id, { status: 'merged', merged_into: primary.id });
        }
      }
      setTables(prev => prev.map(t =>
        t.id === primary.id ? { ...t, capacity: mergedCapacity, notes: [t.notes, mergedNotes].filter(Boolean).join('; '), merged_tables: selectedForMerge.join(',') }
        : selectedForMerge.includes(t.id) ? { ...t, status: 'merged', merged_into: primary.id } : t
      ));
    } catch (error) {
      toast.error('Les tables n\'ont pas pu être fusionnées.');
    }
    setMergeMode(false);
    setSelectedForMerge([]);
  };

  const executeSplit = async (tableId) => {
    const table = tables.find(t => t.id === tableId);
    if (!table || !table.merged_tables) return;
    if (!permGuard('update')) return;
    const ids = table.merged_tables.split(',').map(Number);
    try {
      if (window.electronAPI) {
        for (const id of ids) {
          await window.electronAPI.updateTable(id, { status: 'available', merged_into: null });
        }
        await window.electronAPI.updateTable(tableId, {
          capacity: Math.round(table.capacity / ids.length),
          merged_tables: null,
          notes: ''
        });
      }
      setTables(prev => prev.map(t =>
        ids.includes(t.id) ? { ...t, status: 'available', merged_into: null } :
        t.id === tableId ? { ...t, capacity: Math.round(table.capacity / ids.length), merged_tables: null, notes: '' } : t
      ));
    } catch (error) {
      console.error('Error splitting table:', error);
    }
  };

  const startTransfer = (tableId) => {
    if (!permGuard('update')) return;
    setTransferSource(tableId);
    setTransferMode(true);
  };

  const stopTransfer = () => { setTransferMode(false); setTransferSource(null); };

  const executeTransfer = async (targetId) => {
    const source = tables.find(t => t.id === transferSource);
    const target = tables.find(t => t.id === targetId);
    stopTransfer();
    if (!source || !target || source.id === target.id) return;
    try {
      if (orderOf(source)) {
        const result = await window.electronAPI.posTableOrder({ tableNumber: source.table_number, action: 'move', value: target.table_number });
        if (!result?.ok) { toast.error(result?.message || 'Le changement de table a échoué.'); return; }
      } else if (window.electronAPI) {
        await window.electronAPI.updateTable(source.id, { status: 'available', current_order_id: null, waiter: '' });
        await window.electronAPI.updateTable(target.id, { status: 'occupied', current_order_id: source.current_order_id, waiter: source.waiter, notes: source.notes });
      }
      setSelectedId(String(target.id));
      toast.success(`${titleOf(source.table_number)} → ${titleOf(target.table_number)}`);
    } catch {
      toast.error('Le changement de table a échoué.');
    } finally {
      await Promise.all([loadTables(), loadOrders()]);
    }
  };

  const changeOrder = async (table, action, value) => {
    try {
      const result = await window.electronAPI.posTableOrder({ tableNumber: table.table_number, action, value });
      if (!result?.ok) toast.error(result?.message || 'Modification refusée.');
    } catch {
      toast.error('Modification refusée : il faut le droit de modifier les ventes.');
    }
    loadOrders();
  };

  /** Ventes with this table's order on the ticket (a part of it when the bill is split). */
  const openSales = (table, split) => {
    const booking = orderOf(table) ? null : bookingAt(table);
    navigate('/sales', { state: { table: {
      number: table.table_number,
      guests: orderOf(table)?.guests || Number(booking?.guests) || 0,
      ...(booking?.customer_id ? { customer: { id: booking.customer_id, name: booking.customer_name } } : {}),
      ...(split ? { split } : {}),
    } } });
  };

  /** Whose table it is now: the guests who arrived, else the ones expected within the hour (at noon, whoever sits there is not the client of the evening). */
  const bookingAt = (table) => {
    const mine = reservations.filter((r) => r.table_id === table.id && r.reservation_date === localDay())
      .sort((a, b) => String(a.reservation_time).localeCompare(String(b.reservation_time)));
    return (table.status === 'occupied' ? mine.filter((r) => r.status === 'seated').pop() : null) ?? mine.find((r) => r.status === 'confirmed' && isDue(r)) ?? null;
  };

  useEffect(() => {
    if (!mergeMode) setSelectedForMerge([]);
  }, [mergeMode]);

  const openCreateDialog = () => {
    setEditingTable(null);
    setFormData({ table_number: '', capacity: 2, waiter: '', notes: '', zone: zone || '', shape: 'square' });
    setDialogOpen(true);
  };

  const openEditDialog = (table) => {
    setEditingTable(table);
    setFormData({ table_number: table.table_number, capacity: table.capacity, waiter: table.waiter || '', notes: table.notes || '', zone: table.zone || '', shape: table.shape || 'square' });
    setDialogOpen(true);
  };

  const openReservationDialog = (table) => {
    setEditingReservation(null);
    const today = localDay();
    setReservationForm({ table_id: table?.id?.toString() || '', customer_id: null, customer_name: '', customer_phone: '', guests: table?.capacity || 2, reservation_date: today, reservation_time: '19:00', duration_minutes: 120, notes: '' });
    setReservationDialogOpen(true);
  };

  const openReservationEdit = (r) => {
    setEditingReservation(r);
    setReservationForm({ table_id: r.table_id ? String(r.table_id) : '', customer_id: r.customer_id || null, customer_name: r.customer_name || '', customer_phone: r.customer_phone || '', guests: r.guests || 2, reservation_date: r.reservation_date, reservation_time: String(r.reservation_time).slice(0, 5), duration_minutes: r.duration_minutes || 120, notes: r.notes || '' });
    setReservationDialogOpen(true);
  };

  const cancelReservation = async (r) => {
    try {
      await window.electronAPI?.updateReservation(r.id, { status: 'cancelled' });
    } catch (error) {
      toast.error('La réservation n\'a pas pu être annulée.', { description: plainError(error) });
    }
    await Promise.all([loadReservations(), loadTables()]);
  };

  /** The guests are here: their table is occupied. */
  const seatReservation = async (r) => {
    try {
      await window.electronAPI?.updateReservation(r.id, { status: 'seated' });
      if (r.table_id) await window.electronAPI?.updateTableStatus(r.table_id, 'occupied');
    } catch {
      toast.error('L\'arrivée n\'a pas pu être enregistrée.');
    }
    await Promise.all([loadReservations(), loadTables()]);
  };

  const handleReservationSubmit = async (e) => {
    e.preventDefault();
    if (!reservationForm.customer_name.trim()) { toast.error('Choisissez un client'); return; }
    if ( !reservationForm.reservation_date || !reservationForm.reservation_time) return;
    try {
      const data = { ...reservationForm, table_id: reservationForm.table_id ? parseInt(reservationForm.table_id) : null, guests: parseInt(reservationForm.guests) || 2, duration_minutes: parseInt(reservationForm.duration_minutes) || 120 };
      if (editingReservation) {
        if (window.electronAPI) await window.electronAPI.updateReservation(editingReservation.id, data);
        await Promise.all([loadReservations(), loadTables()]);
      } else {
        if (window.electronAPI) {
          await window.electronAPI.addReservation(data);
          await Promise.all([loadReservations(), loadTables()]);
        }
        else {
          setReservations(prev => [...prev, { id: Date.now(), ...data, status: 'confirmed', table_number: tables.find(t => t.id === data.table_id)?.table_number }]);
        }
      }
      setReservationDialogOpen(false);
      setEditingReservation(null);
    } catch (error) {
      toast.error('La réservation n\'a pas pu être enregistrée.', { description: plainError(error) });
    }
  };

  const handleDeleteReservation = async (id) => {
    try {
      if (window.electronAPI) await window.electronAPI.deleteReservation(id);
      setReservations(prev => prev.filter(r => r.id !== id));
      await loadTables();
    } catch (error) {
      toast.error('La réservation n\'a pas pu être supprimée.', { description: plainError(error) });
    }
  };

  const handleZoneSubmit = async (e) => {
    e.preventDefault();
    if (!zoneForm.name.trim()) return;
    try {
      const zoneData = { ...zoneForm, server_id: zoneForm.server_id || null };
      if (editingZone) {
        if (window.electronAPI) await window.electronAPI.updateZone(editingZone.id, zoneData);
        setZones(prev => prev.map(z => z.id === editingZone.id ? { ...z, ...zoneData } : z));
      } else {
        if (window.electronAPI) {
          const result = await window.electronAPI.addZone(zoneData);
          setZones(prev => [...prev, { id: result.id, ...zoneData, sort_order: 0 }]);
        } else {
          setZones(prev => [...prev, { id: Date.now(), ...zoneData, sort_order: 0 }]);
        }
      }
      setZoneDialogOpen(false);
      setEditingZone(null);
      setZoneForm({ name: '', color: '#3B82F6', description: '', server_id: '' });
    } catch (error) {
      toast.error('La zone n\'a pas pu être enregistrée.');
    }
  };

  const handleDeleteZone = async () => {
    if (!zoneToDelete) return;
    try {
      if (window.electronAPI) await window.electronAPI.deleteZone(zoneToDelete.id);
      setZones(prev => prev.filter(z => z.id !== zoneToDelete.id));
      if (zone === zoneToDelete.name) setZoneFilter(null);
      setDeleteZoneDialogOpen(false);
      setZoneToDelete(null);
    } catch (error) {
      console.error('Error deleting zone:', error);
    }
  };

  // The biggest room first: it is the one shown until the waiter picks another.
  const sizeOf = (z) => tables.filter(t => t.zone === z.name).length;
  const shownZones = zones.filter(z => sizeOf(z) > 0).sort((a, b) => sizeOf(b) - sizeOf(a));
  const zone = zoneFilter ?? shownZones[0]?.name ?? ALL_ZONES;
  const orderOf = (table) => orders.find(order => order.tableNumber === table?.table_number);

  const filteredTables = tables.filter(t => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!t.table_number.toLowerCase().includes(q) && !(t.waiter || '').toLowerCase().includes(q) && !(t.notes || '').toLowerCase().includes(q)) return false;
    }
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (zone && (t.zone || '') !== zone) return false;
    return true;
  });

  const statusStats = {
    available: tables.filter(t => t.status === 'available').length,
    occupied: tables.filter(t => t.status === 'occupied').length,
    reserved: tables.filter(t => t.status === 'reserved').length,
    cleaning: tables.filter(t => t.status === 'cleaning').length,
    merged: tables.filter(t => t.status === 'merged').length,
    out_of_service: tables.filter(t => t.status === 'out_of_service').length,
    total: tables.length,
    totalCapacity: tables.reduce((sum, t) => sum + (t.capacity || 0), 0)
  };

  const today = localDay();
  const todayReservations = reservations
    .filter(r => r.reservation_date === today && r.status === 'confirmed')
    .sort((a, b) => String(a.reservation_time).localeCompare(String(b.reservation_time)));
  const nextReservation = (table) => todayReservations.find(r => r.table_id === table.id);
  const pickView = (view) => { setActiveTab(view); setMergeMode(false); stopTransfer(); setPlanMode(false); };

  const floorTables = tables.filter(t => t.status !== 'merged').map(t => {
    const order = orderOf(t);
    const reservation = nextReservation(t);
    const status = t.status === 'out_of_service' ? 'out'
      : order ? (order.billRequested ? 'bill' : 'busy')
        : t.status === 'occupied' ? 'busy'
          : t.status === 'cleaning' ? 'cleaning'
            // A booking for another day leaves the table free today.
            : reservation ? 'reserved' : 'free';
    return {
      id: String(t.id), name: t.table_number, seats: t.capacity || 0, shape: t.shape || 'square', x: t.x ?? 50, y: t.y ?? 50, zone: t.zone || '', status,
      kitchen: order?.kitchen ?? undefined,
      info: order ? money(order.totalCents) : status === 'reserved' && reservation ? String(reservation.reservation_time).slice(0, 5) : undefined,
    };
  });
  const selectedTable = tables.find(t => String(t.id) === selectedId) ?? null;
  const selectedFloor = floorTables.find(t => t.id === selectedId) ?? null;
  const selectedOrder = selectedTable ? orderOf(selectedTable) : null;
  const selectedReservation = selectedTable ? nextReservation(selectedTable) : null;
  const servers = users.filter(u => u.is_server);
  const inRoom = floorTables.filter(t => !zone || t.zone === zone);

  const onFloorSelect = (id) => {
    if (mergeMode) toggleMergeSelect(Number(id));
    else if (transferMode) executeTransfer(Number(id));
    else setSelectedId(id === selectedId ? null : id);
  };
  const pickable = mergeMode ? (t) => t.status !== 'out'
    : transferMode ? (t) => ['free', 'reserved', 'cleaning'].includes(t.status) : undefined;

  const getBulkPreview = () => {
    const { prefix, start, end } = bulkFormData;
    if (start > end) return [];
    return Array.from({ length: Math.min(end - start + 1, 30) }, (_, i) => `${prefix}${start + i}`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const tableMenu = selectedTable ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-10 w-10 shrink-0 p-0" aria-label="Plus d'actions" data-testid="table-menu"><MoreHorizontal className="h-5 w-5" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => openReservationDialog(selectedTable)}><CalendarPlus className="mr-2 h-4 w-4" /> Réserver</DropdownMenuItem>
        {selectedOrder ? (
          <DropdownMenuItem onClick={() => changeOrder(selectedTable, 'bill', !selectedOrder.billRequested)}>
            <Receipt className="mr-2 h-4 w-4" /> {selectedOrder.billRequested ? 'Annuler l\'addition' : 'Addition demandée'}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><UserCircle className="mr-2 h-4 w-4" /> Serveur</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onClick={() => updateTableWaiter(selectedTable.id, '')}>{!selectedTable.waiter ? <Check className="mr-2 h-4 w-4" /> : <span className="mr-2 w-4" />} Aucun</DropdownMenuItem>
            {servers.map(u => {
              const name = u.fullName || u.username;
              return <DropdownMenuItem key={u.id} onClick={() => updateTableWaiter(selectedTable.id, name)}>{selectedTable.waiter === name ? <Check className="mr-2 h-4 w-4" /> : <span className="mr-2 w-4" />} {name}</DropdownMenuItem>;
            })}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {zones.length > 0 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger><Map className="mr-2 h-4 w-4" /> Zone</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {[{ id: 0, name: '' }, ...zones].map(z => (
                <DropdownMenuItem key={z.id} onClick={() => updateTableZone(selectedTable.id, z.name)}>
                  {(selectedTable.zone || '') === z.name ? <Check className="mr-2 h-4 w-4" /> : <span className="mr-2 w-4" />} {z.name || 'Aucune'}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        <DropdownMenuSeparator />
        {selectedReservation && !selectedOrder && canUpdate ? (
          <DropdownMenuItem onClick={() => cancelReservation(selectedReservation)}><X className="mr-2 h-4 w-4" /> Annuler la réservation</DropdownMenuItem>
        ) : null}
        {!selectedOrder && !['available', 'reserved'].includes(selectedTable.status) ? (
          <DropdownMenuItem onClick={() => updateTableStatus(selectedTable.id, 'available')}><Check className="mr-2 h-4 w-4" /> {selectedTable.status === 'out_of_service' ? 'Remettre en service' : 'Libérer'}</DropdownMenuItem>
        ) : null}
        {!selectedOrder && ['available', 'reserved'].includes(selectedTable.status) ? (
          <DropdownMenuItem onClick={() => updateTableStatus(selectedTable.id, 'occupied')}><Utensils className="mr-2 h-4 w-4" /> Marquer occupée</DropdownMenuItem>
        ) : null}
        {!selectedOrder && selectedTable.status !== 'cleaning' ? (
          <DropdownMenuItem onClick={() => updateTableStatus(selectedTable.id, 'cleaning')}><Sparkles className="mr-2 h-4 w-4" /> À nettoyer</DropdownMenuItem>
        ) : null}
        {!selectedOrder && selectedTable.status !== 'out_of_service' ? (
          <DropdownMenuItem onClick={() => updateTableStatus(selectedTable.id, 'out_of_service')}><AlertTriangle className="mr-2 h-4 w-4" /> Hors service</DropdownMenuItem>
        ) : null}
        {selectedTable.merged_tables ? (
          <DropdownMenuItem onClick={() => executeSplit(selectedTable.id)}><Split className="mr-2 h-4 w-4" /> Séparer les tables</DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => openEditDialog(selectedTable)}><Edit2 className="mr-2 h-4 w-4" /> Modifier la table</DropdownMenuItem>
        {canDelete ? (
          <DropdownMenuItem className="text-destructive" disabled={Boolean(selectedOrder)} onClick={() => { setTableToDelete(selectedTable); setDeleteDialogOpen(true); }}><Trash2 className="mr-2 h-4 w-4" /> Supprimer</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  const reservationRows = (list) => list.map(r => (
    <li key={r.id} className="flex items-center gap-3 border-t py-2.5 first:border-t-0">
      <span className="w-12 font-semibold tabular-nums">{String(r.reservation_time).slice(0, 5)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{r.customer_name}</span>
        <span className="block text-sm text-muted-foreground">{r.guests} pers.{r.table_number ? ` · ${titleOf(r.table_number)}` : ''}</span>
      </span>
      <Button variant="outline" size="sm" className="h-9" onClick={() => seatReservation(r)}>Arrivée</Button>
    </li>
  ));

  const panel = selectedTable && selectedFloor ? (
    <FloorPanel
      title={titleOf(selectedTable.table_number)}
      status={selectedFloor.status}
      menu={tableMenu}
      meta={[
        selectedOrder?.guests ? `${selectedOrder.guests} couvert${selectedOrder.guests > 1 ? 's' : ''}` : `${selectedTable.capacity} place${selectedTable.capacity > 1 ? 's' : ''}`,
        selectedOrder?.createdAt ? `depuis ${clockOf(selectedOrder.createdAt)}` : '',
        selectedTable.waiter,
      ].filter(Boolean).join(' · ')}
      lines={selectedOrder?.lines.map((line, index) => ({ id: `${line.productId}-${index}`, quantity: line.unit ? quantityText(line.quantity, line.unit) : line.quantity, name: line.detail ? `${line.name} (${line.detail})` : line.name, amount: money(lineCents(line)) }))}
      emptyText={selectedOrder ? undefined : selectedFloor.status === 'out' ? 'Table hors service' : 'Aucune commande en cours'}
      total={selectedOrder ? money(selectedOrder.totalCents) : undefined}
      actions={selectedFloor.status === 'out' ? [
        { id: 'restore', label: 'Remettre en service', icon: Check, primary: true, onClick: () => updateTableStatus(selectedTable.id, 'available') },
      ] : selectedOrder ? [
        { id: 'add', label: 'Ajouter des articles', icon: Plus, disabled: !salesPerms.canCreate, onClick: () => openSales(selectedTable) },
        { id: 'move', label: 'Changer de table', half: true, disabled: !salesPerms.canUpdate, onClick: () => startTransfer(selectedTable.id) },
        { id: 'split', label: 'Diviser', half: true, disabled: !salesPerms.canCreate, onClick: () => setSplitPart({}) },
        { id: 'pay', label: `Encaisser ${money(selectedOrder.totalCents)}`, primary: true, disabled: !salesPerms.canCreate, onClick: () => openSales(selectedTable) },
      ] : [
        ...(selectedFloor.status === 'cleaning' ? [{ id: 'clean', label: 'Table propre', icon: Check, onClick: () => updateTableStatus(selectedTable.id, 'available') }] : []),
        ...(selectedReservation ? [{ id: 'seat', label: `${selectedReservation.customer_name} est arrivé(e)`, icon: Check, onClick: () => seatReservation(selectedReservation) }] : []),
        { id: 'reserve', label: 'Réserver', icon: CalendarPlus, onClick: () => openReservationDialog(selectedTable) },
        { id: 'open', label: 'Prendre la commande', primary: true, disabled: !salesPerms.canCreate, onClick: () => openSales(selectedTable) },
      ]}
    >
      {selectedTable.notes ? <p className="mb-2 rounded-lg bg-warning-soft p-2.5 text-sm">{selectedTable.notes}</p> : null}
      {selectedReservation ? (
        <p className="mb-2 rounded-lg bg-primary-soft p-2.5 text-sm">
          Réservée à {String(selectedReservation.reservation_time).slice(0, 5)} · {selectedReservation.customer_name}, {selectedReservation.guests} pers.
          {selectedReservation.customer_phone ? ` · ${selectedReservation.customer_phone}` : ''}
        </p>
      ) : null}
      {selectedOrder ? <KitchenState order={selectedOrder} className="mb-2" /> : null}
      {selectedOrder ? (
        <div className="flex items-center justify-between py-1 text-sm">
          <span className="text-muted-foreground">Couverts</span>
          <span className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 w-9 p-0" aria-label="Un couvert de moins" disabled={selectedOrder.guests <= 0} onClick={() => changeOrder(selectedTable, 'guests', selectedOrder.guests - 1)}><Minus className="h-4 w-4" /></Button>
            <span className="w-6 text-center font-semibold tabular-nums" data-testid="table-guests">{selectedOrder.guests}</span>
            <Button variant="outline" size="sm" className="h-9 w-9 p-0" aria-label="Un couvert de plus" onClick={() => changeOrder(selectedTable, 'guests', selectedOrder.guests + 1)}><Plus className="h-4 w-4" /></Button>
          </span>
        </div>
      ) : null}
    </FloorPanel>
  ) : (
    <FloorPanel
      title={zone || 'Toute la salle'}
      meta={`${inRoom.filter(t => t.status === 'free').length} libres sur ${inRoom.length} · ${money(tables.filter(t => !zone || t.zone === zone).reduce((sum, t) => sum + (orderOf(t)?.totalCents ?? 0), 0))} en cours`}
      emptyText={todayReservations.length ? undefined : 'Touchez une table pour voir sa commande'}
      actions={[{ id: 'reserve', label: 'Nouvelle réservation', icon: CalendarPlus, onClick: () => openReservationDialog(null) }]}
    >
      {todayReservations.length ? (
        <>
          <p className="pb-1 pt-2 text-sm font-semibold">Réservations du jour</p>
          <ul>{reservationRows(todayReservations)}</ul>
        </>
      ) : null}
    </FloorPanel>
  );

  const banner = mergeMode || transferMode || planMode ? (
    <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary-soft px-4 py-2.5 text-sm font-medium text-primary-text" data-testid="floor-banner">
      <span className="flex-1">
        {planMode ? 'Glissez les tables pour dessiner votre salle. Tout est enregistré au fur et à mesure.'
          : transferMode ? `Touchez la table libre où installer ${titleOf(tables.find(t => t.id === transferSource)?.table_number ?? '')}.`
            : selectedForMerge.length < 2 ? 'Touchez les tables à réunir (2 au moins).' : `${selectedForMerge.length} tables choisies.`}
      </span>
      {mergeMode ? <Button size="sm" disabled={selectedForMerge.length < 2} onClick={executeMerge}><Merge className="mr-1.5 h-4 w-4" /> Réunir</Button> : null}
      <Button size="sm" variant="outline" onClick={() => { setMergeMode(false); stopTransfer(); setPlanMode(false); }}>{planMode ? 'Terminer' : 'Annuler'}</Button>
    </div>
  ) : null;

  const viewBar = (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <div className="flex rounded-xl border bg-card p-1" role="tablist" aria-label="Affichage">
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            title={label}
            data-testid={`tables-view-${id}`}
            onClick={() => pickView(id)}
            className={`flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors ${activeTab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
          >
            <Icon className="h-4 w-4" /> <span className={activeTab === id ? '' : 'hidden xl:inline'}>{label}</span>
          </button>
        ))}
      </div>
      {canCreate || canUpdate ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11 rounded-xl" data-testid="tables-setup"><MoreHorizontal className="mr-1.5 h-4 w-4" /> Gérer</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {canCreate ? <DropdownMenuItem onClick={openCreateDialog}><Plus className="mr-2 h-4 w-4" /> Nouvelle table</DropdownMenuItem> : null}
            {canCreate ? <DropdownMenuItem onClick={() => { setBulkFormData(form => ({ ...form, zone: zone || '' })); setBulkDialogOpen(true); }}><Layers className="mr-2 h-4 w-4" /> Plusieurs tables</DropdownMenuItem> : null}
            <DropdownMenuItem onClick={() => setZoneDialogOpen(true)}><Map className="mr-2 h-4 w-4" /> Zones de la salle</DropdownMenuItem>
            {canUpdate ? <DropdownMenuSeparator /> : null}
            {canUpdate ? <DropdownMenuItem onClick={() => { pickView('floor'); setSelectedId(null); setPlanMode(true); }}><Move className="mr-2 h-4 w-4" /> Modifier le plan</DropdownMenuItem> : null}
            {canUpdate ? <DropdownMenuItem onClick={() => { pickView('floor'); setSelectedId(null); setMergeMode(true); }}><Merge className="mr-2 h-4 w-4" /> Réunir des tables</DropdownMenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );

  const th = 'px-4 py-3 text-left text-sm font-medium text-muted-foreground';
  const splitLines = selectedOrder?.lines ?? [];
  const splitTotal = splitPart ? splitLines.reduce((sum, line) => sum + lineCents({ unitPriceCents: line.unitPriceCents, quantity: splitPart[line.productId] || 0 }), 0) : 0;

  return (
    <>
      <div className={activeTab === 'floor' ? 'h-full min-h-[460px]' : 'space-y-4'} data-testid="tables-page">
        {activeTab === 'floor' ? (
          <FloorPlan
            tables={floorTables}
            zones={shownZones.map(z => ({ id: String(z.id), name: z.name }))}
            zone={zone}
            onZone={(next) => { setZoneFilter(next); if (!mergeMode && !transferMode) setSelectedId(null); }}
            selectedId={selectedId}
            onSelect={onFloorSelect}
            showSeats={floorProps.showSeats !== false}
            columns={Number(floorProps.columns) || 6}
            editing={planMode}
            onMove={moveTables}
            picked={mergeMode ? selectedForMerge.map(String) : undefined}
            pickable={pickable}
            actions={viewBar}
            banner={banner}
            panel={mergeMode || planMode ? undefined : panel}
            empty={tables.length === 0 ? (
              <div className="flex flex-col items-center gap-3">
                <p className="text-lg font-semibold text-foreground">Dessinez votre salle</p>
                <p className="max-w-sm">Créez vos tables en une fois, puis placez-les comme dans votre restaurant.</p>
                {canCreate ? <Button className="h-11" onClick={() => setBulkDialogOpen(true)}><Layers className="mr-2 h-4 w-4" /> Créer mes tables</Button> : null}
              </div>
            ) : undefined}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="mr-auto text-2xl font-bold">{activeTab === 'list' ? 'Toutes les tables' : activeTab === 'reservations' ? 'Réservations' : 'Statistiques des tables'}</h1>
            {activeTab === 'reservations' ? <Button className="h-11 rounded-xl" onClick={() => openReservationDialog(null)}><Plus className="mr-1.5 h-4 w-4" /> Nouvelle réservation</Button> : null}
            {viewBar}
          </div>
        )}

        {activeTab === 'list' ? (
          <>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[220px] max-w-sm flex-1">
                <Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Rechercher une table, un serveur…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="h-11 pl-9" />
              </div>
              <Select value={zone || 'all'} onValueChange={(v) => setZoneFilter(v === 'all' ? ALL_ZONES : v)}>
                <SelectTrigger className="h-11 w-[170px]"><SelectValue placeholder="Zone" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les zones</SelectItem>
                  {zones.map(z => <SelectItem key={z.id} value={z.name}>{z.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-11 w-[170px]"><SelectValue placeholder="Statut" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  {VALID_STATUSES.map(status => <SelectItem key={status} value={status}>{STATUS_LABEL[status]} ({statusStats[status] || 0})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full">
                <thead><tr><th className={th}>Table</th><th className={th}>Places</th><th className={th}>Statut</th><th className={th}>Commande</th><th className={th}>Zone</th><th className={th}>Serveur</th><th className={th}>Notes</th><th /></tr></thead>
                <tbody>
                  {filteredTables.length === 0 ? (
                    <tr><td colSpan={8} className="p-10 text-center text-muted-foreground">Aucune table trouvée</td></tr>
                  ) : filteredTables.map((table) => (
                    <tr key={table.id} className="border-t hover:bg-muted/40">
                      <td className="px-4 py-2.5 font-semibold">{table.table_number}</td>
                      <td className="px-4 py-2.5">{table.capacity}</td>
                      <td className="px-4 py-2.5"><Badge className={STATUS_BADGE[table.status]}>{STATUS_LABEL[table.status] || table.status}</Badge></td>
                      <td className="px-4 py-2.5 font-medium tabular-nums">{orderOf(table) ? money(orderOf(table).totalCents) : '—'}</td>
                      <td className="px-4 py-2.5">{table.zone || '—'}</td>
                      <td className="px-4 py-2.5">{table.waiter || '—'}</td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 text-muted-foreground">{table.notes || '—'}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button variant="outline" size="sm" className="h-10" onClick={() => { setZoneFilter(table.zone && shownZones.some(z => z.name === table.zone) ? table.zone : ALL_ZONES); setSelectedId(String(table.id)); pickView('floor'); }}>Ouvrir</Button>
                          {canUpdate ? <Button variant="ghost" size="sm" className="h-10 w-10 p-0" aria-label="Modifier" onClick={() => openEditDialog(table)}><Edit2 className="h-4 w-4" /></Button> : null}
                          {canDelete ? <Button variant="ghost" size="sm" className="h-10 w-10 p-0 text-destructive" aria-label="Supprimer" disabled={Boolean(orderOf(table))} onClick={() => { setTableToDelete(table); setDeleteDialogOpen(true); }}><Trash2 className="h-4 w-4" /></Button> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {activeTab === 'reservations' ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full">
              <thead><tr><th className={th}>Date</th><th className={th}>Heure</th><th className={th}>Client</th><th className={th}>Personnes</th><th className={th}>Table</th><th className={th}>Statut</th><th /></tr></thead>
              <tbody>
                {reservations.length === 0 ? (
                  <tr><td colSpan={7} className="p-10 text-center text-muted-foreground">Aucune réservation. Les réservations du jour s'affichent aussi sur le plan.</td></tr>
                ) : reservations.map((r) => (
                  <tr key={r.id} className="border-t hover:bg-muted/40">
                    <td className="px-4 py-2.5">{r.reservation_date === today ? 'Aujourd\'hui' : String(r.reservation_date).split('-').reverse().join('/')}</td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums">{String(r.reservation_time).slice(0, 5)}</td>
                    <td className="px-4 py-2.5"><div className="font-medium">{r.customer_name}</div>{r.customer_phone ? <div className="text-sm text-muted-foreground">{r.customer_phone}</div> : null}</td>
                    <td className="px-4 py-2.5">{r.guests}</td>
                    <td className="px-4 py-2.5">{r.table_number || <span className="text-muted-foreground">À choisir</span>}</td>
                    <td className="px-4 py-2.5"><Badge className={(RESERVATION[r.status] ?? {}).className ?? 'bg-warning-soft text-warning'}>{(RESERVATION[r.status] ?? {}).label ?? 'Absente'}</Badge></td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        {r.status === 'confirmed' ? <Button variant="outline" size="sm" className="h-10" onClick={() => seatReservation(r)}>Arrivée</Button> : null}
                        <Button variant="ghost" size="sm" className="h-10 w-10 p-0" aria-label="Modifier" onClick={() => openReservationEdit(r)}><Edit2 className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" className="h-10 w-10 p-0 text-destructive" aria-label="Supprimer" onClick={() => handleDeleteReservation(r.id)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {activeTab === 'stats' ? (
          <>
            <div className="flex flex-wrap gap-3">
              <Stat label="Tables" value={statusStats.total} hint={`${statusStats.totalCapacity} places`} />
              <Stat label="Occupation" value={`${statusStats.total > 0 ? Math.round((floorTables.filter(t => t.status === 'busy' || t.status === 'bill').length / statusStats.total) * 100) : 0} %`} hint={`${floorTables.filter(t => t.status === 'busy' || t.status === 'bill').length} tables occupées`} />
              <Stat label="En cours" value={money(orders.reduce((sum, order) => sum + order.totalCents, 0))} hint={`${orders.length} commande${orders.length > 1 ? 's' : ''}`} />
              <Stat label="Réservations du jour" value={todayReservations.length} hint={`${todayReservations.reduce((sum, r) => sum + (Number(r.guests) || 0), 0)} personnes`} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border bg-card p-5">
                <h2 className="mb-4 font-semibold">Par zone</h2>
                {zones.length === 0 ? <p className="text-sm text-muted-foreground">Aucune zone définie</p> : zones.map(z => {
                  const count = tables.filter(t => t.zone === z.name).length;
                  return (
                    <div key={z.id} className="flex items-center gap-3 py-2">
                      <span className="w-32 truncate font-medium">{z.name}</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${tables.length ? (count / tables.length) * 100 : 0}%` }} /></span>
                      <span className="w-20 text-right text-sm text-muted-foreground">{count} tables</span>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-xl border bg-card p-5">
                <h2 className="mb-4 font-semibold">Par nombre de places</h2>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(tables.reduce((acc, t) => { acc[t.capacity] = (acc[t.capacity] || 0) + 1; return acc; }, {})).sort(([a], [b]) => a - b).map(([cap, count]) => (
                    <div key={cap} className="flex items-center gap-2 rounded-lg border px-3 py-2"><Users className="h-4 w-4 text-muted-foreground" /><span className="font-medium">{cap} pers.</span><Badge variant="secondary">{count}</Badge></div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : null}

        {/* Split the bill: what this guest pays now */}
        <Dialog open={Boolean(splitPart && selectedOrder)} onOpenChange={(open) => { if (!open) setSplitPart(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Diviser l'addition</DialogTitle>
              <DialogDescription>Choisissez ce qui est payé maintenant. Le reste attend sur la table.</DialogDescription>
            </DialogHeader>
            <ul className="max-h-[50vh] overflow-auto">
              {splitLines.map((line) => {
                const count = splitPart?.[line.productId] || 0;
                const change = (next) => setSplitPart(prev => ({ ...prev, [line.productId]: Math.max(0, Math.min(line.quantity, next)) }));
                return (
                  <li key={line.productId} className="flex items-center gap-3 border-t py-2 first:border-t-0">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{line.name}</span>{line.detail ? <span className="block text-sm text-muted-foreground">{line.detail}</span> : null}<span className="text-sm text-muted-foreground">{money(line.unitPriceCents)}{perUnit(line.unit)}</span></span>
                    <Button variant="outline" className="h-11 w-11 p-0" aria-label={`Un ${line.name} de moins`} disabled={count === 0} onClick={() => change(line.unit ? 0 : count - 1)}><Minus className="h-4 w-4" /></Button>
                    <span className="min-w-12 text-center font-semibold tabular-nums">{line.unit ? quantityText(count, line.unit) : `${count} / ${line.quantity}`}</span>
                    <Button variant="outline" className="h-11 w-11 p-0" aria-label={`Un ${line.name} de plus`} disabled={count >= line.quantity} onClick={() => change(line.unit ? line.quantity : count + 1)}><Plus className="h-4 w-4" /></Button>
                  </li>
                );
              })}
            </ul>
            <DialogFooter>
              <Button variant="outline" className="h-12" onClick={() => setSplitPart(null)}>Annuler</Button>
              <Button
                className="h-12"
                data-testid="split-pay"
                disabled={splitTotal === 0}
                onClick={() => openSales(selectedTable, splitLines.filter(line => splitPart[line.productId] > 0).map(line => ({ productId: line.productId, quantity: splitPart[line.productId] })))}
              >
                Encaisser {money(splitTotal)}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Table Dialog */}
        <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Supprimer cette table ?</AlertDialogTitle>
              <AlertDialogDescription>
                La table <b>{tableToDelete?.table_number}</b> sera définitivement supprimée. Cette action est irréversible.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteTable} className="bg-destructive hover:bg-destructive/90">Supprimer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Add/Edit Table Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingTable ? 'Modifier la table' : 'Nouvelle table'}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Numéro *</Label>
                  <Input value={formData.table_number} onChange={(e) => setFormData({ ...formData, table_number: e.target.value })} required placeholder="T1" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Capacité</Label>
                  <Input type="number" value={formData.capacity} onChange={(e) => setFormData({ ...formData, capacity: parseInt(e.target.value) || 2 })} min="1" max="50" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Zone</Label>
                <Select value={formData.zone || 'none'} onValueChange={(v) => setFormData({ ...formData, zone: v === 'none' ? '' : v })}>
                  <SelectTrigger><SelectValue placeholder="Aucune" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Aucune zone</SelectItem>
                    {zones.map(z => <SelectItem key={z.id} value={z.name}>{z.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Serveur attitré</Label>
                <Select value={formData.waiter || 'none'} onValueChange={(v) => setFormData({ ...formData, waiter: v === 'none' ? '' : v })}>
                  <SelectTrigger><SelectValue placeholder="Aucun" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Aucun serveur</SelectItem>
                    {users.filter(u => u.is_server).map(u => (
                      <SelectItem key={u.id} value={u.fullName || u.username}>{u.fullName || u.username}</SelectItem>
                    ))}
                    {users.filter(u => u.is_server).length === 0 && <SelectItem value="none" disabled>Aucun serveur configuré</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Forme</Label>
                <div className="flex gap-2 flex-wrap">
                  {SHAPES.map(s => (
                    <Button key={s.value} type="button" variant={formData.shape === s.value ? 'default' : 'outline'} size="sm" className="h-10 px-3" onClick={() => setFormData({ ...formData, shape: s.value })}>
                      {s.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Notes</Label>
                <Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} placeholder="Allergies, préférences..." rows={2} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
                <Button type="submit">{editingTable ? 'Enregistrer' : 'Créer'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Bulk Add Dialog */}
        <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Layers className="h-5 w-5" /> Créer plusieurs tables</DialogTitle>
              <DialogDescription>Numérotées à la suite, dans la même zone</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleBulkSubmit} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1.5"><Label>Préfixe</Label><Input value={bulkFormData.prefix} onChange={(e) => setBulkFormData({ ...bulkFormData, prefix: e.target.value })} /></div>
                <div className="grid gap-1.5"><Label>Début</Label><Input type="number" value={bulkFormData.start} onChange={(e) => setBulkFormData({ ...bulkFormData, start: parseInt(e.target.value) || 1 })} min="1" /></div>
                <div className="grid gap-1.5"><Label>Fin</Label><Input type="number" value={bulkFormData.end} onChange={(e) => setBulkFormData({ ...bulkFormData, end: parseInt(e.target.value) || 10 })} min="1" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5"><Label>Capacité</Label><Input type="number" value={bulkFormData.capacity} onChange={(e) => setBulkFormData({ ...bulkFormData, capacity: parseInt(e.target.value) || 4 })} min="1" max="50" /></div>
                <div className="grid gap-1.5">
                  <Label>Zone</Label>
                  <Select value={bulkFormData.zone || 'none'} onValueChange={(v) => setBulkFormData({ ...bulkFormData, zone: v === 'none' ? '' : v })}>
                    <SelectTrigger><SelectValue placeholder="Aucune" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Aucune</SelectItem>
                      {zones.map(z => <SelectItem key={z.id} value={z.name}>{z.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Serveur attitré</Label>
                <Select value={bulkFormData.waiter || 'none'} onValueChange={(v) => setBulkFormData({ ...bulkFormData, waiter: v === 'none' ? '' : v })}>
                  <SelectTrigger><SelectValue placeholder="Aucun" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Aucun serveur</SelectItem>
                    {users.filter(u => u.is_server).map(u => (
                      <SelectItem key={u.id} value={u.fullName || u.username}>{u.fullName || u.username}</SelectItem>
                    ))}
                    {users.filter(u => u.is_server).length === 0 && <SelectItem value="none" disabled>Aucun serveur configuré</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Forme</Label>
                <div className="flex gap-2 flex-wrap">
                  {SHAPES.map(s => (
                    <Button key={s.value} type="button" variant={bulkFormData.shape === s.value ? 'default' : 'outline'} size="sm" className="h-10 px-3" onClick={() => setBulkFormData({ ...bulkFormData, shape: s.value })}>
                      {s.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Notes</Label>
                <Textarea value={bulkFormData.notes} onChange={(e) => setBulkFormData({ ...bulkFormData, notes: e.target.value })} placeholder="Notes communes à toutes les tables..." rows={2} />
              </div>
              <div className="p-3 bg-muted/50 rounded-lg border">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  Aperçu — {bulkFormData.end - bulkFormData.start + 1} table(s)
                </p>
                <div className="flex flex-wrap gap-1">
                  {getBulkPreview().map((name, i) => (
                    <span key={i} className="px-2 py-0.5 bg-card border rounded text-xs font-mono">{name}</span>
                  ))}
                  {bulkFormData.end - bulkFormData.start + 1 > 30 && (
                    <span className="px-2 py-0.5 text-xs text-muted-foreground">+{bulkFormData.end - bulkFormData.start - 29} autres...</span>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setBulkDialogOpen(false)}>Annuler</Button>
                <Button type="submit">Créer {bulkFormData.end - bulkFormData.start + 1} tables</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Reservation Dialog */}
        <CustomerPickerDialog
          open={pickingCustomer}
          api={window.electronAPI}
          hint="La réservation sera dans sa fiche."
          onPick={(customer) => { setReservationForm((now) => ({ ...now, customer_id: customer.id, customer_name: customer.name, customer_phone: customer.phone || '' })); setPickingCustomer(false); }}
          onClose={() => setPickingCustomer(false)}
        />
        <Dialog open={reservationDialogOpen && !pickingCustomer} onOpenChange={setReservationDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingReservation ? 'Modifier réservation' : 'Nouvelle réservation'}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleReservationSubmit} className="space-y-4">
              {withCustomers ? (
                <div className="grid gap-1.5">
                  <Label>Client *</Label>
                  <Button type="button" variant="outline" className="h-11 justify-start" data-testid="reservation-customer" onClick={() => setPickingCustomer(true)}>
                    <UserCircle className="mr-2 h-4 w-4" />
                    <span className="truncate">{reservationForm.customer_name ? [reservationForm.customer_name, reservationForm.customer_phone].filter(Boolean).join(', ') : 'Choisir un client'}</span>
                  </Button>
                </div>
              ) : null}
              <div className={withCustomers ? 'hidden' : 'grid gap-1.5'}>
                <Label>Nom du client *</Label>
                <Input value={reservationForm.customer_name} onChange={(e) => setReservationForm({ ...reservationForm, customer_name: e.target.value })} required={!withCustomers} placeholder="Nom complet" />
              </div>
              <div className={withCustomers ? 'grid' : 'grid grid-cols-2 gap-3'}>
                <div className={withCustomers ? 'hidden' : 'grid gap-1.5'}>
                  <Label>Téléphone</Label>
                  <Input value={reservationForm.customer_phone} onChange={(e) => setReservationForm({ ...reservationForm, customer_phone: e.target.value })} placeholder="06..." />
                </div>
                <div className="grid gap-1.5">
                  <Label>Convives</Label>
                  <Input type="number" value={reservationForm.guests} onChange={(e) => setReservationForm({ ...reservationForm, guests: e.target.value })} min="1" max="50" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Table</Label>
                <Select value={reservationForm.table_id || 'none'} onValueChange={(v) => setReservationForm({ ...reservationForm, table_id: v === 'none' ? '' : v })}>
                  <SelectTrigger><SelectValue placeholder="Non assignée" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Non assignée</SelectItem>
                    {tables.filter(t => t.status !== 'out_of_service').map(t => (
                      <SelectItem key={t.id} value={t.id.toString()}>{t.table_number} ({t.capacity} pers.)</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Date *</Label>
                  <Input type="date" value={reservationForm.reservation_date} onChange={(e) => setReservationForm({ ...reservationForm, reservation_date: e.target.value })} required />
                </div>
                <div className="grid gap-1.5">
                  <Label>Heure *</Label>
                  <Input type="time" value={reservationForm.reservation_time} onChange={(e) => setReservationForm({ ...reservationForm, reservation_time: e.target.value })} required />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Durée (minutes)</Label>
                <Input type="number" value={reservationForm.duration_minutes} onChange={(e) => setReservationForm({ ...reservationForm, duration_minutes: e.target.value })} min="30" step="30" />
              </div>
              <div className="grid gap-1.5">
                <Label>Notes</Label>
                <Textarea value={reservationForm.notes} onChange={(e) => setReservationForm({ ...reservationForm, notes: e.target.value })} placeholder="Occasions spéciales, allergies..." rows={2} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReservationDialogOpen(false)}>Annuler</Button>
                <Button type="submit">{editingReservation ? 'Enregistrer' : 'Réserver'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Zone Management Dialog */}
        <Dialog open={zoneDialogOpen} onOpenChange={setZoneDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Map className="h-5 w-5" /> Gestion des zones</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {/* Zone list */}
              <ScrollArea className="max-h-[200px]">
                <div className="space-y-2">
                  {zones.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">Aucune zone définie</p>
                  ) : zones.map(zone => (
                    <div key={zone.id} className="flex items-center gap-3 p-2 border rounded-lg">
                      <div className="w-4 h-4 rounded-full" style={{ backgroundColor: zone.color }} />
                      <div className="flex-1">
                        <span className="text-sm font-medium">{zone.name}</span>
                        {zone.description && <p className="text-xs text-muted-foreground">{zone.description}</p>}
                        {zone.server_id && (() => {
                          const srv = users.find(u => u.id === zone.server_id);
                          return srv ? <p className="text-[10px] text-warning">Serveur: {srv.fullName || srv.username}</p> : null;
                        })()}
                      </div>
                      <Badge variant="secondary">{tables.filter(t => t.zone === zone.name).length}</Badge>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { setEditingZone(zone); setZoneForm({ name: zone.name, color: zone.color, description: zone.description || '', server_id: zone.server_id || '' }); }}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive" onClick={() => { setZoneToDelete(zone); setDeleteZoneDialogOpen(true); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </ScrollArea>

              {/* Add/edit zone form */}
              <div className="border-t pt-3">
                <p className="text-xs font-medium text-muted-foreground mb-2">{editingZone ? 'Modifier la zone' : 'Ajouter une zone'}</p>
                <form onSubmit={handleZoneSubmit} className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2 grid gap-1.5">
                      <Label>Nom</Label>
                      <Input value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} required placeholder="Ex: Terrasse" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Couleur</Label>
                      <div className="flex gap-2">
                        <input type="color" value={zoneForm.color} onChange={(e) => setZoneForm({ ...zoneForm, color: e.target.value })} className="w-10 h-9 rounded border cursor-pointer" />
                        <Input value={zoneForm.color} onChange={(e) => setZoneForm({ ...zoneForm, color: e.target.value })} className="flex-1 text-xs font-mono" />
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <Label>Description</Label>
                    <Input value={zoneForm.description} onChange={(e) => setZoneForm({ ...zoneForm, description: e.target.value })} placeholder="Optionnel" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>Serveur assigné</Label>
                    <Select value={zoneForm.server_id || 'none'} onValueChange={(v) => setZoneForm({ ...zoneForm, server_id: v === 'none' ? '' : v })}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Aucun" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Aucun serveur</SelectItem>
                        {users.filter(u => u.is_server).map(u => (
                          <SelectItem key={u.id} value={String(u.id)}>{u.fullName || u.username}</SelectItem>
                        ))}
                        {users.filter(u => u.is_server).length === 0 && <SelectItem value="none" disabled>Aucun serveur configuré</SelectItem>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm">{editingZone ? 'Enregistrer' : 'Ajouter'}</Button>
                    {editingZone && (
                      <Button type="button" size="sm" variant="outline" onClick={() => { setEditingZone(null); setZoneForm({ name: '', color: '#3B82F6', description: '', server_id: '' }); }}>Annuler</Button>
                    )}
                  </div>
                </form>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Zone Dialog */}
        <AlertDialog open={deleteZoneDialogOpen} onOpenChange={setDeleteZoneDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Supprimer cette zone ?</AlertDialogTitle>
              <AlertDialogDescription>
                La zone <b>{zoneToDelete?.name}</b> sera supprimée. Les tables dans cette zone ne seront pas supprimées mais perdront leur assignation de zone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteZone} className="bg-destructive hover:bg-destructive/90">Supprimer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}
