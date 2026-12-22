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

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { NOTE_MAX_LENGTH, TABLE_COVERS_MAX, TABLE_NUMBER_MAX } from '../../demo/demoData';
import type { TicketTable } from '../salesData';

/**
 * The two small forms of the Service variants, shared by the order panel and the
 * action tiles: the table / covers of the order, and a kitchen note on a line.
 * Each is a real form (Enter submits, Escape closes) whose fields mount fresh on
 * every opening, so they start from the current values.
 */

export function TableDialog({
  open,
  onOpenChange,
  table,
  onSave,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly table: TicketTable;
  readonly onSave: (table: number, covers: number) => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="service-table-dialog">
        <DialogHeader>
          <DialogTitle>{t('widgets.variants.tableDialogTitle')}</DialogTitle>
          <DialogDescription>{t('widgets.variants.tableDialogBody')}</DialogDescription>
        </DialogHeader>
        {open ? <TableForm table={table} onSave={(number, covers) => { onSave(number, covers); onOpenChange(false); }} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function TableForm({ table, onSave }: { readonly table: TicketTable; readonly onSave: (table: number, covers: number) => void }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [number, setNumber] = useState(String(table.number).replace(/\D/g, '').replace(/^0+/, '') || '1'); // 0: no table chosen yet; « T4 » is table 4
  const [covers, setCovers] = useState(String(table.covers || 2));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(Number(number), Number(covers));
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1 text-sm font-medium">
        <span>{t('widgets.variants.tableNumber')}</span>
        <Input
          data-testid="service-table-number"
          type="number"
          inputMode="numeric"
          min={1}
          max={TABLE_NUMBER_MAX}
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          autoFocus
        />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        <span>{t('widgets.variants.covers')}</span>
        <Input
          data-testid="service-table-covers"
          type="number"
          inputMode="numeric"
          min={1}
          max={TABLE_COVERS_MAX}
          value={covers}
          onChange={(event) => setCovers(event.target.value)}
        />
      </label>
      <DialogFooter>
        <Button type="submit" data-testid="service-table-save">
          {t('widgets.variants.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NoteDialog({
  open,
  onOpenChange,
  itemName,
  note,
  onSave,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly itemName: string;
  readonly note: string;
  readonly onSave: (note: string) => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="service-note-dialog">
        <DialogHeader>
          <DialogTitle>{t('widgets.variants.noteDialogTitle', { name: itemName })}</DialogTitle>
          <DialogDescription>{t('widgets.variants.noteDialogBody')}</DialogDescription>
        </DialogHeader>
        {open ? <NoteForm note={note} onSave={(value) => { onSave(value); onOpenChange(false); }} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({ note, onSave }: { readonly note: string; readonly onSave: (note: string) => void }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [value, setValue] = useState(note);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
      className="space-y-3"
    >
      <Input
        data-testid="service-note-input"
        aria-label={t('widgets.variants.note')}
        placeholder={t('widgets.variants.notePlaceholder')}
        maxLength={NOTE_MAX_LENGTH}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoFocus
      />
      <DialogFooter>
        <Button type="submit" data-testid="service-note-save">
          {t('widgets.variants.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
