import { fromDb } from '../lib/dbTime';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus, Search, User, Phone, Mail, MapPin, Star, Edit2, Trash2, Gift,
  ShoppingBag, TrendingUp, Award, Heart, Clock, DollarSign, Receipt, X,
  ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Tag, FileText,
  Users, BarChart3, Activity, Eye, Power, Check, Loader2, AlertTriangle, CalendarDays,
  Download, Upload
} from 'lucide-react';
import { POSConfiguration } from '../lib/POSConfiguration';
import { useAppConfig } from '../hooks/useAppConfig';
import { usePermissions } from '../contexts/PermissionsContext';
import { getCurrencySymbol } from '../utils/currency';
import { DEFAULT_LEVELS, levelOf, levelPoints } from '../lib/loyalty';

import { PageHeader, SearchField, StatStrip } from '../components/PageKit';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Card, CardContent } from '../components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Badge } from '../components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { ScrollArea } from '../components/ui/scroll-area';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/ui/tooltip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { figures, tr, getLocale } from '@/lib/i18n';
import { trSaved } from '@/lib/savedText';

const PAGE_SIZE = 25;

const STATUS_FILTERS = [
  { value: 'all', label: tr('Tous les clients') },
  { value: 'active', label: tr('Actifs') },
  { value: 'inactive', label: tr('Inactifs') },
  { value: 'with_purchases', label: tr('Avec achats') },
  { value: 'without_purchases', label: tr('Sans achats') },
  { value: 'recently_added', label: tr('Récemment ajoutés') },
  { value: 'recently_active', label: tr('Récemment actifs') },
];

const NO_MODULES = [];

const SORT_OPTIONS = [
  { value: 'name-asc', label: tr('Nom A→Z') },
  { value: 'name-desc', label: tr('Nom Z→A') },
  { value: 'created_at-desc', label: tr('Récents') },
  { value: 'created_at-asc', label: tr('Anciens') },
  { value: 'loyalty_points-desc', label: tr('Points ↑') },
  { value: 'loyalty_points-asc', label: tr('Points ↓') },
  { value: 'total_spent-desc', label: tr('Dépensé ↑') },
  { value: 'total_spent-asc', label: tr('Dépensé ↓') },
  { value: 'visit_count-desc', label: tr('Visites ↑') },
  { value: 'visit_count-asc', label: tr('Visites ↓') },
  { value: 'last_visit_date-desc', label: tr('Dernière visite ↑') },
  { value: 'last_visit_date-asc', label: tr('Dernière visite ↓') },
];

export default function Customers({ enabledModules = NO_MODULES }) {
  // Points and levels exist only in shops that chose the loyalty module.
  const hasLoyalty = enabledModules.includes('loyalty');
  const { config: electronConfig } = useAppConfig();
  const { canCreate, canUpdate, canDelete, canManage } = usePermissions('customers');
  const permsRef = useRef({ canCreate, canUpdate, canDelete });
  permsRef.current = { canCreate, canUpdate, canDelete };
  const permGuard = (action) => {
    const p = permsRef.current;
    const ok = action === 'create' ? p.canCreate : action === 'delete' ? p.canDelete : p.canUpdate;
    if (!ok) alert(tr('Action non autorisée : vous avez un accès en lecture seule sur les clients.'));
    return ok;
  };
  const getConfig = () => {
    if (electronConfig && electronConfig.theme) {
      return POSConfiguration.createConfig(electronConfig.theme);
    }
    return POSConfiguration.createConfig({});
  };
  const config = getConfig();

  const formatCurrency = (v) => {
    const val = parseFloat(v) || 0;
    return figures(config.currencyPosition === 'before'
      ? `${getCurrencySymbol(config.currency)}${val.toFixed(2)}`
      : `${val.toFixed(2)} ${getCurrencySymbol(config.currency)}`);
  };

  const formatPrice = (v) => {
    const val = parseFloat(v) || 0;
    const symbol = getCurrencySymbol(config.currency || 'TND');
    return figures(config.currencyPosition === 'before'
      ? `${symbol}${val.toFixed(2)}`
      : `${val.toFixed(2)} ${symbol}`);
  };

  const formatDate = (d) => {
    if (!d) return '-';
    try { return new Date(d.endsWith('Z') ? d : d + 'Z').toLocaleDateString(getLocale()); } catch { return '-'; }
  };

  const formatDateTime = (d) => {
    if (!d) return '-';
    try { return new Date(d.endsWith('Z') ? d : d + 'Z').toLocaleString(getLocale()); } catch { return '-'; }
  };

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterLevel, setFilterLevel] = useState('all');
  const [sortBy, setSortBy] = useState('name-asc');
  const [page, setPage] = useState(1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [formData, setFormData] = useState({
    name: '', email: '', phone: '', address: '', loyalty_points: 0, notes: '', tags: ''
  });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailCustomer, setDetailCustomer] = useState(null);
  const [detailTab, setDetailTab] = useState('profile');
  const [detailPurchases, setDetailPurchases] = useState([]);
  const [detailStats, setDetailStats] = useState(null);
  const [detailFavorites, setDetailFavorites] = useState([]);
  const [detailActivity, setDetailActivity] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [purchasesFilter, setPurchasesFilter] = useState('all');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [togglingId, setTogglingId] = useState(null);

  useEffect(() => { loadCustomers(); }, []);

  const loadCustomers = async () => {
    try {
      setLoading(true);
      if (window.electronAPI) {
        const data = await window.electronAPI.getCustomers();
        setCustomers(data || []);
      }
    } catch (error) {
      console.error('Error loading customers:', error);
    } finally {
      setLoading(false);
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.name.trim()) errors.name = tr('Le nom est obligatoire');
    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = tr('Format d\'email invalide');
    }
    if (formData.phone && !/^[\d\s\+\-\(\)]{6,}$/.test(formData.phone)) {
      errors.phone = tr('Format de téléphone invalide');
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    if (!permGuard(editingCustomer ? 'update' : 'create')) return;
    setSaving(true);
    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        address: formData.address.trim(),
        loyalty_points: parseInt(formData.loyalty_points) || 0,
        notes: formData.notes.trim(),
        tags: formData.tags.trim(),
      };
      if (editingCustomer) {
        if (window.electronAPI) {
          await window.electronAPI.updateCustomer(editingCustomer.id, payload, permsRef.current);
        }
      } else {
        if (window.electronAPI) {
          await window.electronAPI.addCustomer(payload, permsRef.current);
        }
      }
      setDialogOpen(false);
      setEditingCustomer(null);
      resetForm();
      await loadCustomers();
    } catch (error) {
      console.error('Error saving customer:', error);
      setFormErrors({ submit: tr('Erreur lors de la sauvegarde: ') + (error.message || '') });
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setFormData({ name: '', email: '', phone: '', address: '', loyalty_points: 0, notes: '', tags: '' });
    setFormErrors({});
  };

  const openCreateDialog = () => {
    setEditingCustomer(null);
    resetForm();
    setDialogOpen(true);
  };

  const openEditDialog = (customer) => {
    setEditingCustomer(customer);
    setFormData({
      name: customer.name || '',
      email: customer.email || '',
      phone: customer.phone || '',
      address: customer.address || '',
      loyalty_points: customer.loyalty_points || 0,
      notes: customer.notes || '',
      tags: Array.isArray(customer.tags) ? customer.tags.join(', ') : (customer.tags || ''),
    });
    setFormErrors({});
    setDialogOpen(true);
  };

  const handleDelete = async (customer) => {
    if (!window.electronAPI) return;
    if (!permGuard('delete')) return;
    try {
      await window.electronAPI.deleteCustomer(customer.id, permsRef.current);
      setDeleteTarget(null);
      setDeleteError('');
      await loadCustomers();
    } catch (error) {
      setDeleteError(error.message || tr('Impossible de supprimer ce client. Il a peut-être des ventes ou rendez-vous associés.'));
    }
  };

  const handleToggleActive = async (customer) => {
    try {
      setTogglingId(customer.id);
      if (window.electronAPI) {
        await window.electronAPI.toggleCustomerActive(customer.id, permsRef.current);
      }
      await loadCustomers();
    } catch (error) {
      console.error('Error toggling customer:', error);
    } finally {
      setTogglingId(null);
    }
  };

  const handleExportCSV = () => {
    const headers = [tr('Nom'), tr('Email'), tr('Téléphone'), tr('Adresse'), ...(hasLoyalty ? [tr('Points fidélité')] : []), tr('Total dépensé'), tr('Visites'), tr('Dernière visite'), tr('Actif'), tr('Notes'), tr('Tags'), tr('Date inscription')];
    const rows = filteredAndSorted.map(c => [
      c.name, c.email || '', c.phone || '', c.address || '', ...(hasLoyalty ? [c.loyalty_points || 0] : []),
      c.total_spent || 0, c.visit_count || 0, c.last_visit_date || '',
      c.is_active ? tr('Oui') : tr('Non'), c.notes || '', c.tags || '', c.created_at || ''
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `clients_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const handleImportCSV = () => {
    if (!permGuard('create')) return;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.csv';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      const lines = text.split('\n').filter(Boolean);
      if (lines.length < 2) return;
      const hdrs = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
      let count = 0;
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim().replace(/"/g, ''));
        const row = {};
        const cell = (title) => row[title] || row[tr(title)]; // the list may come from a till in another language
        hdrs.forEach((h, idx) => { row[h] = values[idx] || ''; });
        const customerData = {
          name: cell('Nom') || '', email: cell('Email') || '', phone: cell('Téléphone') || '',
          address: cell('Adresse') || '', loyalty_points: parseInt(cell('Points fidélité') || '0') || 0,
          notes: cell('Notes') || '', tags: cell('Tags') || ''
        };
        if (!customerData.name) continue;
        try {
          if (window.electronAPI) await window.electronAPI.addCustomer(customerData, permsRef.current);
          count++;
        } catch { /* skip duplicates */ }
      }
      if (count > 0) {
        await loadCustomers();
        setImportResult(tr('{count} client(s) importé(s)', { count }));
        setTimeout(() => setImportResult(''), 3000);
      }
    };
    input.click();
  };

  const [importResult, setImportResult] = useState('');

  // The levels are set on the Fidélité page.
  const [loyaltyLevels, setLoyaltyLevels] = useState(DEFAULT_LEVELS);
  useEffect(() => {
    if (!hasLoyalty || !window.electronAPI?.posLoyalty) return;
    window.electronAPI.posLoyalty().then((result) => { if (result.ok) setLoyaltyLevels(result.program.levels); }, () => {});
  }, [hasLoyalty]);
  const getActiveLevel = (customer) => levelOf(levelPoints(customer), loyaltyLevels);

  const openDetailView = async (customer) => {
    setDetailCustomer(customer);
    setDetailTab('profile');
    setPurchasesFilter('all');
    setDetailOpen(true);
    setLoadingDetail(true);
    try {
      if (window.electronAPI) {
        const [purchasesData, statsData, favData, actData] = await Promise.all([
          window.electronAPI.getCustomerPurchases(customer.id).catch(() => []),
          window.electronAPI.getCustomerStats(customer.id).catch(() => null),
          window.electronAPI.getCustomerFavoriteProducts(customer.id).catch(() => []),
          window.electronAPI.getCustomerActivity(customer.id).catch(() => []),
        ]);
        setDetailPurchases(purchasesData || []);
        setDetailStats(statsData);
        setDetailFavorites(favData || []);
        setDetailActivity(actData || []);
      }
    } catch (error) {
      console.error('Error loading detail:', error);
    } finally {
      setLoadingDetail(false);
    }
  };

  const filteredAndSorted = useMemo(() => {
    let result = [...customers];

    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      result = result.filter(c =>
        c.name?.toLowerCase().includes(s) ||
        c.email?.toLowerCase().includes(s) ||
        c.phone?.includes(s) ||
        c.address?.toLowerCase().includes(s) ||
        (Array.isArray(c.tags) ? c.tags.join(' ').toLowerCase().includes(s) : c.tags?.toLowerCase().includes(s))
      );
    }

    if (filterStatus !== 'all') {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      switch (filterStatus) {
        case 'active': result = result.filter(c => c.is_active !== false); break;
        case 'inactive': result = result.filter(c => c.is_active === false); break;
        case 'with_purchases': result = result.filter(c => (c.visit_count || 0) > 0); break;
        case 'without_purchases': result = result.filter(c => !c.visit_count || c.visit_count === 0); break;
        case 'recently_added':
          result = result.filter(c => c.created_at && fromDb(c.created_at) >= thirtyDaysAgo);
          break;
        case 'recently_active':
          result = result.filter(c => c.last_visit_date && new Date(c.last_visit_date) >= thirtyDaysAgo);
          break;
      }
    }

    if (filterLevel !== 'all') {
      result = result.filter(c => getActiveLevel(c).name === filterLevel);
    }

    const [key, dir] = sortBy.split('-');
    result.sort((a, b) => {
      let cmp = 0;
      switch (key) {
        case 'name': cmp = (a.name || '').localeCompare(b.name || ''); break;
        case 'created_at':
          cmp = fromDb(a.created_at || 0) - fromDb(b.created_at || 0); break;
        case 'loyalty_points':
          cmp = (a.loyalty_points || 0) - (b.loyalty_points || 0); break;
        case 'total_spent':
          cmp = (a.total_spent || 0) - (b.total_spent || 0); break;
        case 'visit_count':
          cmp = (a.visit_count || 0) - (b.visit_count || 0); break;
        case 'last_visit_date':
          cmp = new Date(a.last_visit_date || 0) - new Date(b.last_visit_date || 0); break;
        default: cmp = 0;
      }
      return dir === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [customers, searchTerm, filterStatus, filterLevel, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const paginatedCustomers = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredAndSorted.slice(start, start + PAGE_SIZE);
  }, [filteredAndSorted, page]);

  useEffect(() => { setPage(1); }, [searchTerm, filterStatus, filterLevel, sortBy]);

  const stats = useMemo(() => {
    const total = customers.length;
    const active = customers.filter(c => c.is_active !== false).length;
    const vip = customers.filter(c => levelPoints(c) >= loyaltyLevels[0].min).length;
    const totalPoints = customers.reduce((sum, c) => sum + (c.loyalty_points || 0), 0);
    const totalRevenue = customers.reduce((sum, c) => sum + (c.total_spent || 0), 0);
    const withVisits = customers.filter(c => (c.visit_count || 0) > 0);
    const avgTicket = withVisits.length > 0
      ? withVisits.reduce((sum, c) => sum + (c.total_spent || 0), 0) / withVisits.reduce((sum, c) => sum + (c.visit_count || 0), 0)
      : 0;
    const avgVisits = total > 0
      ? customers.reduce((sum, c) => sum + (c.visit_count || 0), 0) / total
      : 0;
    return { total, active, vip, totalPoints, totalRevenue, avgTicket, avgVisits };
  }, [customers, loyaltyLevels]);

  const detailPurchasesFiltered = useMemo(() => {
    if (purchasesFilter === 'all') return detailPurchases;
    if (purchasesFilter === 'cash') return detailPurchases.filter(p => p.payment_method === 'cash');
    if (purchasesFilter === 'card') return detailPurchases.filter(p => p.payment_method === 'card');
    if (purchasesFilter === 'credit') return detailPurchases.filter(p => p.payment_method === 'credit');
    return detailPurchases;
  }, [detailPurchases, purchasesFilter]);

  if (loading) {
    return (
      <div className="space-y-6 p-6">
        <div className="flex justify-between items-center">
          <div>
            <div className="h-8 w-48 bg-muted rounded animate-pulse mb-2" />
            <div className="h-4 w-72 bg-muted rounded animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {[...Array(7)].map((_, i) => (
            <div key={i} className="h-24 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-96 bg-muted rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="space-y-4">
        {/* HEADER */}
        <PageHeader
          title={tr('Clients')}
          subtitle={<>{tr('{total} client{v} enregistré{v2}', { total: stats.total, v: stats.total > 1 ? 's' : '', v2: stats.total > 1 ? 's' : '' })}{importResult ? <span className="ms-2 font-medium text-success">{importResult}</span> : null}</>}
        >
            <Button variant="outline" className="h-11" onClick={handleImportCSV} disabled={!canCreate}>
              <Upload className="h-4 w-4 me-1" />{' '}{tr('Importer')}
            </Button>
            <Button variant="outline" className="h-11" onClick={handleExportCSV} disabled={!canManage || filteredAndSorted.length === 0}>
              <Download className="h-4 w-4 me-1" />{' '}{tr('Exporter')}
            </Button>
            {canCreate && (
              <Button className="h-11" onClick={openCreateDialog}>
                <Plus className="h-4 w-4 me-1" />{' '}{tr('Nouveau client')}
              </Button>
            )}
        </PageHeader>

        <StatStrip
          items={[
            { label: tr('Actifs'), value: stats.active },
            ...(hasLoyalty ? [
              { label: tr('Niveau {name}', { name: tr(loyaltyLevels[0].name) }), value: stats.vip },
              { label: tr('Points en circulation'), value: stats.totalPoints.toLocaleString(getLocale()) },
            ] : []),
            { label: tr('Chiffre d\'affaires'), value: formatPrice(stats.totalRevenue) },
            { label: tr('Panier moyen'), value: formatPrice(stats.avgTicket) },
            { label: tr('Visites par client'), value: stats.avgVisits.toFixed(1) },
          ]}
        />

        {/* SEARCH + FILTERS */}
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={searchTerm} onChange={setSearchTerm} placeholder={tr('Nom, téléphone, email, adresse…')} />
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-[160px] h-11 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map(s => (
                <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasLoyalty && (
            <Select value={filterLevel} onValueChange={setFilterLevel}>
              <SelectTrigger className="w-[170px] h-11 bg-card">
                <Award className="h-3.5 w-3.5 me-1 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr('Tous niveaux')}</SelectItem>
                {loyaltyLevels.map(l => (
                  <SelectItem key={l.name} value={l.name}>{l.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-[180px] h-11 bg-card">
              <ArrowUpDown className="h-3.5 w-3.5 me-1 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.filter(o => hasLoyalty || !o.value.startsWith('loyalty_points')).map(o => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(searchTerm || filterStatus !== 'all' || filterLevel !== 'all') && (
            <Button variant="ghost" size="sm" className="h-11" onClick={() => { setSearchTerm(''); setFilterStatus('all'); setFilterLevel('all'); }}>
              <X className="h-3.5 w-3.5 me-1" />{' '}{tr('Réinitialiser')}
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {tr('{length} client{v} affiché{v2} sur {length2}', { length: filteredAndSorted.length, v: filteredAndSorted.length !== 1 ? 's' : '', v2: filteredAndSorted.length !== 1 ? 's' : '', length2: customers.length })}
        </p>

        {/* CUSTOMER TABLE */}
        <Card data-pg="list" className="gap-0 py-0">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10"></TableHead>
                    <TableHead>{tr('Nom')}</TableHead>
                    <TableHead>{tr('Contact')}</TableHead>
                    {hasLoyalty && <TableHead>{tr('Fidélité')}</TableHead>}
                    <TableHead className="text-end">{tr('Visites')}</TableHead>
                    <TableHead className="text-end">{tr('Total dépensé')}</TableHead>
                    <TableHead>{tr('Dernière visite')}</TableHead>
                    <TableHead>{tr('Statut')}</TableHead>
                    <TableHead className="w-28">{tr('Actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCustomers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={hasLoyalty ? 9 : 8} className="text-center py-12 text-muted-foreground">
                        <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        <p>{searchTerm || filterStatus !== 'all' || filterLevel !== 'all'
                          ? tr('Aucun client trouvé pour cette recherche')
                          : tr('Aucun client enregistré')}</p>
                      </TableCell>
                    </TableRow>
                  ) : paginatedCustomers.map((customer) => {
                    const level = getActiveLevel(customer);
                    const isActive = customer.is_active !== false;
                    const tagsList = Array.isArray(customer.tags) ? customer.tags : (customer.tags ? customer.tags.split(',').map(t => t.trim()).filter(Boolean) : []);
                    return (
                      <TableRow key={customer.id} className="cursor-pointer" onClick={() => openDetailView(customer)}>
                        <TableCell>
                          <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                            {customer.name ? (
                              <span className="text-sm font-semibold text-muted-foreground">{customer.name.charAt(0).toUpperCase()}</span>
                            ) : (
                              <User className="h-4 w-4 text-muted-foreground/40" />
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm leading-tight">{customer.name}</p>
                            {tagsList.length > 0 && (
                              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                {tagsList.slice(0, 2).map((tag, i) => (
                                  <Badge key={i} variant="secondary" className="text-[9px] px-1 py-0">{tag}</Badge>
                                ))}
                                {tagsList.length > 2 && <span className="text-[9px] text-muted-foreground">+{tagsList.length - 2}</span>}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5 text-xs text-muted-foreground">
                            {customer.email && (
                              <div className="flex items-center gap-1"><Mail className="h-3 w-3 flex-shrink-0" /><span className="truncate max-w-[150px]">{customer.email}</span></div>
                            )}
                            {customer.phone && (
                              <div className="flex items-center gap-1"><Phone className="h-3 w-3 flex-shrink-0" /><span dir="ltr">{customer.phone}</span></div>
                            )}
                            {customer.address && (
                              <div className="flex items-center gap-1"><MapPin className="h-3 w-3 flex-shrink-0" /><span className="truncate max-w-[150px]">{customer.address}</span></div>
                            )}
                          </div>
                        </TableCell>
                        {hasLoyalty && (
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Badge className={`${level.color} text-[10px]`}>{tr(level.name)}</Badge>
                              <span className="text-xs text-muted-foreground tabular-nums">{tr('{v} pts', { v: customer.loyalty_points || 0 })}</span>
                            </div>
                          </TableCell>
                        )}
                        <TableCell className="text-end text-sm tabular-nums">{customer.visit_count || 0}</TableCell>
                        <TableCell className="text-end text-sm font-medium tabular-nums">{formatPrice(customer.total_spent)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(customer.last_visit_date)}</TableCell>
                        <TableCell>
                          <Badge variant={isActive ? 'default' : 'secondary'} className="text-[10px]">
                            {isActive ? tr('Actif') : tr('Inactif')}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                            {canUpdate && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditDialog(customer)}>
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{tr('Modifier')}</TooltipContent>
                              </Tooltip>
                            )}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openDetailView(customer)}>
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>{tr('Détails')}</TooltipContent>
                            </Tooltip>
                            {canUpdate && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => handleToggleActive(customer)}
                                    disabled={togglingId === customer.id}
                                  >
                                    {togglingId === customer.id
                                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      : <Power className={`h-3.5 w-3.5 ${isActive ? 'text-success' : 'text-muted-foreground'}`} />
                                    }
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{isActive ? tr('Désactiver') : tr('Activer')}</TooltipContent>
                              </Tooltip>
                            )}
                            {canDelete && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => { setDeleteTarget(customer); setDeleteError(''); }}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>{tr('Supprimer')}</TooltipContent>
                            </Tooltip>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t">
                <p className="text-xs text-muted-foreground">
                  {tr('Page {page} / {totalPages}', { page, totalPages })}
                </p>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" className="h-7" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" className="h-7" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ═══════════════════════ CREATE / EDIT DIALOG ═══════════════════════ */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="sm:max-w-[520px] max-h-[85vh] flex flex-col">
            <DialogHeader className="flex-shrink-0">
              <DialogTitle>{editingCustomer ? tr('Modifier le client') : tr('Nouveau client')}</DialogTitle>
            </DialogHeader>
            <ScrollArea className="flex-1 min-h-0 pe-4">
              <form onSubmit={handleSubmit} className="space-y-4 pb-2">
                <div className="grid gap-2">
                  <Label>{tr('Nom *')}</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder={tr('Nom complet')}
                    className={formErrors.name ? 'border-destructive' : ''}
                  />
                  {formErrors.name && <p className="text-xs text-destructive">{formErrors.name}</p>}
                </div>
                <div className="grid gap-2">
                  <Label>{tr('Email')}</Label>
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="email@exemple.com"
                    className={formErrors.email ? 'border-destructive' : ''}
                  />
                  {formErrors.email && <p className="text-xs text-destructive">{formErrors.email}</p>}
                </div>
                <div className="grid gap-2">
                  <Label>{tr('Téléphone')}</Label>
                  <Input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="01 23 45 67 89"
                    className={formErrors.phone ? 'border-destructive' : ''}
                  />
                  {formErrors.phone && <p className="text-xs text-destructive">{formErrors.phone}</p>}
                </div>
                <div className="grid gap-2">
                  <Label>{tr('Adresse')}</Label>
                  <Textarea
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder={tr('Adresse complète')}
                    rows={2}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  {hasLoyalty && (
                    <div className="grid gap-2">
                      <Label>{tr('Points de fidélité')}</Label>
                      <Input
                        type="number"
                        value={formData.loyalty_points}
                        onChange={(e) => setFormData({ ...formData, loyalty_points: parseInt(e.target.value) || 0 })}
                        min="0"
                      />
                    </div>
                  )}
                  <div className={hasLoyalty ? 'grid gap-2' : 'col-span-2 grid gap-2'}>
                    <Label>{tr('Tags')}</Label>
                    <Input
                      value={formData.tags}
                      onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                      placeholder={tr('vip, fidèle, ...')}
                    />
                    <p className="text-[10px] text-muted-foreground">{tr('Séparez par des virgules')}</p>
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label>{tr('Notes')}</Label>
                  <Textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder={tr('Notes internes sur le client...')}
                    rows={3}
                  />
                </div>
                {formErrors.submit && (
                  <p className="text-xs text-destructive bg-destructive/10 p-2 rounded">{formErrors.submit}</p>
                )}
              </form>
            </ScrollArea>
            <DialogFooter className="flex-shrink-0 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>{tr('Annuler')}</Button>
              <Button onClick={handleSubmit} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
                {editingCustomer ? tr('Enregistrer') : tr('Créer')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ═══════════════════════ DETAIL SHEET (as Dialog) ═══════════════════════ */}
        <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
          <DialogContent className="sm:max-w-[700px] max-h-[85vh] flex flex-col">
            <DialogHeader className="flex-shrink-0">
              <DialogTitle className="flex items-center gap-2">
                {detailCustomer && (
                  <>
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                      <span className="text-base font-bold text-muted-foreground">{detailCustomer.name?.charAt(0)?.toUpperCase()}</span>
                    </div>
                    <div>
                      <p>{detailCustomer.name}</p>
                      <p className="text-sm font-normal text-muted-foreground">{detailCustomer.email || detailCustomer.phone || ''}</p>
                    </div>
                  </>
                )}
              </DialogTitle>
            </DialogHeader>

            {detailCustomer && (
              <Tabs value={detailTab} onValueChange={setDetailTab} className="flex-1 min-h-0 flex flex-col">
                <TabsList className="flex-shrink-0 h-10 w-full justify-start">
                  <TabsTrigger value="profile" className="text-xs"><User className="h-3.5 w-3.5 me-1" />{tr('Profil')}</TabsTrigger>
                  <TabsTrigger value="purchases" className="text-xs"><ShoppingBag className="h-3.5 w-3.5 me-1" />{tr('Achats')}</TabsTrigger>
                  <TabsTrigger value="stats" className="text-xs"><TrendingUp className="h-3.5 w-3.5 me-1" />{tr('Statistiques')}</TabsTrigger>
                  <TabsTrigger value="favorites" className="text-xs"><Heart className="h-3.5 w-3.5 me-1" />{tr('Favoris')}</TabsTrigger>
                  <TabsTrigger value="activity" className="text-xs"><Activity className="h-3.5 w-3.5 me-1" />{tr('Activité')}</TabsTrigger>
                </TabsList>

                <ScrollArea className="flex-1 min-h-0 mt-4">
                  {/* TAB: PROFILE */}
                  {detailTab === 'profile' && (
                    <div className="space-y-4 pe-2">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Nom')}</Label>
                          <p className="text-sm font-medium">{detailCustomer.name}</p>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Email')}</Label>
                          <p className="text-sm">{detailCustomer.email || '-'}</p>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Téléphone')}</Label>
                          <p className="text-sm">{detailCustomer.phone || '-'}</p>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Adresse')}</Label>
                          <p className="text-sm">{detailCustomer.address || '-'}</p>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Inscription')}</Label>
                          <p className="text-sm">{formatDate(detailCustomer.created_at)}</p>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Statut')}</Label>
                          <Badge variant={detailCustomer.is_active !== false ? 'default' : 'secondary'} className="text-xs">
                            {detailCustomer.is_active !== false ? tr('Actif') : tr('Inactif')}
                          </Badge>
                        </div>
                      </div>
                      {hasLoyalty && (
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Fidélité')}</Label>
                          <div className="flex items-center gap-3">
                            <Badge className={`${getActiveLevel(detailCustomer).color} text-xs`}>
                              {getActiveLevel(detailCustomer).name}
                            </Badge>
                            <span className="text-lg font-bold tabular-nums">{tr('{v} pts', { v: detailCustomer.loyalty_points || 0 })}</span>
                          </div>
                        </div>
                      )}
                      {(() => {
                        const tagsList = Array.isArray(detailCustomer.tags) ? detailCustomer.tags : (detailCustomer.tags ? detailCustomer.tags.split(',').map(t => t.trim()).filter(Boolean) : []);
                        return tagsList.length > 0 ? (
                          <div className="space-y-1">
                            <Label className="text-muted-foreground text-xs">{tr('Tags')}</Label>
                            <div className="flex items-center gap-1 flex-wrap">
                              {tagsList.map((tag, i) => (
                                <Badge key={i} variant="secondary" className="text-xs">{tag}</Badge>
                              ))}
                            </div>
                          </div>
                        ) : null;
                      })()}
                      {detailCustomer.notes && (
                        <div className="space-y-1">
                          <Label className="text-muted-foreground text-xs">{tr('Notes')}</Label>
                          <p className="text-sm whitespace-pre-wrap bg-muted/50 p-3 rounded-lg">{detailCustomer.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB: PURCHASES */}
                  {detailTab === 'purchases' && (
                    <div className="space-y-3 pe-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Select value={purchasesFilter} onValueChange={setPurchasesFilter}>
                          <SelectTrigger className="w-[160px] h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">{tr('Tous les paiements')}</SelectItem>
                            <SelectItem value="cash">{tr('Espèces')}</SelectItem>
                            <SelectItem value="card">{tr('Carte')}</SelectItem>
                            <SelectItem value="credit">{tr('Crédit')}</SelectItem>
                          </SelectContent>
                        </Select>
                        <span className="text-xs text-muted-foreground">{tr('{length} achat(s)', { length: detailPurchasesFiltered.length })}</span>
                      </div>
                      {loadingDetail ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : detailPurchasesFiltered.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <ShoppingBag className="h-8 w-8 mx-auto mb-2 opacity-30" />
                          <p>{tr('Aucun achat trouvé')}</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {detailPurchasesFiltered.map(p => (
                            <div key={p.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
                                  <Receipt className="h-4 w-4 text-muted-foreground" />
                                </div>
                                <div>
                                  <p className="text-sm font-medium">{tr('Vente #{id}', { id: p.id })}</p>
                                  <p className="text-xs text-muted-foreground">{formatDateTime(p.created_at)}</p>
                                  {p.cashier_name && <p className="text-[10px] text-muted-foreground">{tr('Caissier: {cashier_name}', { cashier_name: p.cashier_name })}</p>}
                                </div>
                              </div>
                              <div className="text-end">
                                <p className="text-sm font-semibold tabular-nums">{formatPrice(p.total)}</p>
                                <div className="flex items-center gap-1 justify-end text-xs text-muted-foreground">
                                  <span>{tr('{v} article(s)', { v: p.total_items || p.item_count || 0 })}</span>
                                  {p.payment_method && (
                                    <>
                                      <span>·</span>
                                      <Badge variant="outline" className="text-[9px]">{p.payment_method}</Badge>
                                    </>
                                  )}
                                </div>
                                {p.discount > 0 && (
                                  <p className="text-[10px] text-success">{figures(`-${formatPrice(p.discount)}`)}</p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB: STATISTICS */}
                  {detailTab === 'stats' && (
                    <div className="space-y-4 pe-2">
                      {loadingDetail ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : (
                        <>
                          <div className={`grid grid-cols-2 gap-3 ${hasLoyalty ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
                            {[
                              { label: tr('Visites'), value: detailStats?.visit_count || detailCustomer.visit_count || 0, icon: ShoppingBag, color: '#3b82f6', bg: 'color-mix(in srgb, #3b82f6 15%, transparent)' },
                              { label: tr('Total dépensé'), value: formatPrice(detailStats?.total_spent || detailCustomer.total_spent), icon: DollarSign, color: '#22c55e', bg: 'color-mix(in srgb, #22c55e 15%, transparent)' },
                              { label: tr('Panier moyen'), value: formatPrice(detailStats?.average_ticket), icon: TrendingUp, color: '#8b5cf6', bg: 'color-mix(in srgb, #8b5cf6 15%, transparent)' },
                              ...(hasLoyalty ? [{ label: tr('Points fidélité'), value: detailCustomer.loyalty_points || 0, icon: Award, color: '#f59e0b', bg: 'color-mix(in srgb, #f59e0b 15%, transparent)' }] : []),
                            ].map((s, i) => (
                              <Card key={i}>
                                <CardContent className="p-3 text-center">
                                  <div className="w-8 h-8 rounded-lg flex items-center justify-center mx-auto mb-1" style={{ backgroundColor: s.bg }}>
                                    <s.icon className="h-4 w-4" style={{ color: s.color }} />
                                  </div>
                                  <p className="text-lg font-bold tabular-nums">{s.value}</p>
                                  <p className="text-[10px] text-muted-foreground">{s.label}</p>
                                </CardContent>
                              </Card>
                            ))}
                          </div>

                          {detailStats?.monthly_spending && detailStats.monthly_spending.length > 0 && (
                            <div className="space-y-2">
                              <Label className="text-xs text-muted-foreground">{tr('Dépenses mensuelles')}</Label>
                              <div className="space-y-1">
                                {detailStats.monthly_spending.map((m, i) => {
                                  const maxSpend = Math.max(...detailStats.monthly_spending.map(x => x.total || 0), 1);
                                  const width = ((m.total || 0) / maxSpend) * 100;
                                  return (
                                    <div key={i} className="flex items-center gap-3 text-xs">
                                      <span className="w-16 text-muted-foreground tabular-nums">{m.month}</span>
                                      <div className="flex-1 h-4 bg-muted rounded-full overflow-hidden">
                                        <div className="h-full bg-primary/60 rounded-full" style={{ width: `${width}%` }} />
                                      </div>
                                      <span className="w-20 text-end font-medium tabular-nums">{formatPrice(m.total)}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {detailStats?.visit_frequency && (
                            <div className="space-y-2">
                              <Label className="text-xs text-muted-foreground">{tr('Fréquence des visites')}</Label>
                              <div className="grid grid-cols-2 gap-3">
                                <div className="bg-muted/50 rounded-lg p-3">
                                  <p className="text-[10px] text-muted-foreground">{tr('Première visite')}</p>
                                  <p className="text-sm font-medium">{formatDate(detailStats.visit_frequency.first_visit)}</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-3">
                                  <p className="text-[10px] text-muted-foreground">{tr('Dernière visite')}</p>
                                  <p className="text-sm font-medium">{formatDate(detailStats.visit_frequency.last_visit)}</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-3">
                                  <p className="text-[10px] text-muted-foreground">{tr('Total visites')}</p>
                                  <p className="text-sm font-medium">{detailStats.visit_frequency.total_visits || 0}</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-3">
                                  <p className="text-[10px] text-muted-foreground">{tr('Jours entre visites (moy.)')}</p>
                                  <p className="text-sm font-medium">{detailStats.visit_frequency.avg_days_between ? detailStats.visit_frequency.avg_days_between.toFixed(0) + ' j' : '-'}</p>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB: FAVORITES */}
                  {detailTab === 'favorites' && (
                    <div className="space-y-3 pe-2">
                      {loadingDetail ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : detailFavorites.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <Heart className="h-8 w-8 mx-auto mb-2 opacity-30" />
                          <p>{tr('Aucun produit favori')}</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {detailFavorites.map((f, i) => (
                            <div key={f.id || i} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-destructive-soft flex items-center justify-center">
                                  <Heart className="h-4 w-4 text-destructive" />
                                </div>
                                <div>
                                  <p className="text-sm font-medium">{f.name}</p>
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    {f.avg_purchase_price != null && (
                                      <span>{tr('Prix moy: {v}', { v: formatPrice(f.avg_purchase_price) })}</span>
                                    )}
                                    {f.current_price != null && f.current_price !== f.avg_purchase_price && (
                                      <span>{tr('· Actuel: {v}', { v: formatPrice(f.current_price) })}</span>
                                    )}
                                    {f.last_purchased_at && (
                                      <span>{tr('· Dernier: {v}', { v: formatDate(f.last_purchased_at) })}</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="text-end">
                                <p className="text-sm font-semibold tabular-nums">×{f.total_qty || 0}</p>
                                <p className="text-[10px] text-muted-foreground">{tr('{v} fois', { v: f.times_bought || 0 })}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB: ACTIVITY */}
                  {detailTab === 'activity' && (
                    <div className="space-y-3 pe-2">
                      {loadingDetail ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : detailActivity.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <Activity className="h-8 w-8 mx-auto mb-2 opacity-30" />
                          <p>{tr('Aucune activité enregistrée')}</p>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="absolute start-4 top-0 bottom-0 w-px bg-border" />
                          <div className="space-y-4">
                            {detailActivity.map((act, i) => {
                              const typeColors = {
                                sale: { bg: 'bg-success-soft', icon: ShoppingBag, color: 'text-success', label: tr('Vente') },
                                purchase: { bg: 'bg-primary-soft', icon: ShoppingBag, color: 'text-primary-text', label: tr('Achat') },
                                loyalty: { bg: 'bg-purple-500/15', icon: Gift, color: 'text-purple-600 dark:text-purple-300', label: tr('Fidélité') },
                                appointment: { bg: 'bg-warning-soft', icon: CalendarDays, color: 'text-warning', label: tr('Rendez-vous') },
                                reservation: { bg: 'bg-primary-soft', icon: CalendarDays, color: 'text-primary-text', label: tr('Réservation') },
                                refund: { bg: 'bg-destructive-soft', icon: ShoppingBag, color: 'text-destructive', label: tr('Retour') },
                                note: { bg: 'bg-muted', icon: FileText, color: 'text-muted-foreground', label: tr('Note') },
                              };
                              const style = typeColors[act.type] || typeColors.sale;
                              return (
                                <div key={i} className="flex gap-3 relative">
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 z-10 ${style.bg}`}>
                                    <style.icon className={`h-4 w-4 ${style.color}`} />
                                  </div>
                                  <div className="flex-1 pb-2">
                                    <div className="flex items-center gap-2 mb-0.5">
                                      <Badge variant="outline" className="text-[9px]">{style.label}</Badge>
                                      <span className="text-[10px] text-muted-foreground">{formatDateTime(act.created_at)}</span>
                                    </div>
                                    {act.amount != null && (
                                      <p className="text-sm font-medium">{formatPrice(act.amount)}</p>
                                    )}
                                    {act.service_name && (
                                      <p className="text-xs text-muted-foreground">{act.service_name}</p>
                                    )}
                                    {act.payment_method && (
                                      <p className="text-[10px] text-muted-foreground">{tr('Paiement: {payment_method}', { payment_method: act.payment_method })}</p>
                                    )}
                                    {act.notes && (
                                      <p className="text-xs text-muted-foreground mt-0.5">{trSaved(act.notes)}</p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </ScrollArea>
              </Tabs>
            )}

            <DialogFooter className="flex-shrink-0 pt-2">
              <Button variant="outline" onClick={() => setDetailOpen(false)}>{tr('Fermer')}</Button>
              {detailCustomer && canUpdate && (
                <Button onClick={() => { setDetailOpen(false); openEditDialog(detailCustomer); }}>
                  <Edit2 className="h-4 w-4 me-1" />{' '}{tr('Modifier')}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ═══════════════════════ DELETE CONFIRMATION ═══════════════════════ */}
        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteError(''); } }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                {tr('Supprimer le client')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {deleteError ? (
                  <span className="text-destructive">{deleteError}</span>
                ) : (
                  <>
                    {tr('Êtes-vous sûr de vouloir supprimer')}{' '}<strong>{deleteTarget?.name}</strong>{' '}{tr('? Cette action est irréversible.')}
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => { setDeleteTarget(null); setDeleteError(''); }}>
                {deleteError ? tr('Fermer') : tr('Annuler')}
              </AlertDialogCancel>
              {!deleteError && (
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => deleteTarget && handleDelete(deleteTarget)}
                >
                  {tr('Supprimer')}
                </AlertDialogAction>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
