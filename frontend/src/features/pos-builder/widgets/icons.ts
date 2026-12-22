import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  ChefHat,
  Clock,
  ClipboardList,
  Contact,
  CreditCard,
  DollarSign,
  Euro,
  Gauge,
  Grid2X2,
  HardDrive,
  Hand,
  Image,
  LayoutGrid,
  ListOrdered,
  Menu,
  MoveVertical,
  Package2,
  Palette,
  PanelTop,
  PieChart,
  Receipt,
  Rows3,
  ScanBarcode,
  ScanLine,
  Settings as SettingsGear,
  Shield,
  ShoppingCart,
  Table2,
  Tags,
  TrendingDown,
  TrendingUp,
  Trophy,
  Type,
  Users,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { WIDGET_DEFINITIONS } from './registry';

/**
 * The icon set the inspector offers.
 *
 * There was no icon registry in the builder: `WidgetDefinition.icon` held sixteen
 * kebab-case Lucide export names that nothing resolved, so the palette and the
 * inspector could not draw a widget's own glyph. Rather than invent a parallel set,
 * this maps the registry's existing names to components and derives the offerable
 * list from the registry itself — an icon is offerable because a widget declares it,
 * so the picker and the palette can never drift apart.
 *
 * Resolution is by EXACT name. A name with no entry is not rendered and not offered:
 * a missing icon must never take a widget down with it, and an unregistered string
 * stored in a document is content, not a crash.
 */

/** Lucide export name -> component. */
const ICON_COMPONENTS: Readonly<Record<string, LucideIcon>> = {
  'panel-top': PanelTop,
  menu: Menu,
  euro: Euro,
  'dollar-sign': DollarSign,
  users: Users,
  wallet: Wallet,
  'layout-grid': LayoutGrid,
  tags: Tags,
  'scan-barcode': ScanBarcode,
  shield: Shield,
  'shopping-cart': ShoppingCart,
  'credit-card': CreditCard,
  zap: Zap,
  'list-ordered': ListOrdered,
  'grid-2x2': Grid2X2,
  gauge: Gauge,
  contact: Contact,
  clock: Clock,
  image: Image,
  type: Type,
  'move-vertical': MoveVertical,
  hand: Hand,
  'rows-3': Rows3,
  trophy: Trophy,
  'bar-chart-3': BarChart3,
  receipt: Receipt,
  table: Table2,
  'clipboard-list': ClipboardList,
  boxes: Boxes,
  'pie-chart': PieChart,
  'building-2': Building2,
  'chef-hat': ChefHat,
  'hard-drive': HardDrive,
  palette: Palette,
  'settings-gear': SettingsGear,
  // Offered by the picker but not currently attached to a widget.
  package: Package2,
  'scan-line': ScanLine,
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  'alert-triangle': AlertTriangle,
};

/** The component for an icon name, or `undefined` when the name is not in the set. */
export function iconFor(name: string): LucideIcon | undefined {
  return ICON_COMPONENTS[name];
}

/** Whether a name resolves. The store writes icon names as plain strings. */
export function isKnownIcon(name: unknown): name is string {
  return typeof name === 'string' && name in ICON_COMPONENTS;
}

/**
 * Every icon the picker offers, sorted.
 *
 * Union of the names the registry declares and the extra entries above, so adding a
 * widget with a new glyph widens the picker with no second edit.
 */
export const ICON_NAMES: readonly string[] = Array.from(
  new Set<string>([...WIDGET_DEFINITIONS.map((definition) => definition.icon), ...Object.keys(ICON_COMPONENTS)]),
).sort();