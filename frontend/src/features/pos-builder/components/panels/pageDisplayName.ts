import type { TFunction } from 'i18next';
import type { Page } from '../../contract/layoutDocument';

import {
  DASHBOARD_PAGE_NAME,
  REPORTS_PAGE_NAME,
  SALES_PAGE_NAME,
  SETTINGS_PAGE_NAME,
  USERS_PAGE_NAME,
} from '../../templates/posPages';
import {
  APPOINTMENTS_PAGE_NAME,
  CUSTOMERS_PAGE_NAME,
  GIFT_CARDS_PAGE_NAME,
  INVENTORY_PAGE_NAME,
  KITCHEN_PAGE_NAME,
  LOYALTY_PAGE_NAME,
  PROMOTIONS_PAGE_NAME,
  MENU_PAGE_NAME,
  PAYMENT_ADVANCED_PAGE_NAME,
  PRESCRIPTION_PAGE_NAME,
  PRODUCTION_PAGE_NAME,
  SERVICES_PAGE_NAME,
  SUPPLIERS_PAGE_NAME,
  TABLES_PAGE_NAME,
  TAKEAWAY_PAGE_NAME,
  USER_MANAGEMENT_PAGE_NAME,
} from '../../templates/pageCatalog';
import { currentEditorLanguage } from '../../i18n/editorLanguage';

/**
 * Page id → [the French name the templates give it, the `pageSettings.pageIds` key].
 * A page's `name` is document content (it ships to the POS), so it is never rewritten;
 * only its DISPLAY in an English editor is translated, and only while it still has the
 * template's default name. A renamed page always shows its own name.
 */
const DEFAULT_NAMES: Readonly<Record<string, readonly [string, string]>> = {
  dashboard: [DASHBOARD_PAGE_NAME, 'dashboard'],
  sales: [SALES_PAGE_NAME, 'sales'],
  reports: [REPORTS_PAGE_NAME, 'reports'],
  settings: [SETTINGS_PAGE_NAME, 'settings'],
  users: [USERS_PAGE_NAME, 'user-management'],
  'user-management': [USER_MANAGEMENT_PAGE_NAME, 'user-management'],
  takeaway: [TAKEAWAY_PAGE_NAME, 'takeaway'],
  kitchen: [KITCHEN_PAGE_NAME, 'kitchen'],
  tables: [TABLES_PAGE_NAME, 'tables'],
  customers: [CUSTOMERS_PAGE_NAME, 'customers'],
  loyalty: [LOYALTY_PAGE_NAME, 'loyalty'],
  promotions: [PROMOTIONS_PAGE_NAME, 'promotions'],
  menu: [MENU_PAGE_NAME, 'menu'],
  appointments: [APPOINTMENTS_PAGE_NAME, 'appointments'],
  services: [SERVICES_PAGE_NAME, 'services'],
  'payment-advanced': [PAYMENT_ADVANCED_PAGE_NAME, 'payment-advanced'],
  'gift-cards': [GIFT_CARDS_PAGE_NAME, 'gift-cards'],
  suppliers: [SUPPLIERS_PAGE_NAME, 'suppliers'],
  prescription: [PRESCRIPTION_PAGE_NAME, 'prescription'],
  production: [PRODUCTION_PAGE_NAME, 'production'],
  inventory: [INVENTORY_PAGE_NAME, 'inventory'],
};

// The parameter is the layout document's own Page type (z.infer of pageSchema). The app's
// tsconfig is not strict, so there zod infers every field as optional; a hand-written
// `{ pageId: string; name: string }` therefore failed there (and passed in the builder's
// strict config). Taking Pick<Page> type-checks in both; a missing name shows ''.
export function pageDisplayName(page: Pick<Page, 'pageId' | 'name'>, t: TFunction, language?: string): string {
  const name = page.name ?? '';
  if (currentEditorLanguage(language) === 'fr') return name;
  const entry = DEFAULT_NAMES[page.pageId ?? ''];
  return entry && name === entry[0] ? t(`pageSettings.pageIds.${entry[1]}`) : name;
}
