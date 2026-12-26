import { useState, useRef, useCallback, memo, useEffect } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { Separator } from './ui/separator';
import { ScrollArea } from './ui/scroll-area';
import { Upload, Scale, Sparkles, Barcode, Image as ImageIcon, X, Package, DollarSign, Box, ChefHat, Clock, ZoomIn, ZoomOut, RotateCcw, Move } from 'lucide-react';
import { Switch } from './ui/switch';
import { getCurrencySymbol } from '../utils/currency';
import { parseImageSettings } from '../utils/imageSettings';
import { measureOf, roundQuantity } from '../lib/units';
import { tr } from '@/lib/i18n';

const EMPTY_PRODUCT = {
  name: '', price: '', cost_price: '', barcode: '', description: '',
  stock: '0', min_stock: '0', supplier: '', family: '', unit: 'pièce',
  image: null, vat_rate_id: null, price_type: 'ttc',
  requires_kitchen: false, preparation_department: '', preparation_time: '',
  manage_stock: true
};

const Section = ({ icon: Icon, title, children }) => (
  <div className="space-y-3">
    <div className="flex items-center gap-2">
      <div className="w-6 h-6 rounded flex items-center justify-center bg-muted">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <h4 className="text-sm font-semibold">{title}</h4>
    </div>
    <div className="space-y-3 ps-8">{children}</div>
  </div>
);

const ProductFormDialog = memo(function ProductFormDialog({
  open,
  onOpenChange,
  editingProduct,
  families,
  // Creates a family from its name, so that a new shop need not leave the form.
  onAddFamily,
  onSubmit,
  showBarcode = true,
  // Shops with a scale: the product's number on it.
  showScaleCode = false,
  showSupplier = true,
  isKitchenEnabled = false,
  vatRates = [],
  taxEnabled = false,
  kitchenDepartments = [],
  // (family) => { cooked, department }: what the family's products do; a new one does the same.
  kitchenOf,
  // The shop's default VAT rate (settings.defaultVatRateId): a new product starts with it.
  defaultVatRateId = null,
  // A new product starts as this one (« Dupliquer »).
  copyOf = null,
  // Opens the sizes and colours of the product just created (shops with that module).
  onVariants
}) {
  const fileInputRef = useRef(null);
  const imageFileRef = useRef(null);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [barcode, setBarcode] = useState('');
  const [scaleCode, setScaleCode] = useState('');
  const [description, setDescription] = useState('');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('0');
  const [supplier, setSupplier] = useState('');
  const [family, setFamily] = useState('');
  // The name being typed for a new family; null when choosing from the list.
  const [newFamily, setNewFamily] = useState(null);
  const [unit, setUnit] = useState('pièce');
  const [imagePreview, setImagePreview] = useState(null);
  const [imageSettings, setImageSettings] = useState({ zoom: 1, posX: 50, posY: 50, fit: 'cover' });
  const [vatRateId, setVatRateId] = useState('none');
  const [priceType, setPriceType] = useState('ttc');
  const [requiresKitchen, setRequiresKitchen] = useState(false);
  const [preparationDepartment, setPreparationDepartment] = useState('');
  const [preparationTime, setPreparationTime] = useState('');
  // A choice made by hand stands, whatever family is picked next.
  const [kitchenTouched, setKitchenTouched] = useState(false);
  const [manageStock, setManageStock] = useState(true);
  // Sold by weight, by litre...: the price is for one, the till asks how much.
  const measure = measureOf(unit);
  const weighed = measure?.unit === 'kg' || measure?.unit === 'g';
  const [formError, setFormError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const syncFromProduct = useCallback((product) => {
    setName(product?.name || '');
    setPrice(product?.price?.toString() || '');
    setCostPrice(product?.cost_price?.toString() || '');
    setBarcode(product?.barcode || '');
    setScaleCode(product?.id ? product.scale_code || '' : '');
    setDescription(product?.description || '');
    setStock(product?.stock?.toString() || '0');
    setMinStock(product?.min_stock?.toString() || '0');
    setSupplier(product?.supplier || '');
    setFamily(product?.family || product?.category || '');
    setNewFamily(null);
    setUnit(product?.unit || 'pièce');
    setImagePreview(product?.image || null);
    setImageSettings(parseImageSettings(product?.image_settings) || { zoom: 1, posX: 50, posY: 50, fit: 'cover' });
    setVatRateId(product
      ? product.vat_rate_id?.toString() || 'none'
      : defaultVatRateId && vatRates.some((v) => v.is_active && String(v.id) === String(defaultVatRateId)) ? String(defaultVatRateId) : 'none');
    setPriceType(product?.price_type || 'ttc');
    setRequiresKitchen(product?.requires_kitchen === 1 || product?.requires_kitchen === true);
    setPreparationDepartment(product?.preparation_department || '');
    setKitchenTouched(Boolean(product?.name));
    setPreparationTime(product?.preparation_time?.toString() || '');
    setManageStock(product?.manage_stock === 0 || product?.manage_stock === false ? false : true);
    setFormError('');
    imageFileRef.current = null;
  }, [defaultVatRateId, vatRates]);

  const resetAll = useCallback(() => {
    setName(''); setPrice(''); setCostPrice(''); setBarcode(''); setScaleCode('');
    setDescription(''); setStock('0'); setMinStock('0'); setSupplier('');
    setFamily(''); setNewFamily(null); setUnit('pièce'); setImagePreview(null);
    setImageSettings({ zoom: 1, posX: 50, posY: 50, fit: 'cover' });
    setVatRateId('none'); setPriceType('ttc');
    setRequiresKitchen(false); setPreparationDepartment('');
    setPreparationTime(''); setManageStock(true); setFormError('');
    setIsDragOver(false);
    imageFileRef.current = null;
  }, []);

  const handleDialogChange = useCallback((newOpen) => {
    if (newOpen) {
      syncFromProduct(editingProduct ?? copyOf);
    } else {
      resetAll();
    }
    onOpenChange(newOpen);
  }, [editingProduct, copyOf, onOpenChange, syncFromProduct, resetAll]);

  const processImageFile = useCallback((file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError(tr('Veuillez sélectionner un fichier image valide'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError(tr('L\'image ne doit pas dépasser 5MB'));
      return;
    }
    imageFileRef.current = file;
    setImageSettings({ zoom: 1, posX: 50, posY: 50, fit: 'cover' });
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target.result);
    reader.readAsDataURL(file);
    setFormError('');
  }, []);

  const handleImageUpload = useCallback((event) => {
    processImageFile(event.target.files[0]);
  }, [processImageFile]);

  const removeImage = useCallback(() => {
    imageFileRef.current = null;
    setImagePreview(null);
    setImageSettings({ zoom: 1, posX: 50, posY: 50, fit: 'cover' });
  }, []);

  const handleDragOver = useCallback((e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); }, []);
  const handleDragLeave = useCallback((e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); }, []);
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    processImageFile(e.dataTransfer.files[0]);
  }, [processImageFile]);

  const handlePaste = useCallback((e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        processImageFile(item.getAsFile());
        break;
      }
    }
  }, [processImageFile]);

  useEffect(() => {
    if (open) {
      syncFromProduct(editingProduct ?? copyOf);
    }
  }, [open, editingProduct, copyOf, syncFromProduct]);

  useEffect(() => {
    if (open) {
      document.addEventListener('paste', handlePaste);
      return () => document.removeEventListener('paste', handlePaste);
    }
  }, [open, handlePaste]);

  const generateBarcode = useCallback(() => {
    const randomDigits = Math.floor(Math.random() * 1000000000000).toString().padStart(12, '0');
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = parseInt(randomDigits[i]);
      sum += (i % 2 === 0) ? digit : digit * 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    setBarcode(randomDigits + checkDigit);
  }, []);

  // A shop without any family types its first one.
  /** A new product goes to the kitchen when its family does. */
  const chooseFamily = (next) => {
    setFamily(next);
    if (kitchenTouched || !isKitchenEnabled || !kitchenOf) return;
    const asFamily = kitchenOf(next);
    setRequiresKitchen(asFamily?.cooked === true);
    setPreparationDepartment(asFamily?.cooked ? asFamily.department || '' : '');
  };

  const typingFamily = Boolean(onAddFamily) && (newFamily !== null || families.length === 0);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    const typedFamily = typingFamily ? (newFamily || '').trim() : '';
    const chosenFamily = typingFamily ? typedFamily : family;
    if (!name.trim() || !price || !chosenFamily) {
      setFormError(tr('Le nom, prix et famille sont obligatoires'));
      return;
    }
    try {
      if (typedFamily && !families.includes(typedFamily)) {
        await onAddFamily(typedFamily);
        setFamily(typedFamily);
        setNewFamily(null);
      }
      let imageData = imagePreview;
      if (imageFileRef.current) {
        imageData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(imageFileRef.current);
        });
      }
      // Whole for what is counted by the piece, three decimals for a weight.
      const figure = (text) => (measure?.decimals ? roundQuantity(text) : Math.trunc(Number(text)) || 0);
      const productData = {
        name: name.trim(), family: chosenFamily,
        price: parseFloat(price),
        cost_price: parseFloat(costPrice) || 0,
        barcode: barcode.trim(),
        ...(showScaleCode ? { scale_code: weighed ? scaleCode.trim() : '' } : {}),
        stock: figure(stock),
        min_stock: figure(minStock),
        unit, supplier: supplier.trim(),
        image: imageData, description: description.trim(),
        image_settings: JSON.stringify(imageSettings),
        vat_rate_id: vatRateId === 'none' ? null : parseInt(vatRateId) || null,
        price_type: priceType,
        requires_kitchen: requiresKitchen,
        preparation_department: requiresKitchen ? (preparationDepartment || null) : null,
        preparation_time: requiresKitchen && preparationTime ? parseInt(preparationTime) : null,
        manage_stock: manageStock
      };
      const saved = await onSubmit(productData);
      onOpenChange(false);
      if (e.nativeEvent?.submitter?.value === 'variants' && saved?.id) onVariants?.({ ...productData, id: saved.id });
    } catch (error) {
      setFormError(tr('Erreur lors de la sauvegarde: ') + error.message);
    }
  }, [name, price, costPrice, family, newFamily, typingFamily, families, onAddFamily, barcode, showScaleCode, weighed, scaleCode, stock, minStock, unit, supplier, imagePreview, imageSettings, description, vatRateId, priceType, requiresKitchen, preparationDepartment, preparationTime, manageStock, onSubmit, onOpenChange, onVariants]);

  return (
    <Dialog open={open} onOpenChange={handleDialogChange}>
      <DialogContent
        className="sm:max-w-[560px] p-0 gap-0"
        onInteractOutside={(e) => {
          if (e.target?.closest('[data-radix-popper-content-wrapper]')) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="text-lg">
                {editingProduct ? tr('Modifier le produit') : tr('Nouveau produit')}
              </DialogTitle>
              <DialogDescription>
                {editingProduct ? tr('Modifiez les informations du produit') : tr('Ajoutez un nouveau produit à votre catalogue')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <ScrollArea className="h-[calc(90vh-200px)] px-6">
            <div className="space-y-6 pb-6">
              {/* GENERAL */}
              <Section icon={Package} title={tr('Général')}>
                <div className="grid gap-2">
                  <Label htmlFor="name">{tr('Nom du produit *')}</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Ex: Café Expresso, Croissant...')} required />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="family">{tr('Famille *')}</Label>
                  <div className="flex gap-2">
                    {typingFamily ? (
                      <Input id="family" value={newFamily || ''} onChange={(e) => setNewFamily(e.target.value)} placeholder={tr('Ex: Boissons, Hauts, Papeterie...')} autoFocus={newFamily === ''} />
                    ) : (
                      <Select value={family} onValueChange={chooseFamily}>
                        <SelectTrigger id="family"><SelectValue placeholder={tr('Sélectionnez une famille')} /></SelectTrigger>
                        <SelectContent>
                          {families.map((f) => (<SelectItem key={f} value={f}>{f}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    )}
                    {onAddFamily && families.length > 0 && (
                      <Button type="button" variant="outline" onClick={() => setNewFamily(typingFamily ? null : '')}>
                        {typingFamily ? tr('Choisir') : tr('Nouvelle famille')}
                      </Button>
                    )}
                  </div>
                  {typingFamily && families.length === 0 && (
                    <p className="text-xs text-muted-foreground">{tr('Votre première famille : elle range vos produits sur la caisse.')}</p>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="description">{tr('Description')}</Label>
                  <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr('Description, ingrédients, allergènes...')} rows={2} />
                </div>
              </Section>

              <Separator />

              {/* PRICING */}
              <Section icon={DollarSign} title={tr('Tarification')}>
                {taxEnabled && vatRates.length > 0 && (
                  <div className="flex gap-4 items-center">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="price_type" value="ht" checked={priceType === 'ht'} onChange={() => setPriceType('ht')} className="w-4 h-4" />
                      <span className="text-sm">{tr('HT')}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="price_type" value="ttc" checked={priceType === 'ttc'} onChange={() => setPriceType('ttc')} className="w-4 h-4" />
                      <span className="text-sm">{tr('TTC')}</span>
                    </label>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor="price">
                      {taxEnabled && priceType === 'ht' ? tr('Prix HT') : taxEnabled ? tr('Prix TTC') : tr('Prix de vente')}{measure ? tr(' pour 1 {unit}', { unit: measure.unit }) : ''} *
                    </Label>
                    <div className="relative">
                      <Input id="price" type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className="pe-8" required />
                      <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{getCurrencySymbol('TND')}</span>
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="cost_price">{tr('Prix d\'achat{v}', { v: measure ? tr(' pour 1 {unit}', { unit: measure.unit }) : '' })}</Label>
                    <div className="relative">
                      <Input id="cost_price" type="number" step="0.01" min="0" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="0.00" className="pe-8" />
                      <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{getCurrencySymbol('TND')}</span>
                    </div>
                  </div>
                </div>
                {taxEnabled && vatRates.length > 0 && (
                  <div className="grid gap-2">
                    <Label>{tr('Taux de TVA')}</Label>
                    <Select value={vatRateId} onValueChange={setVatRateId}>
                      <SelectTrigger><SelectValue placeholder={tr('Aucune TVA')} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{tr('Aucune TVA')}</SelectItem>
                        {vatRates.filter(v => v.is_active).map((vr) => (
                          <SelectItem key={vr.id} value={vr.id.toString()}>{vr.name} ({vr.rate}%)</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </Section>

              <Separator />

              {/* INVENTORY */}
              <Section icon={Box} title={tr('Inventaire')}>
                {editingProduct?.variants ? (
                  <p className="rounded-lg border p-3 text-sm text-muted-foreground">{tr('Stock suivi par taille et couleur : {stock} au total. Il se modifie dans « Tailles et couleurs ».', { stock: editingProduct.stock })}</p>
                ) : (
                <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="space-y-0.5 min-w-0">
                    <Label className="text-sm font-medium cursor-pointer">{tr('Gérer en stock')}</Label>
                    <p className="text-xs text-muted-foreground">
                      {manageStock
                        ? tr('Quantité suivie : stock initial, stock minimum et alertes actifs.')
                        : tr('Produit vendu à la pièce : quantité en stock non suivie (affichée « — »), les ventes restent comptées.')}
                    </p>
                  </div>
                  <Switch checked={manageStock} onCheckedChange={setManageStock} />
                </div>
                )}

                {manageStock && !editingProduct?.variants && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor="stock">{tr('Stock initial{v}', { v: measure ? ` (${measure.unit})` : '' })}</Label>
                    <Input id="stock" type="number" min="0" step={measure?.decimals ? '0.001' : '1'} value={stock} onChange={(e) => setStock(e.target.value)} placeholder="0" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="min_stock">{tr('Stock minimum{v}', { v: measure ? ` (${measure.unit})` : '' })}</Label>
                    <Input id="min_stock" type="number" min="0" step={measure?.decimals ? '0.001' : '1'} value={minStock} onChange={(e) => setMinStock(e.target.value)} placeholder="0" />
                  </div>
                </div>
                )}
                <div className={`grid gap-3 ${showSupplier ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <div className="grid gap-2">
                    <Label>{tr('Se vend')}</Label>
                    <Select value={unit} onValueChange={setUnit}>
                      <SelectTrigger><SelectValue placeholder={tr('Sélectionnez')} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pièce">{tr('À la pièce')}</SelectItem>
                        <SelectItem value="kg">{tr('Au kilo (kg)')}</SelectItem>
                        <SelectItem value="g">{tr('Au gramme (g)')}</SelectItem>
                        <SelectItem value="L">{tr('Au litre (L)')}</SelectItem>
                        <SelectItem value="cl">{tr('Au centilitre (cl)')}</SelectItem>
                        <SelectItem value="ml">{tr('Au millilitre (ml)')}</SelectItem>
                        <SelectItem value="m">{tr('Au mètre (m)')}</SelectItem>
                        <SelectItem value="pack">{tr('Par pack')}</SelectItem>
                        <SelectItem value="unit">{tr('Unité')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {showSupplier && (
                    <div className="grid gap-2">
                      <Label htmlFor="supplier">{tr('Fournisseur')}</Label>
                      <Input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={tr('Nom du fournisseur')} />
                    </div>
                  )}
                </div>
              </Section>

              <Separator />

              {/* KITCHEN CONFIGURATION */}
              {isKitchenEnabled && (
              <div className={`rounded-xl border transition-all duration-300 ${requiresKitchen ? 'border-warning/30 bg-warning-soft shadow-sm shadow-amber-100' : 'border-muted-foreground/10 bg-muted/20'}`}>
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded flex items-center justify-center ${requiresKitchen ? 'bg-warning-soft' : 'bg-muted'}`}>
                        <ChefHat className={`h-3.5 w-3.5 ${requiresKitchen ? 'text-warning' : 'text-muted-foreground'}`} />
                      </div>
                      <h4 className="text-sm font-semibold">{tr('Configuration Cuisine')}</h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground">{tr('Préparation cuisine')}</Label>
                      <Switch aria-label={tr('Préparation cuisine')} checked={requiresKitchen} onCheckedChange={(on) => { setKitchenTouched(true); setRequiresKitchen(on); }} />
                    </div>
                  </div>
                  {requiresKitchen && (
                    <div className="space-y-3 ps-8 animate-in fade-in slide-in-from-top-1 duration-200">
                      <div className="grid gap-2">
                        <Label className="text-xs">{tr('Département de préparation *')}</Label>
                        <Select value={preparationDepartment || 'none'} onValueChange={(v) => setPreparationDepartment(v === 'none' ? '' : v)}>
                          <SelectTrigger><SelectValue placeholder={tr('Sélectionnez un département')} /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">{tr('Aucun département')}</SelectItem>
                            {kitchenDepartments.filter(d => d.is_active).map((d) => (
                              <SelectItem key={d.id} value={d.name}>
                                <span className="flex items-center gap-2">
                                  {d.icon && <span>{d.icon}</span>}
                                  <span>{tr(d.name)}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <Label className="text-xs flex items-center gap-1.5">
                          <Clock className="h-3 w-3" />{' '}{tr('Temps de préparation estimé (min)')}
                        </Label>
                        <Input
                          type="number"
                          min="1"
                          max="480"
                          value={preparationTime}
                          onChange={(e) => setPreparationTime(e.target.value)}
                          placeholder={tr('Ex: 15')}
                        />
                      </div>
                    </div>
                  )}
                  {!requiresKitchen && (
                    <p className="text-xs text-muted-foreground ps-8">{tr('Ce produit n\'apparaîtra pas en cuisine.')}</p>
                  )}
                </div>
              </div>
              )}

              {/* THE SCALE */}
              {showScaleCode && weighed && (
                <>
                  <Separator />
                  <Section icon={Scale} title={tr('Balance')}>
                    <Label htmlFor="scale-code">{tr('N° sur la balance')}</Label>
                    <Input id="scale-code" inputMode="numeric" maxLength={6} value={scaleCode} onChange={(e) => setScaleCode(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="12" />
                    <p className="text-xs text-muted-foreground">{tr('Le numéro que la balance imprime sur ses étiquettes pour ce produit.')}</p>
                  </Section>
                </>
              )}

              {/* BARCODE */}
              {showBarcode && (
                <>
                  <Separator />
                  <Section icon={Barcode} title={tr('Code-barres')}>
                    <div className="flex gap-2">
                      <Input id="barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder={tr('Scannez ou tapez le code')} className="flex-1 font-mono" />
                      <Button type="button" variant="outline" size="icon" onClick={generateBarcode} title={tr('Générer')}>
                        <Sparkles className="h-4 w-4" />
                      </Button>
                    </div>
                    {barcode && (
                      <p className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                        <Barcode className="h-3 w-3" /> {barcode}
                      </p>
                    )}
                  </Section>
                </>
              )}

              <Separator />

              {/* IMAGE */}
              <Section icon={ImageIcon} title={tr('Image')}>
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`relative rounded-lg border-2 border-dashed transition-all duration-200 overflow-hidden ${isDragOver ? 'border-primary bg-primary/5 scale-[1.02]' : 'border-muted-foreground/20 hover:border-muted-foreground/40'}`}
                >
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  {imagePreview ? (
                    <div className="relative group">
                      <div className="w-full h-40 overflow-hidden bg-muted/50">
                        <img
                          src={imagePreview}
                          alt={tr('Aperçu')}
                          className="w-full h-full transition-transform duration-200"
                          style={{
                            objectFit: imageSettings.fit,
                            objectPosition: `${imageSettings.posX}% ${imageSettings.posY}%`,
                            transform: `scale(${imageSettings.zoom})`,
                          }}
                        />
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>{tr('Remplacer')}</Button>
                        <Button type="button" variant="destructive" size="sm" onClick={removeImage}><X className="h-4 w-4" /></Button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="w-full h-32 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                      <Upload className="h-8 w-8" />
                      <span className="text-sm font-medium">{tr('Glisser-déposer ou cliquer')}</span>
                      <span className="text-xs">{tr('JPG, PNG — Max 5MB')}</span>
                    </button>
                  )}
                </div>
                {imagePreview && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground w-12">{tr('Ajuster')}</Label>
                      <div className="flex items-center gap-1 flex-1">
                        <Button type="button" variant="outline" size="sm" className="h-7 w-7 p-0" onClick={() => setImageSettings(s => ({ ...s, zoom: Math.max(0.5, s.zoom - 0.1) }))}>
                          <ZoomOut className="h-3 w-3" />
                        </Button>
                        <input
                          type="range"
                          min="0.5"
                          max="3"
                          step="0.05"
                          value={imageSettings.zoom}
                          onChange={(e) => setImageSettings(s => ({ ...s, zoom: parseFloat(e.target.value) }))}
                          className="flex-1 h-1 accent-primary"
                        />
                        <Button type="button" variant="outline" size="sm" className="h-7 w-7 p-0" onClick={() => setImageSettings(s => ({ ...s, zoom: Math.min(3, s.zoom + 0.1) }))}>
                          <ZoomIn className="h-3 w-3" />
                        </Button>
                        <span className="text-[10px] text-muted-foreground w-8 text-end">{Math.round(imageSettings.zoom * 100)}%</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground w-12">{tr('Position')}</Label>
                      <div className="flex-1 flex items-center gap-1">
                        <Move className="h-3 w-3 text-muted-foreground shrink-0" />
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={imageSettings.posX}
                          onChange={(e) => setImageSettings(s => ({ ...s, posX: parseInt(e.target.value) }))}
                          className="flex-1 h-1 accent-primary"
                          title={tr('Position horizontale')}
                        />
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={imageSettings.posY}
                          onChange={(e) => setImageSettings(s => ({ ...s, posY: parseInt(e.target.value) }))}
                          className="flex-1 h-1 accent-primary"
                          title={tr('Position verticale')}
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground w-12">{tr('Mode')}</Label>
                      <div className="flex gap-1 flex-1">
                        {[
                          { value: 'cover', label: tr('Remplir') },
                          { value: 'contain', label: tr('Ajuster') },
                          { value: 'fill', label: tr('Étirer') },
                        ].map(m => (
                          <Button
                            key={m.value}
                            type="button"
                            variant={imageSettings.fit === m.value ? 'default' : 'outline'}
                            size="sm"
                            className="h-6 px-2 text-[10px] flex-1"
                            onClick={() => setImageSettings(s => ({ ...s, fit: m.value }))}
                          >
                            {m.label}
                          </Button>
                        ))}
                      </div>
                      <Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setImageSettings({ zoom: 1, posX: 50, posY: 50, fit: 'cover' })} title={tr('Réinitialiser')}>
                        <RotateCcw className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                )}
              </Section>
            </div>
          </ScrollArea>

          <div className="px-6 py-4 border-t bg-muted/20">
            {formError && <p className="text-sm text-destructive text-center mb-3">{formError}</p>}
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{tr('Annuler')}</Button>
              {/* First in the page: it is the one the Enter key presses. */}
              <Button type="submit" className="order-last">{editingProduct ? tr('Mettre à jour') : tr('Créer')}</Button>
              {!editingProduct && onVariants ? <Button type="submit" variant="outline" value="variants">{tr('Créer et ajouter des tailles')}</Button> : null}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
});

ProductFormDialog.displayName = 'ProductFormDialog';
export default ProductFormDialog;
