/**
 * Backup screens of the generated POS: the Settings section, the last look before a
 * restore, the reminder, and « J'ai déjà une sauvegarde » on a new till.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import BackupPanel from '../../pos-template/src/components/backup/BackupPanel.jsx';
import BackupReminder from '../../pos-template/src/components/backup/BackupReminder.jsx';
import SetupWizard from '../../pos-template/src/components/SetupWizard.jsx';
import { agoText } from '../../pos-template/src/lib/backups.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const roots = new Set();
function render(element) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  roots.add(root);
  act(() => root.render(element));
  return { unmount: () => { act(() => root.unmount()); roots.delete(root); } };
}
const cleanup = () => { for (const root of roots) act(() => root.unmount()); roots.clear(); document.body.innerHTML = ''; };
/** Until `check` returns without throwing, 2 s at most. */
async function waitFor(check) {
  for (let turn = 0; ; turn += 1) {
    try { return check(); } catch (error) { if (turn > 100) throw error; }
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  }
}
const must = (found, what) => { if (!found) throw new Error(`Not on screen: ${what}`); return found; };
const fits = (text, wanted) => (wanted instanceof RegExp ? wanted.test(text) : text === wanted);
const byText = (wanted) => [...document.querySelectorAll('button, p')].find((item) => fits(item.textContent.trim(), wanted));
const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const screen = {
  getByText: (wanted) => must(byText(wanted), wanted),
  findByText: (wanted) => waitFor(() => must(byText(wanted), wanted)),
  findByLabelText: (wanted) => waitFor(() => must([...document.querySelectorAll('[aria-label]')].find((item) => fits(item.getAttribute('aria-label'), wanted)), wanted)),
  getByTestId: (id) => must(byTestId(id), id),
  queryByTestId: byTestId,
  findByTestId: (id) => waitFor(() => must(byTestId(id), id)),
  findByRole: (role) => waitFor(() => must(document.querySelector(`[role="${role}"]`), role)),
};
const fireEvent = { click: (element) => act(() => element.click()) };

const NOW = new Date().toISOString();
const STATUS = { ok: true, folder: null, lastOutside: null, lastAutoAt: NOW, problem: null, notice: null, late: true, copies: [{ id: 'auto-2026-01-02.carthapos', kind: 'auto', at: NOW, sizeBytes: 2048 }] };
const FOUND = { ok: true, ticket: 'a-restaurer-1', shop: 'Chez Lwess', createdAt: NOW, sizeBytes: 5 * 1024 * 1024, sales: 12, products: 34, customers: 5, lastSaleAt: '2026-01-02 10:00:00', otherShop: false };
const ADMIN = { id: 1, role: 'admin' };

let api;
beforeEach(() => {
  localStorage.clear();
  window.location.hash = '#/dashboard';
  api = {
    backupStatus: vi.fn(async () => STATUS),
    backupSave: vi.fn(async () => ({ ok: true, path: 'E:\\x.carthapos', sizeBytes: 1 })),
    backupChooseFolder: vi.fn(async () => ({ ok: true })),
    backupForgetFolder: vi.fn(async () => ({ ok: true })),
    backupClearNotice: vi.fn(async () => ({ ok: true })),
    backupLookAt: vi.fn(async () => FOUND),
    backupRestore: vi.fn(async () => ({ ok: true })),
    getAllSettings: vi.fn(async () => ({})),
  };
  window.electronAPI = api;
});
afterEach(() => { cleanup(); delete window.electronAPI; });

describe('the backup section', () => {
  it('says nothing is safe yet, and saves', async () => {
    render(<BackupPanel />);
    expect(await screen.findByText('Aucune sauvegarde en dehors de la caisse')).toBeTruthy();
    fireEvent.click(screen.getByText('Sauvegarder maintenant'));
    await waitFor(() => expect(api.backupSave).toHaveBeenCalledTimes(1));
  });

  it('shows what a copy holds before restoring it, then says the till restarts', async () => {
    render(<BackupPanel />);
    fireEvent.click(await screen.findByLabelText(/^Restaurer la copie du/));
    const dialog = await screen.findByTestId('restore-dialog');
    expect(api.backupLookAt).toHaveBeenCalledWith({ copyId: 'auto-2026-01-02.carthapos' });
    expect(dialog.textContent).toContain('Chez Lwess');
    expect(dialog.textContent).toContain('34 et 5');
    expect(dialog.textContent).toContain('5,0 Mo');
    expect(dialog.textContent).not.toContain('autre commerce');
    expect(api.backupRestore).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Restaurer et redémarrer'));
    expect(await screen.findByTestId('restore-restarting')).toBeTruthy();
    expect(api.backupRestore).toHaveBeenCalledWith({ ticket: 'a-restaurer-1' });
  });

  it('warns about a file from another shop, and keeps the refusal on screen', async () => {
    api.backupLookAt = vi.fn(async () => ({ ...FOUND, shop: 'Autre café', otherShop: true }));
    api.backupRestore = vi.fn(async () => ({ ok: false, code: 'full', message: 'Il n\'y a plus assez de place.' }));
    render(<BackupPanel />);
    fireEvent.click(await screen.findByText('Choisir un fichier'));
    expect((await screen.findByTestId('restore-dialog')).textContent).toContain('vient d\'un autre commerce');
    fireEvent.click(screen.getByText('Restaurer et redémarrer'));
    expect((await screen.findByRole('alert')).textContent).toContain('plus assez de place');
  });

  it('a closed file window changes nothing; an unplugged stick and a folder on this PC are explained', async () => {
    api.backupLookAt = vi.fn(async () => ({ ok: true, canceled: true }));
    api.backupStatus = vi.fn(async () => ({ ...STATUS, folder: { path: 'C:\\copies', ready: false, samePc: true }, problem: { at: NOW, message: 'Clé absente.' } }));
    render(<BackupPanel />);
    fireEvent.click(await screen.findByText('Choisir un fichier'));
    await waitFor(() => expect(api.backupStatus).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('restore-dialog')).toBeNull();
    const text = screen.getByTestId('backup-panel').textContent;
    expect(text).toContain('Branchez la clé');
    expect(text).toContain('Ce dossier est sur ce PC');
    expect(text).toContain('Clé absente.');
  });
});

describe('the reminder', () => {
  it('an admin saves in one touch and it goes away', async () => {
    render(<BackupReminder user={ADMIN} />);
    await screen.findByTestId('backup-reminder');
    fireEvent.click(screen.getByText('Sauvegarder'));
    await waitFor(() => expect(screen.queryByTestId('backup-reminder')).toBeNull());
  });

  it('« Demain » is kept; a cashier, a sale in progress and an up-to-date shop see nothing', async () => {
    const first = render(<BackupReminder user={ADMIN} />);
    fireEvent.click(await screen.findByText('Demain'));
    first.unmount();
    const again = render(<BackupReminder user={ADMIN} />);
    await waitFor(() => expect(api.backupStatus).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('backup-reminder')).toBeNull();
    again.unmount();
    localStorage.clear();

    render(<BackupReminder user={{ id: 2, role: 'cashier' }} />).unmount();
    expect(api.backupStatus).toHaveBeenCalledTimes(2);

    window.location.hash = '#/sales';
    const selling = render(<BackupReminder user={ADMIN} />);
    await waitFor(() => expect(api.backupStatus).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId('backup-reminder')).toBeNull();
    selling.unmount();

    window.location.hash = '#/dashboard';
    api.backupStatus = vi.fn(async () => ({ ...STATUS, late: false }));
    render(<BackupReminder user={ADMIN} />);
    await waitFor(() => expect(api.backupStatus).toHaveBeenCalled());
    expect(screen.queryByTestId('backup-reminder')).toBeNull();
  });

  it('days are counted on the calendar', () => {
    const now = new Date(2026, 0, 10, 8, 0);
    expect(agoText(new Date(2026, 0, 10, 0, 5), now)).toBe('aujourd\'hui');
    expect(agoText(new Date(2026, 0, 9, 23, 50), now)).toBe('hier');
    expect(agoText(new Date(2026, 0, 1, 12, 0), now)).toBe('il y a 9 jours');
  });
});

describe('a new till', () => {
  it('brings the shop back from a file instead of creating an account', async () => {
    render(<SetupWizard onComplete={() => {}} />);
    fireEvent.click(await screen.findByText(/J'ai déjà une sauvegarde/));
    const dialog = await screen.findByTestId('restore-dialog');
    expect(dialog.textContent).not.toContain('sera remplacé');
    fireEvent.click(screen.getByText('Restaurer et redémarrer'));
    expect(await screen.findByTestId('restore-restarting')).toBeTruthy();
  });
});
