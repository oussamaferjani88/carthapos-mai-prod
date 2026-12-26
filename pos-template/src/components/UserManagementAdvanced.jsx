import { isModuleSetEnabled, normalizeModuleName } from '../config/moduleRoutes';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { ScrollArea } from './ui/scroll-area';
import { Switch } from './ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { useAppConfig } from '../hooks/useAppConfig';
import { canonicalModule, roleModuleDefaults } from '../lib/permissions';
import { usePermissions } from '../contexts/PermissionsContext';
import {
  Plus, Edit2, Trash2, UserCheck, UserX, Shield, Users, X, FileText, RefreshCw,
  ChevronDown, ChevronUp, Clock, Lock, Search, Key, AlertTriangle, Check, Save,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { PageHeader, PageTabs, SearchField, StatStrip } from './PageKit';
import { tr, getLocale } from '@/lib/i18n';
import { trSaved } from '@/lib/savedText';

const BASE_MODULES = [
  { id: 'sales', label: tr('Point de vente'), icon: '💳', description: tr('Caisse, encaissement et gestion des ventes') },
  { id: 'dashboard', label: tr('Tableau de bord'), icon: '📊', description: tr('Vue d\'ensemble des ventes et statistiques') },
  { id: 'products', label: tr('Produits'), icon: '📦', description: tr('Gestion du catalogue de produits') },
  { id: 'customers', label: tr('Clients'), icon: '👥', description: tr('Gestion de la base clients') },
  { id: 'reports', label: tr('Rapports'), icon: '📈', description: tr('Rapports et analyses de ventes') },
  { id: 'inventory', label: tr('Gestion de stock'), icon: '🏭', description: tr('Accès à la page Produits et gestion des produits et du stock') },
  { id: 'settings', label: tr('Paramètres'), icon: '⚙️', description: tr('Configuration du système') },
  { id: 'user-management', label: tr('Gestion des utilisateurs'), icon: '🛡️', description: tr('Gestion des comptes utilisateurs et attributions de permissions') },
];

/** Base permissions that still need a licence module (the others are always there). */
const BASE_MODULE_LICENCE = { customers: 'customer-management' };

const OPTIONAL_MODULES = [
  { id: 'kitchen', label: tr('Cuisine'), icon: '🍳', description: tr('Gestion des commandes cuisine'), configModule: 'kitchen' },
  { id: 'tables', label: tr('Tables'), icon: '🪑', description: tr('Plan de salle et gestion des tables'), configModule: 'tables' },
  { id: 'gift_cards', label: tr('Cartes cadeaux'), icon: '🎁', description: tr('Gestion des cartes cadeaux'), configModule: 'gift-cards' },
  { id: 'suppliers', label: tr('Fournisseurs'), icon: '🚚', description: tr('Gestion des fournisseurs'), configModule: 'suppliers' },
  { id: 'services', label: tr('Services'), icon: '💈', description: tr('Gestion des services et rendez-vous'), configModule: 'services' },
  { id: 'loyalty', label: tr('Fidélité'), icon: '❤️', description: tr('Programme de fidélité clients'), configModule: 'loyalty' },
  { id: 'production', label: tr('Production'), icon: '🏭', description: tr('Gestion de la production'), configModule: 'production' },
  { id: 'appointments', label: tr('Rendez-vous'), icon: '📅', description: tr('Gestion des rendez-vous'), configModule: 'appointments' },
  { id: 'prescription', label: tr('Ordonnances'), icon: '💊', description: tr('Gestion des ordonnances'), configModule: 'prescription' },
];

/**
 * The permission modules offered for `appConfig` (MODULES_AUDIT.md item 5): only those of
 * modules the licence has. app-config's `modules` is the SIGNED list in the POS
 * (get-app-config applies it), matched on exact ids; the `features` flags no longer add
 * anything, and « Clients » needs its module too.
 */
export function licensedPermissionModules(appConfig) {
  const enabledNames = (appConfig?.modules || []).filter(m => m?.isEnabled !== false).map(m => normalizeModuleName(m?.name || m));
  const licensed = (moduleId) => isModuleSetEnabled([moduleId], enabledNames);
  const base = BASE_MODULES.filter(m => !BASE_MODULE_LICENCE[m.id] || licensed(BASE_MODULE_LICENCE[m.id]));
  const optional = OPTIONAL_MODULES.filter(m => licensed(m.configModule));
  return [...base, ...optional];
}

// Permissions presented to the operator as two levels per module.
// "Lecture" = view only (can_read). "Écriture" = create + modify + delete
// (can_create / can_update / can_delete) and implies Lecture.
const READ_PERMISSION_LABEL = tr('Lecture');
const WRITE_PERMISSION_LABEL = tr('Écriture');

// Modules that only expose read actions — there is nothing to write, so
// "Écriture" is never offered and the module stays permanently in Lecture.
const ALWAYS_READ_ONLY_MODULES = [];
const isAlwaysReadOnly = (id) => ALWAYS_READ_ONLY_MODULES.includes(id);

const ROLES = [
  { value: 'superadmin', label: tr('Super admin'), color: 'bg-purple-500/15 text-purple-600 dark:text-purple-300' },
  { value: 'admin', label: tr('Administrateur'), color: 'bg-destructive-soft text-destructive' },
  { value: 'manager', label: tr('Manager'), color: 'bg-primary-soft text-primary-text' },
  { value: 'cashier', label: tr('Caissier'), color: 'bg-success-soft text-success' },
];

const AUDIT_ACTION_LABELS = {
  LOGIN_SUCCESS: { label: tr('Connexion réussie'), color: 'text-success', icon: '🔑' },
  LOGIN_FAILED: { label: tr('Connexion échouée'), color: 'text-destructive', icon: '❌' },
  ACCOUNT_LOCKED: { label: tr('Compte verrouillé'), color: 'text-destructive', icon: '🔒' },
  LOGOUT: { label: tr('Déconnexion'), color: 'text-muted-foreground', icon: '🚪' },
  USER_CREATE: { label: tr('Création utilisateur'), color: 'text-primary-text', icon: '👤' },
  USER_UPDATE: { label: tr('Modification utilisateur'), color: 'text-warning', icon: '✏️' },
  USER_DELETE: { label: tr('Désactivation utilisateur'), color: 'text-destructive', icon: '🗑️' },
  PASSWORD_CHANGE: { label: tr('Changement mot de passe'), color: 'text-warning', icon: '🔑' },
  PASSWORD_RESET: { label: tr('Réinitialisation mot de passe'), color: 'text-warning', icon: '🔑' },
};

const ITEMS_PER_PAGE = 15;

const UserManagementAdvanced = ({ config }) => {
  const { config: appConfig } = useAppConfig();
  const [currentUser] = useState(() => { try { return JSON.parse(localStorage.getItem('pos_user') || '{}'); } catch { return {}; } });
  const [activeTab, setActiveTab] = useState('users');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortField, setSortField] = useState('username');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');
  const [auditUserFilter, setAuditUserFilter] = useState('all');
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [auditPage, setAuditPage] = useState(1);

  const [showUserDialog, setShowUserDialog] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({ username: '', full_name: '', email: '', phone: '', role: 'cashier', badge_id: '', pin: '', password: '', confirmPassword: '', is_server: false });
  const [formErrors, setFormErrors] = useState([]);

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState('');

  const [showPermissionsDialog, setShowPermissionsDialog] = useState(false);
  const [permTarget, setPermTarget] = useState(null);
  const [modulePerms, setModulePerms] = useState({});

  // "Gestion des utilisateurs" page actions follow the user-management module
  // permission. Admins get everything through the provider bypass.
  const { canCreate: umCreate, canUpdate: umUpdate, canDelete: umDelete } = usePermissions('user-management');

  const loadUsers = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        window.electronAPI?.getUsers() || Promise.resolve([]),
        window.electronAPI?.getAllUsers?.() || Promise.resolve([]),
      ]);
      const active = results[0].status === 'fulfilled' ? results[0].value : [];
      const all = results[1].status === 'fulfilled' ? results[1].value : [];
      setUsers(all.length ? all : active);
    } catch (e) { console.error('Error loading users:', e); }
  }, []);

  const loadAudit = useCallback(async () => {
    try {
      const logs = await window.electronAPI?.getAuditLogs?.({ limit: 500 }) || [];
      setAuditLogs(logs);
    } catch (e) { console.error('Error loading audit:', e); }
  }, []);

  useEffect(() => {
    Promise.all([loadUsers(), loadAudit()]).finally(() => setLoading(false));
  }, [loadUsers, loadAudit]);

  const getRoleInfo = (role) => ROLES.find(r => r.value === role) || ROLES[2];
  const isSuperAdmin = (u) => !!(u && Number(u.id) === 1);

  // Who may assign permissions to whom:
  // - super admin (id 1): every other user (never himself).
  // - admin (created by the super admin): managers & cashiers only.
  // - manager / cashier: nobody.
  const canManagePermsOf = useCallback((target) => {
    if (!currentUser?.id || !target) return false;
    if (Number(target.id) === Number(currentUser.id)) return false;
    if (Number(currentUser.id) === 1) return true;
    if (currentUser.role !== 'admin' && currentUser.role !== 'superadmin') return false;
    return target.role !== 'admin' && target.role !== 'superadmin';
  }, [currentUser]);

  const POS_MODULES = useMemo(() => licensedPermissionModules(appConfig), [appConfig]);
  // Waiters belong to tables: shops without that module see nothing about them.
  const hasTables = POS_MODULES.some(m => m.id === 'tables');

  // ── User form validation ──────────────────────────────────────
  const validateUserForm = () => {
    const errors = [];
    if (!editingUser) {
      if (!userForm.username || userForm.username.trim().length < 2) errors.push(tr('Nom d\'utilisateur trop court (min 2 car.)'));
      if (userForm.username && /[^a-zA-Z0-9._\-]/.test(userForm.username)) errors.push(tr('Nom d\'utilisateur: caractères non autorisés'));
      if (!userForm.password || userForm.password.length < 6) errors.push(tr('Mot de passe trop court (min 6 car.)'));
      if (userForm.password !== userForm.confirmPassword) errors.push(tr('Les mots de passe ne correspondent pas'));
    }
    if (userForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userForm.email)) errors.push(tr('Format d\'email invalide'));
    return errors;
  };

  const handleSaveUser = async () => {
    const errors = validateUserForm();
    if (errors.length > 0) { setFormErrors(errors); return; }
    setFormErrors([]);
    setSubmitting(true);
    try {
      if (editingUser) {
        const data = {};
        if (userForm.full_name !== undefined) data.full_name = userForm.full_name;
        if (userForm.email !== undefined) data.email = userForm.email || null;
        if (userForm.phone !== undefined) data.phone = userForm.phone || null;
        if (userForm.role !== undefined) data.role = userForm.role;
        if (userForm.badge_id !== undefined) data.badge_id = userForm.badge_id || null;
        if (userForm.is_server !== undefined) data.is_server = userForm.is_server;
        if (userForm.password) data.password = userForm.password;
        await window.electronAPI.updateUser(editingUser.id, data);
      } else {
        await window.electronAPI.addUser({
          username: userForm.username, password: userForm.password, full_name: userForm.full_name || userForm.username,
          email: userForm.email || null, phone: userForm.phone || null, role: userForm.role,
          badge_id: userForm.badge_id || null, is_server: userForm.is_server,
        });
      }
      setShowUserDialog(false);
      setEditingUser(null);
      setUserForm({ username: '', full_name: '', email: '', phone: '', role: 'cashier', badge_id: '', pin: '', password: '', confirmPassword: '', is_server: false });
      await loadUsers();
      await loadAudit();
    } catch (e) {
      setFormErrors([e.message || tr('Erreur lors de la sauvegarde')]);
    } finally { setSubmitting(false); }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await window.electronAPI.deleteUser(deleteTarget.id);
      setShowDeleteDialog(false);
      setDeleteTarget(null);
      await loadUsers();
      await loadAudit();
    } catch (e) { setFormErrors([e.message]); } finally { setSubmitting(false); }
  };

  const handleToggleStatus = async (user) => {
    setSubmitting(true);
    try {
      await window.electronAPI.updateUser(user.id, { is_active: !user.is_active });
      await loadUsers();
      await loadAudit();
    } catch (e) { alert(e.message); } finally { setSubmitting(false); }
  };

  const handleResetPassword = async () => {
    if (!resetPassword || resetPassword.length < 6) { alert(tr('Mot de passe trop court (min 6 car.)')); return; }
    setSubmitting(true);
    try {
      await window.electronAPI.adminResetPassword(resetTarget.id, resetPassword);
      setShowResetDialog(false);
      setResetTarget(null);
      setResetPassword('');
      await loadAudit();
    } catch (e) { alert(e.message); } finally { setSubmitting(false); }
  };

  // ── Module permissions ────────────────────────────────────────
  const openPermissions = async (user) => {
    setPermTarget(user);
    // Start from the role defaults (pre-filled), then overlay any rows this
    // user already has. The admin can change everything before saving.
    // NOTE: roleModuleDefaults returns {read,create,update,delete}; the dialog
    // uses {can_read,can_create,...} — translate so fresh users show checked.
    const toCanKeys = (d) => ({
      can_read: !!d.read,
      can_create: !!d.create,
      can_update: !!d.update,
      can_delete: !!d.delete,
    });
    const roleDefaults = roleModuleDefaults(user?.role || 'cashier', POS_MODULES);
    const perms = {};
    POS_MODULES.forEach(m => { perms[m.id] = { ...(roleDefaults[m.id] ? toCanKeys(roleDefaults[m.id]) : { can_read: false, can_create: false, can_update: false, can_delete: false }) }; });
    if (user && user.id) {
      try {
        const existing = await window.electronAPI.getUserModules(user.id);
        if (Array.isArray(existing)) {
          const seen = new Set();
          existing.forEach(m => {
            const key = canonicalModule(m.module_name);
            if (!perms[key]) return;
            const row = { can_read: !!m.can_read, can_create: !!m.can_create, can_update: !!m.can_update, can_delete: !!m.can_delete };
            if (seen.has(key)) {
              // Several legacy modules collapse into one entry — keep the union.
              perms[key] = {
                can_read: perms[key].can_read || row.can_read,
                can_create: perms[key].can_create || row.can_create,
                can_update: perms[key].can_update || row.can_update,
                can_delete: perms[key].can_delete || row.can_delete,
              };
            } else {
              perms[key] = row;
              seen.add(key);
            }
          });
        }
      } catch {}
    }
    // Read-only-by-nature modules (dashboard) are always exactly "Lecture".
    ALWAYS_READ_ONLY_MODULES.forEach(id => {
      if (perms[id]) perms[id] = { can_read: true, can_create: false, can_update: false, can_delete: false };
    });
    // Alias sync: "Produits" (products), "Menu" (menu-management), "Gestion de
    // stock" (inventory) are one canonical feature (inventory). Make every row
    // that canonicalizes to the same key show the same state, so permissions a
    // user was granted under one spelling are pre-selected on the other too.
    POS_MODULES.forEach(m => {
      const c = canonicalModule(m.id);
      if (c !== m.id && perms[c]) perms[m.id] = { ...perms[c] };
    });
    setModulePerms(perms);
    setShowPermissionsDialog(true);
  };

  const savePermissions = async () => {
    if (!permTarget?.id) { setShowPermissionsDialog(false); return; }
    setSubmitting(true);
    try {
      const modules = Object.entries(modulePerms).map(([key, val]) => {
        const forced = isAlwaysReadOnly(key);
        return {
          // Store the canonical module name so "products"/"menu-management"
          // rows collapse into "inventory" and runtime lookups stay aligned
          // with what the dialog shows.
          module_name: canonicalModule(key),
          can_read: forced ? 1 : (val.can_read ? 1 : 0),
          can_create: forced ? 0 : (val.can_create ? 1 : 0),
          can_update: forced ? 0 : (val.can_update ? 1 : 0),
          can_delete: forced ? 0 : (val.can_delete ? 1 : 0),
        };
      });
      // Several dialog rows share one canonical module (e.g. products + inventory
      // → "inventory"); dedupe so no UNIQUE(user_id, module_name) conflict occurs.
      const deduped = Array.from(
        new Map(modules.map(m => [m.module_name, m])).values()
      );
      await window.electronAPI.setUserModules(permTarget.id, deduped);
      setShowPermissionsDialog(false);
    } catch (e) { alert(e.message); } finally { setSubmitting(false); }
  };

  const setAllPerms = (value) => {
    const p = {};
    POS_MODULES.forEach(m => {
      if (isAlwaysReadOnly(m.id)) {
        p[m.id] = { can_read: true, can_create: false, can_update: false, can_delete: false };
      } else if (m.id === 'user-management' && Number(currentUser.id) !== 1) {
        // Only the super admin may change the "gestion des utilisateurs"
        // permission. Other admins: preserve its current value untouched.
        p[m.id] = { ...(modulePerms[m.id] || { can_read: false, can_create: false, can_update: false, can_delete: false }) };
      } else {
        p[m.id] = { can_read: value, can_create: value, can_update: value, can_delete: value };
      }
    });
    setModulePerms(p);
  };

  const applyToAliases = (id, updater) => {
    setModulePerms(prev => {
      const next = { ...prev };
      const c = canonicalModule(id);
      // Apply to the row plus every row sharing the same canonical key.
      POS_MODULES.forEach(m => {
        if (canonicalModule(m.id) === c) next[m.id] = updater({ ...(prev[m.id] || {}) });
      });
      return next;
    });
  };

  const setModulePerm = (moduleId, action, value) => {
    applyToAliases(moduleId, (cur) => ({ ...cur, [action]: value }));
  };

  // "Écriture" = create + update + delete and always implies "Lecture" (read).
  const setModuleWrite = (moduleId, checked) => {
    if (isAlwaysReadOnly(moduleId)) return; // e.g. dashboard: no write actions exist
    applyToAliases(moduleId, (cur) => ({
      can_read: checked ? true : (cur.can_read ?? false),
      can_create: !!checked,
      can_update: !!checked,
      can_delete: !!checked,
    }));
  };

  // ── Sorting / Filtering ───────────────────────────────────────
  const filteredUsers = useMemo(() => {
    let list = [...users];
    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      list = list.filter(u => u.username?.toLowerCase().includes(s) || u.full_name?.toLowerCase().includes(s) || u.email?.toLowerCase().includes(s) || u.phone?.includes(s));
    }
    if (roleFilter !== 'all') list = list.filter(u => u.role === roleFilter);
    if (statusFilter !== 'all') list = list.filter(u => (statusFilter === 'active' ? u.is_active : !u.is_active));
    list.sort((a, b) => {
      const aVal = a[sortField] || '';
      const bVal = b[sortField] || '';
      const cmp = typeof aVal === 'string' ? aVal.localeCompare(bVal) : aVal - bVal;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [users, searchTerm, roleFilter, statusFilter, sortField, sortDir]);

  const userTotalPages = Math.max(1, Math.ceil(filteredUsers.length / ITEMS_PER_PAGE));
  const pagedUsers = filteredUsers.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const auditUsers = useMemo(() => {
    const s = new Set();
    auditLogs.forEach(l => { if (l.user_name) s.add(l.user_name); });
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [auditLogs]);

  const filteredAudit = useMemo(() => {
    let list = [...auditLogs];
    if (auditUserFilter !== 'all') list = list.filter(l => l.user_name === auditUserFilter);
    if (auditActionFilter !== 'all') list = list.filter(l => l.action_type === auditActionFilter);
    if (auditDateFrom || auditDateTo) {
      const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      list = list.filter(l => {
        const t = new Date(l.timestamp);
        if (isNaN(t.getTime())) return true; // keep entries with unparseable timestamps
        const key = localKey(t);
        if (auditDateFrom && key < auditDateFrom) return false;
        if (auditDateTo && key > auditDateTo) return false;
        return true;
      });
    }
    return list;
  }, [auditLogs, auditUserFilter, auditActionFilter, auditDateFrom, auditDateTo]);

  const auditTotalPages = Math.max(1, Math.ceil(filteredAudit.length / 50));
  const pagedAudit = filteredAudit.slice((auditPage - 1) * 50, auditPage * 50);

  const toggleSort = (field) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const SortIcon = ({ field }) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? <span className="ms-1">↑</span> : <span className="ms-1">↓</span>;
  };

  // ── Stats ─────────────────────────────────────────────────────
  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter(u => u.is_active).length,
    admins: users.filter(u => u.role === 'admin' || u.role === 'superadmin').length,
    servers: users.filter(u => u.is_server).length,
  }), [users]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="h-8 w-8 animate-spin text-primary-text" />
        <span className="ms-3 text-lg">{tr('Chargement des utilisateurs...')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Utilisateurs')} subtitle={tr('Les comptes de l\'équipe, leurs droits et le journal d\'activité')}>
          <Button variant="outline" className="h-11" onClick={() => { loadUsers(); loadAudit(); }}>
            <RefreshCw className="me-2 h-4 w-4" />{tr('Actualiser')}
          </Button>
          {activeTab === 'users' && umCreate && (
            <Button className="h-11" onClick={() => { setEditingUser(null); setUserForm({ username: '', full_name: '', email: '', phone: '', role: 'cashier', badge_id: '', pin: '', password: '', confirmPassword: '', is_server: false }); setFormErrors([]); setShowUserDialog(true); }}>
              <Plus className="me-2 h-4 w-4" />{tr('Nouvel utilisateur')}
            </Button>
          )}
      </PageHeader>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <PageTabs
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'users', label: tr('Utilisateurs'), icon: Users, count: stats.total },
            { id: 'audit', label: tr('Journal'), icon: FileText, count: auditLogs.length },
          ]}
        />

        {/* ═══ USERS TAB ═══════════════════════════════════════════ */}
        <TabsContent value="users" className="space-y-4">
          <StatStrip
            items={[
              { label: tr('Comptes'), value: stats.total },
              { label: tr('Actifs'), value: stats.active },
              { label: tr('Administrateurs'), value: stats.admins },
              ...(hasTables ? [{ label: tr('Serveurs'), value: stats.servers }] : []),
            ]}
          />

          <Card>
            <CardHeader>
              <div>
                <div className="flex flex-wrap gap-2">
                  <SearchField value={searchTerm} onChange={(value) => { setSearchTerm(value); setPage(1); }} placeholder={tr('Nom, identifiant, email…')} />
                  <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setPage(1); }}>
                    <SelectTrigger className="h-11 w-44"><SelectValue placeholder={tr('Rôle')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tr('Tous les rôles')}</SelectItem>
                      {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                    <SelectTrigger className="h-11 w-36"><SelectValue placeholder={tr('Statut')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tr('Tous')}</SelectItem>
                      <SelectItem value="active">{tr('Actif')}</SelectItem>
                      <SelectItem value="inactive">{tr('Inactif')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="px-3 py-3 text-start font-medium text-muted-foreground cursor-pointer hover:text-primary-text" onClick={() => toggleSort('username')}>
                        {tr('Utilisateur')}<SortIcon field="username" />
                      </th>
                      <th className="px-3 py-3 text-start font-medium text-muted-foreground cursor-pointer hover:text-primary-text" onClick={() => toggleSort('full_name')}>
                        {tr('Nom complet')}<SortIcon field="full_name" />
                      </th>
                      <th className="px-3 py-3 text-start font-medium text-muted-foreground cursor-pointer hover:text-primary-text" onClick={() => toggleSort('role')}>
                        {tr('Rôle')}<SortIcon field="role" />
                      </th>
                      <th className="px-3 py-3 text-start font-medium text-muted-foreground">{tr('Statut')}</th>
                      <th className="px-3 py-3 text-start font-medium text-muted-foreground cursor-pointer hover:text-primary-text" onClick={() => toggleSort('last_login')}>
                        {tr('Dernière connexion')}<SortIcon field="last_login" />
                      </th>
                      <th className="px-3 py-3 text-end font-medium text-muted-foreground">{tr('Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedUsers.length === 0 ? (
                      <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">{tr('Aucun utilisateur trouvé')}</td></tr>
                    ) : pagedUsers.map(user => {
                      const roleInfo = getRoleInfo(user.role);
                      return (
                        <tr key={user.id} className={`border-b hover:bg-muted ${!user.is_active ? 'opacity-50' : ''}`}>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <div className="h-10 w-10 shrink-0 rounded-full bg-primary-soft text-primary-text flex items-center justify-center text-sm font-bold">
                                {(user.full_name || user.username || '?')[0].toUpperCase()}
                              </div>
                              <div>
                                <div className="font-medium"><bdi dir="ltr">@{user.username}</bdi></div>
                                {user.email && <div className="text-xs text-muted-foreground">{user.email}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2">{user.full_name || '—'}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1">
                              <Badge className={roleInfo.color}>{roleInfo.label}</Badge>
                              {!!user.is_server && hasTables && <Badge className="bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[10px]">{tr('Serveur')}</Badge>}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={user.is_active ? 'default' : 'destructive'}>
                              {user.is_active ? tr('Actif') : tr('Inactif')}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {user.last_login ? new Date(user.last_login).toLocaleString(getLocale()) : tr('Jamais')}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-end gap-1">
                              {canManagePermsOf(user) && umUpdate && (
                                <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => openPermissions(user)} title={tr('Permissions')}>
                                  <Lock className="h-4 w-4" />
                                </Button>
                              )}
                              {umUpdate && (
                              <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => { setResetTarget(user); setResetPassword(''); setShowResetDialog(true); }} title={tr('Réinitialiser MDP')}>
                                <Key className="h-4 w-4" />
                              </Button>
                              )}
                              {umUpdate && (
                              <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => {
                                setEditingUser(user);
                                setUserForm({ username: user.username, full_name: user.full_name || '', email: user.email || '', phone: user.phone || '', role: user.role, badge_id: user.badge_id || '', pin: '', password: '', confirmPassword: '', is_server: !!user.is_server });
                                setFormErrors([]);
                                setShowUserDialog(true);
                              }} title={tr('Modifier')}>
                                <Edit2 className="h-4 w-4" />
                              </Button>
                              )}
                              {!isSuperAdmin(user) && umUpdate && (
                                <Button variant="ghost" size="sm" className="h-10 w-10 p-0" onClick={() => handleToggleStatus(user)} title={user.is_active ? tr('Désactiver') : tr('Activer')}>
                                  {user.is_active ? <UserX className="h-4 w-4 text-warning" /> : <UserCheck className="h-4 w-4 text-success" />}
                                </Button>
                              )}
                              {!isSuperAdmin(user) && umDelete && (
                                <Button variant="ghost" size="sm"  onClick={() => { setDeleteTarget(user); setFormErrors([]); setShowDeleteDialog(true); }} title={tr('Supprimer')} className="h-10 w-10 p-0 text-destructive hover:text-destructive">
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {userTotalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-3 border-t">
                  <span className="text-sm text-muted-foreground">{tr('{length} résultat(s)', { length: filteredUsers.length })}</span>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="text-sm">{tr('Page {page} / {userTotalPages}', { page, userTotalPages })}</span>
                    <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(userTotalPages, p + 1))} disabled={page === userTotalPages}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══ AUDIT TAB ═══════════════════════════════════════════ */}
        <TabsContent value="audit" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{tr('Journal d\'activité')}</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={auditUserFilter} onValueChange={(v) => { setAuditUserFilter(v); setAuditPage(1); }}>
                    <SelectTrigger className="w-48"><SelectValue placeholder={tr('Utilisateur')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tr('Tous les utilisateurs')}</SelectItem>
                      {auditUsers.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">{tr('Du')}</span>
                    <Input type="date" className="w-36" value={auditDateFrom} onChange={(e) => { setAuditDateFrom(e.target.value); setAuditPage(1); }} />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">{tr('Au')}</span>
                    <Input type="date" className="w-36" value={auditDateTo} onChange={(e) => { setAuditDateTo(e.target.value); setAuditPage(1); }} />
                  </div>
                  <Select value={auditActionFilter} onValueChange={(v) => { setAuditActionFilter(v); setAuditPage(1); }}>
                    <SelectTrigger className="w-48"><SelectValue placeholder={tr('Type d\'action')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tr('Toutes les actions')}</SelectItem>
                      {Object.entries(AUDIT_ACTION_LABELS).map(([key, val]) => (
                        <SelectItem key={key} value={key}>{val.icon} {val.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(auditDateFrom || auditDateTo || auditUserFilter !== 'all' || auditActionFilter !== 'all') && (
                    <Button variant="ghost" size="sm" onClick={() => { setAuditDateFrom(''); setAuditDateTo(''); setAuditUserFilter('all'); setAuditActionFilter('all'); setAuditPage(1); }}>
                      {tr('Réinitialiser')}
                    </Button>
                  )}
                </div>
              </div>
              <CardDescription>{tr('{length} entrée(s)', { length: filteredAudit.length })}</CardDescription>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[500px]">
                <div className="space-y-1">
                  {pagedAudit.length === 0 && <p className="text-center text-muted-foreground py-8">{tr('Aucune entrée')}</p>}
                  {pagedAudit.map(log => {
                    const info = AUDIT_ACTION_LABELS[log.action_type] || { label: log.action_type, color: 'text-muted-foreground', icon: '📋' };
                    const isExpanded = expandedLogId === log.id;
                    return (
                      <div key={log.id} className="border rounded-lg overflow-hidden hover:border-border transition-colors">
                        <div className="flex items-center gap-3 px-4 py-2.5 cursor-pointer select-none" onClick={() => setExpandedLogId(isExpanded ? null : log.id)}>
                          <span className="text-lg">{info.icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm">{log.user_name || '—'}</span>
                              <span className={`text-sm ${info.color}`}>{info.label}</span>
                            </div>
                            {log.notes && <p className="text-xs text-muted-foreground truncate mt-0.5">{trSaved(log.notes)}</p>}
                          </div>
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {log.timestamp ? new Date(log.timestamp).toLocaleString(getLocale()) : '—'}
                          </span>
                          {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                        </div>
                        {isExpanded && (
                          <div className="px-4 pb-3 border-t bg-muted/50 text-sm space-y-2 pt-2">
                            <div className="grid grid-cols-2 gap-2">
                              <div><span className="text-muted-foreground text-xs">{tr('Utilisateur')}</span><p className="font-medium">{tr('{user_name} (ID: {user_id})', { user_name: log.user_name, user_id: log.user_id })}</p></div>
                              <div><span className="text-muted-foreground text-xs">{tr('Type')}</span><p className="font-medium">{log.action_type}</p></div>
                              <div><span className="text-muted-foreground text-xs">{tr('Entité')}</span><p className="font-medium">{log.entity_type || '—'} {log.entity_id ? `#${log.entity_id}` : ''}</p></div>
                              <div><span className="text-muted-foreground text-xs">{tr('Date')}</span><p className="font-medium">{log.timestamp ? new Date(log.timestamp).toLocaleString(getLocale()) : '—'}</p></div>
                            </div>
                            {log.old_value && <div><span className="text-muted-foreground text-xs">{tr('Valeur précédente')}</span><pre className="mt-1 bg-destructive-soft border border-destructive/30 rounded p-2 text-xs overflow-x-auto max-h-32">{typeof log.old_value === 'string' ? log.old_value : JSON.stringify(JSON.parse(log.old_value || '{}'), null, 2)}</pre></div>}
                            {log.new_value && <div><span className="text-muted-foreground text-xs">{tr('Nouvelle valeur')}</span><pre className="mt-1 bg-success-soft border border-success/30 rounded p-2 text-xs overflow-x-auto max-h-32">{typeof log.new_value === 'string' ? log.new_value : JSON.stringify(JSON.parse(log.new_value || '{}'), null, 2)}</pre></div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
              {auditTotalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-3 border-t">
                  <span className="text-sm text-muted-foreground">{tr('{length} résultat(s)', { length: filteredAudit.length })}</span>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setAuditPage(p => Math.max(1, p - 1))} disabled={auditPage === 1}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="text-sm">{tr('Page {auditPage} / {auditTotalPages}', { auditPage, auditTotalPages })}</span>
                    <Button variant="outline" size="sm" onClick={() => setAuditPage(p => Math.min(auditTotalPages, p + 1))} disabled={auditPage === auditTotalPages}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ═══ USER CREATE/EDIT DIALOG ═════════════════════════════ */}
      <Dialog open={showUserDialog} onOpenChange={setShowUserDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? tr('Modifier l\'utilisateur') : tr('Nouvel utilisateur')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pe-2">
            {formErrors.length > 0 && (
              <div className="p-3 bg-destructive-soft border border-destructive/30 rounded-lg space-y-1">
                {formErrors.map((err, i) => <p key={i} className="text-sm text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3 shrink-0" />{err}</p>)}
              </div>
            )}
            {!editingUser && (
              <div className="space-y-2">
                <Label>{tr('Nom d\'utilisateur *')}</Label>
                <Input value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} placeholder="jean.dupont" />
              </div>
            )}
            <div className="space-y-2">
              <Label>{tr('Nom complet')}</Label>
              <Input value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} placeholder={tr('Jean Dupont')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{tr('Email')}</Label>
                <Input type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>{tr('Téléphone')}</Label>
                <Input value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{tr('Rôle *')}</Label>
                <Select value={userForm.role} onValueChange={(v) => setUserForm({ ...userForm, role: v })} disabled={editingUser && isSuperAdmin(editingUser)}>
                  <SelectTrigger disabled={editingUser && isSuperAdmin(editingUser)}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.filter(r => r.value !== 'superadmin').map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{tr('Badge ID')}</Label>
                <Input value={userForm.badge_id} onChange={(e) => setUserForm({ ...userForm, badge_id: e.target.value })} />
              </div>
            </div>
            {userForm.role === 'cashier' && hasTables && (
              <div className="flex items-center gap-3 py-1">
                <Switch checked={!!userForm.is_server} onCheckedChange={(v) => setUserForm({ ...userForm, is_server: v })} disabled={editingUser && isSuperAdmin(editingUser)} />
                <div><Label>{tr('C\'est un serveur')}</Label><p className="text-xs text-muted-foreground">{tr('Peut être assigné aux tables et zones')}</p></div>
              </div>
            )}
            {editingUser && (
              <div className="space-y-2">
                <Label>{tr('Nouveau mot de passe (laisser vide pour conserver)')}</Label>
                <Input type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
              </div>
            )}
            {!editingUser && (
              <>
                <div className="space-y-2">
                  <Label>{tr('Mot de passe *')}</Label>
                  <Input type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>{tr('Confirmer le mot de passe *')}</Label>
                  <Input type="password" value={userForm.confirmPassword || ''} onChange={(e) => setUserForm({ ...userForm, confirmPassword: e.target.value })} />
                </div>
              </>
            )}
            {editingUser && canManagePermsOf(editingUser) && umUpdate && (
              <Button variant="outline" size="sm" className="w-full" onClick={() => openPermissions(editingUser)}>
                <Lock className="me-2 h-4 w-4" />{tr('Gérer les permissions modules')}
              </Button>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUserDialog(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleSaveUser} disabled={submitting}>
              {submitting ? <RefreshCw className="me-2 h-4 w-4 animate-spin" /> : <Save className="me-2 h-4 w-4" />}
              {editingUser ? tr('Mettre à jour') : tr('Créer')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══ DELETE CONFIRMATION ═════════════════════════════════ */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center text-destructive">
              <AlertTriangle className="me-2 h-5 w-5" />{tr('Désactiver l\'utilisateur')}
            </DialogTitle>
            <DialogDescription>
              {tr('Voulez-vous vraiment désactiver')}{' '}<strong>{deleteTarget?.full_name || deleteTarget?.username}</strong>{' '}{tr('? L\'utilisateur ne pourra plus se connecter.')}
            </DialogDescription>
          </DialogHeader>
          {formErrors.length > 0 && (
            <div className="p-2 bg-destructive-soft rounded text-sm text-destructive">{formErrors.join(', ')}</div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>{tr('Annuler')}</Button>
            <Button variant="destructive" onClick={handleDeleteUser} disabled={submitting}>
              {submitting ? <RefreshCw className="me-2 h-4 w-4 animate-spin" /> : <UserX className="me-2 h-4 w-4" />}
              {tr('Désactiver')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══ RESET PASSWORD ══════════════════════════════════════ */}
      <Dialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Réinitialiser le mot de passe')}</DialogTitle>
            <DialogDescription>{tr('Pour: {v}', { v: resetTarget?.full_name || resetTarget?.username })}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{tr('Nouveau mot de passe')}</Label>
              <Input type="password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder={tr('Min 6 caractères')} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResetDialog(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleResetPassword} disabled={submitting}>
              {submitting ? <RefreshCw className="me-2 h-4 w-4 animate-spin" /> : <Key className="me-2 h-4 w-4" />}
              {tr('Réinitialiser')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══ MODULE PERMISSIONS ══════════════════════════════════ */}
      {(() => {
        // "Gestion des utilisateurs" only appears to the super admin (id 1);
        // other admins don't see it and therefore can't grant it.
        const visibleModules = POS_MODULES.filter(mod => !(mod.id === 'user-management' && Number(currentUser.id) !== 1));
        return (
        <Dialog open={showPermissionsDialog} onOpenChange={setShowPermissionsDialog}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4">
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5" />{tr('Permissions modules')}
            </DialogTitle>
            <DialogDescription>
              {tr('Permissions de {v} — {length} modules disponibles', { v: permTarget?.username || 'l\'utilisateur', length: visibleModules.length })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 pb-4" style={{ maxHeight: 'calc(85vh - 140px)' }}>
            <div className="space-y-2">
              {visibleModules.map(mod => (
                <div key={mod.id} className="border rounded-xl p-4 bg-card hover:bg-accent/30 transition-colors">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-xl">{mod.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm">{mod.label}</div>
                      <div className="text-xs text-muted-foreground truncate">{mod.description}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {modulePerms[mod.id]?.can_read && <Badge variant="outline" className="text-[10px] py-0">{tr('Lecture').slice(0, 1)}</Badge>}
                      {(modulePerms[mod.id]?.can_create || modulePerms[mod.id]?.can_update || modulePerms[mod.id]?.can_delete) && <Badge variant="outline" className="text-[10px] py-0 text-destructive">{tr('Écriture').slice(0, 1)}</Badge>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 text-sm cursor-pointer p-2 rounded-lg hover:bg-muted/50 transition-colors border border-border">
                      <input
                        type="checkbox"
                        checked={modulePerms[mod.id]?.can_read || false}
                        onChange={(e) => setModulePerm(mod.id, 'can_read', e.target.checked)}
                        disabled={isAlwaysReadOnly(mod.id)}
                        className="rounded border-border h-4 w-4"
                      />
                      <span>{READ_PERMISSION_LABEL}</span>
                    </label>
                    {isAlwaysReadOnly(mod.id) ? (
                      <span className="flex items-center gap-2 text-sm text-muted-foreground p-2 rounded-lg border border-dashed">
                        {tr('{WRITE_PERMISSION_LABEL} — Lecture seule', { WRITE_PERMISSION_LABEL })}
                      </span>
                    ) : (
                    <label className="flex items-center gap-2 text-sm cursor-pointer p-2 rounded-lg hover:bg-muted/50 transition-colors border border-border">
                      <input
                        type="checkbox"
                        checked={!!(modulePerms[mod.id] && (modulePerms[mod.id]?.can_create || modulePerms[mod.id]?.can_update || modulePerms[mod.id]?.can_delete))}
                        onChange={(e) => setModuleWrite(mod.id, e.target.checked)}
                        className="rounded border-border h-4 w-4"
                      />
                      <span>{WRITE_PERMISSION_LABEL}</span>
                    </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between pt-3 border-t px-6 pb-4">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setAllPerms(true)}>{tr('Tout activer')}</Button>
              <Button variant="outline" size="sm" onClick={() => setAllPerms(false)}>{tr('Tout désactiver')}</Button>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowPermissionsDialog(false)}>{tr('Annuler')}</Button>
              <Button onClick={savePermissions} disabled={submitting}>
                {submitting ? <RefreshCw className="me-2 h-4 w-4 animate-spin" /> : <Save className="me-2 h-4 w-4" />}
                {tr('Enregistrer')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      );
      })()}
    </div>
  );
};

export default UserManagementAdvanced;
