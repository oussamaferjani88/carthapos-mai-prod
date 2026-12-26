import { fromDb } from '../lib/dbTime';
import React, { memo } from 'react';
import { Package, Edit, Trash2, Copy, Barcode, Calendar, Truck, Tag, Percent, DollarSign, Box, FileText, Shirt } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from './ui/sheet';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { ScrollArea } from './ui/scroll-area';
import { getImageStyle } from '../utils/imageSettings';
import { measureOf, perUnit, quantityText } from '../lib/units';
import { figures, tr, getLocale } from '@/lib/i18n';

const ProductQuickView = memo(function ProductQuickView({
  open,
  onOpenChange,
  product,
  onEdit,
  onDelete,
  onDuplicate,
  onVariants,
  formatPrice,
  showSupplier = false,
  config,
  canCreate = true,
  canUpdate = true,
  canDelete = true
}) {
  if (!product) return null;

  const margin = product.cost_price > 0
    ? ((product.price - product.cost_price) / product.cost_price * 100).toFixed(1)
    : null;

  const getStockStatus = () => {
    if (product.manage_stock === 0 || product.manage_stock === false) return { label: tr('Stock non géré'), variant: 'outline', color: '#6b7280' };
    if (product.stock === 0) return { label: tr('Rupture'), variant: 'destructive', color: '#ef4444' };
    if (product.min_stock > 0 && product.stock <= product.min_stock) return { label: tr('Stock faible'), variant: 'outline', color: '#f59e0b' };
    return { label: tr('En stock'), variant: 'default', color: '#22c55e' };
  };
  const stockStatus = getStockStatus();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[420px] sm:w-[480px] p-0 flex flex-col">
        {/* Product Image */}
        <div className="relative h-56 bg-muted flex-shrink-0">
          {product.image ? (
            <img src={product.image} alt={product.name} className="w-full h-full" style={getImageStyle(product.image_settings)} loading="lazy" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Package className="h-16 w-16 text-muted-foreground/30" />
            </div>
          )}
          <div className="absolute top-3 end-3">
            <Badge variant={stockStatus.variant} className="text-xs font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full me-1" style={{ backgroundColor: stockStatus.color }} />
              {stockStatus.label}
            </Badge>
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-6 space-y-5">
            {/* Title & Family */}
            <div>
              <SheetHeader className="p-0 text-start">
                <SheetTitle className="text-xl font-bold">{product.name}</SheetTitle>
                <SheetDescription className="flex items-center gap-2 mt-1">
                  {product.family && (
                    <Badge variant="secondary" className="text-xs">
                      <Tag className="h-3 w-3 me-1" />
                      {product.family}
                    </Badge>
                  )}
                  {product.price_type && (
                    <Badge variant="outline" className="text-xs">
                      {product.price_type === 'ht' ? tr('HT') : tr('TTC')}
                    </Badge>
                  )}
                </SheetDescription>
              </SheetHeader>
            </div>

            <Separator />

            {/* Description */}
            {product.description && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{tr('Description')}</h4>
                <p className="text-sm text-muted-foreground leading-relaxed">{product.description}</p>
              </div>
            )}

            {/* Pricing */}
            <div>
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">{tr('Tarification')}</h4>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-xs text-muted-foreground mb-1">{tr('Prix de vente')}</p>
                  <p className="text-lg font-bold" style={{ color: config?.primaryColor }}>{figures(`${formatPrice(product.price)}${perUnit(product.unit)}`)}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-xs text-muted-foreground mb-1">{tr('Prix d\'achat')}</p>
                  <p className="text-lg font-bold">{formatPrice(product.cost_price || 0)}</p>
                </div>
                {margin !== null && (
                  <div className="col-span-2 p-3 rounded-lg bg-muted/50">
                    <p className="text-xs text-muted-foreground mb-1">{tr('Marge')}</p>
                    <p className="text-lg font-bold" style={{ color: parseFloat(margin) > 0 ? '#22c55e' : '#ef4444' }}>
                      {margin}%
                    </p>
                  </div>
                )}
              </div>
            </div>

            {product.variants && (
              <div data-testid="quick-variants">
                <h4 className="mb-2 text-sm font-semibold">{tr('Tailles et couleurs')}</h4>
                <ul className="divide-y rounded-lg border text-sm">
                  {product.variants.map((variant) => (
                    <li key={variant.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="font-medium">{[variant.size, variant.color].filter(Boolean).join(' / ')}</span>
                      <span className="flex gap-4 tabular-nums"><span className={variant.stock > 0 ? 'text-muted-foreground' : 'text-destructive'}>{variant.stock > 0 ? tr('{stock} en stock', { stock: variant.stock }) : tr('Épuisé')}</span><span className="font-medium">{formatPrice(variant.price)}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Separator />

            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              {product.barcode && (
                <div className="flex items-center gap-2">
                  <Barcode className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">{tr('Code-barres')}</p>
                    <p className="font-mono text-xs">{product.barcode}</p>
                  </div>
                </div>
              )}
              {product.unit && (
                <div className="flex items-center gap-2">
                  <Box className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">{tr('Unité')}</p>
                    <p className="font-medium">{tr(product.unit)}</p>
                  </div>
                </div>
              )}
              {showSupplier && product.supplier && (
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">{tr('Fournisseur')}</p>
                    <p className="font-medium">{product.supplier}</p>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Box className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">{tr('Stock')}</p>
                  {product.manage_stock === 0 || product.manage_stock === false ? (
                    <p className="font-medium">—</p>
                  ) : (
                    <p className="font-medium">{measureOf(product.unit) ? quantityText(product.stock ?? 0, product.unit) : tr('{v} unités', { v: product.stock ?? 0 })}</p>
                  )}
                </div>
              </div>
              {product.created_at && (
                <div className="flex items-center gap-2 col-span-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">{tr('Créé le')}</p>
                    <p className="font-medium">
                      {fromDb(product.created_at).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </ScrollArea>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 p-4 border-t bg-background flex-shrink-0">
          {canUpdate && (
            <Button variant="default" size="sm" className="flex-1" onClick={() => { onEdit(product); onOpenChange(false); }}>
              <Edit className="h-4 w-4 me-1" />{' '}{tr('Modifier')}
            </Button>
          )}
          {canCreate && (
            <Button variant="outline" size="sm" onClick={() => onDuplicate(product)}>
              <Copy className="h-4 w-4" />
            </Button>
          )}
          {canUpdate && onVariants && (
            <Button variant="outline" size="sm" onClick={() => { onVariants(product); onOpenChange(false); }}>
              <Shirt className="h-4 w-4 me-1" />{' '}{tr('Tailles et couleurs')}
            </Button>
          )}
          {canDelete && (
            <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => { onDelete(product); onOpenChange(false); }}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
});

export default ProductQuickView;
