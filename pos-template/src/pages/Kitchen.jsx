import { fromDb } from '../lib/dbTime';
import { printHtml, receiptHtml } from '../lib/receiptPrint';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ChefHat, Clock, Play, Check, AlertTriangle, Printer, Eye, X, Maximize2, Minimize2,
  Search, Filter, Volume2, VolumeX, RotateCcw, ArrowRight, Users, Timer, TrendingUp,
  ChevronDown, Trash2, ArrowUpCircle, CheckCircle2, CircleDot, Ban, Loader2,
  MapPin, Hash, Utensils, History, BarChart3, Download, ChevronLeft, ChevronRight,
  Calendar, SlidersHorizontal, ClipboardCheck, GripVertical, Square, CheckSquare,
  User, Package, Zap, Activity, PackageCheck, Send, Plus, Settings
} from 'lucide-react';
import { POSConfiguration } from '../lib/POSConfiguration';
import { useAppConfig } from '../hooks/useAppConfig';
import { useToast } from '../hooks/use-toast';
import { usePermissions } from '../contexts/PermissionsContext';
import { getCurrencySymbol } from '../utils/currency';
import { PageTabs, SearchField } from '../components/PageKit';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Separator } from '../components/ui/separator';
import { ScrollArea } from '../components/ui/scroll-area';
import { Switch } from '../components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '../components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '../components/ui/sheet';
import { quantityText } from '../lib/units';
import { tr, getLocale } from '@/lib/i18n';

const VALID_STATUSES = ['pending', 'preparing', 'ready', 'served', 'completed', 'cancelled'];

const STATUS_CONFIG = {
  pending:   { label: tr('En attente'), color: 'bg-warning', textColor: 'text-warning', border: 'border-warning/30', ring: 'ring-warning/30', next: 'preparing', nextLabel: tr('Commencer'), nextIcon: Play },
  preparing: { label: tr('En cours'),   color: 'bg-primary',  textColor: 'text-primary-text',  border: 'border-primary/30',  ring: 'ring-ring/30',  next: 'ready',     nextLabel: tr('Prêt'),      nextIcon: Check },
  ready:     { label: tr('Prêt'),       color: 'bg-success', textColor: 'text-success', border: 'border-success/30', ring: 'ring-success/30', next: 'served',    nextLabel: tr('Servi'),     nextIcon: Check },
  served:    { label: tr('Servi'),      color: 'bg-success',  textColor: 'text-success',  border: 'border-success/30',  ring: 'ring-success/30',  next: 'completed', nextLabel: tr('Terminé'),  nextIcon: Check },
  completed: { label: tr('Terminé'),    color: 'bg-border',   textColor: 'text-muted-foreground',   border: 'border-border',   ring: 'ring-border',   next: null, nextLabel: null, nextIcon: null },
  cancelled: { label: tr('Annulé'),     color: 'bg-destructive',    textColor: 'text-destructive',    border: 'border-destructive/30',    ring: 'ring-destructive/30',    next: null, nextLabel: null, nextIcon: null },
};

const PRIORITY_MAP = {
  low:    { label: tr('Faible'),  icon: CircleDot, color: 'text-muted-foreground',    bg: 'bg-muted',  border: 'border-border' },
  normal: { label: tr('Normal'),  icon: ArrowRight, color: 'text-primary-text',   bg: 'bg-primary-soft',  border: 'border-primary/30' },
  high:   { label: tr('Haute'),   icon: ArrowUpCircle, color: 'text-warning', bg: 'bg-warning-soft', border: 'border-warning/30' },
  urgent: { label: tr('Urgente'), icon: AlertTriangle, color: 'text-destructive',  bg: 'bg-destructive-soft',   border: 'border-destructive' },
};

const DEPT_ICONS = {
  cuisine: '🍳', bar: '🍸', cafeteria: '☕', pâtisserie: '🍰',
  patisserie: '🍰', boulangerie: '🍞', grill: '🔥', pizza: '🍕', salades: '🥗',
};

const KITCHEN_STATUS_MAP = {
  order_received: { label: tr('En attente'), color: 'bg-warning-soft text-warning border-warning/30', icon: Clock },
  preparing:      { label: tr('En cours'),   color: 'bg-primary-soft text-primary-text border-primary/30',   icon: Play },
  ready:          { label: tr('Prêt'),       color: 'bg-success-soft text-success border-success/30', icon: Check },
  served:         { label: tr('Servi'),      color: 'bg-success-soft text-success border-success/30', icon: CheckCircle2 },
  completed:      { label: tr('Terminé'),    color: 'bg-muted text-muted-foreground border-border',    icon: Check },
  cancelled:      { label: tr('Annulé'),     color: 'bg-destructive-soft text-destructive border-destructive/30',       icon: Ban },
};

const HISTORY_LIMIT = 20;

/** « Table 4 », or how a counter order leaves: « Comptoir », « À emporter », « Livraison ». */
function placeOf(order) {
  const place = String(order.table_number || '').replace(/^table\s+/i, '');
  return !place ? tr('Comptoir') : ['Comptoir', 'À emporter', 'Livraison'].includes(place) ? tr(place) : tr('Table {place}', { place });
}

function formatElapsed(created_at, started_at) {
  if (!created_at) return { minutes: 0, seconds: 0, totalSeconds: 0, text: '—', color: 'text-muted-foreground', level: 0 };
  const ref = started_at ? fromDb(started_at).getTime() : fromDb(created_at).getTime();
  const totalSeconds = Math.max(0, Math.floor((Date.now() - ref) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  let color, level;
  if (minutes < 5) { color = 'text-success'; level = 0; }
  else if (minutes < 10) { color = 'text-warning'; level = 1; }
  else if (minutes < 15) { color = 'text-warning'; level = 2; }
  else if (minutes < 20) { color = 'text-destructive'; level = 3; }
  else { color = 'text-destructive animate-pulse'; level = 4; }
  let text;
  if (minutes < 1) text = `${seconds}s`;
  else if (minutes < 60) text = seconds > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : tr('{minutes} min', { minutes });
  else { const h = Math.floor(minutes / 60); const m = minutes % 60; text = m > 0 ? `${h}h${m}min` : `${h}h`; }
  return { minutes, seconds, totalSeconds, text, color, level };
}

function getRemainingTime(elapsedMinutes, estimatedMinutes) {
  if (!estimatedMinutes || estimatedMinutes <= 0) return null;
  const remaining = estimatedMinutes - elapsedMinutes;
  if (remaining <= 0) return { text: tr('+{remaining}min', { remaining: Math.abs(remaining) }), overdue: true, abs: Math.abs(remaining) };
  return { text: tr('{remaining}min', { remaining }), overdue: false, abs: remaining };
}

function getDeptIcon(dept) {
  if (!dept) return '📋';
  const lower = dept.toLowerCase();
  return DEPT_ICONS[lower] || (lower.includes('bar') ? '🍸' : lower.includes('grill') ? '🔥' : '📋');
}

function exportToCsv(filename, headers, rows) {
  const csvContent = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function SkeletonKitchen() {
  return (
    <div className="space-y-6 p-6">
      <div className="animate-pulse space-y-2"><div className="h-8 w-48 bg-muted rounded" /><div className="h-4 w-64 bg-muted rounded" /></div>
      <div className="grid grid-cols-5 gap-3">{[1,2,3,4,5].map(i => <div key={i} className="animate-pulse h-16 bg-muted rounded-xl" />)}</div>
      <div className="grid grid-cols-3 gap-4">{[1,2,3].map(i => <div key={i} className="animate-pulse h-64 bg-muted rounded-xl" />)}</div>
    </div>
  );
}

/** How late an order is, on the whole top of its card: seen from the other side of the kitchen. */
const HEADS = {
  late: 'bg-[#C62828] text-white',
  soon: 'bg-[#F2A02E] text-[#14161A]',
  ready: 'bg-[#0B7A4B] text-white',
  fresh: 'bg-muted text-foreground',
};
const SOON_AFTER = 10; // minutes

/** The dishes already done on an order still being made: this screen's own ticks. */
const TICKS = 'kitchen_dishes_done';
const readTicks = () => { try { return JSON.parse(localStorage.getItem(TICKS)) || {}; } catch { return {}; } };
function useTicks(orderId, count) {
  const [done, setDone] = useState(() => readTicks()[orderId] || []);
  const toggle = (index) => setDone((now) => {
    const next = now.includes(index) ? now.filter((at) => at !== index) : [...now, index];
    const all = { ...readTicks(), [orderId]: next };
    // Old orders go: only the last hundred numbers are kept.
    const kept = Object.fromEntries(Object.entries(all).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 100));
    try { localStorage.setItem(TICKS, JSON.stringify(kept)); } catch { /* the tick stays on screen */ }
    return next;
  });
  return [done.filter((index) => index < count), toggle];
}

const OrderCard = React.memo(function OrderCard({ order, onStart, onReady, onServe, onComplete, onView, onPrint, onCancel, overdueThreshold, selected, onSelect, onDragStart, showStatus }) {
  const [now, setNow] = useState(Date.now());
  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
  const pri = PRIORITY_MAP[order.priority] || PRIORITY_MAP.normal;
  const PriIcon = pri.icon;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const elapsed = useMemo(() => formatElapsed(order.created_at, order.started_at), [order.created_at, order.started_at, now]);
  const remaining = useMemo(() => getRemainingTime(elapsed.minutes, order.estimated_minutes), [elapsed.minutes, order.estimated_minutes]);
  const cooking = order.status === 'pending' || order.status === 'preparing';
  const isOverdue = cooking && elapsed.minutes >= overdueThreshold;
  const head = order.status === 'ready' ? 'ready' : isOverdue ? 'late' : cooking && elapsed.minutes >= SOON_AFTER ? 'soon' : 'fresh';
  const items = Array.isArray(order.items) ? order.items : [];
  const [ticked, toggleTick] = useTicks(order.id, items.length);
  const orderTime = order.created_at ? fromDb(order.created_at).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) : '—';

  return (
    <div
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('application/kitchen-order', JSON.stringify({ id: order.id, status: order.status })); e.dataTransfer.effectAllowed = 'move'; onDragStart?.(order); }}
      className={`cursor-grab touch-manipulation select-none overflow-hidden rounded-xl border bg-card active:cursor-grabbing ${selected ? 'border-primary ring-2 ring-primary' : ''}`}
      role="article"
      data-pg="kitchen-order"
      data-testid={`kitchen-order-${order.id}`}
      data-head={head}
      aria-label={tr('Commande {number}, {place}, {state}, {priority}', { number: `#${order.sale_id || order.id}`, place: placeOf(order), state: cfg.label, priority: pri.label })}
      tabIndex={0}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onView(order); }}}
    >
      <div data-pg="kitchen-head" className={`flex items-start gap-2 px-3 py-2.5 ${HEADS[head]}`}>
        <button type="button" onClick={(e) => { e.stopPropagation(); onSelect?.(order.id); }} className="-ms-1.5 -my-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/10" aria-pressed={Boolean(selected)} aria-label={selected ? tr('Désélectionner') : tr('Sélectionner')}>
          {selected ? <CheckSquare className="h-5 w-5" /> : <Square className="h-5 w-5 opacity-70" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-bold leading-6">{placeOf(order)}</p>
          <p className="truncate text-sm">
            {tr('#{number} à {time}', { number: order.sale_id || order.id, time: orderTime })}{order.customer_name ? tr(' pour {customer_name}', { customer_name: order.customer_name }) : ''}{order.server_name ? `, ${order.server_name}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-end">
          <p className="text-xl font-bold leading-6 tabular-nums">{elapsed.text}</p>
          {remaining ? <p className={`text-sm tabular-nums ${remaining.overdue ? 'font-semibold' : ''}`}>{remaining.overdue ? tr('{text} de retard', { text: remaining.text }) : tr('reste {text}', { text: remaining.text })}</p>
            : isOverdue ? <p className="text-sm font-semibold">{tr('En retard')}</p> : null}
        </div>
      </div>

      <div className="p-3">
        {showStatus || order.department || (order.priority && order.priority !== 'normal') ? (
          <div className="mb-2 flex flex-wrap gap-1.5 text-[13px] font-medium">
            {showStatus ? <span className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1"><span className={`h-2 w-2 rounded-full ${cfg.color}`} />{cfg.label}</span> : null}
            {order.priority && order.priority !== 'normal' ? <span className={`flex items-center gap-1 rounded-md px-2 py-1 ${pri.bg} ${pri.color}`}><PriIcon className="h-3.5 w-3.5" /> {pri.label}</span> : null}
            {order.department ? <span className="rounded-md bg-muted px-2 py-1 text-muted-foreground">{order.department === 'kitchen' ? tr('Cuisine') : tr(order.department)}</span> : null}
          </div>
        ) : null}

        <ul>
          {items.map((item, idx) => {
            const isDone = ticked.includes(idx);
            return (
              <li key={idx}>
                <button type="button" aria-pressed={isDone} data-testid={`kitchen-dish-${order.id}-${idx}`} onClick={() => toggleTick(idx)} className={`flex min-h-10 w-full items-baseline gap-2.5 rounded-lg px-1 py-1.5 text-start text-base hover:bg-muted ${isDone ? 'text-muted-foreground line-through' : ''}`}>
                  <span className="min-w-6 shrink-0 text-end font-bold tabular-nums">{item.unit ? quantityText(item.quantity, item.unit) : item.quantity}</span>
                  <span className="min-w-0 flex-1 font-medium leading-snug">
                    {item.name || item.product_name}
                    {item.special_instructions ? <span className={`block text-sm font-semibold ${isDone ? '' : 'text-destructive'}`}>{item.special_instructions}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {order.notes ? <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning">{order.notes}</p> : null}

        <div className="mt-3 flex gap-1.5">
          {cfg.next ? (
            <Button
              onClick={() => {
                if (cfg.next === 'ready') onReady(order.id);
                else if (cfg.next === 'served') onServe(order.id);
                else if (cfg.next === 'completed') onComplete(order.id);
                else onStart(order.id);
              }}
              className={`h-11 min-w-0 flex-1 px-2 text-[15px] font-semibold ${cfg.next === 'preparing' || cfg.next === 'ready' ? '' : 'bg-success text-success-foreground hover:bg-success/90'}`}
              aria-label={cfg.nextLabel}
            >
              <cfg.nextIcon className="me-1 h-4 w-4" /> {cfg.nextLabel}
            </Button>
          ) : null}
          <Button variant="outline" size="icon" className="h-11 w-11" onClick={() => onView(order)} aria-label={tr('Détails')}><Eye className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" className="h-11 w-11" onClick={() => onPrint(order)} aria-label={tr('Imprimer')}><Printer className="h-4 w-4" /></Button>
          {order.status !== 'completed' && order.status !== 'cancelled' ? (
            <Button variant="outline" size="icon" className="h-11 w-11 text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={() => onCancel(order)} aria-label={tr('Annuler')}><Ban className="h-4 w-4" /></Button>
          ) : null}
        </div>
      </div>
    </div>
  );
});

/** The day behind the board: one quiet line, louder only when something is late. */
const StatsBar = React.memo(function StatsBar({ statsBar, stats }) {
  const facts = [
    [statsBar.served, tr('servies')], [statsBar.completed, tr('terminées')], [statsBar.cancelled, tr('annulées')],
    stats.active_queue > 0 && [stats.active_queue, tr('en file')],
    stats.avg_prep_time > 0 && [tr('{avg_prep_time} min', { avg_prep_time: stats.avg_prep_time }), tr('en moyenne')],
    stats.completed_with_time > 0 && [`${stats.sla_compliance} %`, tr('dans les temps')],
    stats.performance_pct > 0 && [`${stats.performance_pct} %`, tr('de performance')],
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
      {stats.overdue_count > 0 ? <span className="font-semibold text-destructive">{tr('{overdue_count} en retard', { overdue_count: stats.overdue_count })}</span> : null}
      {facts.map(([value, label]) => <span key={label}><b className="font-semibold tabular-nums text-foreground">{value}</b> {label}</span>)}
    </p>
  );
});

const DepartmentTabs = React.memo(function DepartmentTabs({ departments, orders, departmentStats, slaSummary, activeDept, onSelect, onAddDept }) {
  const deptHeatMap = useMemo(() => {
    const map = {};
    for (const ds of (departmentStats || [])) map[(ds.department || '').toLowerCase()] = ds;
    return map;
  }, [departmentStats]);
  const slaMap = useMemo(() => {
    const m = {};
    for (const s of (slaSummary || [])) m[(s.department || '').toLowerCase()] = s;
    return m;
  }, [slaSummary]);

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 overflow-x-auto">
        <button onClick={() => onSelect('all')}
          className={`h-11 rounded-lg border bg-card px-4 text-sm font-medium transition-colors shrink-0 ${activeDept === 'all' ? 'border-primary !bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
          {tr('Tous')}
        </button>
        {departments.filter(d => d.is_active).map(dept => {
          const deptOrderCount = orders.filter(o => (o.department || 'kitchen').toLowerCase() === dept.name.toLowerCase()).length;
          const heat = deptHeatMap[dept.name.toLowerCase()];
          const sla = slaMap[dept.name.toLowerCase()];
          const busyColor = heat?.busy_level === 'overloaded' ? 'bg-destructive' : heat?.busy_level === 'very_busy' ? 'bg-warning/70' : heat?.busy_level === 'busy' ? 'bg-warning/70' : 'bg-success/70';
          return (
            <button key={dept.id} onClick={() => onSelect(dept.name.toLowerCase())}
              className={`h-11 rounded-lg border bg-card px-4 text-sm font-medium transition-colors shrink-0 flex items-center gap-1.5 ${activeDept === dept.name.toLowerCase() ? 'border-primary !bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
              
              {tr(dept.name)}
              {deptOrderCount > 0 && <span className={`text-xs px-1.5 rounded-full font-bold ${activeDept === dept.name.toLowerCase() ? 'bg-white/20' : 'bg-muted'}`}>{deptOrderCount}</span>}
              {heat && <span className={`w-2 h-2 rounded-full ${busyColor} shrink-0`} title={tr('{busy_level} — {current_load} en cours', { busy_level: heat.busy_level, current_load: heat.current_load })} />}
              {sla && sla.sla_pct < 100 && <span className={`text-xs font-bold ${sla.sla_pct >= 80 ? 'text-success' : sla.sla_pct >= 50 ? 'text-warning' : 'text-destructive'}`}>{sla.sla_pct}%</span>}
            </button>
          );
        })}
        <button onClick={onAddDept}
          className="h-11 w-11 flex items-center justify-center rounded-lg transition-colors shrink-0 text-muted-foreground hover:bg-primary/10 hover:text-primary border border-dashed border-muted-foreground/30 hover:border-primary/50"
          title={tr('Ajouter un département')} aria-label={tr('Ajouter un département')}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});

function FilterPanel({ show, departments, filterPriority, setFilterPriority, filterServer, setFilterServer, filterOverdueOnly, setFilterOverdueOnly, onReset }) {
  if (!show) return null;
  return (
    <div data-pg="box" className="shrink-0 rounded-xl border bg-card px-4 py-3">
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Label className="text-sm text-muted-foreground">{tr('Priorité')}</Label>
          <Select value={filterPriority} onValueChange={setFilterPriority}>
            <SelectTrigger className="h-10 w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('Toutes')}</SelectItem>
              <SelectItem value="low">{tr('Faible')}</SelectItem>
              <SelectItem value="normal">{tr('Normal')}</SelectItem>
              <SelectItem value="high">{tr('Haute')}</SelectItem>
              <SelectItem value="urgent">{tr('Urgente')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <Label className="text-sm text-muted-foreground">{tr('Serveur')}</Label>
          <Input className="h-10 w-44" placeholder={tr('Nom du serveur...')} value={filterServer} onChange={e => setFilterServer(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={filterOverdueOnly} onCheckedChange={setFilterOverdueOnly} />
          <Label className="text-sm text-muted-foreground cursor-pointer" onClick={() => setFilterOverdueOnly(p => !p)}>
            <AlertTriangle className="h-3 w-3 inline me-1 text-destructive" />{' '}{tr('En retard uniquement')}
          </Label>
        </div>
        <Button variant="ghost" className="h-10 text-sm text-muted-foreground" onClick={onReset}>
          <X className="h-3 w-3 me-1" />{' '}{tr('Réinitialiser')}
        </Button>
      </div>
    </div>
  );
}

const ALL_LABELS = { pending: tr('Tout commencer'), preparing: tr('Tout est prêt'), ready: tr('Tout est servi') };

const KanbanColumn = React.memo(function KanbanColumn({ colKey, orders, onStart, onReady, onServe, onComplete, onView, onPrint, onCancel, overdueThreshold, selectedIds, onSelect, onDrop, dragOverCol, setDragOverCol, onAll }) {
  const cfg = STATUS_CONFIG[colKey];
  const isDragOver = dragOverCol === colKey;
  return (
    <section data-pg="box" className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-muted/50" aria-label={cfg.label}>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-4">
        <span className={`h-3 w-3 rounded-full ${cfg.color}`} />
        <span className="text-base font-bold">{cfg.label}</span>
        <span className="rounded-md bg-muted px-2 py-0.5 text-sm font-bold tabular-nums">{orders.length}</span>
        {onAll && orders.length > 1 ? <button type="button" onClick={onAll} className="ms-auto h-10 rounded-lg px-3 text-sm font-semibold text-primary-text hover:bg-primary-soft">{ALL_LABELS[colKey]}</button> : null}
      </div>
      <ScrollArea
        className={`min-h-0 flex-1 transition-colors [&_[data-slot=scroll-area-viewport]>div]:!block ${isDragOver ? 'bg-primary-soft' : ''}`}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverCol(colKey); }}
        onDragLeave={() => setDragOverCol(null)}
        onDrop={(e) => { e.preventDefault(); setDragOverCol(null); try { const data = JSON.parse(e.dataTransfer.getData('application/kitchen-order')); if (data?.id) onDrop(data.id, colKey); } catch {} }}
      >
        <div className="space-y-2.5 p-2.5">
          {orders.length === 0 ? (
            <div className={`py-12 text-center text-sm text-muted-foreground ${isDragOver ? 'text-primary font-medium' : ''}`}>
              {isDragOver ? tr('Déposez ici') : tr('Aucune commande')}
            </div>
          ) : (
            orders.map(order => (
              <OrderCard key={order.id} order={order} overdueThreshold={overdueThreshold}
                onStart={onStart} onReady={onReady} onServe={onServe} onComplete={onComplete}
                onView={onView} onPrint={onPrint} onCancel={onCancel}
                selected={selectedIds?.has(order.id)} onSelect={onSelect} />
            ))
          )}
        </div>
      </ScrollArea>
    </section>
  );
});

/**
 * « Mur »: every order side by side, the longest waiting first, as on the paper rail.
 * The board by stage (« Étapes ») stays one touch away, and each screen remembers its own.
 */
const WALL_TABS = [
  { id: 'cooking', label: tr('À préparer'), of: (order) => order.status === 'pending' || order.status === 'preparing' },
  { id: 'ready', label: tr('Prêtes'), of: (order) => order.status === 'ready' },
  { id: 'all', label: tr('Toutes'), of: () => true },
];
const LAYOUT_KEY = 'kitchen_layout';

function KitchenWall({ orders, tab, setTab, ...card }) {
  const shown = orders.filter(WALL_TABS.find((item) => item.id === tab).of);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="kitchen-wall">
      <div role="tablist" className="flex shrink-0 gap-6 border-b">
        {WALL_TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`-mb-px flex min-h-11 items-center gap-2 border-b-[3px] text-base font-semibold ${tab === item.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
            {item.label}
            <span className="rounded-md bg-muted px-1.5 text-sm tabular-nums">{orders.filter(item.of).length}</span>
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-2">
        {shown.length === 0 ? <p className="py-16 text-center text-muted-foreground">{tr('Aucune commande')}</p> : (
          <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4">
            {shown.map((order) => (
              <div key={order.id} className="mb-3 break-inside-avoid">
                <OrderCard order={order} showStatus {...card} selected={card.selectedIds.has(order.id)} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OrderDetailsSheet({ order, open, onClose, onStatusChange, onCancel, onPrint, config }) {
  if (!order) return null;
  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
  const pri = PRIORITY_MAP[order.priority] || PRIORITY_MAP.normal;
  const elapsed = formatElapsed(order.created_at, order.started_at);
  const remaining = getRemainingTime(elapsed.minutes, order.estimated_minutes);

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent className="w-[420px] sm:w-[480px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {tr('Commande {v}', { v: order.sale_id ? `#${order.sale_id}` : `#${order.id}` })}
          </SheetTitle>
          <SheetDescription>{placeOf(order)} · {cfg.label}</SheetDescription>
        </SheetHeader>

        <div className="grid grid-cols-2 gap-3 mt-4">
          {[
            { label: tr('Commande'), value: `#${order.sale_id || order.id}` },
            { label: tr('Table'), value: placeOf(order) },
            { label: tr('Priorité'), value: pri.label, className: pri.color },
            { label: tr('Département'), value: `${getDeptIcon(order.department)} ${tr(order.department || 'Cuisine')}` },
            { label: tr('Créée le'), value: order.created_at ? fromDb(order.created_at).toLocaleString(getLocale()) : '—' },
            { label: tr('Temps écoulé'), value: elapsed.text, className: elapsed.color },
            order.server_name && { label: tr('Serveur'), value: order.server_name },
            order.customer_name && { label: tr('Client'), value: order.customer_name },
            order.estimated_minutes && { label: tr('Prépar. estimée'), value: `~${order.estimated_minutes} min` },
            order.total > 0 && { label: tr('Total'), value: `${Number(order.total).toFixed(2)} ${getCurrencySymbol(config?.theme?.currency || 'TND')}` },
          ].filter(Boolean).map((item, i) => (
            <div data-pg="box" key={i} className="p-3 rounded-xl border bg-card/50">
              <p className="text-[11px] text-muted-foreground uppercase tracking-wide">{item.label}</p>
              <p className={`text-sm font-semibold mt-0.5 ${item.className || ''}`}>{item.value}</p>
            </div>
          ))}
        </div>

        <Separator className="my-4" />

        <div>
          <h4 className="font-medium mb-2 text-sm">{tr('Articles ({length})', { length: (order.items || []).length })}</h4>
          <div className="space-y-1.5">
            {(order.items || []).map((item, idx) => (
              <div data-pg="box" key={idx} className="flex items-start justify-between p-2.5 rounded-lg border bg-muted/30">
                <div>
                  <span className="font-medium text-sm">{item.unit ? quantityText(item.quantity, item.unit) : `${item.quantity}x`} {item.name || item.product_name}</span>
                  {item.special_instructions && <p className="text-xs text-warning italic mt-0.5">{item.special_instructions}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {order.notes && (
          <>
            <Separator className="my-4" />
            <div>
              <h4 className="font-medium mb-2 text-sm">{tr('Notes')}</h4>
              <div className="p-3 bg-warning-soft border border-warning/30 rounded-xl text-sm text-warning">{order.notes}</div>
            </div>
          </>
        )}

        {order.cancel_reason && (
          <div className="mt-4 p-3 bg-destructive-soft border border-destructive/30 rounded-xl text-sm text-destructive">
            <strong>{tr('Raison d\'annulation:')}</strong> {order.cancel_reason}
          </div>
        )}

        <Separator className="my-4" />

        <div className="flex flex-wrap gap-2">
          {cfg.next && (
            <Button onClick={() => { onStatusChange(order.id, cfg.next); onClose(); }}
              className={`flex-1 ${cfg.next === 'ready' ? 'bg-primary hover:bg-primary/90' : cfg.next === 'served' ? 'bg-success hover:bg-success/90' : cfg.next === 'completed' ? 'bg-success hover:bg-success/90' : 'bg-warning hover:bg-warning/90'}`}>
              {cfg.nextIcon && <cfg.nextIcon className="h-4 w-4 me-1" />} {cfg.nextLabel}
            </Button>
          )}
          {order.status !== 'completed' && order.status !== 'cancelled' && (
            <Button variant="outline" onClick={() => onCancel(order)} className="text-destructive border-destructive/30">
              <Ban className="h-4 w-4 me-1" />{' '}{tr('Annuler')}
            </Button>
          )}
          <Button variant="outline" onClick={() => onPrint(order)}>
            <Printer className="h-4 w-4 me-1" />{' '}{tr('Imprimer')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function AnalyticsPanel({ departmentStats, slaSummary, employeeStats, productAnalytics, stats }) {
  const [analyticsTab, setAnalyticsTab] = useState('departments');
  return (
    <div className="flex-1 overflow-auto">
      <div className="flex items-center gap-3 mb-4">
        <ClipboardCheck className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-bold">{tr('Statistiques de la cuisine')}</h2>
      </div>
      <Tabs value={analyticsTab} onValueChange={setAnalyticsTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="departments" className="text-sm"><BarChart3 className="h-3.5 w-3.5 me-1" />{' '}{tr('Départements')}</TabsTrigger>
          <TabsTrigger value="employees" className="text-sm"><Users className="h-3.5 w-3.5 me-1" />{' '}{tr('Employés')}</TabsTrigger>
          <TabsTrigger value="products" className="text-sm"><Package className="h-3.5 w-3.5 me-1" />{' '}{tr('Produits')}</TabsTrigger>
          <TabsTrigger value="sla" className="text-sm"><Activity className="h-3.5 w-3.5 me-1" />{' '}{tr('Délais')}</TabsTrigger>
        </TabsList>

        <TabsContent value="departments">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(departmentStats || []).map(ds => {
              const loadColor = ds.busy_level === 'overloaded' ? 'bg-destructive' : ds.busy_level === 'very_busy' ? 'bg-warning/70' : ds.busy_level === 'busy' ? 'bg-warning/70' : 'bg-success/70';
              return (
                <div data-pg="box" key={ds.department} className="p-4 rounded-xl border bg-card">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xl">{ds.dept_icon || '📋'}</span>
                    <div>
                      <h3 className="font-semibold text-sm">{ds.department === 'kitchen' ? tr('Cuisine') : tr(ds.department)}</h3>
                      <p className="text-[13px] text-muted-foreground">{tr('Objectif : {sla_target_minutes} min', { sla_target_minutes: ds.sla_target_minutes })}</p>
                    </div>
                    <Badge className={`ms-auto ${ds.busy_level === 'overloaded' ? 'bg-destructive-soft text-destructive' : ds.busy_level === 'very_busy' ? 'bg-warning-soft text-warning' : ds.busy_level === 'busy' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`}>
                      {ds.busy_level === 'overloaded' ? tr('Surchargé') : ds.busy_level === 'very_busy' ? tr('Très actif') : ds.busy_level === 'busy' ? tr('Actif') : tr('Normal')}
                    </Badge>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">{tr('Charge')}</span><span className="font-medium">{tr('{current_load} en cours', { current_load: ds.current_load })}</span></div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${loadColor} transition-all`} style={{ width: `${ds.load_pct}%` }} /></div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div><p className="text-lg font-bold text-warning">{ds.pending}</p><p className="text-[13px] text-muted-foreground">{tr('Attente')}</p></div>
                      <div><p className="text-lg font-bold text-primary-text">{ds.preparing}</p><p className="text-[13px] text-muted-foreground">{tr('Cours')}</p></div>
                      <div><p className="text-lg font-bold text-success">{ds.ready}</p><p className="text-[13px] text-muted-foreground">{tr('Prêt')}</p></div>
                    </div>
                    <div className="flex justify-between text-sm pt-1 border-t">
                      <span className="text-muted-foreground">{tr('Attente moy.')}</span><span className="font-medium">{tr('{avg_wait_time}min', { avg_wait_time: ds.avg_wait_time })}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{tr('Prépa. moy.')}</span><span className="font-medium">{tr('{avg_prep_time}min', { avg_prep_time: ds.avg_prep_time })}</span>
                    </div>
                    {ds.overdue > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-destructive">{tr('En retard')}</span><span className="font-bold text-destructive">{ds.overdue}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {(!departmentStats || departmentStats.length === 0) && <p className="text-sm text-muted-foreground col-span-full text-center py-8">{tr('Aucune donnée de département disponible')}</p>}
          </div>
        </TabsContent>

        <TabsContent value="employees">
          <div data-pg="list" className="rounded-xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr className="bg-muted/50">
                <th className="text-start px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Serveur')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Total')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Terminées')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Actives')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Annulées')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Prépa. moy.')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Taux')}</th>
              </tr></thead>
              <tbody>
                {(employeeStats || []).map(es => (
                  <tr key={es.server_name} className="border-t hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-medium flex items-center gap-2"><User className="h-4 w-4 text-muted-foreground" /> {es.server_name}</td>
                    <td className="text-center px-4 py-3 font-bold">{es.total_orders}</td>
                    <td className="text-center px-4 py-3 text-success font-medium">{es.completed}</td>
                    <td className="text-center px-4 py-3 text-primary-text font-medium">{es.active}</td>
                    <td className="text-center px-4 py-3 text-destructive font-medium">{es.cancelled}</td>
                    <td className="text-center px-4 py-3">{tr('{avg_prep_time}min', { avg_prep_time: es.avg_prep_time })}</td>
                    <td className="text-center px-4 py-3">
                      <span className={`font-bold ${es.completion_rate >= 80 ? 'text-success' : es.completion_rate >= 50 ? 'text-warning' : 'text-destructive'}`}>{es.completion_rate}%</span>
                    </td>
                  </tr>
                ))}
                {(!employeeStats || employeeStats.length === 0) && <tr><td colSpan={7} className="text-center py-8 text-muted-foreground text-sm">{tr('Aucune donnée employé')}</td></tr>}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="products">
          <div data-pg="list" className="rounded-xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr className="bg-muted/50">
                <th className="text-start px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Produit')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Préparé')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Terminé')}</th>
                <th className="text-center px-4 py-3 font-medium text-sm text-muted-foreground">{tr('Annulé')}</th>
              </tr></thead>
              <tbody>
                {(productAnalytics || []).map((pa, i) => (
                  <tr key={i} className="border-t hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-medium">{pa.product_name}</td>
                    <td className="text-center px-4 py-3 font-bold">{pa.times_prepared}</td>
                    <td className="text-center px-4 py-3 text-success">{pa.completed}</td>
                    <td className="text-center px-4 py-3 text-destructive">{pa.cancelled}</td>
                  </tr>
                ))}
                {(!productAnalytics || productAnalytics.length === 0) && <tr><td colSpan={4} className="text-center py-8 text-muted-foreground text-sm">{tr('Aucune donnée produit')}</td></tr>}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="sla">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(slaSummary || []).map(s => (
              <div key={s.department} className={`p-5 rounded-xl border shadow-sm ${s.sla_pct >= 80 ? 'bg-success-soft border-success/30' : s.sla_pct >= 50 ? 'bg-warning-soft border-warning/30' : 'bg-destructive-soft border-destructive/30'}`}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-sm">{s.department === 'kitchen' ? tr('Cuisine') : tr(s.department)}</h3>
                  <span className={`text-2xl font-extrabold ${s.sla_pct >= 80 ? 'text-success' : s.sla_pct >= 50 ? 'text-warning' : 'text-destructive'}`}>{s.sla_pct}%</span>
                </div>
                <p className="text-sm text-muted-foreground mb-2">{tr('Objectif : {sla_target_minutes} min', { sla_target_minutes: s.sla_target_minutes })}</p>
                <div className="h-3 bg-card rounded-full overflow-hidden shadow-inner">
                  <div className={`h-full rounded-full transition-all duration-500 ${s.sla_pct >= 80 ? 'bg-success' : s.sla_pct >= 50 ? 'bg-warning' : 'bg-destructive'}`} style={{ width: `${s.sla_pct}%` }} />
                </div>
                <p className="text-[13px] text-muted-foreground mt-2">{tr('{within_sla}/{finished} commandes dans les temps', { within_sla: s.within_sla, finished: s.finished })}</p>
              </div>
            ))}
            {(!slaSummary || slaSummary.length === 0) && <p className="text-sm text-muted-foreground col-span-full text-center py-8">{tr('Aucune commande terminée pour le moment')}</p>}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function HistoryView({ historyOrders, historyLoading, historyStatus, setHistoryStatus, historyPage, setHistoryPage, historyDateFrom, setHistoryDateFrom, historyDateTo, setHistoryDateTo, historyDept, setHistoryDept, historyPriority, setHistoryPriority, departments, onLoad, onExport }) {
  return (
    <div className="flex-1 overflow-auto">
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <History className="h-5 w-5 text-muted-foreground" />
        <h2 className="text-lg font-bold">{tr('Historique')}</h2>
        <Select value={historyStatus} onValueChange={setHistoryStatus}>
          <SelectTrigger className="w-40 h-11 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr('Tous statuts')}</SelectItem>
            <SelectItem value="completed">{tr('Terminées')}</SelectItem>
            <SelectItem value="cancelled">{tr('Annulées')}</SelectItem>
            <SelectItem value="served">{tr('Servies')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={historyDept} onValueChange={setHistoryDept}>
          <SelectTrigger className="w-40 h-11 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr('Tous les postes')}</SelectItem>
            {(departments || []).filter(d => d.is_active).map(d => <SelectItem key={d.id} value={d.name.toLowerCase()}>{d.icon} {tr(d.name)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={historyPriority} onValueChange={setHistoryPriority}>
          <SelectTrigger className="w-28 h-10 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr('Toutes prios')}</SelectItem>
            <SelectItem value="urgent">{tr('Urgente')}</SelectItem>
            <SelectItem value="high">{tr('Haute')}</SelectItem>
            <SelectItem value="normal">{tr('Normal')}</SelectItem>
            <SelectItem value="low">{tr('Faible')}</SelectItem>
          </SelectContent>
        </Select>
        <Input type="date" className="h-10 w-36 text-sm" value={historyDateFrom} onChange={e => setHistoryDateFrom(e.target.value)} />
        <Input type="date" className="h-10 w-36 text-sm" value={historyDateTo} onChange={e => setHistoryDateTo(e.target.value)} />
        <Button size="sm" variant="outline" className="h-10" onClick={onLoad} disabled={historyLoading}>
          <RotateCcw className={`h-3.5 w-3.5 me-1 ${historyLoading ? 'animate-spin' : ''}`} />{' '}{tr('Charger')}
        </Button>
        <Button size="sm" variant="outline" className="h-10" onClick={onExport} disabled={!historyOrders.length}>
          <Download className="h-3.5 w-3.5 me-1" /> CSV
        </Button>
      </div>

      {historyOrders.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <History className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium">{tr('Cliquez sur "Charger" pour afficher l\'historique')}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {historyOrders.map(order => {
              const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
              const pri = PRIORITY_MAP[order.priority] || PRIORITY_MAP.normal;
              const PriIcon = pri.icon;
              return (
                <div key={order.id} className={`p-3.5 rounded-xl border ${cfg.border} bg-card/60 hover:bg-card hover:shadow-md transition-all duration-200`}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">#{order.sale_id || order.id}</span>
                      {order.table_number && <span className="text-sm font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded">{placeOf(order)}</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge className={`${cfg.color} text-white text-[13px] px-1.5 py-0`}>{cfg.label}</Badge>
                      <span className={`inline-flex items-center gap-0.5 text-[13px] font-semibold ${pri.color}`}><PriIcon className="h-2.5 w-2.5" /> {pri.label}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                    <span>{order.created_at ? fromDb(order.created_at).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                    <span>·</span>
                    <span>{order.server_name || '—'}</span>
                    {order.department && <span>· {tr(order.department)}</span>}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {tr('{length} article(s)', { length: (order.items || []).length })}
                    {order._elapsed && order._elapsed.text !== '—' && <span> · {order._elapsed.text}</span>}
                    {order.total > 0 && <span> · {Number(order.total).toFixed(2)} {getCurrencySymbol('TND')}</span>}
                  </div>
                  {order.cancel_reason && <p className="text-[13px] text-destructive mt-1.5 italic truncate">{order.cancel_reason}</p>}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-4 mt-6">
            <Button variant="outline" size="sm" disabled={historyPage <= 1} onClick={() => setHistoryPage(p => p - 1)}>
              <ChevronLeft className="h-4 w-4 me-1" />{' '}{tr('Précédent')}
            </Button>
            <span className="text-sm font-medium text-muted-foreground">{tr('Page {historyPage}', { historyPage })}</span>
            <Button variant="outline" size="sm" disabled={historyOrders.length < HISTORY_LIMIT} onClick={() => setHistoryPage(p => p + 1)}>
              {tr('Suivant')}{' '}<ChevronRight className="h-4 w-4 ms-1" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export default function Kitchen() {
  const { canCreate, canUpdate, canDelete } = usePermissions('kitchen');
  const permsRef = useRef({ canCreate, canUpdate, canDelete });
  permsRef.current = { canCreate, canUpdate, canDelete };
  const permGuard = useCallback((action) => {
    const p = permsRef.current;
    const ok = action === 'create' ? p.canCreate : action === 'delete' ? p.canDelete : p.canUpdate;
    if (!ok) alert(tr('Action non autorisée : vous avez un accès en lecture seule sur la cuisine.'));
    return ok;
  }, []);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [updatingIds, setUpdatingIds] = useState(new Set());
  const [stats, setStats] = useState({ pending: 0, preparing: 0, ready: 0, served: 0, completed: 0, cancelled: 0, total: 0, avg_prep_time: 0, overdue_count: 0, performance_pct: 0, sla_compliance: 100, active_queue: 0 });
  const [departments, setDepartments] = useState([]);
  const [activeDept, setActiveDept] = useState('all');
  const [view, setView] = useState('kanban');
  const [departmentStats, setDepartmentStats] = useState([]);
  const [slaSummary, setSlaSummary] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [layoutChoice, setLayoutChoice] = useState(() => localStorage.getItem(LAYOUT_KEY));
  const [wallTab, setWallTab] = useState('cooking');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterServer, setFilterServer] = useState('');
  const [filterOverdueOnly, setFilterOverdueOnly] = useState(false);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyStatus, setHistoryStatus] = useState('all');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyDept, setHistoryDept] = useState('all');
  const [historyPriority, setHistoryPriority] = useState('all');
  const [employeeStats, setEmployeeStats] = useState([]);
  const [productAnalytics, setProductAnalytics] = useState([]);
  const [showDeptDialog, setShowDeptDialog] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptIcon, setNewDeptIcon] = useState('🍽️');
  const [newDeptColor, setNewDeptColor] = useState('#3B82F6');
  const [savingDept, setSavingDept] = useState(false);

  const { toast } = useToast();
  const { config: electronConfig } = useAppConfig();
  const audioCtx = useRef(null);
  const prevOrderCount = useRef(0);
  const mainRef = useRef(null);

  const config = useMemo(() => {
    if (electronConfig?.theme) return POSConfiguration.createConfig(electronConfig.theme);
    return POSConfiguration.createConfig({ primaryColor: '#3b82f6', backgroundColor: '#ffffff', textColor: '#1f2937' });
  }, [electronConfig]);

  const overdueThreshold = 15;

  // The models with a menu along the bottom open on the wall, the others on the board.
  const layout = layoutChoice ?? (electronConfig?.layout?.document?.shell?.sidebar === 'bottom' ? 'wall' : 'board');
  const chooseLayout = (next) => { setLayoutChoice(next); localStorage.setItem(LAYOUT_KEY, next); };

  const playSound = useCallback((type = 'new') => {
    if (!soundEnabled) return;
    try {
      if (!audioCtx.current) audioCtx.current = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = audioCtx.current;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'new') { osc.frequency.value = 880; osc.type = 'sine'; }
      else if (type === 'ready') { osc.frequency.value = 1200; osc.type = 'sine'; gain.gain.setValueAtTime(0.25, ctx.currentTime); }
      else if (type === 'urgent') { osc.frequency.value = 1000; osc.type = 'square'; gain.gain.setValueAtTime(0.15, ctx.currentTime); }
      else if (type === 'cancelled') { osc.frequency.value = 440; osc.type = 'sawtooth'; }
      else { osc.frequency.value = 660; osc.type = 'triangle'; }
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    } catch {}
  }, [soundEnabled]);

  const showDesktopNotification = useCallback((title, body) => {
    if (!(tr('Notification') in window)) return;
    if (Notification.permission === 'granted') {
      try { new Notification(title, { body, icon: '/favicon.ico' }); } catch {}
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission().then(p => { if (p === 'granted') try { new Notification(title, { body }); } catch {} });
    }
  }, []);

  const loadOrders = useCallback(async () => {
    try {
      if (!window.electronAPI) return;
      const [data, deptData, dashboard, deptStatsData, slaData] = await Promise.all([
        statusFilter === 'active' ? window.electronAPI.getActiveKitchenOrders() : window.electronAPI.getKitchenOrders(),
        window.electronAPI.getKitchenDepartments?.() || [],
        window.electronAPI.getKitchenDashboard?.() || null,
        window.electronAPI.getKitchenDepartmentStats?.() || [],
        window.electronAPI.getKitchenSlaSummary?.() || [],
      ]);
      setOrders(data || []);
      setDepartments(deptData || []);
      setDepartmentStats(deptStatsData || []);
      setSlaSummary(slaData || []);
      if (dashboard) setStats(dashboard);
      if (prevOrderCount.current > 0 && data && data.length > prevOrderCount.current) {
        playSound('new');
        const newCount = data.length - prevOrderCount.current;
        toast({ title: tr('Nouvelle commande cuisine'), description: tr('{newCount} nouvelle(s) commande(s)', { newCount }) });
        showDesktopNotification(tr('Nouvelle commande cuisine'), tr('{newCount} nouvelle(s) commande(s)', { newCount }));
      }
      prevOrderCount.current = data ? data.length : 0;
    } catch (e) {
      console.error('[Kitchen] Load error:', e);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, playSound, toast, showDesktopNotification]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  useEffect(() => {
    if (!window.electronAPI?.autoPromoteKitchenPriorities) return;
    const promote = async () => { try { await window.electronAPI.autoPromoteKitchenPriorities(); } catch {} };
    promote();
    const interval = setInterval(promote, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!window.electronAPI) return;
    const onCreated = (order) => {
      setOrders(prev => { const exists = prev.some(o => o.id === order.id); if (exists) return prev; return [order, ...prev]; });
      playSound(order.priority === 'urgent' ? 'urgent' : 'new');
      toast({ title: tr('Nouvelle commande'), description: `${placeOf(order)} — ${tr(order.department || 'Cuisine')}` });
      showDesktopNotification(tr('Nouvelle commande'), `${placeOf(order)} — ${tr(order.department || 'Cuisine')}`);
    };
    const onUpdated = (order) => { setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...order } : o)); };
    const onCancelled = (order) => { setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...order } : o)); playSound('cancelled'); };
    const onDeleted = ({ id }) => { setOrders(prev => prev.filter(o => o.id !== id)); };
    const onBatch = () => { loadOrders(); };
    window.electronAPI.onKitchenOrderCreated(onCreated);
    window.electronAPI.onKitchenOrderUpdated(onUpdated);
    window.electronAPI.onKitchenOrderCancelled(onCancelled);
    window.electronAPI.onKitchenOrderDeleted(onDeleted);
    window.electronAPI.onKitchenBatchUpdated(onBatch);
    return () => { if (window.electronAPI.removeKitchenListeners) window.electronAPI.removeKitchenListeners(); };
  }, [loadOrders, playSound, toast, showDesktopNotification]);

  const updateStatus = useCallback(async (orderId, newStatus) => {
    if (!permGuard('update')) return;
    setUpdatingIds(prev => new Set([...prev, orderId]));
    try {
      await window.electronAPI.updateKitchenOrderStatus(orderId, newStatus);
      if (newStatus === 'ready') playSound('ready');
      // The broadcast also updates the other screens; this one never waits for it.
      await loadOrders();
    } catch (e) {
      toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' });
      await loadOrders();
    } finally {
      setUpdatingIds(prev => { const n = new Set(prev); n.delete(orderId); return n; });
    }
  }, [playSound, toast, loadOrders]);

  const handleDrop = useCallback((orderId, targetColKey) => {
    const targetStatus = targetColKey;
    if (!VALID_STATUSES.includes(targetStatus)) return;
    updateStatus(orderId, targetStatus);
  }, [updateStatus]);

  const batchUpdate = useCallback(async (ids, status) => {
    if (ids.length === 0) return;
    if (!permGuard('update')) return;
    try {
      await window.electronAPI.batchUpdateKitchenStatus(ids, status);
      toast({ title: tr('{length} commande(s) mise(s) à jour', { length: ids.length }) });
      if (status === 'ready') playSound('ready');
    } catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
    setSelectedIds(new Set());
    await loadOrders();
  }, [toast, playSound, loadOrders]);

  const handleCancel = useCallback(async () => {
    if (!cancelTarget) return;
    try {
      await window.electronAPI.cancelKitchenOrder(cancelTarget.id, cancelReason);
      toast({ title: tr('Commande annulée') });
      setCancelDialogOpen(false); setCancelTarget(null); setCancelReason(''); setDrawerOpen(false);
      await loadOrders();
    } catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
  }, [cancelTarget, cancelReason, toast, loadOrders]);

  const toggleSelect = useCallback((orderId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId); else next.add(orderId);
      return next;
    });
  }, []);

  const handleSaveDept = useCallback(async () => {
    if (!newDeptName.trim()) { toast({ title: tr('Nom requis'), variant: 'destructive' }); return; }
    if (!permGuard('create')) return;
    setSavingDept(true);
    try {
      await window.electronAPI.addKitchenDepartment({ name: newDeptName.trim(), icon: newDeptIcon, color: newDeptColor });
      toast({ title: tr('Département "{v}" créé', { v: newDeptName.trim() }) });
      setShowDeptDialog(false); setNewDeptName(''); setNewDeptIcon('🍽️'); setNewDeptColor('#3B82F6');
      const deptData = await window.electronAPI.getKitchenDepartments() || [];
      setDepartments(deptData);
    } catch (e) { toast({ title: tr('Erreur'), description: e.message, variant: 'destructive' }); }
    setSavingDept(false);
  }, [newDeptName, newDeptIcon, newDeptColor, toast]);

  /** The kitchen's printer; without one, Windows' print window. */
  const printOrder = useCallback(async (order) => {
    try {
      const result = await window.electronAPI.printKitchenOrder(order.id);
      if (result.printed) toast({ title: tr('Commande imprimée sur {printer}', { printer: result.printer }) });
      else if (result.reason === 'no-printer') printHtml(receiptHtml(result.lines.map((line) => (line.sep ? { text: '─'.repeat(32) } : { ...line, text: line.text ?? `${line.label}  ${line.value}` }))));
      else throw new Error(result.message);
    } catch (e) { toast({ title: tr('La commande n\'est pas sortie'), description: e.message, variant: 'destructive' }); }
  }, [toast]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const offset = (historyPage - 1) * HISTORY_LIMIT;
      const data = await window.electronAPI.getKitchenHistory({
        status: historyStatus !== 'all' ? historyStatus : undefined,
        department: historyDept !== 'all' ? historyDept : undefined,
        priority: historyPriority !== 'all' ? historyPriority : undefined,
        date_from: historyDateFrom || undefined,
        date_to: historyDateTo || undefined,
        limit: HISTORY_LIMIT,
        offset,
      });
      setHistoryOrders(data || []);
    } catch (e) { console.error('[Kitchen] History load error:', e); }
    finally { setHistoryLoading(false); }
  }, [historyPage, historyStatus, historyDept, historyPriority, historyDateFrom, historyDateTo]);

  const loadAnalytics = useCallback(async () => {
    try {
      const [emp, prod] = await Promise.all([
        window.electronAPI.getKitchenEmployeeStats?.() || [],
        window.electronAPI.getKitchenProductAnalytics?.() || [],
      ]);
      setEmployeeStats(emp || []);
      setProductAnalytics(prod || []);
    } catch {}
  }, []);

  useEffect(() => { if (view === 'analytics') loadAnalytics(); }, [view, loadAnalytics]);

  const exportHistoryCsv = useCallback(() => {
    if (!historyOrders.length) return;
    const headers = ['#', tr('Table'), tr('Statut'), tr('Priorité'), tr('Serveur'), tr('Client'), tr('Département'), tr('Articles'), tr('Total'), tr('Créé le'), tr('Temps total')];
    const rows = historyOrders.map(o => [
      o.sale_id || o.id, o.table_number || '', STATUS_CONFIG[o.status]?.label || o.status,
      PRIORITY_MAP[o.priority]?.label || o.priority, o.server_name || '', o.customer_name || '',
      o.department || '', (o.items || []).length, o.total || 0,
      o.created_at ? fromDb(o.created_at).toLocaleString(getLocale()) : '', o._elapsed?.text || ''
    ]);
    exportToCsv(`kitchen-history-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    toast({ title: tr('Export CSV généré') });
  }, [historyOrders, toast]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) { mainRef.current?.requestFullscreen?.(); setFullscreen(true); }
    else { document.exitFullscreen?.(); setFullscreen(false); }
  }, []);

  const resetFilters = useCallback(() => {
    setFilterPriority('all'); setFilterServer(''); setFilterOverdueOnly(false);
  }, []);

  const filteredOrders = useMemo(() => {
    let filtered = [...orders];
    if (activeDept !== 'all') filtered = filtered.filter(o => (o.department || 'kitchen').toLowerCase() === activeDept.toLowerCase());
    if (filterPriority !== 'all') filtered = filtered.filter(o => o.priority === filterPriority);
    if (filterServer) { const s = filterServer.toLowerCase(); filtered = filtered.filter(o => (o.server_name || '').toLowerCase().includes(s)); }
    if (filterOverdueOnly) filtered = filtered.filter(o => (o.status === 'pending' || o.status === 'preparing') && o.elapsed >= overdueThreshold);
    if (search) {
      const s = search.toLowerCase();
      filtered = filtered.filter(o =>
        (o.table_number || '').toLowerCase().includes(s) ||
        String(o.sale_id || '').includes(s) ||
        (o.server_name || '').toLowerCase().includes(s) ||
        (o.customer_name || '').toLowerCase().includes(s) ||
        (o.notes || '').toLowerCase().includes(s) ||
        (o.department || '').toLowerCase().includes(s) ||
        (Array.isArray(o.items) ? o.items.some(i => (i.name || '').toLowerCase().includes(s)) : false)
      );
    }
    return filtered.sort((a, b) => {
      const pa = ['low', 'normal', 'high', 'urgent'].indexOf(a.priority);
      const pb = ['low', 'normal', 'high', 'urgent'].indexOf(b.priority);
      if (pa !== pb) return pb - pa;
      return fromDb(a.created_at || 0) - fromDb(b.created_at || 0);
    });
  }, [orders, search, activeDept, filterPriority, filterServer, filterOverdueOnly, overdueThreshold]);

  const kanbanColumns = useMemo(() => ({
    pending: filteredOrders.filter(o => o.status === 'pending'),
    preparing: filteredOrders.filter(o => o.status === 'preparing'),
    ready: filteredOrders.filter(o => o.status === 'ready'),
  }), [filteredOrders]);

  const statsBar = useMemo(() => ({
    pending: orders.filter(o => o.status === 'pending').length,
    preparing: orders.filter(o => o.status === 'preparing').length,
    ready: orders.filter(o => o.status === 'ready').length,
    served: stats.served ?? orders.filter(o => o.status === 'served').length,
    completed: stats.completed ?? orders.filter(o => o.status === 'completed').length,
    cancelled: stats.cancelled ?? orders.filter(o => o.status === 'cancelled').length,
    total: orders.length, // finished orders leave the active list: the totals know them
  }), [orders, stats]);

  const pendingIds = useMemo(() => kanbanColumns.pending.map(o => o.id), [kanbanColumns.pending]);
  const preparingIds = useMemo(() => kanbanColumns.preparing.map(o => o.id), [kanbanColumns.preparing]);
  const readyIds = useMemo(() => kanbanColumns.ready.map(o => o.id), [kanbanColumns.ready]);
  const selectedCount = selectedIds.size;

  if (loading) return <SkeletonKitchen />;

  return (
    <div ref={mainRef} className="flex h-full min-h-[560px] flex-col gap-3 bg-background">
      <div data-pg="head" className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <span data-pg="initial" aria-hidden="true" className="hidden">{tr('Cuisine').charAt(0)}</span>
        <div data-pg="titles" className="me-auto">
          <h1 data-pg="title" className="text-2xl font-bold leading-tight tracking-tight">{tr('Cuisine')}</h1>
          <StatsBar statsBar={statsBar} stats={stats} />
        </div>
        {view === 'kanban' ? (
          <div data-pg="tabs" role="group" aria-label={tr('Affichage')} className="flex rounded-lg border bg-card p-1">
            {[['wall', tr('Mur')], ['board', tr('Étapes')]].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={layout === id} data-testid={`kitchen-layout-${id}`} onClick={() => chooseLayout(id)} className={`h-9 rounded-md px-2.5 text-sm font-semibold ${layout === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
            ))}
          </div>
        ) : null}
        <PageTabs
          value={view}
          onChange={setView}
          tabs={[
            { id: 'kanban', label: tr('Commandes'), icon: ChefHat },
            { id: 'history', label: tr('Historique'), icon: History },
            { id: 'analytics', label: tr('Statistiques'), icon: BarChart3 },
          ]}
        />
        <div className="flex gap-1.5">
          <Button variant="outline" size="icon" className="h-11 w-11" onClick={() => setSoundEnabled(p => !p)} aria-label={soundEnabled ? tr('Couper le son') : tr('Activer le son')}>
            {soundEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </Button>
          <Button variant="outline" size="icon" className="h-11 w-11" onClick={loadOrders} aria-label={tr('Actualiser')}><RotateCcw className="h-5 w-5" /></Button>
          <Button variant="outline" size="icon" className="h-11 w-11" onClick={toggleFullscreen} aria-label={tr('Plein écran')}>
            {fullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex flex-wrap items-center gap-2">
          <DepartmentTabs departments={departments} orders={orders} departmentStats={departmentStats} slaSummary={slaSummary} activeDept={activeDept} onSelect={setActiveDept} onAddDept={() => setShowDeptDialog(true)} />
          <SearchField value={search} onChange={setSearch} placeholder={tr('Table, serveur, article…')} className="ms-auto max-w-[190px]" />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-11 w-28 bg-card"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">{tr('Actives')}</SelectItem>
              <SelectItem value="all">{tr('Toutes')}</SelectItem>
            </SelectContent>
          </Select>
          <Button variant={showFilters ? 'default' : 'outline'} className="h-11" onClick={() => setShowFilters(p => !p)}><SlidersHorizontal className="me-1.5 h-4 w-4" />{' '}{tr('Filtres')}</Button>
        </div>
      ) : null}

      <FilterPanel show={showFilters && view === 'kanban'} departments={departments}
        filterPriority={filterPriority} setFilterPriority={setFilterPriority}
        filterServer={filterServer} setFilterServer={setFilterServer}
        filterOverdueOnly={filterOverdueOnly} setFilterOverdueOnly={setFilterOverdueOnly}
        onReset={resetFilters} />

      {view === 'kanban' && selectedCount > 0 && (
        <div className="shrink-0 rounded-xl border border-primary bg-primary-soft px-4 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-primary-text">{tr('{selectedCount} sélectionnée(s)', { selectedCount })}</span>
            <Separator orientation="vertical" className="h-5" />
            <Button size="sm" variant="outline" className="h-10" onClick={() => batchUpdate([...selectedIds], 'preparing')}><Play className="h-3.5 w-3.5 me-1" />{' '}{tr('Commencer')}</Button>
            <Button size="sm" variant="outline" className="h-10" onClick={() => batchUpdate([...selectedIds], 'ready')}><Check className="h-3.5 w-3.5 me-1" />{' '}{tr('Prêt')}</Button>
            <Button size="sm" variant="outline" className="h-10" onClick={() => batchUpdate([...selectedIds], 'served')}><CheckCircle2 className="h-3.5 w-3.5 me-1" />{' '}{tr('Servi')}</Button>
            <Button size="sm" variant="outline" className="h-10 text-destructive" onClick={() => { const first = orders.find(o => selectedIds.has(o.id)); if (first) { setCancelTarget(first); setCancelReason(''); setCancelDialogOpen(true); } }}><Ban className="h-3.5 w-3.5 me-1" />{' '}{tr('Annuler')}</Button>
            <Button size="sm" variant="ghost" className="h-10 text-muted-foreground" onClick={() => { [...selectedIds].forEach(id => { const o = orders.find(x => x.id === id); if (o) printOrder(o); }); }}><Printer className="h-3.5 w-3.5 me-1" />{' '}{tr('Imprimer')}</Button>
            <Button variant="ghost" size="sm" className="h-10 ms-auto" onClick={() => setSelectedIds(new Set())}><X className="h-3 w-3 me-1" />{' '}{tr('Tout désélectionner')}</Button>
          </div>
        </div>
      )}

      {view === 'kanban' && (
        <div className="min-h-0 flex-1 overflow-auto">
          {filteredOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full">
              <ChefHat className="mb-3 h-10 w-10 text-muted-foreground" />
              <h3 className="mb-1 text-lg font-semibold">{tr('Aucune commande')}</h3>
              <p className="text-muted-foreground">{search ? tr('Aucun résultat pour cette recherche') : tr('Aucune commande active en cuisine')}</p>
            </div>
          ) : layout === 'wall' ? (
            <KitchenWall orders={filteredOrders} tab={wallTab} setTab={setWallTab}
              onStart={(id) => updateStatus(id, 'preparing')} onReady={(id) => updateStatus(id, 'ready')}
              onServe={(id) => updateStatus(id, 'served')} onComplete={(id) => updateStatus(id, 'completed')}
              onView={(o) => { setSelectedOrder(o); setDrawerOpen(true); }}
              onPrint={printOrder} onCancel={(o) => { setCancelTarget(o); setCancelReason(''); setCancelDialogOpen(true); }}
              overdueThreshold={overdueThreshold} selectedIds={selectedIds} onSelect={toggleSelect} />
          ) : (
            <div className="grid h-full min-h-0 grid-cols-1 gap-3 md:grid-cols-3">
              {['pending', 'preparing', 'ready'].map(col => (
                <KanbanColumn key={col} colKey={col} orders={kanbanColumns[col]}
                  onAll={() => batchUpdate(col === 'pending' ? pendingIds : col === 'preparing' ? preparingIds : readyIds, STATUS_CONFIG[col].next)}
                  onStart={(id) => updateStatus(id, 'preparing')} onReady={(id) => updateStatus(id, 'ready')}
                  onServe={(id) => updateStatus(id, 'served')} onComplete={(id) => updateStatus(id, 'completed')}
                  onView={(o) => { setSelectedOrder(o); setDrawerOpen(true); }}
                  onPrint={printOrder} onCancel={(o) => { setCancelTarget(o); setCancelReason(''); setCancelDialogOpen(true); }}
                  overdueThreshold={overdueThreshold} selectedIds={selectedIds} onSelect={toggleSelect}
                  onDrop={handleDrop} dragOverCol={dragOverCol} setDragOverCol={setDragOverCol} />
              ))}
            </div>
          )}
        </div>
      )}

      {view === 'history' && (
        <HistoryView historyOrders={historyOrders} historyLoading={historyLoading}
          historyStatus={historyStatus} setHistoryStatus={setHistoryStatus}
          historyPage={historyPage} setHistoryPage={setHistoryPage}
          historyDateFrom={historyDateFrom} setHistoryDateFrom={setHistoryDateFrom}
          historyDateTo={historyDateTo} setHistoryDateTo={setHistoryDateTo}
          historyDept={historyDept} setHistoryDept={setHistoryDept}
          historyPriority={historyPriority} setHistoryPriority={setHistoryPriority}
          departments={departments} onLoad={loadHistory} onExport={exportHistoryCsv} />
      )}

      {view === 'analytics' && (
        <AnalyticsPanel departmentStats={departmentStats} slaSummary={slaSummary}
          employeeStats={employeeStats} productAnalytics={productAnalytics} stats={stats} />
      )}

      <OrderDetailsSheet order={selectedOrder} open={drawerOpen} onClose={setDrawerOpen}
        onStatusChange={updateStatus} onCancel={(o) => { setCancelTarget(o); setCancelReason(''); setCancelDialogOpen(true); }}
        onPrint={printOrder} config={config} />

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center text-destructive">
              <AlertTriangle className="me-2 h-5 w-5" />{' '}{tr('Annuler la commande')}
            </DialogTitle>
            <DialogDescription>
              {tr('Voulez-vous vraiment annuler la commande {v} ? Cette action est irréversible.', { v: cancelTarget?.sale_id ? `#${cancelTarget.sale_id}` : `#${cancelTarget?.id}` })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-sm">{tr('Raison de l\'annulation (optionnel)')}</Label>
            <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={tr('Ex: Client parti, erreur de commande...')} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelDialogOpen(false)}>{tr('Retour')}</Button>
            <Button variant="destructive" onClick={handleCancel}>
              <Ban className="h-4 w-4 me-1" />{' '}{tr('Confirmer l\'annulation')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDeptDialog} onOpenChange={setShowDeptDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" />{' '}{tr('Ajouter un département')}
            </DialogTitle>
            <DialogDescription>{tr('Créez un nouveau département de préparation cuisine.')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-sm font-medium">{tr('Nom du département *')}</Label>
              <Input value={newDeptName} onChange={(e) => setNewDeptName(e.target.value)}
                placeholder={tr('Ex: Cuisine, Bar, Pâtisserie...')} autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter' && newDeptName.trim()) handleSaveDept(); }} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-sm font-medium">{tr('Icône')}</Label>
                <div className="flex items-center gap-2">
                  <Input value={newDeptIcon} onChange={(e) => setNewDeptIcon(e.target.value)} className="w-16 text-center text-lg" />
                  <span className="text-2xl">{newDeptIcon || '🍽️'}</span>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">{tr('Couleur')}</Label>
                <div className="flex items-center gap-2">
                  <input type="color" value={newDeptColor} onChange={(e) => setNewDeptColor(e.target.value)}
                    className="w-10 h-10 rounded-lg border cursor-pointer p-0.5" />
                  <Input value={newDeptColor} onChange={(e) => setNewDeptColor(e.target.value)} className="flex-1 font-mono text-xs" />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowDeptDialog(false); setNewDeptName(''); setNewDeptIcon('🍽️'); setNewDeptColor('#3B82F6'); }}>{tr('Annuler')}</Button>
            <Button onClick={handleSaveDept} disabled={!newDeptName.trim() || savingDept}>
              {savingDept ? <Loader2 className="h-4 w-4 me-1 animate-spin" /> : <Plus className="h-4 w-4 me-1" />}
              {tr('Créer')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
