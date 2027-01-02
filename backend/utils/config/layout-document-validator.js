/**
 * Layout Document Validator
 * Structural checks on the pos-builder layout document before it is written into
 * a generated POS's app-config.json.
 *
 * This is NOT a copy of the builder's zod schema
 * (frontend/src/features/pos-builder/contract/layoutDocument.ts); it only bounds
 * what the generator will embed: a plain JSON object of a known schemaVersion,
 * limited in size/depth/lengths, with no prototype-polluting keys, and the page
 * skeleton the POS needs (pageId, instances[], placements{breakpoint: []}).
 */

/** Must match SUPPORTED_SCHEMA_VERSIONS in contract/schemaVersion.ts. */
const SUPPORTED_SCHEMA_VERSIONS = [1];

const LIMITS = {
  maxBytes: 1024 * 1024, // serialized JSON, UTF-8
  maxDepth: 20, // nesting levels of objects/arrays, the root counts as 1
  maxArrayLength: 2000,
  maxStringLength: 10000,
  // The shop's logo is a picture written as text. The editor takes files up to 600 KB
  // (MAX_BRAND_LOGO_BYTES in utils/brandUpload.ts), a third more once written as text.
  maxLogoLength: 1000000
};

/** The one long text of a design. Refusing it would cost the client their whole layout. */
const LOGO_PATH = 'document.tokens.business.logo';
const LOGO_PICTURE = /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Walk every value once. Returns an error string, or null when within limits.
 * The depth cap also bounds the recursion, so a hostile document cannot blow the stack.
 */
function checkTree(value, depth, where) {
  if (typeof value === 'string') {
    if (where === LOGO_PATH && value.length < LIMITS.maxLogoLength && LOGO_PICTURE.test(value)) return null;
    return value.length >= LIMITS.maxStringLength ? `string too long at ${where}` : null;
  }
  if (value === null || typeof value === 'number' || typeof value === 'boolean') {
    return typeof value === 'number' && !Number.isFinite(value) ? `non-finite number at ${where}` : null;
  }
  if (typeof value !== 'object') {
    return `unsupported ${typeof value} at ${where}`;
  }
  if (depth >= LIMITS.maxDepth) {
    return `nesting deeper than ${LIMITS.maxDepth - 1} at ${where}`;
  }
  if (Array.isArray(value)) {
    if (value.length >= LIMITS.maxArrayLength) return `array too long at ${where}`;
    for (let i = 0; i < value.length; i++) {
      const error = checkTree(value[i], depth + 1, `${where}[${i}]`);
      if (error) return error;
    }
    return null;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return `forbidden key "${key}" at ${where}`;
    if (key.length >= LIMITS.maxStringLength) return `key too long at ${where}`;
    const error = checkTree(value[key], depth + 1, `${where}.${key}`);
    if (error) return error;
  }
  return null;
}

function checkPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return 'pages must be a non-empty array';
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (!isPlainObject(page)) return `pages[${i}] is not an object`;
    if (typeof page.pageId !== 'string' || page.pageId.length === 0) return `pages[${i}].pageId is missing`;
    if (!Array.isArray(page.instances)) return `pages[${i}].instances is not an array`;
    if (!isPlainObject(page.placements)) return `pages[${i}].placements is not an object`;
    for (const [breakpoint, list] of Object.entries(page.placements)) {
      if (!Array.isArray(list)) return `pages[${i}].placements.${breakpoint} is not an array`;
    }
  }
  return null;
}

/**
 * Validate a layout document for embedding in app-config.json.
 * @param {*} document - The candidate document (rawConfig.layoutDocument)
 * @returns {{ok: true, schemaVersion: number, bytes: number} | {ok: false, error: string}}
 */
function validateLayoutDocument(document) {
  if (!isPlainObject(document)) {
    return { ok: false, error: 'layout document is not a JSON object' };
  }
  const { schemaVersion } = document;
  if (!Number.isInteger(schemaVersion) || !SUPPORTED_SCHEMA_VERSIONS.includes(schemaVersion)) {
    return { ok: false, error: `unsupported schemaVersion ${JSON.stringify(schemaVersion)}` };
  }
  // The tree walk runs before JSON.stringify, so the stringify below only ever sees
  // a bounded, acyclic tree.
  const treeError = checkTree(document, 1, 'document');
  if (treeError) return { ok: false, error: treeError };

  const pagesError = checkPages(document.pages);
  if (pagesError) return { ok: false, error: pagesError };

  const bytes = Buffer.byteLength(JSON.stringify(document), 'utf8');
  // The logo has its own limit, above.
  const logo = document.tokens?.business?.logo;
  if (bytes - (typeof logo === 'string' ? logo.length : 0) >= LIMITS.maxBytes) {
    return { ok: false, error: `layout document is ${bytes} bytes (max ${LIMITS.maxBytes - 1})` };
  }
  return { ok: true, schemaVersion, bytes };
}

module.exports = {
  validateLayoutDocument,
  SUPPORTED_SCHEMA_VERSIONS,
  LIMITS
};
