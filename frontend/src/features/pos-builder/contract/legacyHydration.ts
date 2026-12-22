import { z } from 'zod';

import type { DesignTokens } from './designTokens';
import { DEFAULT_TOKENS, designTokensSchema } from './designTokens';
import type { LayoutDocument } from './layoutDocument';
import { LEGACY_CONFIG_MAPPING } from './legacyMapping';
import { createEmptyDocument } from './emptyDocument';
import {
  applyTemplate,
  DEFAULT_SECTOR_TEMPLATE_ID,
  SECTOR_IDS,
  type SectorId,
} from '../templates/sectorTemplates';

/**
 * Legacy flat configuration -> an authored `LayoutDocument` (Phase 7 hydration).
 *
 * This is the exact inverse of `buildLegacyPayload`: when the portal has a
 * project with NO `layoutDocument` yet (every client before Phase 7), the
 * builder must reconstruct a document the operator can keep editing instead of
 * making them start from a blank page. The reconstruction is:
 *
 *   1. Start from `DEFAULT_TOKENS`.
 *   2. Adopt every flat key the mapping table says a token owns, validating the
 *      value against the SAME zod schema the document contract enforces — a
 *      value that would not survive `parseLayoutDocument` is not adopted (it is
 *      rejected rather than stored and stripped later).
 *   3. Seed the single page with the sector template matching `configuration.sector`
 *      (defaulting to the POS's own "retail" fallback, see
 *      `legacyMapping.ts` locale.sector note).
 *
 * REVERSE TABLE IS DERIVED, NOT MAINTAINED. The flat key -> token path map comes
 * from `LEGACY_CONFIG_MAPPING` rows that carry both a token and an emit key, so
 * this module can never disagree with the forward adapter about what is mapped
 * and what is deliberately dropped.
 */

const EMIT_TO_TOKEN: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    LEGACY_CONFIG_MAPPING.filter(
      (row): row is typeof row & { token: string; emit: string } => Boolean(row.token && row.emit),
    ).map((row) => [row.emit as string, row.token as string]),
  ),
);

export { EMIT_TO_TOKEN };

type GroupName = keyof DesignTokens;

/**
 * The zod schema owning one `group.field` token, or `null` when the path does
 * not exist in the schema (a mapping-row drift would surface here). Uses the
 * schema's own `.shape`, so validation and the document contract never fork.
 */
function fieldSchema(group: string, field: string): z.ZodTypeAny | null {
  const groupSchema = designTokensSchema.shape[group as GroupName];
  if (!groupSchema) return null;
  const shape = (groupSchema.shape as Record<string, z.ZodTypeAny> | undefined) ?? null;
  if (!shape) return null;
  const fieldSchemaValue = shape[field];
  return fieldSchemaValue ?? null;
}

function valueSurvivesSchema(tokenPath: string, value: unknown): boolean {
  const [group, field] = tokenPath.split('.');
  if (!group || !field) return false;
  const schema = fieldSchema(group, field);
  return schema !== null && schema.safeParse(value).success;
}

function readString(config: Record<string, unknown>, key: string): string | undefined {
  const value = config[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Flat `configuration` -> valid `DesignTokens`. Invalid or absent values keep
 * `DEFAULT_TOKENS`; nothing here can produce a token object that later
 * `parseLayoutDocument` would strip or reject.
 */
export function legacyConfigToTokens(
  config: Record<string, unknown>,
  defaults: DesignTokens = DEFAULT_TOKENS,
): DesignTokens {
  const tokens: DesignTokens = structuredClone(defaults);

  const write = (tokenPath: string, value: unknown): void => {
    if (!valueSurvivesSchema(tokenPath, value)) return;
    const [group, field] = tokenPath.split('.') as [GroupName, string];
    (tokens[group] as Record<string, unknown>)[field] = value;
  };

  for (const [emitKey, tokenPath] of Object.entries(EMIT_TO_TOKEN)) {
    if (!Object.prototype.hasOwnProperty.call(config, emitKey)) continue;
    const raw = config[emitKey];
    if (raw === undefined) continue;
    write(tokenPath, raw);
  }

  // Business identity links the name and appTitle so a blank portal name does
  // not violate the schema's `nonEmpty` constraints.
  const businessName = readString(config, 'businessName');
  const appTitle = readString(config, 'appTitle');
  if (!businessName && appTitle) write('business.name', appTitle);
  if (!appTitle && businessName) write('business.appTitle', businessName);

  return tokens;
}

/** Map a portal sector value to a template id; the POS fallback is `cafe`. */
export function resolveSectorTemplateId(raw: unknown): SectorId {
  if (typeof raw !== 'string' || raw.length === 0) return DEFAULT_SECTOR_TEMPLATE_ID;
  const match = (SECTOR_IDS as readonly string[]).find(
    (id) => id === raw || id === raw.toLowerCase().trim(),
  );
  return (match as SectorId | undefined) ?? DEFAULT_SECTOR_TEMPLATE_ID;
}

/**
 * An authored, valid `LayoutDocument` reconstructed purely from the legacy flat
 * configuration (no `layoutDocument` present). Kept separate from the
 * split-adoption of tokens so callers can tell the document source apart.
 */
export function buildDocumentFromConfiguration(
  config: Record<string, unknown>,
): LayoutDocument {
  const sector = resolveSectorTemplateId(config.sector);
  const seeded = applyTemplate(createEmptyDocument(), sector);
  return { ...seeded, tokens: legacyConfigToTokens(config, seeded.tokens) };
}