import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  UserPlus,
  Edit,
  Trash2,
  Eye,
  EyeOff,
  Save,
  X,
  CheckCircle,
  AlertCircle,
  User,
  Shield,
  ShieldCheck,
  Lock,
  KeyRound,
  Loader2,
} from 'lucide-react';
import PageHeader from '../shared/PageHeader';
import { askConfirm } from '../shared/ask';
import { plural } from '../../lib/labels';
import { usersApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { ADMIN_PERMISSION_GROUPS } from '../../utils/permissions';

const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrateur',
  MANAGER: 'Manager',
  BI_SPECIALIST: 'Spécialiste BI',
};

const ROLE_COLORS = {
  SUPER_ADMIN: 'bg-primary text-primary-foreground',
  ADMIN: 'bg-accent text-accent-foreground',
  MANAGER: 'bg-muted text-foreground',
  BI_SPECIALIST: 'bg-muted text-foreground',
};

const ROLE_DESCRIPTIONS = {
  SUPER_ADMIN: 'Accès total et implicite, compte protégé',
  ADMIN: 'Accès selon les permissions assignées',
  MANAGER: 'Accès selon les permissions assignées',
  BI_SPECIALIST: 'Accès limité au flux BI (demandes, imports, tableaux de bord)',
};

// The last word of a right (`clients.view`) as the staff read it.
const RIGHT_NAMES = { view: 'Voir', create: 'Créer', update: 'Modifier', delete: 'Supprimer', manage: 'Gérer', suspend: 'Suspendre', revoke: 'Révoquer', generate: 'Générer', build: 'Construire', write: 'Écrire', permissions: 'Droits', requests: 'Demandes', assignments: 'Attributions', notifications: 'Notifications', import: 'Importer', publish: 'Publier', history: 'Imports passés', download: 'Télécharger', export: 'Exporter' };
const rightName = (right) => RIGHT_NAMES[right.split('.').pop()] || right.split('.').pop();
const groupName = (right) => ADMIN_PERMISSION_GROUPS.find((g) => g.permissions.includes(right))?.label || right.split('.')[0];

const PERMISSION_BEARING_ROLES = ['ADMIN', 'MANAGER', 'BI_SPECIALIST'];

// ---------------------------------------------------------------------------
// PermissionPicker — grouped permission checkboxes (select/clear per module)
// ---------------------------------------------------------------------------
function PermissionPicker({ selected, onChange, disabled }) {
  const toggle = (key) => {
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };

  const toggleGroup = (group) => {
    const allOn = group.permissions.length > 0 && group.permissions.every((p) => selected.includes(p));
    const next = new Set(selected);
    group.permissions.forEach((p) => (allOn ? next.delete(p) : next.add(p)));
    onChange(Array.from(next));
  };

  return (
    <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
      {ADMIN_PERMISSION_GROUPS.map((group) => {
        const count = group.permissions.filter((p) => selected.includes(p)).length;
        const allOn = group.permissions.length > 0 && count === group.permissions.length;
        return (
          <div key={group.key} className="border rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-sm font-medium">{group.label}</p>
                <p className="text-xs text-muted-foreground">{group.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{count}/{group.permissions.length}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleGroup(group)}
                  className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                >
                  {allOn ? 'Tout retirer' : 'Tout sélectionner'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {group.permissions.map((p) => {
                const on = selected.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggle(p)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors disabled:opacity-50 ${
                      on
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    {on ? <CheckCircle className="w-3.5 h-3.5" /> : <span className="w-3.5" />}
                    {rightName(p)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const EMPTY_NEW_USER = {
  username: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'MANAGER',
  permissions: [],
};

const UserManagementAdvanced = () => {
  const { user: currentUser } = useAuth();
  const canManageUsers = currentUser?.role === 'SUPER_ADMIN';

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showAddUser, setShowAddUser] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [newUser, setNewUser] = useState(EMPTY_NEW_USER);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await usersApi.getAll();
      setUsers(res.data);
    } catch (err) {
      console.error('Error fetching users:', err);
      setError('Impossible de charger les utilisateurs');
      toast.error('Erreur lors du chargement des utilisateurs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const isProtected = (user) => user?.role === 'SUPER_ADMIN';

  const handleAddUser = async () => {
    if (newUser.password !== newUser.confirmPassword) {
      toast.error('Les mots de passe ne correspondent pas');
      return;
    }
    if (!newUser.username || !newUser.email || !newUser.password) {
      toast.error('Nom d\'utilisateur, email et mot de passe sont requis');
      return;
    }
    if (!newUser.email.includes('@')) {
      toast.error('Email invalide');
      return;
    }

    setSubmitting(true);
    try {
      const res = await usersApi.create({
        username: newUser.username,
        email: newUser.email,
        password: newUser.password,
        role: newUser.role,
        permissions: PERMISSION_BEARING_ROLES.includes(newUser.role) ? newUser.permissions : [],
      });
      toast.success('Utilisateur créé avec succès');
      setShowAddUser(false);
      setNewUser(EMPTY_NEW_USER);
      await fetchUsers();
      if (res.data?.id) setSelectedUser(res.data);
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Erreur lors de la création';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditUser = (user) => {
    setEditingUser({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      permissions: Array.isArray(user.permissions) ? [...user.permissions] : [],
      password: '',
    });
  };

  const handleSaveEdit = async () => {
    if (!editingUser) return;
    setSubmitting(true);
    try {
      const updatePayload = {
        username: editingUser.username,
        email: editingUser.email,
        role: editingUser.role,
        isActive: editingUser.isActive,
      };
      if (editingUser.password) updatePayload.password = editingUser.password;

      const res = await usersApi.update(editingUser.id, updatePayload);

      let updated = res.data;
      if (PERMISSION_BEARING_ROLES.includes(editingUser.role)) {
        const permRes = await usersApi.updatePermissions(editingUser.id, editingUser.permissions);
        updated = { ...updated, permissions: permRes.data.permissions };
      } else {
        await usersApi.updatePermissions(editingUser.id, []);
      }

      toast.success('Utilisateur mis à jour');
      setEditingUser(null);
      await fetchUsers();
      if (selectedUser?.id === editingUser.id) setSelectedUser(updated);
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Erreur de mise à jour';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleUserStatus = async (userId) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (isProtected(target)) {
      toast.error('Le compte Super Admin est protégé');
      return;
    }
    setSubmitting(true);
    try {
      await usersApi.update(userId, { isActive: !target.isActive });
      toast.success(`Utilisateur ${target.isActive ? 'désactivé' : 'activé'}`);
      await fetchUsers();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Erreur';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const deleteUser = async (userId) => {
    const target = users.find((u) => u.id === userId);
    if (isProtected(target)) {
      toast.error('Le compte Super Admin est protégé');
      return;
    }
    if (target?.id === currentUser?.id) {
      toast.error('Vous ne pouvez pas supprimer votre propre compte');
      return;
    }
    if (!(await askConfirm(`Supprimer ${target?.username || 'cet utilisateur'} ?`, { confirm: 'Supprimer', danger: true }))) return;
    setSubmitting(true);
    try {
      await usersApi.delete(userId);
      toast.success('Utilisateur supprimé');
      if (selectedUser?.id === userId) setSelectedUser(null);
      await fetchUsers();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Erreur de suppression';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const getRoleInfo = (role) => ({
    label: ROLE_LABELS[role] || 'Utilisateur',
    color: ROLE_COLORS[role] || 'bg-gray-100 text-gray-800',
    description: ROLE_DESCRIPTIONS[role] || 'Utilisateur standard',
  });

  const activeUsers = users.filter((u) => u.isActive);
  const adminCount = users.filter((u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN').length;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error && users.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
        <AlertCircle className="h-12 w-12 text-muted-foreground" />
        <p className="text-lg font-medium">{error}</p>
        <Button onClick={fetchUsers} variant="outline">Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Utilisateurs"
        description="Les personnes de votre équipe et ce que chacune peut faire ici."
        actions={
          <Button onClick={() => setShowAddUser(true)} disabled={submitting || !canManageUsers}>
            <UserPlus />
            Ajouter une personne
          </Button>
        }
      />

      <p className="text-sm text-muted-foreground">
        {plural(users.length, 'compte')}, {plural(activeUsers.length, 'actif')}, {plural(adminCount, 'administrateur')}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Équipe</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {users.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground">
                  Aucun utilisateur trouvé
                </p>
              ) : (
                users.map((user) => {
                  const roleInfo = getRoleInfo(user.role);
                  const protectedUser = isProtected(user);
                  return (
                    <div
                      key={user.id}
                      className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                        selectedUser?.id === user.id ? 'border-primary bg-accent' : 'hover:bg-muted/50'
                      }`}
                      onClick={() => setSelectedUser(user)}
                     
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 basis-52">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                              {protectedUser ? (
                                <ShieldCheck className="w-5 h-5 text-primary" />
                              ) : (
                                <User className="w-5 h-5 text-muted-foreground" />
                              )}
                            </div>
                            <div>
                              <p className="font-medium flex items-center gap-1.5">
                                {user.username}
                                {protectedUser && <Lock className="w-3.5 h-3.5 text-muted-foreground" />}
                              </p>
                              <p className="text-sm">
                                {user.email}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge className={roleInfo.color}>
                            {roleInfo.label}
                          </Badge>
                          {user.isActive ? (
                            <Badge className="bg-green-100 text-green-800">Actif</Badge>
                          ) : (
                            <Badge className="bg-red-100 text-red-800">Inactif</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Détails</CardTitle>
              {selectedUser && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleEditUser(selectedUser)}
                    disabled={submitting || isProtected(selectedUser) || !canManageUsers}
                    title={isProtected(selectedUser) ? 'Compte protégé' : 'Modifier'}
                    aria-label="Modifier"
                  >
                    <Edit className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleUserStatus(selectedUser.id)}
                    disabled={submitting || isProtected(selectedUser) || selectedUser.id === currentUser?.id || !canManageUsers}
                    title={selectedUser.isActive ? 'Désactiver' : 'Activer'}
                    aria-label={selectedUser.isActive ? 'Désactiver' : 'Activer'}
                  >
                    {selectedUser.isActive ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => deleteUser(selectedUser.id)}
                    disabled={submitting || isProtected(selectedUser) || selectedUser.id === currentUser?.id || !canManageUsers}
                    className="text-red-600"
                    title="Supprimer"
                    aria-label="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {selectedUser ? (
              <div className="space-y-4">
                <div className="p-4 bg-muted/50 rounded-lg">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
                      {isProtected(selectedUser) ? (
                        <ShieldCheck className="w-8 h-8 text-primary" />
                      ) : (
                        <User className="w-8 h-8 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1">
                      <h3 className="font-bold text-lg flex items-center gap-2">
                        {selectedUser.username}
                        {isProtected(selectedUser) && <Lock className="w-4 h-4 text-muted-foreground" />}
                      </h3>
                      <p className="text-muted-foreground">{selectedUser.email}</p>
                      <div className="flex items-center gap-2 mt-2">
                        {(() => {
                          const roleInfo = getRoleInfo(selectedUser.role);
                          return (
                            <Badge className={roleInfo.color}>
                              {roleInfo.label}
                            </Badge>
                          );
                        })()}
                        <Badge className={selectedUser.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}>
                          {selectedUser.isActive ? 'Actif' : 'Inactif'}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-medium mb-2">Informations</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Compte créé le</span>
                      <span>{selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleDateString('fr-FR') : '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Dernière connexion</span>
                      <span>{selectedUser.lastLogin ? new Date(selectedUser.lastLogin).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Jamais'}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-medium mb-2">Rôle</h4>
                  <Badge className={getRoleInfo(selectedUser.role).color}>
                    {getRoleInfo(selectedUser.role).label}
                  </Badge>
                  <p className="text-sm text-muted-foreground mt-1">{getRoleInfo(selectedUser.role).description}</p>
                </div>

                <div>
                  <h4 className="font-medium mb-2 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4" />
                    Permissions accordées
                    <span className="text-muted-foreground text-xs">
                      ({selectedUser.permissions?.length || 0})
                    </span>
                  </h4>
                  {isProtected(selectedUser) ? (
                    <p className="text-sm text-muted-foreground">
                      Accès implicite et complet (non modifiable).
                    </p>
                  ) : (selectedUser.permissions?.length || 0) === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune permission assignée.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedUser.permissions.map((p) => (
                        <Badge key={p} variant="secondary">{groupName(p)} : {rightName(p).toLowerCase()}</Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <User className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="font-medium">Sélectionnez un utilisateur</p>
                <p className="text-sm">Cliquez sur un utilisateur pour voir ses détails</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {showAddUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Ajouter une personne</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setShowAddUser(false)} disabled={submitting}>
                  <X aria-label="Fermer" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Nom d'utilisateur
                  <input
                    type="text"
                    value={newUser.username}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, username: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                    placeholder="jean.dupont"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Email
                  <input
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                    placeholder="jean@example.com"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Mot de passe
                  <input
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, password: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                    placeholder="••••••••"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Confirmer mot de passe
                  <input
                    type="password"
                    value={newUser.confirmPassword}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                    placeholder="••••••••"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Rôle
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, role: e.target.value, permissions: [] }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                  >
                    <option value="ADMIN">Administrateur</option>
                    <option value="MANAGER">Manager</option>
                    <option value="BI_SPECIALIST">Spécialiste BI</option>
                  </select>
                  </label>
                </div>
              </div>

              {PERMISSION_BEARING_ROLES.includes(newUser.role) && (
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Permissions ({newUser.permissions.length})
                  </label>
                  <PermissionPicker
                    selected={newUser.permissions}
                    onChange={(permissions) => setNewUser((prev) => ({ ...prev, permissions }))}
                    disabled={submitting}
                  />
                </div>
              )}

              <div className="flex gap-2 pt-4">
                <Button
                  onClick={handleAddUser}
                  disabled={submitting || !newUser.username || !newUser.email || !newUser.password || newUser.password !== newUser.confirmPassword}
                 
                >
                  {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UserPlus className="w-4 h-4 mr-2" />}
                  {submitting ? 'Création...' : "Créer l'utilisateur"}
                </Button>
                <Button variant="outline" onClick={() => setShowAddUser(false)} disabled={submitting}>
                  Annuler
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Modifier {editingUser.username}</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setEditingUser(null)} disabled={submitting}>
                  <X aria-label="Fermer" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Nom d'utilisateur
                  <input
                    type="text"
                    value={editingUser.username}
                    onChange={(e) => setEditingUser((prev) => ({ ...prev, username: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Email
                  <input
                    type="email"
                    value={editingUser.email}
                    onChange={(e) => setEditingUser((prev) => ({ ...prev, email: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                  />
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Rôle
                  <select
                    value={editingUser.role}
                    onChange={(e) => setEditingUser((prev) => ({ ...prev, role: e.target.value, permissions: [] }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                  >
                    <option value="ADMIN">Administrateur</option>
                    <option value="MANAGER">Manager</option>
                    <option value="BI_SPECIALIST">Spécialiste BI</option>
                  </select>
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Statut
                  <select
                    value={editingUser.isActive ? 'active' : 'inactive'}
                    onChange={(e) => setEditingUser((prev) => ({ ...prev, isActive: e.target.value === 'active' }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                  >
                    <option value="active">Actif</option>
                    <option value="inactive">Inactif</option>
                  </select>
                  </label>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium [&>:is(input,select)]:mt-1">Nouveau mot de passe (optionnel)
                  <input
                    type="password"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser((prev) => ({ ...prev, password: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm max-lg:text-base"
                    placeholder="Laisser vide pour conserver le mot de passe actuel"
                  />
                  </label>
                </div>
              </div>

              {PERMISSION_BEARING_ROLES.includes(editingUser.role) && (
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Permissions ({editingUser.permissions.length})
                  </label>
                  <PermissionPicker
                    selected={editingUser.permissions}
                    onChange={(permissions) => setEditingUser((prev) => ({ ...prev, permissions }))}
                    disabled={submitting}
                  />
                </div>
              )}

              <div className="flex gap-2 pt-4">
                <Button onClick={handleSaveEdit} disabled={submitting}>
                  {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                  {submitting ? 'Sauvegarde...' : 'Sauvegarder'}
                </Button>
                <Button variant="outline" onClick={() => setEditingUser(null)} disabled={submitting}>
                  Annuler
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default UserManagementAdvanced;
