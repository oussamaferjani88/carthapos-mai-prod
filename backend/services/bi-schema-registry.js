/**
 * BI Schema Registry (Server-Side)
 *
 * Mirrors the POS-side BiSchemaContract for server-side ETL validation.
 * This is the single source of truth for expected CSV columns on the backend.
 * Keep in step with pos-template/src/electron/bi/BiSchemaContract.cjs; exports with the
 * same major version are accepted (schemaVersionProblem).
 */

const { parseDate, parseInteger, parseNumber, parseTableNumber, knownServiceLocation } = require('./bi-data-utils');

const BI_SCHEMA_VERSION = '2.5.0';

/**
 * Which exports this server loads. A POS installed months ago keeps exporting its own
 * version, so the server accepts every export with the same MAJOR version: a minor or
 * patch change only adds optional columns or datasets (validateCsvColumns ignores extra
 * columns and only requires the required ones). Bump the major version only for a
 * change an old export cannot satisfy.
 */
function parseSchemaVersion(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version == null ? '' : version).trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : null;
}

/** Null when this server loads an export of `version`, else the reason (French: the client sees it). */
function schemaVersionProblem(version) {
  const server = parseSchemaVersion(BI_SCHEMA_VERSION);
  const exp = parseSchemaVersion(version);
  if (!exp) return `Version d'export illisible (« ${version} »). Refaites l'export depuis le POS.`;
  if (exp.major < server.major) {
    return `Cet export vient d'une version trop ancienne du POS (format ${version}, le serveur attend ${server.major}.x). Mettez le POS à jour puis refaites l'export.`;
  }
  if (exp.major > server.major) {
    return `Cet export vient d'une version du POS plus récente que le serveur (format ${version}, le serveur lit ${server.major}.x). Contactez le support.`;
  }
  return null;
}

const SCHEMAS = {
  sales: {
    columns: [
      { name: 'sale_id', type: 'integer', required: true },
      { name: 'total', type: 'real', required: true },
      { name: 'tax', type: 'real', required: false },
      { name: 'discount', type: 'real', required: false },
      { name: 'payment_method', type: 'text', required: false },
      { name: 'customer_id', type: 'integer', required: false },
      { name: 'table_id', type: 'integer', required: false },
      { name: 'customer_name', type: 'text', required: false },
      { name: 'customer_email', type: 'text', required: false },
      { name: 'order_type', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: true },
    ],
  },
  products: {
    columns: [
      { name: 'product_id', type: 'integer', required: true },
      { name: 'name', type: 'text', required: true },
      { name: 'price', type: 'real', required: true },
      { name: 'category', type: 'text', required: false },
      { name: 'family', type: 'text', required: false },
      { name: 'barcode', type: 'text', required: false },
      { name: 'stock', type: 'real', required: false },
      { name: 'manage_stock', type: 'integer', required: false },
      { name: 'description', type: 'text', required: false },
      { name: 'image', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
      { name: 'updated_at', type: 'datetime', required: false },
    ],
  },
  customers: {
    columns: [
      { name: 'customer_id', type: 'integer', required: true },
      { name: 'name', type: 'text', required: true },
      { name: 'email', type: 'text', required: false },
      { name: 'phone', type: 'text', required: false },
      { name: 'address', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  inventory: {
    columns: [
      { name: 'product_id', type: 'integer', required: true },
      { name: 'product_name', type: 'text', required: true },
      { name: 'stock', type: 'real', required: false },
      { name: 'category', type: 'text', required: false },
      { name: 'family', type: 'text', required: false },
      { name: 'price', type: 'real', required: false },
      { name: 'times_sold', type: 'real', required: false },
      { name: 'manage_stock', type: 'integer', required: false },
    ],
  },
  tables: {
    columns: [
      { name: 'table_id', type: 'integer', required: true },
      { name: 'table_number', type: 'integer', required: true },
      { name: 'capacity', type: 'integer', required: false },
      { name: 'status', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  kitchen_orders: {
    columns: [
      { name: 'order_id', type: 'integer', required: true },
      { name: 'table_number', type: 'integer', required: false },
      { name: 'items', type: 'text', required: false },
      { name: 'notes', type: 'text', required: false },
      { name: 'priority', type: 'text', required: false },
      { name: 'status', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
      { name: 'updated_at', type: 'datetime', required: false },
    ],
  },
  sale_items: {
    columns: [
      { name: 'sale_item_id', type: 'integer', required: true },
      { name: 'sale_id', type: 'integer', required: true },
      { name: 'product_id', type: 'integer', required: true },
      { name: 'quantity', type: 'real', required: true },
      { name: 'unit_price', type: 'real', required: true },
      { name: 'line_total', type: 'real', required: false },
      { name: 'vat_rate', type: 'real', required: false },
      { name: 'vat_amount', type: 'real', required: false },
      { name: 'payment_method', type: 'text', required: false },
      { name: 'product_name', type: 'text', required: false },
      { name: 'category', type: 'text', required: false },
      { name: 'family', type: 'text', required: false },
      { name: 'sale_date', type: 'datetime', required: true },
      { name: 'item_name', type: 'text', required: false },
      { name: 'size', type: 'text', required: false },
      { name: 'color', type: 'text', required: false },
      { name: 'promo_amount', type: 'real', required: false },
      { name: 'promo_name', type: 'text', required: false },
    ],
  },
  kitchen_order_items: {
    columns: [
      { name: 'kitchen_order_item_id', type: 'integer', required: true },
      { name: 'order_id', type: 'integer', required: true },
      { name: 'sale_id', type: 'integer', required: false },
      { name: 'product_id', type: 'integer', required: false },
      { name: 'product_name', type: 'text', required: false },
      { name: 'quantity', type: 'real', required: false },
      { name: 'unit_price', type: 'real', required: false },
      { name: 'line_total', type: 'real', required: false },
      { name: 'department', type: 'text', required: false },
      { name: 'preparation_time', type: 'integer', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  suppliers: {
    columns: [
      { name: 'supplier_id', type: 'integer', required: true },
      { name: 'name', type: 'text', required: true },
      { name: 'contact', type: 'text', required: false },
      { name: 'phone', type: 'text', required: false },
      { name: 'email', type: 'text', required: false },
      { name: 'address', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  services: {
    columns: [
      { name: 'service_id', type: 'integer', required: true },
      { name: 'name', type: 'text', required: true },
      { name: 'description', type: 'text', required: false },
      { name: 'price', type: 'real', required: false },
      { name: 'duration', type: 'integer', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  appointments: {
    columns: [
      { name: 'appointment_id', type: 'integer', required: true },
      { name: 'customer_name', type: 'text', required: true },
      { name: 'customer_phone', type: 'text', required: false },
      { name: 'service_id', type: 'integer', required: false },
      { name: 'appointment_date', type: 'datetime', required: true },
      { name: 'notes', type: 'text', required: false },
      { name: 'status', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  // Cash desk and stock (loaded since 2026-12; the POS exported them before that).
  shifts: {
    columns: [
      { name: 'shift_id', type: 'integer', required: true },
      { name: 'user_id', type: 'integer', required: false },
      { name: 'user_name', type: 'text', required: false },
      { name: 'opening_float', type: 'real', required: false },
      { name: 'opened_at', type: 'datetime', required: true },
      { name: 'closed_at', type: 'datetime', required: false },
      { name: 'status', type: 'text', required: false },
      { name: 'closing_expected', type: 'real', required: false },
      { name: 'closing_actual', type: 'real', required: false },
      { name: 'difference', type: 'real', required: false },
      { name: 'cash_sales', type: 'real', required: false },
      { name: 'card_sales', type: 'real', required: false },
      { name: 'other_sales', type: 'real', required: false },
      { name: 'note', type: 'text', required: false },
    ],
  },
  z_reports: {
    columns: [
      { name: 'z_report_id', type: 'integer', required: true },
      { name: 'shift_id', type: 'integer', required: false },
      { name: 'user_id', type: 'integer', required: false },
      { name: 'user_name', type: 'text', required: false },
      { name: 'report_number', type: 'text', required: false },
      { name: 'period_start', type: 'datetime', required: false },
      { name: 'period_end', type: 'datetime', required: true },
      { name: 'total_sales', type: 'integer', required: false },
      { name: 'total_revenue', type: 'real', required: false },
      { name: 'total_tax', type: 'real', required: false },
      { name: 'total_discounts', type: 'real', required: false },
      { name: 'cash_sales', type: 'real', required: false },
      { name: 'card_sales', type: 'real', required: false },
      { name: 'other_sales', type: 'real', required: false },
      { name: 'refund_count', type: 'integer', required: false },
      { name: 'refund_total', type: 'real', required: false },
      { name: 'opening_float', type: 'real', required: false },
      { name: 'closing_expected', type: 'real', required: false },
      { name: 'closing_actual', type: 'real', required: false },
      { name: 'difference', type: 'real', required: false },
      { name: 'transaction_count', type: 'integer', required: false },
      { name: 'items_sold', type: 'real', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  stock_movements: {
    columns: [
      { name: 'movement_id', type: 'integer', required: true },
      { name: 'product_id', type: 'integer', required: true },
      { name: 'product_name', type: 'text', required: false },
      { name: 'movement_type', type: 'text', required: true },
      { name: 'quantity', type: 'real', required: false },
      { name: 'stock_before', type: 'real', required: false },
      { name: 'stock_after', type: 'real', required: false },
      { name: 'reason', type: 'text', required: false },
      { name: 'reference', type: 'text', required: false },
      { name: 'user_name', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: true },
    ],
  },
  // Supplier deliveries and payments (the suppliers module, since export 2.3).
  purchases: {
    columns: [
      { name: 'purchase_id', type: 'integer', required: true },
      { name: 'supplier_id', type: 'integer', required: false },
      { name: 'supplier_name', type: 'text', required: false },
      { name: 'reference', type: 'text', required: false },
      { name: 'purchase_date', type: 'datetime', required: true },
      { name: 'total', type: 'real', required: true },
      { name: 'status', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  purchase_items: {
    columns: [
      { name: 'purchase_item_id', type: 'integer', required: true },
      { name: 'purchase_id', type: 'integer', required: true },
      { name: 'product_id', type: 'integer', required: false },
      { name: 'product_name', type: 'text', required: false },
      { name: 'quantity', type: 'real', required: true },
      { name: 'unit_cost', type: 'real', required: false },
      { name: 'previous_cost', type: 'real', required: false },
      { name: 'line_total', type: 'real', required: false },
    ],
  },
  supplier_payments: {
    columns: [
      { name: 'payment_id', type: 'integer', required: true },
      { name: 'supplier_id', type: 'integer', required: false },
      { name: 'supplier_name', type: 'text', required: false },
      { name: 'purchase_id', type: 'integer', required: false },
      { name: 'amount', type: 'real', required: true },
      { name: 'method', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  // Promotions, batches and production (their modules, since export 2.5).
  sale_promotions: {
    columns: [
      { name: 'sale_promotion_id', type: 'integer', required: true },
      { name: 'sale_id', type: 'integer', required: true },
      { name: 'promotion_id', type: 'integer', required: false },
      { name: 'promotion_name', type: 'text', required: false },
      { name: 'amount', type: 'real', required: true },
      { name: 'sale_date', type: 'datetime', required: true },
    ],
  },
  product_batches: {
    columns: [
      { name: 'batch_id', type: 'integer', required: true },
      { name: 'product_id', type: 'integer', required: true },
      { name: 'product_name', type: 'text', required: false },
      { name: 'batch_number', type: 'text', required: false },
      { name: 'expires_on', type: 'datetime', required: false },
      { name: 'quantity', type: 'real', required: true },
      { name: 'unit_cost', type: 'real', required: false },
      { name: 'created_at', type: 'datetime', required: false },
    ],
  },
  productions: {
    columns: [
      { name: 'production_id', type: 'integer', required: true },
      { name: 'product_id', type: 'integer', required: true },
      { name: 'product_name', type: 'text', required: false },
      { name: 'quantity', type: 'real', required: true },
      { name: 'cost', type: 'real', required: false },
      { name: 'user_name', type: 'text', required: false },
      { name: 'created_at', type: 'datetime', required: true },
    ],
  },
  cash_drawer_events: {
    columns: [
      { name: 'event_id', type: 'integer', required: true },
      { name: 'timestamp', type: 'datetime', required: true },
      { name: 'user_id', type: 'integer', required: false },
      { name: 'user_name', type: 'text', required: false },
      { name: 'action', type: 'text', required: true },
      { name: 'reason', type: 'text', required: false },
      { name: 'amount_expected', type: 'real', required: false },
      { name: 'amount_actual', type: 'real', required: false },
      { name: 'difference', type: 'real', required: false },
      { name: 'notes', type: 'text', required: false },
    ],
  },
};

const REQUIRED_DATASETS = ['sales', 'products', 'customers', 'inventory'];
const OPTIONAL_DATASETS = [
  'tables', 'kitchen_orders', 'kitchen_order_items', 'suppliers', 'services', 'appointments', 'sale_items',
  'shifts', 'z_reports', 'stock_movements', 'cash_drawer_events',
  'purchases', 'purchase_items', 'supplier_payments',
  'sale_promotions', 'product_batches', 'productions',
];
const ALL_DATASETS = [...REQUIRED_DATASETS, ...OPTIONAL_DATASETS];

/**
 * Every dataset the POS export contract can produce (mirrors the POS-side
 * BiDatasetRegistry). Used to decide whether a file found in a ZIP is truly
 * unexpected or simply a known POS dataset that the server does not yet map.
 */
const KNOWN_POS_DATASETS = [
  ...ALL_DATASETS,
  'product_families',
  'kitchen_departments',
  'table_reservations',
  'stock_movements',
  'shifts',
  'cash_drawer_events',
  'audit_logs',
  'vat_rates',
  'z_reports',
];

/**
 * Applicability of each OPTIONAL dataset, mirroring the POS-side
 * BiDatasetRegistry: the module that must be enabled to produce it, and the
 * business types that export it. Used to decide whether a missing optional
 * dataset is "not exported" (INFO) or simply not part of this business config
 * (hidden).
 */
const DATASET_META = {
  tables: { module: 'tables', businessTypes: ['restaurant', 'fast-food', 'cafe', 'hotel'] },
  kitchen_orders: { module: 'kitchen', businessTypes: ['restaurant', 'fast-food', 'cafe', 'bakery'] },
  kitchen_order_items: { module: 'kitchen', businessTypes: ['restaurant', 'fast-food', 'cafe', 'bakery'] },
  suppliers: { module: 'suppliers', businessTypes: null },
  purchases: { module: 'suppliers', businessTypes: null },
  purchase_items: { module: 'suppliers', businessTypes: null },
  supplier_payments: { module: 'suppliers', businessTypes: null },
  sale_promotions: { module: 'promotions', businessTypes: null },
  product_batches: { module: 'serial-batch', businessTypes: null },
  productions: { module: 'production', businessTypes: null },
  services: { module: null, businessTypes: ['beauty', 'salon', 'hotel', 'clinic'] },
  appointments: { module: null, businessTypes: ['beauty', 'salon', 'clinic', 'hotel'] },
  sale_items: { module: null, businessTypes: null },
  shifts: { module: null, businessTypes: null },
  z_reports: { module: null, businessTypes: null },
  cash_drawer_events: { module: null, businessTypes: null },
  // Every business that manages stock (the POS records a movement on each sale).
  stock_movements: { module: 'inventory', businessTypes: null },
};

/**
 * Whether a dataset is applicable to the given business configuration.
 * Falls back to "always applicable" when both the business type and the module
 * list are unknown, so legacy exports are never hidden by accident.
 */
function isDatasetApplicable(datasetKey, businessType, enabledModules) {
  const meta = DATASET_META[datasetKey];
  if (!meta) return true;
  if (Array.isArray(meta.businessTypes) && businessType) {
    const bt = String(businessType).toLowerCase();
    if (!meta.businessTypes.some((t) => bt === t.toLowerCase() || bt.startsWith(t.toLowerCase()))) {
      return false;
    }
  }
  if (meta.module && Array.isArray(enabledModules) && enabledModules.length > 0) {
    if (!enabledModules.includes(meta.module)) return false;
  }
  return true;
}

function getExpectedColumns(datasetKey) {
  const schema = SCHEMAS[datasetKey];
  if (!schema) return null;
  return schema.columns.map(c => c.name);
}

function validateCsvColumns(datasetKey, headerColumns) {
  const schema = SCHEMAS[datasetKey];
  if (!schema) return { valid: false, errors: [`Unknown dataset "${datasetKey}"`] };

  const errors = [];
  const headerSet = new Set(headerColumns.map(c => String(c).trim().toLowerCase()));

  for (const col of schema.columns) {
    if (col.required && !headerSet.has(col.name.toLowerCase())) {
      errors.push(`Missing required column "${col.name}" in ${datasetKey}.csv`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function parseCsvRow(header, line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  values.push(current.trim());

  const row = {};
  header.forEach((col, i) => {
    let val = values[i] || '';
    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1).replace(/""/g, '"');
    }
    row[col.trim().toLowerCase()] = val || null;
  });
  return row;
}

/**
 * Strict type validation for a parsed CSV row.
 * Returns an array of error messages (empty = valid).
 */
function validateCsvTypes(datasetKey, row) {
  const schema = SCHEMAS[datasetKey];
  if (!schema) return [`Unknown dataset "${datasetKey}"`];

  const errors = [];

  for (const col of schema.columns) {
    const val = row[col.name.toLowerCase()];

    // Skip null/undefined — column existence is checked by validateCsvColumns
    if (val === null || val === undefined) {
      continue;
    }

    // Empty string: allowed for optional, error for required
    if (val === '') {
      if (col.required) {
        errors.push(`"${col.name}" is required but empty`);
      }
      continue;
    }

    // Type check
    switch (col.type) {
      case 'integer': {
        const parsed = col.name === 'table_number' ? parseTableNumber(val) : parseInteger(val);
        const serviceLocation = col.name === 'table_number' ? knownServiceLocation(val) : null;
        if (parsed.invalid && !serviceLocation) {
          errors.push(`"${col.name}" expected integer, got "${val}"`);
        }
        break;
      }
      case 'real': {
        const parsed = parseNumber(val);
        if (parsed.invalid) {
          errors.push(`"${col.name}" expected number, got "${val}"`);
        }
        break;
      }
      case 'datetime': {
        const parsed = parseDate(val);
        if (parsed.invalid) {
          errors.push(`"${col.name}" expected valid datetime, got "${val}"`);
        }
        break;
      }
      // 'text' — always valid
    }
  }

  return errors;
}

module.exports = {
  BI_SCHEMA_VERSION,
  parseSchemaVersion,
  schemaVersionProblem,
  SCHEMAS,
  REQUIRED_DATASETS,
  OPTIONAL_DATASETS,
  ALL_DATASETS,
  getExpectedColumns,
  validateCsvColumns,
  validateCsvTypes,
  parseCsvRow,
  isDatasetApplicable,
  DATASET_META,
  KNOWN_POS_DATASETS,
};
