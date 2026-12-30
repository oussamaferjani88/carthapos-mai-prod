import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { getCurrencySymbol } from '../utils/currency';
import { PageHeader, SearchField, StatStrip } from '../components/PageKit';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import { Separator } from '../components/ui/separator';
import { ScrollArea } from '../components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { POSConfiguration } from '../lib/POSConfiguration';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAuth } from '../contexts/AuthContext';
import { useScanner } from '../hooks/useScanner';
import { usePermissions } from '../contexts/PermissionsContext';
import { isPreviewMode } from '../utils/environment';
import { activityLog } from '../utils/activityLog';
import { getImageStyle } from '../utils/imageSettings';
import ProductFormDialog from '../components/ProductFormDialog';
import ProductQuickView from '../components/ProductQuickView';
import ProductTableView from '../components/ProductTableView';
import ProductBulkToolbar from '../components/ProductBulkToolbar';
import CatalogueImportDialog from '../components/CatalogueImportDialog';
import KitchenFamiliesDialog from '../components/KitchenFamiliesDialog';
import VariantsDialog from '../components/VariantsDialog';
import { groupRows, goodsRows, newBarcode, soldRows } from '../lib/productVariants';
import { reasonOf } from '../lib/stockWork';
import { toast } from 'sonner';
import CategoryIconPicker, { getIconComponent } from '../components/CategoryIconPicker';
import {
  Plus, Edit, Trash2, Package, Search, Barcode, Settings,
  LayoutGrid, List, ArrowUpDown, ChevronDown, Upload, Download, Copy,
  Box, Truck, Percent, Tag, Eye, X, ShoppingCart, DollarSign, TrendingUp, ChefHat, Shirt
} from 'lucide-react';
import { perUnit, quantityText } from '../lib/units';
import { figures, tr } from '@/lib/i18n';
import { familyTone, lettersOf, productsView } from '../theme/pageStyle';

const FamilyIcon = ({ iconName, className = 'w-4 h-4' }) => {
  const IconComponent = getIconComponent(iconName);
  if (!IconComponent) return null;
  return <IconComponent className={className} />;
};

const SORT_OPTIONS = [
  { value: 'name-asc', label: tr('Nom A→Z') },
  { value: 'name-desc', label: tr('Nom Z→A') },
  { value: 'price-asc', label: tr('Prix ↑') },
  { value: 'price-desc', label: tr('Prix ↓') },
  { value: 'stock-asc', label: tr('Stock ↑') },
  { value: 'stock-desc', label: tr('Stock ↓') },
  { value: 'newest', label: tr('Récents') },
  { value: 'margin', label: tr('Marge ↓') }
];

const DEMO_PRODUCTS = [
  { id: 1, name: 'Café Expresso', family: tr('Boissons'), price: 2.50, cost_price: 0.80, barcode: '1234567890123', image: null, stock: 120, min_stock: 20, unit: 'unit', supplier: tr('Torréfaction locale'), description: tr('Café italien corsé'), price_type: 'ttc' },
  { id: 2, name: 'Croissant Nature', family: tr('Viennoiseries'), price: 1.80, cost_price: 0.60, barcode: '1234567891234', image: null, stock: 45, min_stock: 10, unit: 'unit', supplier: tr('Boulangerie Martin'), description: tr('Croissant au beurre'), price_type: 'ttc' },
  { id: 3, name: 'Sandwich Jambon', family: tr('Sandwichs'), price: 4.50, cost_price: 2.10, barcode: '1234567892345', image: null, stock: 8, min_stock: 5, unit: 'unit', supplier: '', description: tr('Pain frais, jambon'), price_type: 'ttc' },
  { id: 4, name: 'Eau Minérale 50cl', family: tr('Boissons'), price: 1.20, cost_price: 0.30, barcode: '1234567893456', image: null, stock: 200, min_stock: 30, unit: 'bouteille', supplier: tr('Source Verte'), description: tr('Eau minérale naturelle'), price_type: 'ttc' },
  { id: 5, name: 'Salade César', family: tr('Salades'), price: 7.90, cost_price: 3.50, barcode: '', image: null, stock: 0, min_stock: 5, unit: 'unit', supplier: '', description: tr('Salade verte, croûtons, parmesan'), price_type: 'ttc' },
  { id: 6, name: 'Muffin Chocolat', family: tr('Pâtisseries'), price: 2.80, cost_price: 0.90, barcode: '1234567895678', image: null, stock: 3, min_stock: 10, unit: 'unit', supplier: '', description: tr('Muffin moelleux aux pépites'), price_type: 'ttc' }
];

const NO_MODULES = [];

export default function Products({ enabledModules = NO_MODULES }) {
  const { config: electronConfig } = useAppConfig();
  const { user } = useAuth();

  const getConfig = useCallback(() => {
    if (electronConfig?.theme) return POSConfiguration.createConfig(electronConfig.theme);
    if (typeof window !== 'undefined' && window.themeConfig) return POSConfiguration.createConfig(window.themeConfig);
    return POSConfiguration.createConfig({});
  }, [electronConfig]);

  const config = getConfig();

  const formatPrice = useCallback((price) => {
    const val = parseFloat(price) || 0;
    return figures(config.currencyPosition === 'before'
      ? `${getCurrencySymbol(config.currency)}${val.toFixed(2)}`
      : `${val.toFixed(2)} ${getCurrencySymbol(config.currency)}`);
  }, [config]);

  const isBarcodeEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'barcode' && m.isEnabled !== false)
    : true;

  const isSupplierEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'suppliers' && m.isEnabled !== false)
    : false;

  const isKitchenEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'kitchen' && m.isEnabled !== false)
    : false;

  const isScaleEnabled = Boolean(electronConfig?.modules?.some(m => (m.name || m) === 'weight-scale' && m.isEnabled !== false));

  const { canCreate, canUpdate, canDelete, canManage } = usePermissions('products');
  const canEdit = canUpdate; // legacy alias used across this page
  const permsRef = useRef({ canCreate, canUpdate, canDelete });
  permsRef.current = { canCreate, canUpdate, canDelete };
  const permGuard = useCallback((action) => {
    const p = permsRef.current;
    const ok = action === 'create' ? p.canCreate : action === 'delete' ? p.canDelete : p.canUpdate;
    if (!ok) alert(tr('Action non autorisée : vous avez un accès en lecture seule sur les produits.'));
    return ok;
  }, []);

  // The signed licence decides: no sizes anywhere without their module.
  const hasVariants = enabledModules.includes('variants');
  const [products, setProducts] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [variantsOf, setVariantsOf] = useState(null);
  const [copyOf, setCopyOf] = useState(null); // the product a new one starts from
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [familyDialogOpen, setFamilyDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFamily, setSelectedFamily] = useState('all');
  const [sortBy, setSortBy] = useState('name-asc');
  const [viewMode, setViewMode] = useState(productsView);
  const [families, setFamilies] = useState([]);
  const [vatRates, setVatRates] = useState([]);
  const [defaultVatRateId, setDefaultVatRateId] = useState(null);
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [kitchenDepartments, setKitchenDepartments] = useState([]);
  // What goes to the kitchen, family by family; `cooked: null` = nobody said yet.
  const [kitchenFamilies, setKitchenFamilies] = useState([]);
  const [kitchenOpen, setKitchenOpen] = useState(false);
  const [kitchenFilter, setKitchenFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [quickViewOpen, setQuickViewOpen] = useState(false);

  const [newFamily, setNewFamily] = useState('');
  const [newFamilyIcon, setNewFamilyIcon] = useState('');
  const [familyError, setFamilyError] = useState('');
  const [confirmDeleteFamily, setConfirmDeleteFamily] = useState(null);
  const [familyToDeleteInfo, setFamilyToDeleteInfo] = useState(null);
  const [moveToFamily, setMoveToFamily] = useState('__none__');
  const [editingFamilyName, setEditingFamilyName] = useState(null);
  const [editingFamilyNewName, setEditingFamilyNewName] = useState('');

  const [bulkFamilyOpen, setBulkFamilyOpen] = useState(false);
  const [bulkFamilyValue, setBulkFamilyValue] = useState('');
  const [bulkSupplierOpen, setBulkSupplierOpen] = useState(false);
  const [bulkSupplierValue, setBulkSupplierValue] = useState('');
  const [bulkVatOpen, setBulkVatOpen] = useState(false);
  const [bulkVatValue, setBulkVatValue] = useState('none');

  const familyInputRef = useRef(null);
  const familyErrorTimerRef = useRef(null);

  useEffect(() => {
    if (familyDialogOpen) requestAnimationFrame(() => familyInputRef.current?.focus());
  }, [familyDialogOpen]);

  const loadData = useCallback(async () => {
    if (!window.electronAPI) return;
    try {
      setLoading(true);
      const [productsData, familiesData, vatData, kitchenDeptData, kitchenFamilyData] = await Promise.all([
        isPreviewMode() ? null : window.electronAPI.getProducts(),
        window.electronAPI.getFamilies?.() || [],
        window.electronAPI.getVatRates?.() || [],
        isKitchenEnabled ? (window.electronAPI.getKitchenDepartments?.() || []) : [],
        isKitchenEnabled ? Promise.resolve(window.electronAPI.posKitchenFamilies?.() || []).catch(() => []) : []
      ]);

      const prods = isPreviewMode() ? DEMO_PRODUCTS : groupRows(goodsRows(soldRows(productsData || [])));
      const fams = (familiesData || []).map(f => ({ name: f.name, icon: f.icon || '', product_count: f.product_count || 0 })).filter(f => f.name);

      // Compute product counts per family from products if not provided by DB
      const familyCounts = {};
      prods.forEach(p => {
        if (p.family) familyCounts[p.family] = (familyCounts[p.family] || 0) + 1;
      });
      fams.forEach(f => {
        if (!f.product_count) f.product_count = familyCounts[f.name] || 0;
      });

      setProducts(prods);
      setFamilies(fams);
      setVatRates(vatData || []);
      setKitchenDepartments(kitchenDeptData || []);
      setKitchenFamilies(kitchenFamilyData || []);

      if (window.electronAPI.getAllSettings) {
        try {
          const settings = await window.electronAPI.getAllSettings();
          if (settings?.taxEnabled !== undefined) setTaxEnabled(settings.taxEnabled !== 'false' && settings.taxEnabled !== false && settings.taxEnabled !== '0');
          setDefaultVatRateId(settings?.defaultVatRateId ?? null);
        } catch { /* ignore */ }
      }
    } catch (error) {
      console.error('[Products] Load error:', error);
    } finally {
      setLoading(false);
    }
  }, [isKitchenEnabled]);

  useEffect(() => {
    loadData();
    const handleSale = () => loadData();
    window.addEventListener('sale-completed', handleSale);
    window.addEventListener('sale-refunded', handleSale); // a return moves money and stock too
    return () => {
      window.removeEventListener('sale-completed', handleSale);
      window.removeEventListener('sale-refunded', handleSale);
    };
  }, [loadData]);

  const handleAddFamily = useCallback(async () => {
    const trimmed = newFamily.trim();
    if (familyErrorTimerRef.current) clearTimeout(familyErrorTimerRef.current);
    if (!trimmed) {
      setFamilyError(tr('Veuillez entrer un nom'));
      familyErrorTimerRef.current = setTimeout(() => setFamilyError(''), 3000);
      return;
    }
    if (families.some(f => f.name === trimmed)) {
      setFamilyError(tr('Cette famille existe déjà'));
      familyErrorTimerRef.current = setTimeout(() => setFamilyError(''), 3000);
      return;
    }
    try {
      if (window.electronAPI?.addFamily) {
        await window.electronAPI.addFamily(trimmed, null, newFamilyIcon || '');
      }
      // Append directly to state — no full reload
      setFamilies(prev => [...prev, { name: trimmed, icon: newFamilyIcon || '', product_count: 0 }]);
      setNewFamily('');
      setNewFamilyIcon('');
      familyInputRef.current?.focus();
    } catch (error) {
      setFamilyError(tr('Erreur lors de l\'ajout'));
      familyErrorTimerRef.current = setTimeout(() => setFamilyError(''), 3000);
    }
  }, [newFamily, newFamilyIcon, families]);

  // From the product form: the error goes back to the form.
  const addFamilyByName = useCallback(async (name) => {
    await window.electronAPI?.addFamily?.(name, null, '');
    setFamilies(prev => (prev.some(f => f.name === name) ? prev : [...prev, { name, icon: '', product_count: 0 }]));
  }, []);

  const kitchenOf = useCallback((name) => kitchenFamilies.find((entry) => entry.name === name), [kitchenFamilies]);

  const initiateDeleteFamily = useCallback(async (familyName) => {
    if (!window.electronAPI) return;
    try {
      const count = await window.electronAPI.query?.('products.familyCount', [familyName]);
      setFamilyToDeleteInfo({ name: familyName, count: count?.[0]?.count || 0 });
      setConfirmDeleteFamily(true);
    } catch {
      setFamilyToDeleteInfo({ name: familyName, count: 0 });
      setConfirmDeleteFamily(true);
    }
  }, []);

  const confirmDeleteFamilyAction = useCallback(async () => {
    if (!familyToDeleteInfo) return;
    try {
      if (moveToFamily !== '__none__' && window.electronAPI?.moveFamilyProducts) {
        await window.electronAPI.moveFamilyProducts(familyToDeleteInfo.name, moveToFamily);
      }
      if (window.electronAPI?.deleteFamily) {
        await window.electronAPI.deleteFamily(familyToDeleteInfo.name);
      }
      setFamilies(prev => prev.filter(f => f.name !== familyToDeleteInfo.name));
    } catch (error) {
      setFamilyError(tr('Erreur lors de la suppression'));
    }
    setConfirmDeleteFamily(false);
    setFamilyToDeleteInfo(null);
    setMoveToFamily('__none__');
  }, [familyToDeleteInfo, moveToFamily]);

  const handleRenameFamily = useCallback(async (oldName) => {
    const trimmed = editingFamilyNewName.trim();
    if (!trimmed) { setEditingFamilyName(null); return; }
    if (trimmed === oldName) { setEditingFamilyName(null); return; }
    if (families.some(f => f.name === trimmed)) {
      setFamilyError(tr('Cette famille existe déjà'));
      familyErrorTimerRef.current = setTimeout(() => setFamilyError(''), 3000);
      return;
    }
    try {
      if (window.electronAPI?.moveFamilyProducts) {
        await window.electronAPI.moveFamilyProducts(oldName, trimmed);
      }
      if (window.electronAPI?.deleteFamily) {
        await window.electronAPI.deleteFamily(oldName);
      }
      if (window.electronAPI?.addFamily) {
        await window.electronAPI.addFamily(trimmed, null, families.find(f => f.name === oldName)?.icon || '');
      }
      setFamilies(prev => prev.map(f => f.name === oldName ? { ...f, name: trimmed } : f));
      if (selectedFamily === oldName) setSelectedFamily(trimmed);
    } catch {
      setFamilyError(tr('Erreur lors du renommage'));
    }
    setEditingFamilyName(null);
    setEditingFamilyNewName('');
  }, [editingFamilyNewName, families, selectedFamily]);

  const handleBulkAssignFamily = useCallback(async () => {
    if (!permGuard('update')) return;
    if (!bulkFamilyValue) return;
    const ids = [...selectedIds];
    setProducts(prev => prev.map(p => selectedIds.has(p.id) ? { ...p, family: bulkFamilyValue } : p));
    try {
      for (const id of ids) {
        if (window.electronAPI?.updateProduct) {
          const prod = products.find(p => p.id === id);
          if (prod) await window.electronAPI.updateProduct(id, { ...prod, family: bulkFamilyValue }, permsRef.current);
        }
      }
    } catch { await loadData(); }
    setBulkFamilyOpen(false);
    setBulkFamilyValue('');
  }, [selectedIds, products, user, loadData, bulkFamilyValue]);

  const handleBulkAssignSupplier = useCallback(async () => {
    if (!permGuard('update')) return;
    const ids = [...selectedIds];
    setProducts(prev => prev.map(p => selectedIds.has(p.id) ? { ...p, supplier: bulkSupplierValue } : p));
    try {
      for (const id of ids) {
        if (window.electronAPI?.updateProduct) {
          const prod = products.find(p => p.id === id);
          if (prod) await window.electronAPI.updateProduct(id, { ...prod, supplier: bulkSupplierValue }, permsRef.current);
        }
      }
    } catch { await loadData(); }
    setBulkSupplierOpen(false);
    setBulkSupplierValue('');
  }, [selectedIds, products, user, loadData, bulkSupplierValue]);

  const handleBulkAssignVat = useCallback(async () => {
    if (!permGuard('update')) return;
    const vatId = bulkVatValue === 'none' ? null : parseInt(bulkVatValue) || null;
    const ids = [...selectedIds];
    setProducts(prev => prev.map(p => selectedIds.has(p.id) ? { ...p, vat_rate_id: vatId } : p));
    try {
      for (const id of ids) {
        if (window.electronAPI?.updateProduct) {
          const prod = products.find(p => p.id === id);
          if (prod) await window.electronAPI.updateProduct(id, { ...prod, vat_rate_id: vatId }, permsRef.current);
        }
      }
    } catch { await loadData(); }
    setBulkVatOpen(false);
    setBulkVatValue('none');
  }, [selectedIds, products, user, loadData, bulkVatValue]);

  const handleBulkDuplicate = useCallback(async () => {
    if (!permGuard('create')) return;
    const toDuplicate = products.filter(p => selectedIds.has(p.id));
    const newProducts = [];
    for (const p of toDuplicate) {
      const { variants, ...rest } = p;
      const dup = { ...rest, stock: 0, id: undefined, name: tr('{name} (copie)', { name: p.name }), barcode: '' };
      newProducts.push(dup);
    }
    setProducts(prev => [...prev, ...newProducts.map((p, i) => ({ ...p, id: `temp_dup_${Date.now()}_${i}` }))]);
    try {
      const saved = [];
      for (const p of newProducts) {
        if (window.electronAPI?.addProduct) {
          const s = await window.electronAPI.addProduct(p, permsRef.current);
          saved.push(s);
        }
      }
      setProducts(prev => {
        let result = [...prev];
        newProducts.forEach((p, i) => {
          const tempId = `temp_dup_${Date.now()}_${i}`;
          const idx = result.findIndex(r => r.id === tempId);
          if (idx >= 0 && saved[i]) result[idx] = { ...result[idx], id: saved[i].id };
        });
        return result;
      });
    } catch { await loadData(); }
    setSelectedIds(new Set());
  }, [selectedIds, products, user, loadData]);

  const sortedAndFiltered = useMemo(() => {
    let result = [...products];

    result = result.filter(p => {
      const search = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm ||
        p.name?.toLowerCase().includes(search) ||
        p.description?.toLowerCase().includes(search) ||
        p.supplier?.toLowerCase().includes(search) ||
        p.family?.toLowerCase().includes(search) ||
        p.category?.toLowerCase().includes(search) ||
        p.unit?.toLowerCase().includes(search) ||
        (isBarcodeEnabled && p.barcode?.includes(searchTerm)) ||
        p.variants?.some(v => v.name?.toLowerCase().includes(search) || v.barcode?.includes(searchTerm));
      const matchesFamily = selectedFamily === 'all' || p.family === selectedFamily || p.category === selectedFamily;
      const isKitchen = p.requires_kitchen === 1 || p.requires_kitchen === true;
      const matchesKitchen = kitchenFilter === 'all' || (kitchenFilter === 'kitchen' && isKitchen) || (kitchenFilter === 'non-kitchen' && !isKitchen);
      return matchesSearch && matchesFamily && matchesKitchen;
    });

    const [key, dir] = sortBy.split('-');
    result.sort((a, b) => {
      let cmp = 0;
      switch (key) {
        case 'name': cmp = (a.name || '').localeCompare(b.name || ''); break;
        case 'price': cmp = (parseFloat(a.price) || 0) - (parseFloat(b.price) || 0); break;
        case 'stock': cmp = (a.stock || 0) - (b.stock || 0); break;
        case 'newest': cmp = new Date(a.created_at || 0) - new Date(b.created_at || 0); break;
        case 'margin': {
          const ma = a.cost_price > 0 ? (a.price - a.cost_price) / a.cost_price : -1;
          const mb = b.cost_price > 0 ? (b.price - b.cost_price) / b.cost_price : -1;
          cmp = ma - mb;
          break;
        }
        default: cmp = 0;
      }
      return dir === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [products, searchTerm, selectedFamily, kitchenFilter, sortBy, isBarcodeEnabled]);

  const stats = useMemo(() => {
    const total = products.length;
    const familiesCount = families.length;
    const isManaged = p => !(p.manage_stock === 0 || p.manage_stock === false);
    const managedProducts = products.filter(isManaged);
    const outOfStock = managedProducts.filter(p => (p.stock || 0) === 0).length;
    const lowStock = managedProducts.filter(p => p.min_stock > 0 && (p.stock || 0) > 0 && (p.stock || 0) <= p.min_stock).length;
    const withMargin = products.filter(p => p.cost_price > 0);
    const avgMargin = withMargin.length > 0
      ? withMargin.reduce((sum, p) => sum + ((p.price - p.cost_price) / p.cost_price * 100), 0) / withMargin.length
      : 0;
    const inventoryValue = managedProducts.reduce((sum, p) => sum + ((p.stock || 0) * (p.price || 0)), 0);
    const avgPrice = total > 0 ? products.reduce((sum, p) => sum + (p.price || 0), 0) / total : 0;
    return { total, families: familiesCount, outOfStock, lowStock, avgMargin, inventoryValue, avgPrice };
  }, [products, families]);

  const toggleSelect = useCallback((id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback((checked) => {
    setSelectedIds(checked ? new Set(sortedAndFiltered.map(p => p.id)) : new Set());
  }, [sortedAndFiltered]);

  const handleFormSubmit = useCallback(async (productData) => {
    if (!permGuard(editingProduct ? 'update' : 'create')) return;
    try {
      if (editingProduct) {
        setProducts(prev => prev.map(p => p.id === editingProduct.id ? { ...p, ...productData } : p));
        if (window.electronAPI) {
          try {
            await window.electronAPI.updateProduct(editingProduct.id, productData, permsRef.current);
            activityLog.log({ userId: user?.id || 0, userName: user?.fullName || user?.username || 'Inconnu', actionType: 'produit_modifie', entityType: 'produit', entityId: editingProduct.id, oldValue: { name: editingProduct.name, price: editingProduct.price }, newValue: productData, notes: `Produit "${productData.name}" modifié` });
          } catch (error) {
            await loadData();
            throw error;
          }
        }
        setEditingProduct(null);
      } else {
        const tempId = `temp_${Date.now()}`;
        const newProduct = { id: tempId, ...productData, created_at: new Date().toISOString() };
        setProducts(prev => [...prev, newProduct]);
        if (window.electronAPI) {
          try {
            const saved = await window.electronAPI.addProduct(productData, permsRef.current);
            activityLog.log({ userId: user?.id || 0, userName: user?.fullName || user?.username || 'Inconnu', actionType: 'produit_ajoute', entityType: 'produit', entityId: saved?.id || null, newValue: productData, notes: `Produit "${productData.name}" ajouté` });
            if (saved && String(saved.id) !== String(tempId)) {
              setProducts(prev => prev.map(p => p.id === tempId ? { ...p, id: saved.id } : p));
            }
            await loadData();
            return saved;
          } catch (error) {
            setProducts(prev => prev.filter(p => p.id !== tempId));
            throw error;
          }
        }
      }
      await loadData();
    } catch (error) {
      throw error;
    }
  }, [editingProduct, user, loadData]);

  const handleDelete = useCallback(async (product) => {
    if (!permGuard('delete')) return;
    if (!confirm(tr('Supprimer « {name} » ?', { name: product.name }))) return;
    setProducts(prev => prev.filter(p => p.id !== product.id));
    try {
      if (window.electronAPI) {
        await window.electronAPI.deleteProduct(product.id, permsRef.current);
        activityLog.log({ userId: user?.id || 0, userName: user?.fullName || user?.username || 'Inconnu', actionType: 'produit_supprime', entityType: 'produit', entityId: product.id, oldValue: { name: product.name, price: product.price }, notes: `Produit "${product.name}" supprimé` });
      }
    } catch (error) {
      setProducts(prev => [...prev, product]);
      toast.error(tr('« {name} » n\'est pas supprimé', { name: product.name }), { description: reasonOf(error), duration: 8000 });
    }
  }, [user]);

  const handleDuplicate = useCallback((product) => {
    if (!permGuard('create')) return;
    setEditingProduct(null);
    const { id, variants, ...rest } = product;
    setCopyOf({ ...rest, stock: 0, name: `${product.name} (copie)`, barcode: '' });
    setDialogOpen(true);
  }, [permGuard]);

  const handleBulkDelete = useCallback(async () => {
    if (!permGuard('delete')) return;
    if (!confirm(tr('Supprimer {size} produit(s) ?', { size: selectedIds.size }))) return;
    const toDelete = products.filter(p => selectedIds.has(p.id));
    setProducts(prev => prev.filter(p => !selectedIds.has(p.id)));
    try {
      for (const p of toDelete) {
        if (window.electronAPI) await window.electronAPI.deleteProduct(p.id, permsRef.current);
      }
      setSelectedIds(new Set());
    } catch (error) { toast.error(tr('Certains produits ne sont pas supprimés'), { description: reasonOf(error), duration: 8000 }); await loadData(); }
  }, [selectedIds, products, loadData]);

  const handleBulkGenerateBarcodes = useCallback(async () => {
    if (!permGuard('update')) return;
    const toUpdate = products.filter(p => selectedIds.has(p.id)).flatMap(p => p.variants ?? p).filter(p => !p.barcode);
    if (toUpdate.length === 0) return;
    for (const p of toUpdate) {
      const barcode = newBarcode();
      setProducts(prev => prev.map(pr => pr.id === p.id ? { ...pr, barcode } : pr));
      if (window.electronAPI) {
        try { await window.electronAPI.updateProduct(p.id, { ...p, barcode }, permsRef.current); } catch { /* skip */ }
      }
    }
    await loadData();
  }, [selectedIds, products, permGuard, loadData]);

  const generateBarcodeForProduct = useCallback(async (product) => {
    if (!permGuard('update')) return;
    const barcode = newBarcode();
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, barcode } : p));
    if (window.electronAPI) {
      try { await window.electronAPI.updateProduct(product.id, { ...product, barcode }, permsRef.current); } catch { /* skip */ }
    }
  }, [permGuard, user]);

  // An item with sizes needs no code of its own: each size has one.
  const withoutBarcode = useMemo(() => products.flatMap(p => p.variants ?? p).filter(p => !p.barcode), [products]);
  const generateBulkBarcodes = useCallback(async () => {
    if (!permGuard('update')) return;
    if (withoutBarcode.length === 0) return;
    if (!confirm(tr('Générer des codes-barres pour {length} produit(s) ?', { length: withoutBarcode.length }))) return;
    for (const p of withoutBarcode) {
      const barcode = newBarcode();
      setProducts(prev => prev.map(pr => pr.id === p.id ? { ...pr, barcode } : pr));
      if (window.electronAPI) {
        try { await window.electronAPI.updateProduct(p.id, { ...p, barcode }, permsRef.current); } catch { /* skip */ }
      }
    }
    await loadData();
  }, [withoutBarcode, permGuard, loadData]);

  /** The form of a new product that already has its code. */
  const createWithBarcode = (code) => { setEditingProduct(null); setCopyOf({ barcode: code, vat_rate_id: defaultVatRateId }); setDialogOpen(true); };
  // A scanned code shows its product, or starts the one that is missing.
  useScanner((code) => {
    if (!isBarcodeEnabled || loading) return;
    const found = products.find(p => p.barcode === code || p.variants?.some(v => v.barcode === code));
    if (found) {
      const size = found.variants?.find(v => v.barcode === code);
      if (size) toast.info(size.name, { id: 'product-scan' });
      setQuickViewProduct(found);
      setQuickViewOpen(true);
    } else if (canCreate) createWithBarcode(code);
    else toast.error(tr('Aucun produit avec le code {code}', { code }), { id: 'product-scan' });
  });
  // The same when the code was scanned, or typed, into the search field.
  const searchedCode = isBarcodeEnabled && /^\d{6,14}$/.test(searchTerm.trim()) ? searchTerm.trim() : null;

  /** `only`: the selected products. The file can be changed in Excel and imported again. */
  const handleExportCSV = useCallback((only) => {
    const listed = only ? products.filter(p => only.has(p.id)) : sortedAndFiltered;
    const sized = listed.some(p => p.variants);
    const headers = [tr('Nom'), ...(sized ? [tr('Taille'), tr('Couleur')] : []), tr('Famille'), tr('Prix'), tr('Coût'), tr('Stock'), tr('Stock Min'), tr('Unité'), ...(isSupplierEnabled ? [tr('Fournisseur')] : []), ...(isKitchenEnabled ? [tr('Cuisine')] : []), tr('Code-barres'), tr('Description')];
    const followed = (p) => !(p.manage_stock === 0 || p.manage_stock === false);
    const rows = listed.flatMap(p => (p.variants ?? [p]).map(row => [
      p.name, ...(sized ? [row.size || '', row.color || ''] : []), p.family || '', row.price, row.cost_price || 0, followed(row) ? row.stock || 0 : '', row.min_stock || 0, p.unit || '', ...(isSupplierEnabled ? [p.supplier || ''] : []), ...(isKitchenEnabled ? [p.requires_kitchen === 1 || p.requires_kitchen === true ? 'oui' : 'non'] : []), row.barcode ? `="${row.barcode}"` : '', p.description || ''
    ]));
    // « ; » and a decimal comma: how Excel reads a list in French. A code written ="619…" keeps all its digits there.
    const cell = (value) => `"${(typeof value === 'number' ? String(value).replace('.', ',') : String(value)).replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `produits_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }, [products, sortedAndFiltered, isSupplierEnabled, isKitchenEnabled]);

  if (loading) {
    return (
      <div className="space-y-6 p-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">{tr('Produits')}</h1>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div data-pg="box" key={i} className="rounded-xl border p-4 animate-pulse">
              <div className="h-32 bg-muted rounded-lg mb-3" />
              <div className="h-4 bg-muted rounded w-3/4 mb-2" />
              <div className="h-3 bg-muted rounded w-1/2" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const unsaidFamilies = kitchenFamilies.filter((entry) => entry.cooked === null);
  const withPictures = sortedAndFiltered.some((product) => product.image);

  return (
    <div className="space-y-4">
      {/* TOOLBAR */}
      <div className="flex flex-col gap-4">
        <PageHeader title={tr('Produits')} subtitle={tr('{total} produit{v} dans {families} famille{v2}', { total: stats.total, v: stats.total > 1 ? 's' : '', families: stats.families, v2: stats.families > 1 ? 's' : '' })}>
            {isBarcodeEnabled && stats.total > 0 && withoutBarcode.length > 0 && (
              <Button variant="outline" className="h-11" onClick={generateBulkBarcodes} disabled={!canManage}>
                <Barcode className="h-4 w-4 me-1" />{' '}{tr('Créer les codes-barres ({length})', { length: withoutBarcode.length })}
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => setImportOpen(true)} disabled={!canCreate}>
              <Upload className="h-4 w-4 me-1" />{' '}{tr('Importer')}
            </Button>
            <Button variant="outline" className="h-11" onClick={() => handleExportCSV()} disabled={!canManage}>
              <Download className="h-4 w-4 me-1" />{' '}{tr('Exporter')}
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setFamilyDialogOpen(true)} disabled={!canManage}>
              <Settings className="h-4 w-4 me-1" />{' '}{tr('Familles')}
            </Button>
            {isKitchenEnabled && kitchenFamilies.length > 0 && (
              <Button variant="outline" className="h-11" onClick={() => setKitchenOpen(true)} disabled={!canUpdate}>
                <ChefHat className="h-4 w-4 me-1" />{' '}{tr('Cuisine')}
              </Button>
            )}
            <Button className="h-11" onClick={() => { setEditingProduct(null); setCopyOf(null); setDialogOpen(true); }} disabled={!canCreate}>
              <Plus className="h-4 w-4 me-1" />{' '}{tr('Nouveau produit')}
            </Button>
        </PageHeader>

        {unsaidFamilies.length > 0 && (
          <div role="status" data-testid="kitchen-unsaid" className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3">
            <ChefHat className="h-5 w-5 shrink-0 text-warning" />
            <p className="min-w-0 flex-1 text-sm">
              <span className="block font-semibold">{tr('Ces produits ne partent pas en cuisine')}</span>
              {tr('{v}{v2}. Dites une fois lesquels se préparent.', { v: unsaidFamilies.slice(0, 5).map((entry) => entry.name || tr('Sans famille')).join(', '), v2: unsaidFamilies.length > 5 ? tr(' et {v} autres', { v: unsaidFamilies.length - 5 }) : '' })}
            </p>
            <Button className="h-11" onClick={() => setKitchenOpen(true)} disabled={!canUpdate}>{tr('Choisir')}</Button>
          </div>
        )}

        <StatStrip
          items={[
            { label: tr('Produits'), value: stats.total },
            { label: tr('Familles'), value: stats.families },
            { label: tr('Prix moyen'), value: formatPrice(stats.avgPrice) },
            { label: tr('Marge moyenne'), value: `${stats.avgMargin.toFixed(0)} %` },
          ]}
        />

        {/* Search / Filter / Sort / View */}
        <div className="flex items-center gap-2 flex-wrap">
          <SearchField value={searchTerm} onChange={setSearchTerm} placeholder={isSupplierEnabled ? tr('Nom, famille, fournisseur, code-barres…') : tr('Nom, famille, code-barres…')} />
          <Select value={selectedFamily} onValueChange={setSelectedFamily}>
            <SelectTrigger className="w-[210px] h-11 bg-card">
              <Tag className="h-3.5 w-3.5 me-2 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('Toutes les familles')}</SelectItem>
              {families.map(f => (<SelectItem key={f.name} value={f.name}>{f.name}</SelectItem>))}
            </SelectContent>
          </Select>
          {isKitchenEnabled && (
          <Select value={kitchenFilter} onValueChange={setKitchenFilter}>
            <SelectTrigger className="w-[190px] h-11 bg-card">
              <ChefHat className="h-3.5 w-3.5 me-2 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('Tous les produits')}</SelectItem>
              <SelectItem value="kitchen">{tr('Produits cuisine')}</SelectItem>
              <SelectItem value="non-kitchen">{tr('Non-cuisine')}</SelectItem>
            </SelectContent>
          </Select>
          )}
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-[165px] h-11 bg-card">
              <ArrowUpDown className="h-3.5 w-3.5 me-2 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map(o => (<SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>))}
            </SelectContent>
          </Select>
          <Tabs value={viewMode} onValueChange={setViewMode}>
            <TabsList className="h-11">
              <TabsTrigger value="cards" aria-label={tr('Vignettes')} className="h-9 px-3.5"><LayoutGrid className="h-3.5 w-3.5" /></TabsTrigger>
              <TabsTrigger value="table" aria-label={tr('Liste')} className="h-9 px-3.5"><List className="h-3.5 w-3.5" /></TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* CONTENT */}
      {sortedAndFiltered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Package className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-medium mb-1">
            {searchTerm || selectedFamily !== 'all' || kitchenFilter !== 'all' ? tr('Aucun produit trouvé') : tr('Aucun produit')}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {searchTerm || selectedFamily !== 'all' || kitchenFilter !== 'all'
              ? tr('Essayez de modifier vos critères de recherche')
              : tr('Commencez par créer votre premier produit')}
          </p>
          {searchedCode && canCreate && !products.some(p => p.barcode === searchedCode || p.variants?.some(v => v.barcode === searchedCode)) && (
            <Button className="mt-4 h-11" onClick={() => createWithBarcode(searchedCode)}>
              <Plus className="h-4 w-4 me-1" />{' '}{tr('Créer le produit {searchedCode}', { searchedCode })}
            </Button>
          )}
          {!searchTerm && selectedFamily === 'all' && kitchenFilter === 'all' && canCreate && (
            <Button onClick={() => { setEditingProduct(null); setCopyOf(null); setDialogOpen(true); }}>
              <Plus className="h-4 w-4 me-1" />{' '}{tr('Créer un produit')}
            </Button>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        <div data-pg="products" className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(var(--pg-product-width, 224px), 1fr))' }}>
          {sortedAndFiltered.map((product) => {
            const isNonManaged = product.manage_stock === 0 || product.manage_stock === false;
            const stock = product.stock || 0;
            const minStock = product.min_stock || 0;
            const negativeStock = stock < 0;
            const outOfStock = stock === 0;
            const lowStock = minStock > 0 && stock > 0 && stock <= minStock;
            const margin = product.cost_price > 0 ? ((product.price - product.cost_price) / product.cost_price * 100).toFixed(0) : null;
            const isSelected = selectedIds.has(product.id);

            return (
              <Card
                key={product.id}
                data-pg="product"
                style={{ '--pg-tone': familyTone(product.family, families) }}
                className={`group relative gap-0 overflow-hidden py-0 transition-colors hover:border-primary cursor-pointer ${isSelected ? 'ring-2 ring-primary' : ''}`}
                onClick={() => { setQuickViewProduct(product); setQuickViewOpen(true); }}
              >
                {/* Selection checkbox */}
                <div className="absolute top-3 start-3 z-10" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggleSelect(product.id)}
                    className="h-5 w-5 bg-card"
                  />
                </div>

                {/* Image */}
                <div data-pg="media" data-picture={product.image ? 'true' : undefined} data-pictures={withPictures ? 'true' : undefined} className={`relative bg-muted ${withPictures ? 'h-24' : 'h-11'}`}>
                  <span data-pg="letters" aria-hidden="true" className="hidden">{lettersOf(product.name)}</span>
                  {product.image ? (
                    <img src={product.image} alt={product.name} className="w-full h-full" style={getImageStyle(product.image_settings)} loading="lazy" />
                  ) : (
                    <div className={`flex h-full w-full items-center justify-center ${withPictures ? '' : 'hidden'}`}>
                      <Package className="h-8 w-8 text-muted-foreground/40" />
                    </div>
                  )}
                  {/* Stock badge */}
                  <div className="absolute top-2 end-2">
                    {!isNonManaged && (outOfStock ? (
                      <Badge variant="destructive" className="text-xs shadow-sm">{tr('Rupture')}</Badge>
                    ) : lowStock ? (
                      <Badge variant="outline" className="text-xs bg-warning-soft text-warning border-warning/30 shadow-sm">{tr('Stock faible')}</Badge>
                    ) : null)}
                  </div>

                </div>

                <CardContent data-pg="product-body" className="flex flex-1 flex-col p-3">
                  {/* Name + Family */}
                  <div className="mb-2">
                    <h3 data-pg="product-name" className="mb-1 line-clamp-1 text-[15px] font-semibold leading-tight">{product.name}</h3>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {product.family && (
                        <Badge variant="secondary" className="text-xs">{product.family}</Badge>
                      )}
                      {isKitchenEnabled && (product.requires_kitchen === 1 || product.requires_kitchen === true) && (
                        <Badge variant="outline" className="text-xs bg-warning-soft text-warning border-warning/30">
                          <ChefHat className="h-3 w-3 me-0.5" />
                          {tr(product.preparation_department || 'Cuisine')}
                        </Badge>
                      )}
                      {product.variants && (
                        <Badge variant="outline" className="text-xs">{product.variants.length} {product.variants.length > 1 ? tr('tailles / couleurs') : tr('taille / couleur')}</Badge>
                      )}
                      {product.unit && product.unit !== 'unit' && product.unit !== 'pièce' && (
                        <Badge variant="outline" className="text-xs">{tr(product.unit)}</Badge>
                      )}
                    </div>
                  </div>

                  {/* Supplier */}
                  {isSupplierEnabled && product.supplier && (
                    <p className="text-xs text-muted-foreground mb-2 truncate">{product.supplier}</p>
                  )}

                  {/* Prices */}
                  <div data-pg="product-price" className="mb-2 flex items-end justify-between">
                    <div>
                      <p className="text-lg font-bold tabular-nums">{figures(`${formatPrice(product.price)}${perUnit(product.unit)}`)}</p>
                      {product.cost_price > 0 && (
                        <p className="text-xs text-muted-foreground">{tr('Coût: {v}', { v: formatPrice(product.cost_price) })}</p>
                      )}
                    </div>
                    {margin !== null && (
                      <Badge variant="outline" className={`text-xs ${parseFloat(margin) > 0 ? 'text-success border-success/30' : 'text-destructive border-destructive/30'}`}>
                        {figures(`${parseFloat(margin) > 0 ? '+' : ''}${margin} %`)}
                      </Badge>
                    )}
                  </div>

                  {/* Stock bar */}
                  {isNonManaged ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">{tr('Stock non géré')}</span>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">—</span>
                    </div>
                  ) : (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: negativeStock ? '100%' : `${Math.min(100, minStock > 0 ? (stock / minStock) * 100 : stock > 0 ? 100 : 0)}%`,
                          backgroundColor: negativeStock || outOfStock ? 'var(--destructive)' : lowStock ? 'var(--warning)' : 'var(--success)'
                        }}
                      />
                    </div>
                    <span className={`text-xs font-medium tabular-nums ${negativeStock ? 'text-destructive font-bold' : 'text-muted-foreground'}`}>{tr('{stock} en stock', { stock: quantityText(stock, product.unit) })}</span>
                  </div>
                  )}

                  {/* Quick actions - visible on hover */}
                  <div className="flex items-center gap-1 mt-auto border-t pt-2" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" className="h-9 flex-1 px-2" onClick={() => { setEditingProduct(product); setDialogOpen(true); }} disabled={!canEdit}>
                      {tr('Modifier')}
                    </Button>
                    {hasVariants && canEdit && (
                      <Button variant="ghost" size="icon" className="h-9 w-9" title={tr('Tailles et couleurs')} aria-label={tr('Tailles et couleurs : {name}', { name: product.name })} onClick={() => setVariantsOf(product)}>
                        <Shirt className="h-4 w-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-9 w-9" title={tr('Dupliquer')} aria-label={tr('Dupliquer {name}', { name: product.name })} onClick={() => handleDuplicate(product)}>
                      <Copy className="h-4 w-4" />
                    </Button>
                    {isBarcodeEnabled && !product.barcode && !product.variants && (
                      <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => generateBarcodeForProduct(product)}>
                        <Barcode className="h-4 w-4" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => handleDelete(product)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <ProductTableView
          showSupplier={isSupplierEnabled}
          products={sortedAndFiltered}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onSelectAll={toggleSelectAll}
          onEdit={(p) => { setEditingProduct(p); setDialogOpen(true); }}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onView={(p) => { setQuickViewProduct(p); setQuickViewOpen(true); }}
          onGenerateBarcode={generateBarcodeForProduct}
          onVariants={hasVariants ? setVariantsOf : undefined}
          formatPrice={formatPrice}
          config={config}
          showBarcode={isBarcodeEnabled}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canDelete={canDelete}
        />
      )}

      {/* PRODUCT FORM DIALOG */}
      <ProductFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingProduct={editingProduct}
        families={families.map(f => f.name)}
        onAddFamily={addFamilyByName}
        onSubmit={handleFormSubmit}
        showBarcode={isBarcodeEnabled}
        showScaleCode={isScaleEnabled}
        showSupplier={isSupplierEnabled}
        isKitchenEnabled={isKitchenEnabled}
        vatRates={vatRates}
        defaultVatRateId={defaultVatRateId}
        taxEnabled={taxEnabled}
        kitchenDepartments={kitchenDepartments}
        kitchenOf={kitchenOf}
        copyOf={copyOf}
        onVariants={hasVariants ? setVariantsOf : undefined}
      />

      <KitchenFamiliesDialog open={kitchenOpen} families={kitchenFamilies} departments={kitchenDepartments} onSaved={loadData} onClose={() => setKitchenOpen(false)} />
      <CatalogueImportDialog open={importOpen} modules={enabledModules} onImported={loadData} onClose={() => setImportOpen(false)} />
      <VariantsDialog item={variantsOf} variants={variantsOf?.variants ?? NO_MODULES} showBarcode={isBarcodeEnabled} onSaved={loadData} onClose={() => setVariantsOf(null)} />

      {/* QUICK VIEW */}
      <ProductQuickView
        showSupplier={isSupplierEnabled}
        open={quickViewOpen}
        onOpenChange={setQuickViewOpen}
        product={quickViewProduct}
        onEdit={(p) => { setEditingProduct(p); setDialogOpen(true); }}
        onDelete={handleDelete}
        onDuplicate={handleDuplicate}
        onVariants={hasVariants ? setVariantsOf : undefined}
        formatPrice={formatPrice}
        config={config}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
      />

      {/* BULK TOOLBAR */}
      <ProductBulkToolbar
        selectedCount={selectedIds.size}
        onDeleteSelected={handleBulkDelete}
        onAssignFamily={() => { setBulkFamilyValue(''); setBulkFamilyOpen(true); }}
        onAssignSupplier={() => { setBulkSupplierValue(''); setBulkSupplierOpen(true); }}
        onAssignVat={() => { setBulkVatValue('none'); setBulkVatOpen(true); }}
        onGenerateBarcodes={handleBulkGenerateBarcodes}
        onDuplicateSelected={handleBulkDuplicate}
        onExportSelected={() => handleExportCSV(selectedIds)}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
        onClearSelection={() => setSelectedIds(new Set())}
        showSupplier={isSupplierEnabled}
      />

      {/* FAMILY MANAGEMENT DIALOG */}
      <Dialog open={familyDialogOpen} onOpenChange={setFamilyDialogOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[80vh] flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle>{tr('Gérer les familles')}</DialogTitle>
            <DialogDescription>{tr('Ajoutez, modifiez ou supprimez des familles pour organiser vos produits')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col flex-1 min-h-0 gap-4">
            <div className="flex gap-2 flex-shrink-0">
              <div className="flex-1 space-y-2">
                <Input
                  ref={familyInputRef}
                  placeholder={tr('Nouvelle famille')}
                  value={newFamily}
                  onChange={(e) => { setNewFamily(e.target.value); if (familyError) setFamilyError(''); }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddFamily())}
                />
                {familyError && <p className="text-xs text-destructive">{familyError}</p>}
                <div>
                  <Label className="text-xs text-muted-foreground">{tr('Icône (optionnelle)')}</Label>
                  <CategoryIconPicker selectedIcon={newFamilyIcon} onSelect={setNewFamilyIcon} />
                </div>
              </div>
              <Button onClick={handleAddFamily} className="self-start mt-0" disabled={!canManage}><Plus className="h-4 w-4 me-1" />{' '}{tr('Ajouter')}</Button>
            </div>

            <div className="flex flex-col flex-1 min-h-0">
              <Label className="text-xs text-muted-foreground mb-2 flex-shrink-0">{tr('Familles ({length})', { length: families.length })}</Label>
              {families.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground">
                  <Package className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">{tr('Aucune famille')}</p>
                </div>
              ) : (
                <ScrollArea className="flex-1 min-h-0 border rounded-lg">
                  <div className="space-y-1 p-2">
                    {families.map((family) => {
                      const count = family.product_count || 0;
                      const isEditing = editingFamilyName === family.name;
                      return (
                        <div key={family.name} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/50 group">
                          {isEditing ? (
                            <div className="flex items-center gap-2 flex-1">
                              <FamilyIcon iconName={family.icon} />
                              <Input
                                autoFocus
                                value={editingFamilyNewName}
                                onChange={(e) => setEditingFamilyNewName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleRenameFamily(family.name);
                                  if (e.key === 'Escape') { setEditingFamilyName(null); setEditingFamilyNewName(''); }
                                }}
                                className="h-7 text-sm flex-1"
                              />
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => handleRenameFamily(family.name)}>{tr('OK')}</Button>
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => { setEditingFamilyName(null); setEditingFamilyNewName(''); }}>✕</Button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2">
                                <FamilyIcon iconName={family.icon} />
                                <span className="text-sm font-medium">{family.name}</span>
                                {count > 0 && <Badge variant="secondary" className="text-[10px]">{count}</Badge>}
                              </div>
                              {confirmDeleteFamily && familyToDeleteInfo?.name === family.name ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-destructive">
                                    {familyToDeleteInfo.count > 0 ? tr('{count} produit(s)', { count: familyToDeleteInfo.count }) : ''}
                                  </span>
                                  <Select value={moveToFamily} onValueChange={setMoveToFamily}>
                                    <SelectTrigger className="h-6 text-[10px] w-32">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__none__">{tr('Sans famille')}</SelectItem>
                                      {families.filter(f => f.name !== family.name).map(f => (
                                        <SelectItem key={f.name} value={f.name}>{f.name}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px] text-destructive" onClick={confirmDeleteFamilyAction}>
                                    {tr('Confirmer')}
                                  </Button>
                                  <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px]" onClick={() => { setConfirmDeleteFamily(false); setFamilyToDeleteInfo(null); }}>
                                    {tr('Annuler')}
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Button
                                    variant="ghost" size="icon" className="h-7 w-7"
                                    onClick={() => { setEditingFamilyName(family.name); setEditingFamilyNewName(family.name); }}
                                    disabled={!canUpdate}
                                  >
                                    <Edit className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost" size="icon"
                                    className="h-7 w-7 text-destructive hover:text-destructive"
                                    onClick={() => initiateDeleteFamily(family.name)}
                                    disabled={!canDelete}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </div>
          </div>

          <DialogFooter className="flex-shrink-0">
            <Button variant="outline" onClick={() => { setFamilyDialogOpen(false); setConfirmDeleteFamily(false); setFamilyToDeleteInfo(null); }}>{tr('Fermer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BULK ASSIGN FAMILY DIALOG */}
      <Dialog open={bulkFamilyOpen} onOpenChange={setBulkFamilyOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>{tr('Attribuer une famille')}</DialogTitle>
            <DialogDescription>{tr('Sélectionnez une famille à appliquer aux {size} produit(s) sélectionné(s)', { size: selectedIds.size })}</DialogDescription>
          </DialogHeader>
          <Select value={bulkFamilyValue} onValueChange={setBulkFamilyValue}>
            <SelectTrigger><SelectValue placeholder={tr('Choisir une famille')} /></SelectTrigger>
            <SelectContent>
              {families.map(f => (<SelectItem key={f.name} value={f.name}>{f.name}</SelectItem>))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkFamilyOpen(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleBulkAssignFamily} disabled={!bulkFamilyValue}>{tr('Appliquer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BULK ASSIGN SUPPLIER DIALOG */}
      {isSupplierEnabled && (
        <Dialog open={bulkSupplierOpen} onOpenChange={setBulkSupplierOpen}>
          <DialogContent className="sm:max-w-[400px]">
            <DialogHeader>
              <DialogTitle>{tr('Attribuer un fournisseur')}</DialogTitle>
              <DialogDescription>{tr('Entrez le nom du fournisseur pour les {size} produit(s) sélectionné(s)', { size: selectedIds.size })}</DialogDescription>
            </DialogHeader>
            <Input placeholder={tr('Nom du fournisseur')} value={bulkSupplierValue} onChange={(e) => setBulkSupplierValue(e.target.value)} autoFocus />
            <DialogFooter>
              <Button variant="outline" onClick={() => setBulkSupplierOpen(false)}>{tr('Annuler')}</Button>
              <Button onClick={handleBulkAssignSupplier}>{tr('Appliquer')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* BULK ASSIGN VAT DIALOG */}
      <Dialog open={bulkVatOpen} onOpenChange={setBulkVatOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>{tr('Attribuer un taux de TVA')}</DialogTitle>
            <DialogDescription>{tr('Sélectionnez un taux de TVA pour les {size} produit(s) sélectionné(s)', { size: selectedIds.size })}</DialogDescription>
          </DialogHeader>
          <Select value={bulkVatValue} onValueChange={setBulkVatValue}>
            <SelectTrigger><SelectValue placeholder={tr('Aucune TVA')} /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{tr('Aucune TVA')}</SelectItem>
              {vatRates.filter(v => v.is_active).map(vr => (
                <SelectItem key={vr.id} value={vr.id.toString()}>{vr.name} ({vr.rate}%)</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkVatOpen(false)}>{tr('Annuler')}</Button>
            <Button onClick={handleBulkAssignVat}>{tr('Appliquer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
