/**
 * ModuleGrid Component
 * Compact module selection grid (Shopify Admin style) — ported from
 * admin/src/components/pos/forms/ModuleGrid.jsx to match the admin panel's
 * approved design. Same 4-prop interface as before, UI only.
 */

import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/portal/button';
import { Input } from '@/components/portal/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Barcode,
  BarChart3,
  Boxes,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  Circle,
  ClipboardList,
  ConciergeBell,
  Cpu,
  CreditCard,
  Factory,
  Gift,
  HandCoins,
  KeyRound,
  Lock,
  Package,
  Palette,
  Pill,
  ReceiptText,
  Scale,
  Search,
  ShoppingBag,
  ShoppingCart,
  Split,
  Sparkles,
  Store,
  Tag,
  Ticket,
  Truck,
  Users,
  UsersRound,
  Utensils,
  WifiOff,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import {
  flattenModules,
  isAvailableRow,
  isRequiredRow,
  isSelectableRow,
  selectionCount,
  type ModuleRow,
} from '@/services/moduleSelection';

type POSModule = ModuleRow;

interface ModuleGridProps {
  modulesByCategory: Record<string, POSModule[]>;
  selectedModules: string[];
  onModuleToggle: (moduleId: string) => void;
  isModuleRequired: (moduleName: string) => boolean;
  /** "Tout sélectionner" of a group (selectable modules only); falls back to toggling one by one. */
  onSelectMany?: (modules: POSModule[]) => void;
  /** "Tout désélectionner" of a group (never the locked or needed ones). */
  onDeselectMany?: (modules: POSModule[]) => void;
}

// Module icon mapping (neutral, lucide-based)
const MODULE_ICONS: Record<string, LucideIcon> = {
  'pos-core': ShoppingCart,
  'user-management': Users,
  'reports': BarChart3,
  'barcode': Barcode,
  'inventory': Package,
  'suppliers': Truck,
  'variants': Palette,
  'promotions': Tag,
  'serial-batch': Boxes,
  'weight-scale': Scale,
  'tables': Utensils,
  'kitchen': ChefHat,
  'menu-management': ClipboardList,
  'takeaway': ShoppingBag,
  'customer-management': UsersRound,
  'loyalty': Gift,
  'gift-cards': Ticket,
  'layaway': HandCoins,
  'payment-advanced': CreditCard,
  'split-payments': Split,
  'appointments': CalendarDays,
  'services': Wrench,
  'prescription': Pill,
  'production': Factory,
  'rental': KeyRound,
  'employee-management': Briefcase,
  'tax-management': ReceiptText,
  'offline-mode': WifiOff,
  'multi-store': Building2,
  'transfers': Truck,
  'sales': Store,
  'customers': UsersRound,
  'default': Package,
};

const getModuleIcon = (moduleName: string): LucideIcon => MODULE_ICONS[moduleName] || MODULE_ICONS.default;

// Category labels and icons
const CATEGORY_LABELS: Record<string, string> = {
  // The catalogue's categories (backend/config/moduleCatalog.json)
  'essentials': 'Indispensables',
  'stock': 'Stock & produits',
  'customers': 'Clients & fidélité',
  'payments': 'Paiements',
  'appointments': 'Beauté & rendez-vous',
  'trades': 'Métiers spécialisés',
  'management': 'Gestion',
  // Older rows
  'core': 'Indispensables',
  'inventory': 'Inventaire',
  'restaurant': 'Restauration',
  'customer': 'Clients',
  'payment': 'Paiements',
  'specialized': 'Spécialisé',
  'administration': 'Administration',
  'service': 'Service',
};

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'essentials': Cpu,
  'stock': Boxes,
  'customers': Users,
  'payments': CreditCard,
  'appointments': CalendarDays,
  'trades': Wrench,
  'management': Building2,
  'core': Cpu,
  'inventory': Boxes,
  'restaurant': Utensils,
  'customer': Users,
  'payment': CreditCard,
  'specialized': Wrench,
  'administration': Building2,
  'service': ConciergeBell,
};

const getCategoryLabel = (category: string) => CATEGORY_LABELS[category] || category;
const getCategoryIcon = (category: string): LucideIcon => CATEGORY_ICONS[category] || Package;

export default function ModuleGrid({
  modulesByCategory,
  selectedModules,
  onModuleToggle,
  isModuleRequired,
  onSelectMany,
  onDeselectMany,
}: ModuleGridProps) {
  // Ensure props are always the right shape
  const modulesData = useMemo(
    () => (modulesByCategory && typeof modulesByCategory === 'object' ? modulesByCategory : {}),
    [modulesByCategory],
  );
  const selectedList = Array.isArray(selectedModules) ? selectedModules : [];

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const categories = Object.keys(modulesData);
  const allModules = useMemo(
    () => Object.values(modulesData).flat().filter(Boolean),
    [modulesData],
  );
  const rows = useMemo(() => flattenModules(modulesData), [modulesData]);
  const counts = selectionCount(selectedList, rows);
  const required = (module: POSModule) => isRequiredRow(module) || isModuleRequired(module.name);
  const selectable = (module: POSModule) => isSelectableRow(module) && !isModuleRequired(module.name);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    const list = categoryFilter === 'all' ? categories : categories.filter((c) => c === categoryFilter);
    if (!normalizedSearch) return list;

    return list.filter((category) => {
      const modules = modulesData[category] || [];
      return modules.some((m) =>
        (m.displayName || '').toLowerCase().includes(normalizedSearch) ||
        (m.name || '').toLowerCase().includes(normalizedSearch) ||
        (m.description || '').toLowerCase().includes(normalizedSearch),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter, normalizedSearch, categories, modulesData]);

  const hasAnyResult = filteredCategories.some(
    (category) => (modulesData[category] || []).length > 0,
  );

  const nonRequiredSelectedCount = allModules.filter((m) => selectable(m) && selectedList.includes(m.id)).length;

  const selectGroup = (modules: POSModule[]) => {
    if (onSelectMany) return onSelectMany(modules);
    modules.filter((m) => selectable(m) && !selectedList.includes(m.id)).forEach((m) => onModuleToggle(m.id));
  };

  const deselectGroup = (modules: POSModule[]) => {
    if (onDeselectMany) return onDeselectMany(modules);
    modules.filter((m) => selectable(m) && selectedList.includes(m.id)).forEach((m) => onModuleToggle(m.id));
  };

  const deselectAll = () => deselectGroup(allModules);

  // "Tout sélectionner" acts on the modules a click can change: never a locked
  // (mandatory) one nor one that is not available yet.
  const toggleCategory = (modules: POSModule[]) => {
    const group = modules.filter(selectable);
    const hasUnselected = group.some((m) => !selectedList.includes(m.id));
    if (hasUnselected) selectGroup(group);
    else deselectGroup(group);
  };

  const renderModuleCard = (module: POSModule) => {
    const isRequired = required(module);
    const isUnavailable = !isAvailableRow(module);
    const isSelected = !isUnavailable && (isRequired || selectedList.includes(module.id));
    const ModuleIcon = getModuleIcon(module.name);
    const locked = isRequired || isUnavailable;

    return (
      <button
        key={module.id}
        type="button"
        data-testid={`module-card-${module.name}`}
        data-state={isUnavailable ? 'soon' : isRequired ? 'locked' : isSelected ? 'selected' : 'unselected'}
        // Locked and "Bientôt disponible" cards stay focusable (aria-disabled, not
        // disabled) so a keyboard or screen-reader user hears why; the click explains.
        aria-disabled={locked || undefined}
        onClick={() => onModuleToggle(module.id)}
        aria-pressed={locked ? undefined : isSelected}
        aria-label={`${module.displayName ?? module.name}${isRequired ? ' (obligatoire, inclus)' : ''}${isUnavailable ? ' (bientôt disponible)' : ''}`}
        className={cn(
          'flex w-full items-start gap-3 rounded-lg border bg-card p-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
          isUnavailable
            ? 'cursor-not-allowed border-dashed border-border bg-muted/40 opacity-70'
            : isRequired
            ? 'cursor-not-allowed border-teal-200 bg-teal-50/70'
            : isSelected
              ? 'border-teal-500 bg-teal-50 shadow-sm hover:border-teal-600'
              : 'border-border bg-card hover:border-[#b5b5b6] hover:bg-accent/50 hover:shadow-sm',
        )}
      >
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-md transition-colors',
            isSelected || isRequired
              ? 'bg-teal-100 text-teal-600'
              : 'bg-muted text-muted-foreground',
          )}
        >
          <ModuleIcon className="size-[18px]" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className="text-sm font-medium">
              {module.displayName}
            </span>
            {isRequired && (
              <Badge variant="neutral" className="shrink-0 gap-1 text-[11px]">
                <Lock className="size-2.5" />
                Obligatoire
              </Badge>
            )}
            {isUnavailable && (
              <Badge variant="outline" className="shrink-0 text-[11px]" data-testid={`module-soon-${module.name}`}>
                Bientôt disponible
              </Badge>
            )}
          </span>
          {module.description && (
            <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">
              {module.description}
            </span>
          )}
        </span>

        <span className="shrink-0 pt-1">
          {isUnavailable ? (
            <Circle className="size-5 text-[#e0e0e2]" />
          ) : isRequired ? (
            <Lock className="size-4 text-muted-foreground/60" />
          ) : isSelected ? (
            <CheckCircle2 className="size-5 text-teal-600" />
          ) : (
            <Circle className="size-5 text-[#c9c9cb]" />
          )}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Sélectionnez vos modules
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Choisissez les fonctionnalités qui correspondent à votre activité
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 px-2.5 py-1 text-[13px]" aria-live="polite" data-testid="module-count">
            <CheckCircle2 className="size-3.5 text-teal-600" />
            {counts.selected} sur {counts.total} sélectionnés
          </Badge>
          {nonRequiredSelectedCount > 0 && (
            <Button variant="ghost" size="sm" onClick={deselectAll}>
              Tout désélectionner
            </Button>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un module..."
            aria-label="Rechercher un module"
            className="pl-8"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full sm:w-56" aria-label="Filtrer par catégorie">
            <SelectValue placeholder="Toutes les catégories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les catégories</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category} value={category}>
                {getCategoryLabel(category)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Content */}
      {categories.length === 0 ? (
        <div className="rounded-lg border bg-card p-10 text-center">
          <Package className="mx-auto mb-3 size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Chargement des modules…</p>
        </div>
      ) : !hasAnyResult ? (
        <div className="rounded-lg border bg-card p-10 text-center">
          <Search className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h3 className="mb-1 text-sm font-medium">Aucun module trouvé</h3>
          <p className="mb-4 text-[13px] text-muted-foreground">
            Aucun module ne correspond à votre recherche.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch('');
              setCategoryFilter('all');
            }}
          >
            Réinitialiser les filtres
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredCategories.map((category) => {
            const modules = (modulesData[category] || []).filter((m) =>
              !normalizedSearch ||
              (m.displayName || '').toLowerCase().includes(normalizedSearch) ||
              (m.name || '').toLowerCase().includes(normalizedSearch) ||
              (m.description || '').toLowerCase().includes(normalizedSearch),
            );
            if (modules.length === 0) return null;

            const selectableModules = modules.filter(selectable);
            const selectedCount = modules.filter((m) => isAvailableRow(m) && (required(m) || selectedList.includes(m.id))).length;
            const allSelected = selectableModules.every((m) => selectedList.includes(m.id));
            const CategoryIcon = getCategoryIcon(category);

            return (
              <section key={category} aria-label={getCategoryLabel(category)}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="grid size-5 shrink-0 place-items-center rounded bg-muted text-muted-foreground">
                      <CategoryIcon className="size-3" />
                    </span>
                    <h3 className="truncate text-[13px] font-medium text-foreground">
                      {getCategoryLabel(category)}
                    </h3>
                    <Badge variant="neutral" className="px-1.5 text-[10px]">
                      {selectedCount}/{modules.length}
                    </Badge>
                  </div>
                  {selectableModules.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => toggleCategory(modules)}
                    >
                      {allSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {modules.map(renderModuleCard)}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Help Text */}
      <div className="rounded-lg border border-teal-200 bg-teal-50 p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-100 text-teal-600">
            <Sparkles className="size-4" />
          </span>
          <div>
            <p className="mb-1 text-sm font-medium text-teal-900">
              Conseil : sélectionnez uniquement les modules dont vous avez besoin
            </p>
            <p className="text-[13px] leading-snug text-teal-700">
              Les modules indispensables sont inclus dans toutes les caisses. Choisir un module
              ajoute ceux dont il a besoin. Les modules « Bientôt disponible » ne peuvent pas
              encore être choisis.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
