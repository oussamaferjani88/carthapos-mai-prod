import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDemo } from '../demo/demoContext';
import { selectCurrentUser, selectUsers } from '../demo/demoState';
import { canManageUser, canManageUsers, DEMO_USERS, initialsOf, isAdminRole, ROLES, type DemoUser, type Role } from '../demo/rbac';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { UserDialog } from './UserDialog';

export interface UsersTableProps {
  readonly title: string;
  readonly showSearch: boolean;
}

/** A role's badge colour, from the design's tokens (no fixed palette). */
const ROLE_TONE: Readonly<Record<Role, string>> = {
  superadmin: 'var(--pb-primary)',
  admin: 'var(--pb-danger)',
  manager: 'var(--pb-info)',
  cashier: 'var(--pb-success)',
};

/**
 * `users-table` — the POS users and their permissions (the template's
 * `UserManagementAdvanced`, Utilisateurs tab), drawn with the design's tokens.
 *
 * A header with the title, a search field and "Ajouter un utilisateur"; the role
 * counts; then one row per user: initials, name, email, role badge, status,
 * permission count and the actions (Modifier, Désactiver / Réactiver, Supprimer).
 * The super admin's row is read-only, with a lock. In Preview every action goes
 * through the demo reducer (`user/*`), which is the authority on who may do what;
 * the buttons a user may not use stay visible but disabled, with "Autorisation
 * requise". Outside Preview it is a static picture of the seeded users.
 */
export function UsersTable({ title, showSearch }: UsersTableProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const demo = useDemo();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<DemoUser | 'new' | null>(null);
  const [deleting, setDeleting] = useState<DemoUser | null>(null);

  const users = demo ? selectUsers(demo.state) : DEMO_USERS;
  const actor = demo ? selectCurrentUser(demo.state) : undefined;
  const manage = Boolean(demo) && canManageUsers(actor);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? users.filter((user) => user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle))
    : users;
  const heading = title.trim() || t('widgets.usersTable.title');
  const denied = t('rbac.permissionRequired');

  const actionButton = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 32,
    height: 32,
    borderRadius: 'var(--pb-radius)',
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
  } as const;

  return (
    <div
      aria-label={t('widgets.usersTable.name')}
      data-testid="users-table"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 12, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="flex shrink-0 flex-wrap items-center" style={{ gap: 12 }}>
        <h2 style={{ ...truncateStyle, margin: 0, fontSize: 18, fontWeight: 700, flex: '1 1 160px' }}>{heading}</h2>
        {showSearch ? (
          <label
            className="flex items-center"
            style={{
              gap: 8,
              height: 36,
              padding: '0 12px',
              borderRadius: 'var(--pb-radius)',
              border: '1px solid var(--pb-border)',
              background: 'var(--pb-surface)',
              flex: '0 1 260px',
              minWidth: 140,
            }}
          >
            <Search aria-hidden style={{ width: 14, height: 14, color: 'var(--pb-muted)', flexShrink: 0 }} />
            <input
              type="search"
              data-testid="users-search"
              aria-label={t('widgets.usersTable.searchPlaceholder')}
              placeholder={t('widgets.usersTable.searchPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ border: 'none', font: 'inherit', fontSize: 13, color: 'var(--pb-text)' }}
            />
          </label>
        ) : null}
        <button
          type="button"
          data-testid="users-add"
          disabled={!manage}
          title={demo && !manage ? denied : undefined}
          onClick={() => setEditing('new')}
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 6,
            height: 36,
            padding: '0 14px',
            borderRadius: 'var(--pb-radius)',
            border: 'none',
            background: 'var(--pb-primary)',
            color: 'var(--pb-on-primary, #FFFFFF)',
            fontWeight: 600,
            fontFamily: 'inherit',
            cursor: manage ? 'pointer' : 'not-allowed',
            opacity: demo && !manage ? 0.55 : 1,
          }}
        >
          <Plus aria-hidden style={{ width: 16, height: 16 }} />
          {t('widgets.usersTable.add')}
        </button>
      </div>

      <ul className="m-0 flex shrink-0 list-none flex-wrap p-0" style={{ gap: 8 }} aria-label={t('widgets.usersTable.roleCounts')}>
        {ROLES.map((role) => (
          <li
            key={role}
            data-testid={`users-count-${role}`}
            className="inline-flex items-center"
            style={{ gap: 6, padding: '2px 10px', borderRadius: 999, border: '1px solid var(--pb-border)', fontSize: 12 }}
          >
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: ROLE_TONE[role] }} />
            {t(`roles.${role}`)}
            <strong className="tabular-nums">{users.filter((user) => user.role === role).length}</strong>
          </li>
        ))}
      </ul>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full" style={{ borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={mutedTextStyle({ fontSize: 12, textAlign: 'start' })}>
              {(['user', 'email', 'role', 'status', 'permissions', 'actions'] as const).map((column) => (
                <th
                  key={column}
                  scope="col"
                  style={{ padding: '6px 8px', fontWeight: 600, borderBottom: '1px solid var(--pb-border)', textAlign: column === 'actions' ? 'end' : 'start' }}
                >
                  {t(`widgets.usersTable.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={6} style={mutedTextStyle({ padding: 16, textAlign: 'center' })}>
                  {t('widgets.usersTable.empty')}
                </td>
              </tr>
            ) : (
              shown.map((user) => {
                const protectedRow = user.role === 'superadmin';
                const can = Boolean(demo) && canManageUser(actor, user);
                const reason = demo && !can ? (protectedRow ? t('widgets.usersTable.protected') : denied) : undefined;
                const disabledStyle = can ? {} : { opacity: 0.45, cursor: 'not-allowed' };
                return (
                  <tr key={user.id} data-testid={`users-row-${user.id}`} style={{ borderBottom: '1px solid var(--pb-border)', opacity: user.active ? 1 : 0.6 }}>
                    <td style={{ padding: '8px' }}>
                      <span className="flex min-w-0 items-center" style={{ gap: 10 }}>
                        <span
                          aria-hidden
                          className="inline-flex shrink-0 items-center justify-center"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 999,
                            background: `color-mix(in srgb, ${ROLE_TONE[user.role]} 16%, var(--pb-surface))`,
                            color: ROLE_TONE[user.role],
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          {initialsOf(user.name)}
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="inline-flex items-center" style={{ ...truncateStyle, gap: 6, fontWeight: 600 }}>
                            {user.name}
                            {protectedRow ? (
                              <Lock role="img" aria-label={t('widgets.usersTable.protected')} style={{ width: 12, height: 12, color: 'var(--pb-muted)' }} />
                            ) : null}
                            {actor?.id === user.id ? <span style={mutedTextStyle({ fontSize: 11 })}>({t('widgets.usersTable.you')})</span> : null}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td style={mutedTextStyle({ ...truncateStyle, padding: '8px', maxWidth: 220 })}>{user.email}</td>
                    <td style={{ padding: '8px' }}>
                      <span
                        data-testid={`users-role-${user.id}`}
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: `color-mix(in srgb, ${ROLE_TONE[user.role]} 14%, var(--pb-surface))`,
                          color: 'var(--pb-text)',
                        }}
                      >
                        {t(`roles.${user.role}`)}
                      </span>
                    </td>
                    <td style={{ padding: '8px' }}>
                      <span className="inline-flex items-center" style={{ gap: 6 }}>
                        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: user.active ? 'var(--pb-success)' : 'var(--pb-muted)' }} />
                        {user.active ? t('widgets.usersTable.active') : t('widgets.usersTable.inactive')}
                      </span>
                    </td>
                    <td style={{ padding: '8px' }} className="tabular-nums" data-testid={`users-perms-${user.id}`}>
                      {isAdminRole(user.role)
                        ? t('widgets.usersTable.allRights')
                        : t('widgets.usersTable.permissionCount', { count: user.permissions.length })}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'end', whiteSpace: 'nowrap' }}>
                      {protectedRow ? (
                        <span style={mutedTextStyle({ fontSize: 12 })}>{t('widgets.usersTable.protected')}</span>
                      ) : (
                        <span className="inline-flex" style={{ gap: 6 }}>
                          <button
                            type="button"
                            data-testid={`users-edit-${user.id}`}
                            aria-label={`${t('widgets.usersTable.edit')} — ${user.name}`}
                            title={reason ?? t('widgets.usersTable.edit')}
                            disabled={!can}
                            onClick={() => setEditing(user)}
                            style={{ ...actionButton, ...disabledStyle }}
                          >
                            <Pencil aria-hidden style={{ width: 14, height: 14 }} />
                          </button>
                          <button
                            type="button"
                            data-testid={`users-toggle-${user.id}`}
                            aria-label={`${user.active ? t('widgets.usersTable.deactivate') : t('widgets.usersTable.reactivate')} — ${user.name}`}
                            title={reason ?? (user.active ? t('widgets.usersTable.deactivate') : t('widgets.usersTable.reactivate'))}
                            disabled={!can}
                            onClick={() => demo?.dispatch({ type: 'user/update', userId: user.id, active: !user.active })}
                            style={{ ...actionButton, ...disabledStyle }}
                          >
                            <Power aria-hidden style={{ width: 14, height: 14 }} />
                          </button>
                          <button
                            type="button"
                            data-testid={`users-delete-${user.id}`}
                            aria-label={`${t('widgets.usersTable.delete')} — ${user.name}`}
                            title={reason ?? t('widgets.usersTable.delete')}
                            disabled={!can}
                            onClick={() => setDeleting(user)}
                            style={{ ...actionButton, color: 'var(--pb-danger)', ...disabledStyle }}
                          >
                            <Trash2 aria-hidden style={{ width: 14, height: 14 }} />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {demo ? (
        <>
          <UserDialog
            open={editing !== null}
            user={editing === 'new' ? null : editing}
            onOpenChange={(open) => {
              if (!open) setEditing(null);
            }}
          />
          <AlertDialog open={deleting !== null} onOpenChange={(open) => (open ? undefined : setDeleting(null))}>
            <AlertDialogContent data-testid="users-delete-dialog">
              <AlertDialogHeader>
                <AlertDialogTitle>{t('widgets.usersTable.deleteTitle', { name: deleting?.name ?? '' })}</AlertDialogTitle>
                <AlertDialogDescription>{t('widgets.usersTable.deleteBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('widgets.usersTable.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  data-testid="users-delete-confirm"
                  onClick={() => {
                    if (deleting) demo.dispatch({ type: 'user/delete', userId: deleting.id });
                    setDeleting(null);
                  }}
                >
                  {t('widgets.usersTable.delete')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </div>
  );
}
