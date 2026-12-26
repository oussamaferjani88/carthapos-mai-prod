import React, { memo } from 'react';
import { Trash2, Tag, Truck, Percent, Barcode, Copy, Download, X } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { tr } from '@/lib/i18n';

const ProductBulkToolbar = memo(function ProductBulkToolbar({
  selectedCount,
  onDeleteSelected,
  onAssignFamily,
  onAssignSupplier,
  onAssignVat,
  onGenerateBarcodes,
  onDuplicateSelected,
  onExportSelected,
  onClearSelection,
  showSupplier = false,
  canCreate = true,
  canUpdate = true,
  canDelete = true
}) {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 fade-in-0 duration-300">
      <div className="flex items-center gap-3 bg-background border rounded-xl shadow-xl px-5 py-3">
        <Badge variant="default" className="text-sm px-3 py-1">
          {tr('{selectedCount} sélectionné{v}', { selectedCount, v: selectedCount > 1 ? 's' : '' })}
        </Badge>

        <div className="w-px h-6 bg-border" />

        <div className="flex items-center gap-1">
          {canUpdate && (
            <Button variant="ghost" size="sm" onClick={onAssignFamily} title={tr('Attribuer une famille')}>
              <Tag className="h-4 w-4 me-1" />{' '}{tr('Famille')}
            </Button>
          )}
          {showSupplier && canUpdate && (
            <Button variant="ghost" size="sm" onClick={onAssignSupplier} title={tr('Attribuer un fournisseur')}>
              <Truck className="h-4 w-4 me-1" />{' '}{tr('Fournisseur')}
            </Button>
          )}
          {canUpdate && (
            <Button variant="ghost" size="sm" onClick={onAssignVat} title={tr('Attribuer un taux de TVA')}>
              <Percent className="h-4 w-4 me-1" />{' '}{tr('TVA')}
            </Button>
          )}
          {canUpdate && (
            <Button variant="ghost" size="sm" onClick={onGenerateBarcodes} title={tr('Générer des codes-barres')}>
              <Barcode className="h-4 w-4 me-1" />{' '}{tr('Codes-barres')}
            </Button>
          )}
          {canCreate && (
            <Button variant="ghost" size="sm" onClick={onDuplicateSelected} title={tr('Dupliquer')}>
              <Copy className="h-4 w-4 me-1" />{' '}{tr('Dupliquer')}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onExportSelected} title={tr('Exporter la sélection')}>
            <Download className="h-4 w-4 me-1" />{' '}{tr('Exporter')}
          </Button>
        </div>

        {canDelete && <div className="w-px h-6 bg-border" />}

        {canDelete && (
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={onDeleteSelected} title={tr('Supprimer la sélection')}>
            <Trash2 className="h-4 w-4 me-1" />{' '}{tr('Supprimer')}
          </Button>
        )}

        <div className="w-px h-6 bg-border" />

        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClearSelection} title={tr('Désélectionner tout')}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
});

export default ProductBulkToolbar;
