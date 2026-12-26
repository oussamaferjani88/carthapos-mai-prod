import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { useMoney } from '../hooks/useMoney';
import { detectColumns, fieldsFor, readCatalogue } from '../lib/catalogueColumns';
import { readSheet, SheetError } from '../lib/sheetFile';
import { reasonOf } from '../lib/stockWork';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';
import { tr } from '@/lib/i18n';

const NONE = 'none';
const SAMPLE = { name: 'T-shirt coton', price: '35,00', family: tr('Hauts'), stock: '12', barcode: '6191234567890', cost: '18,00', size: 'M', color: 'Noir', minStock: '2', unit: 'pièce', supplier: tr('Textile Sahel'), kitchen: 'non', description: '' };

/** An empty list with the right titles, for an owner who starts from nothing. */
function downloadModel(fields) {
  const lines = [fields.map((field) => field.label), fields.map((field) => SAMPLE[field.id] ?? '')];
  const url = URL.createObjectURL(new Blob([`\uFEFF${lines.map((line) => line.map((cell) => `"${cell}"`).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: 'modele-produits.csv' }).click();
  URL.revokeObjectURL(url);
}

const Figure = ({ label, value, tone = '' }) => (
  <div className="flex-1 border-e px-4 py-3 last:border-e-0">
    <span className="block text-sm text-muted-foreground">{label}</span>
    <span className={`block text-xl font-bold tabular-nums ${value > 0 ? tone : ''}`} data-testid={`import-${label}`}>{value}</span>
  </div>
);

/**
 * Importing a product list, on one screen: the file, which column is what (recognised, and
 * corrected by the owner), and what will happen, worked out by the till itself before
 * anything is written.
 */
export default function CatalogueImportDialog({ open, modules, onImported, onClose }) {
  const { moneyCents } = useMoney();
  const fields = useMemo(() => fieldsFor(modules), [modules]);
  const picker = useRef(null);
  const [file, setFile] = useState(null); // { name, rows, titles }
  const [columns, setColumns] = useState({});
  const [updateExisting, setUpdateExisting] = useState(false);
  const [updateStock, setUpdateStock] = useState(false);
  const [report, setReport] = useState(null);
  const [refusal, setRefusal] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { if (open) { setFile(null); setColumns({}); setUpdateExisting(false); setUpdateStock(false); setReport(null); setRefusal(''); } }, [open]);

  const take = async (picked) => {
    if (!picked) return;
    setBusy(true);
    setRefusal('');
    setReport(null);
    try {
      const rows = await readSheet(picked);
      const found = detectColumns(rows, fields);
      setColumns(found.columns);
      setFile({ name: picked.name, rows, titles: found.titles });
    } catch (error) {
      setFile(null);
      setRefusal(error instanceof SheetError ? error.message : tr('Ce fichier est illisible. Enregistrez-le en Excel (.xlsx) ou CSV, puis réessayez.'));
    } finally {
      setBusy(false);
    }
  };

  const ready = Boolean(file) && columns.name !== undefined && columns.price !== undefined;
  const products = useMemo(() => (file ? readCatalogue(file.rows, file.titles, columns) : []), [file, columns]);

  // What would happen, asked again after each change (only the last answer counts).
  useEffect(() => {
    if (!ready || products.length === 0) { setReport(null); return undefined; }
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const result = await window.electronAPI.posCatalogueImport({ rows: products, updateExisting, updateStock, preview: true });
        if (stale) return;
        setReport(result?.ok ? result : null);
        setRefusal(result?.ok ? '' : result?.message || tr('Liste refusée'));
      } catch (error) {
        if (!stale) setRefusal(reasonOf(error));
      }
    }, 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [ready, products, updateExisting, updateStock]);

  const run = async () => {
    setBusy(true);
    try {
      const result = await window.electronAPI.posCatalogueImport({ rows: products, updateExisting, updateStock });
      if (!result?.ok) { setRefusal(result?.message || tr('Import refusé')); return; }
      toast.success(tr('Liste importée'), { description: [`${result.created} ${result.created > 1 ? tr('ajoutés') : tr('ajouté')}`, result.updated > 0 ? tr('{updated} mis à jour', { updated: result.updated }) : ''].filter(Boolean).join(', ') });
      onImported();
      onClose();
    } catch (error) {
      setRefusal(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  const titles = file ? file.rows[file.titles] : [];
  const width = file ? Math.max(...file.rows.slice(0, 200).map((row) => row.length)) : 0;
  const choices = Array.from({ length: width }, (_, index) => ({ index, title: titles[index] || tr('Colonne {v}', { v: index + 1 }) }));
  const known = report ? report.updated + report.skipped : 0;
  const changes = report ? report.created + report.updated : 0;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[94vh] flex-col gap-4 sm:max-w-3xl" data-testid="import-dialog" onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-xl">{tr('Importer une liste de produits')}</DialogTitle>
          <DialogDescription>{file ? `${file.name} : ${products.length} ${products.length > 1 ? tr('lignes') : tr('ligne')}` : tr('Depuis Excel, une autre caisse ou un fournisseur. Rien n\'est ajouté avant votre accord.')}</DialogDescription>
        </DialogHeader>
        <input ref={picker} type="file" accept=".xlsx,.csv,.txt" className="hidden" data-testid="import-file" onChange={(event) => { take(event.target.files[0]); event.target.value = ''; }} />
        <div className="-mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2 pb-1">
          {!file ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => picker.current?.click()}
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => { event.preventDefault(); setDragging(false); take(event.dataTransfer.files[0]); }}
                className={`flex min-h-44 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed transition-colors hover:border-primary ${dragging ? 'border-primary bg-primary-soft' : ''}`}
              >
                <FileSpreadsheet className="h-9 w-9 text-primary-text" />
                <span className="text-base font-semibold">{tr('Choisir le fichier')}</span>
                <span className="text-sm text-muted-foreground">{tr('Excel (.xlsx) ou CSV, ou glissez-le ici')}</span>
              </button>
              <Button type="button" variant="ghost" className="h-11" onClick={() => downloadModel(fields)}><Download className="me-1 h-4 w-4" />{' '}{tr('Télécharger un modèle à remplir')}</Button>
            </>
          ) : (
            <>
              <section aria-label={tr('Colonnes')}>
                <h3 className="mb-2 font-semibold">{tr('Vos colonnes')}</h3>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                  {fields.map((field) => (
                    <div key={field.id} className="min-w-0 space-y-1">
                      <Label className="text-sm">{field.label}{field.required ? ' *' : ''}</Label>
                      <Select value={columns[field.id] === undefined ? NONE : String(columns[field.id])} onValueChange={(value) => setColumns((now) => ({ ...now, [field.id]: value === NONE ? undefined : Number(value) }))}>
                        <SelectTrigger aria-label={tr('Colonne : {label}', { label: field.label })} className={`w-full data-[size=default]:h-10 ${field.required && columns[field.id] === undefined ? 'border-destructive' : ''}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{tr('Aucune')}</SelectItem>
                          {choices.map((choice) => <SelectItem key={choice.index} value={String(choice.index)}>{choice.title}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </section>
              {ready ? (
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b bg-muted/40 text-start text-muted-foreground">{[tr('Nom'), tr('Famille'), tr('Prix'), tr('Stock'), tr('Code-barres')].map((title) => <th key={title} className="px-3 py-2 font-medium">{title}</th>)}</tr></thead>
                    <tbody>
                      {products.slice(0, 4).map((product) => (
                        <tr key={product.line} className="border-b last:border-b-0" data-testid="import-sample">
                          <td className="px-3 py-2 font-medium">{product.name || '?'}{product.size || product.color ? <span className="text-muted-foreground"> {[product.size, product.color].filter(Boolean).join(' / ')}</span> : null}</td>
                          <td className="px-3 py-2">{product.family}</td>
                          <td className="px-3 py-2 tabular-nums">{product.priceCents === undefined ? '?' : product.priceCents === null ? '' : moneyCents(product.priceCents)}</td>
                          <td className="px-3 py-2 tabular-nums">{product.stock === undefined ? '?' : product.stock}</td>
                          <td className="px-3 py-2 font-mono text-xs">{product.barcode}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-destructive">{tr('Indiquez la colonne du nom et celle du prix de vente.')}</p>}
              {report ? (
                <>
                  <div className="flex overflow-hidden rounded-xl border" data-testid="import-report">
                    <Figure label={tr('À ajouter')} value={report.created} tone="text-success" />
                    <Figure label={tr('À mettre à jour')} value={report.updated} />
                    <Figure label={tr('Déjà là, inchangés')} value={report.skipped} />
                    <Figure label={tr('Laissés de côté')} value={report.problems.length} tone="text-destructive" />
                  </div>
                  {report.families.length > 0 ? <p className="text-sm text-muted-foreground">{tr('Nouvelles familles : {v}{v2}', { v: report.families.slice(0, 12).join(', '), v2: report.families.length > 12 ? tr(' et {v} autres', { v: report.families.length - 12 }) : '' })}</p> : null}
                  {known > 0 ? (
                    <div className="space-y-3 rounded-xl border p-4">
                      <label className="flex items-center justify-between gap-4">
                        <span><span className="block font-medium">{known > 1 ? tr('Mettre à jour les {known} produits déjà là', { known }) : tr('Mettre à jour le produit déjà là')}</span><span className="text-sm text-muted-foreground">{tr('Prix, famille et le reste, d\'après le fichier. Une case vide ne change rien.')}</span></span>
                        <Switch checked={updateExisting} onCheckedChange={(on) => { setUpdateExisting(on); if (!on) setUpdateStock(false); }} aria-label={tr('Mettre à jour les produits déjà là')} />
                      </label>
                      {updateExisting && columns.stock !== undefined ? (
                        <label className="flex items-center justify-between gap-4">
                          <span><span className="block font-medium">{tr('Remplacer aussi leur stock')}</span><span className="text-sm text-muted-foreground">{tr('Sinon le stock de la caisse reste tel quel.')}</span></span>
                          <Switch checked={updateStock} onCheckedChange={setUpdateStock} aria-label={tr('Remplacer aussi leur stock')} />
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                  {report.problems.length > 0 ? (
                    <section aria-label={tr('Laissés de côté')} className="max-h-44 overflow-y-auto rounded-xl border">
                      {report.problems.slice(0, 100).map((problem) => (
                        <p key={problem.line} className="flex gap-3 border-b px-3 py-2 text-sm last:border-b-0" data-testid="import-problem">
                          <span className="w-16 shrink-0 text-muted-foreground">{tr('Ligne {line}', { line: problem.line })}</span><span className="min-w-0 flex-1 truncate">{problem.name || tr('Sans nom')}</span><span className="text-destructive">{problem.reason}</span>
                        </p>
                      ))}
                    </section>
                  ) : null}
                </>
              ) : null}
            </>
          )}
          {refusal ? <p role="alert" className="text-sm font-medium text-destructive">{refusal}</p> : null}
        </div>
        <div className="flex gap-2 border-t pt-4">
          <Button type="button" variant="outline" className="h-12 flex-1" disabled={busy} onClick={onClose}>{tr('Annuler')}</Button>
          {file ? <Button type="button" variant="outline" className="h-12 flex-1" disabled={busy} onClick={() => picker.current?.click()}><Upload className="me-1 h-4 w-4" />{' '}{tr('Autre fichier')}</Button> : null}
          {file ? <Button type="button" className="h-12 flex-1" disabled={busy || !ready || changes === 0} onClick={run}>{changes > 0 ? tr('Importer {changes} {v}', { changes, v: changes > 1 ? tr('produits') : tr('produit') }) : tr('Importer')}</Button> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
