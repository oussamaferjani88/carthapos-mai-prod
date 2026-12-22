import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDemo } from '../demo/demoContext';
import { selectCurrentUser, selectUsers } from '../demo/demoState';
import {
  ASSIGNABLE_ROLES,
  canAssignRole,
  isAdminRole,
  LEVELS,
  modulesForLicence,
  normalisePermissions,
  permissionId,
  roleDefaultPermissions,
  validateUserFields,
  type DemoUser,
  type Level,
  type Role,
} from '../demo/rbac';

const ERROR_KEYS = {
  'invalid-name': 'rbac.notices.invalidName',
  'invalid-email': 'rbac.notices.invalidEmail',
  'email-taken': 'rbac.notices.emailTaken',
} as const;

export interface UserDialogProps {
  readonly open: boolean;
  /** The user to edit; null adds a new one. */
  readonly user: DemoUser | null;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * Add / edit a POS user (the template's user form and permissions dialog, in
 * one): name, email, role (choosing a role applies its default permissions),
 * then the permissions checklist GROUPED BY MODULE — Lecture and Écriture per
 * module (Écriture implies Lecture), "Tout sélectionner" per module and for
 * all, and the count. Admin roles have every right, so their checklist is shown
 * ticked and locked. Saving dispatches `user/create`, or `user/update` then
 * `user/setPermissions`; the reducer re-checks everything.
 */
export function UserDialog({ open, user, onOpenChange }: UserDialogProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="user-dialog" className="max-h-[90vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>
            {user ? t('widgets.usersTable.dialogEditTitle', { name: user.name }) : t('widgets.usersTable.dialogAddTitle')}
          </DialogTitle>
          <DialogDescription>{t('widgets.usersTable.dialogBody')}</DialogDescription>
        </DialogHeader>
        {open ? <UserForm user={user} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function UserForm({ user, onDone }: { readonly user: DemoUser | null; readonly onDone: () => void }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const demo = useDemo()!;
  const actor = selectCurrentUser(demo.state);
  const roles = ASSIGNABLE_ROLES.filter((role) => role === user?.role || canAssignRole(actor, role));
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'cashier');
  const [permissions, setPermissions] = useState<readonly string[]>(user?.permissions ?? roleDefaultPermissions('cashier'));
  const [error, setError] = useState<keyof typeof ERROR_KEYS | null>(null);
  const modules = modulesForLicence(demo.state.enabledModules);
  const allRights = isAdminRole(role);
  const shownPermissions = allRights ? normalisePermissions(modules.flatMap((module) => LEVELS.map((level) => permissionId(module.id, level)))) : permissions;

  const toggle = (module: string, level: Level, on: boolean) => {
    const next = new Set(permissions);
    if (on) {
      next.add(permissionId(module, level));
      if (level === 'write') next.add(permissionId(module, 'read'));
    } else {
      next.delete(permissionId(module, level));
      if (level === 'read') next.delete(permissionId(module, 'write'));
    }
    setPermissions(normalisePermissions([...next]));
  };
  const setModule = (module: string, on: boolean) => {
    const others = permissions.filter((id) => !id.startsWith(`${module}.`));
    setPermissions(normalisePermissions(on ? [...others, permissionId(module, 'read'), permissionId(module, 'write')] : others));
  };
  const everything = modules.flatMap((module) => LEVELS.map((level) => permissionId(module.id, level)));
  const allTicked = everything.every((id) => permissions.includes(id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateUserFields(selectUsers(demo.state), { name, email }, user?.id);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (user) {
      demo.dispatch({ type: 'user/update', userId: user.id, name, email, role });
      demo.dispatch({ type: 'user/setPermissions', userId: user.id, permissions });
    } else {
      demo.dispatch({ type: 'user/create', name, email, role, permissions });
    }
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm font-medium sm:col-span-1">
          <span>{t('widgets.usersTable.fieldName')}</span>
          <Input data-testid="user-name" value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
        </label>
        <label className="block space-y-1 text-sm font-medium sm:col-span-1">
          <span>{t('widgets.usersTable.fieldEmail')}</span>
          <Input data-testid="user-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label className="block space-y-1 text-sm font-medium sm:col-span-1">
          <span>{t('widgets.usersTable.fieldRole')}</span>
          <select
            data-testid="user-role"
            value={role}
            onChange={(event) => {
              const next = event.target.value as Role;
              setRole(next);
              // A role brings its default permissions; they can be adjusted below.
              setPermissions(roleDefaultPermissions(next));
            }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {roles.map((entry) => (
              <option key={entry} value={entry}>
                {t(`roles.${entry}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert" data-testid="user-error" className="text-sm font-medium text-destructive">
          {t(ERROR_KEYS[error])}
        </p>
      ) : null}

      <fieldset className="space-y-2" data-testid="user-permissions" disabled={allRights} aria-label={t('widgets.usersTable.permissionsTitle')}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold">{t('widgets.usersTable.permissionsTitle')}</span>
          <span className="text-xs text-muted-foreground" data-testid="user-permission-summary">
            {t('widgets.usersTable.permissionCount', { count: shownPermissions.length })}
          </span>
        </div>
        {allRights ? (
          <p className="text-xs text-muted-foreground">{t('widgets.usersTable.adminAllRights')}</p>
        ) : (
          <button type="button" data-testid="user-perm-all" className="text-xs font-medium text-primary underline-offset-2 hover:underline" onClick={() => setPermissions(allTicked ? [] : normalisePermissions(everything))}>
            {allTicked ? t('widgets.usersTable.clearAll') : t('widgets.usersTable.selectAll')}
          </button>
        )}
        <ul className="divide-y rounded-md border">
          {modules.map((module) => {
            const label = t(module.labelKey);
            const both = LEVELS.every((level) => shownPermissions.includes(permissionId(module.id, level)));
            return (
              <li key={module.id} data-testid={`user-perm-group-${module.id}`} role="group" aria-label={label} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-[160px] flex-1 font-medium">{label}</span>
                {LEVELS.map((level) => (
                  <label key={level} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      data-testid={`user-perm-${module.id}-${level}`}
                      checked={shownPermissions.includes(permissionId(module.id, level))}
                      onChange={(event) => toggle(module.id, level, event.target.checked)}
                    />
                    {t(`widgets.usersTable.${level}`)}
                  </label>
                ))}
                <button
                  type="button"
                  data-testid={`user-perm-select-${module.id}`}
                  aria-label={`${both ? t('widgets.usersTable.clearAll') : t('widgets.usersTable.selectAll')} — ${label}`}
                  className="text-xs font-medium text-primary underline-offset-2 hover:underline disabled:text-muted-foreground"
                  onClick={() => setModule(module.id, !both)}
                >
                  {both ? t('widgets.usersTable.clearAll') : t('widgets.usersTable.selectAll')}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('widgets.usersTable.cancel')}
        </Button>
        <Button type="submit" data-testid="user-save">
          {t('widgets.usersTable.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
