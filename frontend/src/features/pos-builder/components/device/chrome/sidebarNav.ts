import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  CalendarDays,
  ChefHat,
  ClipboardList,
  Heart,
  Home,
  LayoutGrid,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Soup,
  Tag,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  Wallet,
  Warehouse,
} from 'lucide-react';

/**
 * The POS sidebar rail's destinations, in POS navigation order.
 *
 * Kept OUT of `PosSidebar.tsx` so that component file exports only components
 * (react-refresh/only-export-components): the icon+label table is data, not UI.
 *
 * The POS's real screens (`moduleRoutes.js` `navigationConfig`, plus the till's
 * Caisse page): the module ids mirror `moduleRoutes.js` so gating agrees with the
 * generated POS (`customers` gates on `customer-management`), and an item shows only
 * when its module is licensed. The sector screens (Tables, Cuisine, Rendez-vous...)
 * have no designed page: in the POS they open the template's own screen inside the
 * design's chrome; in the editor they are listed but not navigable. The modules whose
 * page is sample data (`moduleRoutes.js` DEMO_MODULES) are not listed.
 */
export interface SidebarNavItem {
  readonly id: string;
  /** i18n key under the `chrome.nav` subtree. */
  readonly labelKey: `chrome.nav.${string}`;
  readonly icon: LucideIcon;
  /** Canonical module ids that gate this item; absent means always available. */
  readonly modules?: readonly string[];
  /**
   * The document page this destination opens, when it differs from `id`. The
   * `inventory` rail item opens the Stock page (`pageId: 'stock'`), whose own id is
   * not one of the canonical nav ids; navigation and the active highlight resolve
   * through this, while the item keeps its own id for testids and gating.
   */
  readonly pageId?: string;
}

export const SIDEBAR_NAV_ITEMS: readonly SidebarNavItem[] = [
  { id: 'dashboard', labelKey: 'chrome.nav.dashboard', icon: Home },
  { id: 'sales', labelKey: 'chrome.nav.sales', icon: ShoppingCart },
  { id: 'tables', labelKey: 'chrome.nav.tables', icon: LayoutGrid, modules: ['tables'] },
  { id: 'kitchen', labelKey: 'chrome.nav.kitchen', icon: ChefHat, modules: ['kitchen'] },
  { id: 'takeaway', labelKey: 'chrome.nav.takeaway', icon: ShoppingBag, modules: ['takeaway'] },
  { id: 'appointments', labelKey: 'chrome.nav.appointments', icon: CalendarDays, modules: ['appointments'] },
  { id: 'services', labelKey: 'chrome.nav.services', icon: ClipboardList, modules: ['services'] },
  // The till: open / close the register, X and Z reports (`/caisse`, sales permission).
  { id: 'caisse', labelKey: 'chrome.nav.caisse', icon: Wallet },
  { id: 'products', labelKey: 'chrome.nav.products', icon: Package },
  { id: 'menu', labelKey: 'chrome.nav.menu', icon: UtensilsCrossed, modules: ['menu-management'] },
  { id: 'production', labelKey: 'chrome.nav.production', icon: Soup, modules: ['production'] },
  { id: 'inventory', labelKey: 'chrome.nav.inventory', icon: Warehouse, modules: ['inventory'], pageId: 'stock' },
  { id: 'suppliers', labelKey: 'chrome.nav.suppliers', icon: Truck, modules: ['suppliers'] },
  {
    id: 'customers',
    labelKey: 'chrome.nav.customers',
    icon: Users,
    modules: ['customer-management'],
  },
  { id: 'loyalty', labelKey: 'chrome.nav.loyalty', icon: Heart, modules: ['loyalty'] },
  { id: 'promotions', labelKey: 'chrome.nav.promotions', icon: Tag, modules: ['promotions'] },
  { id: 'reports', labelKey: 'chrome.nav.reports', icon: BarChart3 },
  { id: 'settings', labelKey: 'chrome.nav.settings', icon: Settings },
  // The Users page (`users`, gated by the `user-management` permission).
  { id: 'users', labelKey: 'chrome.nav.users', icon: UserCog },
];
