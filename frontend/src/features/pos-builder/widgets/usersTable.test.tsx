import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../i18n/register';
import { createEmptyDocument } from '../contract/emptyDocument';
import { applyDesign } from '../designs/applyDesign';
import { designById } from '../designs/registry';
import { DemoProvider } from '../demo/DemoProvider';
import { useDemoDispatch } from '../demo/demoContext';
import type { DemoAction } from '../demo/demoState';
import { WidgetRenderer } from './WidgetRenderer';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(() => 'id'), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));
vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => registerBuilderI18n());
afterEach(() => cleanup());

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

let demoDispatch: ((action: DemoAction) => void) | null = null;
function Dispatch() {
  demoDispatch = useDemoDispatch();
  return null;
}

function renderTable(designId: string, demo = true) {
  const tokens = applyDesign(createEmptyDocument(), designById(designId)!).tokens;
  const widget = (
    <div style={{ width: 1200, height: 660 }}>
      <WidgetRenderer
        instance={{ instanceId: 'users', type: 'users-table', props: {} }}
        tokens={tokens}
        mode="light"
        enabled
        interactive
        label="Users"
        disabledLabel="Off"
      />
    </div>
  );
  return render(
    demo ? (
      <DemoProvider initialPageId="users">
        <Dispatch />
        {widget}
      </DemoProvider>
    ) : (
      widget
    ),
  );
}

const tap = (testId: string) => fireEvent.click(screen.getByTestId(testId));
const rows = () => screen.getAllByTestId(/^users-row-/);

describe.each(['classique', 'tuiles'])('users-table in %s', (designId) => {
  it('draws the seeded users; the super admin row is read-only with a lock', () => {
    renderTable(designId);
    expect(rows()).toHaveLength(3);
    const admin = screen.getByTestId('users-row-u1');
    expect(within(admin).getByRole('img', { name: t('widgets.usersTable.protected') })).toBeInTheDocument();
    expect(within(admin).queryByRole('button')).toBeNull();
    expect(screen.getByTestId('users-perms-u1').textContent).toBe(t('widgets.usersTable.allRights'));
    expect(screen.getByTestId('users-perms-u3').textContent).toBe(t('widgets.usersTable.permissionCount', { count: 4 }));
    expect(screen.getByTestId('users-count-cashier').textContent).toContain('1');
    // The signed-in user is marked.
    expect(admin.textContent).toContain(t('widgets.usersTable.you'));
  });

  it('adds a cashier with Dashboard, Stock and Sales through the dialog, by keyboard-reachable controls', () => {
    renderTable(designId);
    tap('users-add');
    const dialog = screen.getByTestId('user-dialog');
    fireEvent.change(within(dialog).getByTestId('user-name'), { target: { value: 'Lina Haddad' } });
    fireEvent.change(within(dialog).getByTestId('user-email'), { target: { value: 'lina@pos.local' } });
    expect(within(dialog).getByTestId('user-role')).toHaveValue('cashier');
    // Cashier defaults: the till (read + write) and the reports (read).
    expect(within(dialog).getByTestId('user-permission-summary').textContent).toBe(t('widgets.usersTable.permissionCount', { count: 3 }));
    fireEvent.click(within(dialog).getByTestId('user-perm-reports-read'));
    fireEvent.click(within(dialog).getByTestId('user-perm-dashboard-read'));
    fireEvent.click(within(dialog).getByTestId('user-perm-select-inventory'));
    // Écriture implies Lecture; unticking Lecture drops Écriture.
    expect(within(dialog).getByTestId('user-perm-inventory-read')).toBeChecked();
    fireEvent.click(within(dialog).getByTestId('user-perm-inventory-read'));
    expect(within(dialog).getByTestId('user-perm-inventory-write')).not.toBeChecked();
    fireEvent.click(within(dialog).getByTestId('user-perm-inventory-read'));
    expect(within(dialog).getByTestId('user-permission-summary').textContent).toBe(t('widgets.usersTable.permissionCount', { count: 4 }));
    for (const control of within(dialog).getAllByRole('checkbox')) expect(control.tagName).toBe('INPUT');
    tap('user-save');

    expect(screen.queryByTestId('user-dialog')).toBeNull();
    expect(rows()).toHaveLength(4);
    expect(screen.getByTestId('users-row-u4').textContent).toContain('Lina Haddad');
    expect(screen.getByTestId('users-perms-u4').textContent).toBe(t('widgets.usersTable.permissionCount', { count: 4 }));
  });

  it('refuses a duplicate email inline and keeps the dialog open', () => {
    renderTable(designId);
    tap('users-add');
    fireEvent.change(screen.getByTestId('user-name'), { target: { value: 'Clone' } });
    fireEvent.change(screen.getByTestId('user-email'), { target: { value: 'KARIM.BENALI@pos.local' } });
    tap('user-save');
    expect(screen.getByTestId('user-error').textContent).toBe(t('rbac.notices.emailTaken'));
    expect(screen.getByTestId('user-dialog')).toBeInTheDocument();
    expect(rows()).toHaveLength(3);
  });

  it('edits a user: a new role applies its defaults; an admin role shows every right, locked', () => {
    renderTable(designId);
    tap('users-edit-u3');
    const dialog = screen.getByTestId('user-dialog');
    expect(within(dialog).getByTestId('user-name')).toHaveValue('Karim Ben Ali');
    fireEvent.change(within(dialog).getByTestId('user-role'), { target: { value: 'admin' } });
    expect(within(dialog).getByTestId('user-permissions')).toBeDisabled();
    expect(within(dialog).getByTestId('user-perm-settings-write')).toBeChecked();
    fireEvent.change(within(dialog).getByTestId('user-role'), { target: { value: 'manager' } });
    expect(within(dialog).getByTestId('user-perm-user-management-read')).not.toBeChecked();
    expect(within(dialog).getByTestId('user-perm-settings-write')).toBeChecked();
    tap('user-save');
    expect(screen.getByTestId('users-role-u3').textContent).toBe(t('roles.manager'));
  });

  it('deactivates, then deletes after confirmation', () => {
    renderTable(designId);
    tap('users-toggle-u2');
    expect(screen.getByTestId('users-row-u2').textContent).toContain(t('widgets.usersTable.inactive'));
    tap('users-delete-u2');
    expect(screen.getByTestId('users-delete-dialog').textContent).toContain('Sophie Martin');
    tap('users-delete-confirm');
    expect(screen.queryByTestId('users-row-u2')).toBeNull();
  });

  it('as the cashier: everything is visible but disabled, with "Autorisation requise"', () => {
    renderTable(designId);
    act(() => demoDispatch!({ type: 'rbac/switchUser', userId: 'u3', landingPageId: 'sales' }));
    expect(screen.getByTestId('users-add')).toBeDisabled();
    expect(screen.getByTestId('users-add')).toHaveAttribute('title', t('rbac.permissionRequired'));
    expect(screen.getByTestId('users-edit-u2')).toBeDisabled();
  });

  it('filters by name or email', () => {
    renderTable(designId);
    fireEvent.change(screen.getByTestId('users-search'), { target: { value: 'sophie' } });
    expect(rows()).toHaveLength(1);
    fireEvent.change(screen.getByTestId('users-search'), { target: { value: 'nobody' } });
    expect(screen.getByText(t('widgets.usersTable.empty'))).toBeInTheDocument();
  });
});

describe('users-table outside Preview', () => {
  it('is a static picture of the seeded users with inert actions', () => {
    renderTable('epure', false);
    expect(rows()).toHaveLength(3);
    expect(screen.getByTestId('users-add')).toBeDisabled();
    fireEvent.click(screen.getByTestId('users-edit-u3'));
    expect(screen.queryByTestId('user-dialog')).toBeNull();
  });
});

describe('users-table and its dialog: no raw i18n key', () => {
  it('renders translated text only', () => {
    renderTable('analytique');
    fireEvent.click(screen.getByTestId('users-add'));
    const text = `${screen.getByTestId('users-table').textContent} ${screen.getByTestId('user-dialog').textContent}`;
    expect(text).not.toMatch(/\b(widgets|rbac|roles|palette)\.[a-zA-Z]/);
  });
});
