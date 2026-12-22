import { z } from 'zod';

import {
  BREAKPOINTS,
  type Breakpoint,
  DEFAULT_BREAKPOINT,
} from './breakpoints';
import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import { appliedDesignSchema, shellSchema } from './shell';
import {
  designTokensSchema,
  hexColorExtendedSchema,
  hexColorSchema,
  shadowIntensitySchema,
  type DesignTokens,
} from './designTokens';
import { COLOR_ROLES } from './widgetDefinition';
import { widgetInstanceIdSchema, widgetTypeSchema } from './widgetTypes';
import { CANONICAL_MODULE_IDS, CANONICAL_PAGE_IDS, RETIRED_PAGE_IDS, type PageId } from '../registry/moduleIds';

/**
 * A widget's box on one breakpoint's grid.
 *
 * `x + w <= columns(breakpoint)` is enforced by the reducer's placement
 * guardrail, not by this schema, because the column count depends on the
 * breakpoint the placement belongs to.
 */
export const placementSchema = z.object({
  instanceId: widgetInstanceIdSchema,
  /** Column offset, 0-based, from the left edge. */
  x: z.number().int().min(0),
  /** Row offset, 0-based, from the top of the page. */
  y: z.number().int().min(0),
  /** Width in grid columns. */
  w: z.number().int().min(1),
  /** Height in grid rows. */
  h: z.number().int().min(1),
  /** Minimum width in grid columns; defaults to 1 when absent. */
  minW: z.number().int().min(1).optional(),
  minH: z.number().int().min(1).optional(),
  maxW: z.number().int().min(1).optional(),
  maxH: z.number().int().min(1).optional(),
  /** Required widgets and singleton shell widgets are never draggable. */
  locked: z.boolean().optional(),
});
export type Placement = z.infer<typeof placementSchema>;

/**
 * A TARGETED STYLE OVERRIDE for one widget. Theme-token-bound on purpose — the
 * only values an operator may set here are a colour ROLE or a strict hex, plus a
 * radius/shadow/padding/font/alignment choice. Every field is optional: absent
 * means "inherit the theme", never a hardcoded value the theme cannot reach.
 */
export const styleOverrideSchema = z.object({
  /** Text colour: a token role or a strict hex (`#rgb/#rgba/#rrggbb/#rrggbbaa`). */
  textColor: z.union([z.enum(COLOR_ROLES as unknown as [string, ...string[]]), hexColorExtendedSchema]).optional(),
  /** Surface colour: a token role or a strict hex. */
  backgroundColor:
    z.union([z.enum(COLOR_ROLES as unknown as [string, ...string[]]), hexColorExtendedSchema]).optional(),
  /** Corner radius in px; 0-24, 2px step. */
  radius: z.number().int().min(0).max(24).optional(),
  /** The theme's five shadow presets. */
  shadow: shadowIntensitySchema.optional(),
  /** Padding in px; 0-24, 2px step. */
  padding: z.number().int().min(0).max(24).optional(),
  /** Font weight; 100-900, 100px step. */
  fontWeight: z.number().int().min(100).max(900).step(100).optional(),
  /** Frame-level text alignment. */
  textAlign: z.enum(['left', 'center', 'right']).optional(),
});
export type WidgetStyleOverride = z.infer<typeof styleOverrideSchema>;

/**
 * A rule of the declarative visibility system. Rule semantics ("any-of within a
 * rule type, all-of across rule types") live in `widgets/visibility.ts`; this
 * schema is only about shape. A `timeRange` whose end equals its start is a
 * zero-length window and is rejected here.
 */
const timeOfDaySchema = z.object({ h: z.number().int().min(0).max(23), m: z.number().int().min(0).max(59) });

export const timeRangeSchema = z
  .object({ from: timeOfDaySchema, to: timeOfDaySchema })
  .refine((value) => value.from.h !== value.to.h || value.from.m !== value.to.m, {
    message: 'a timeRange must have a from and a to that differ',
  });

/** A saved design may still name a page or module the POS no longer has. */
const savedModuleSchema = z.enum([...CANONICAL_MODULE_IDS, ...RETIRED_PAGE_IDS]);
const savedPageSchema = z.enum([...CANONICAL_PAGE_IDS, ...RETIRED_PAGE_IDS]);

export const visibilityRuleSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('role'), values: z.array(z.string().min(1)).min(1) }),
  z.object({ kind: z.literal('orderType'), values: z.array(z.string().min(1)).min(1) }),
  z.object({ kind: z.literal('timeRange'), from: timeOfDaySchema, to: timeOfDaySchema }),
  z.object({ kind: z.literal('module'), module: savedModuleSchema }),
]);
export type VisibilityRule = z.infer<typeof visibilityRuleSchema>;
export const visibilitySchema = z.array(visibilityRuleSchema).max(8);
export type WidgetVisibility = VisibilityRule[];

/**
 * One placed widget. `placements` is keyed by breakpoint and every breakpoint
 * has its own independent array, so changing the tablet layout never moves the
 * desktop layout.
 */
export const widgetInstanceSchema = z.object({
  instanceId: widgetInstanceIdSchema,
  type: widgetTypeSchema,
  /** Widget props, validated against the type's `WidgetDefinition.propSchema`. */
  props: z.record(z.unknown()),
  /**
   * License modules this widget requires. `undefined`/`[]` means ungated.
   * Only canonical module ids from `registry/moduleIds.ts` may appear.
   */
  requiresModule: z.array(z.string().min(1)).optional(),
  /** At most one instance of a singleton type may exist per page. */
  singleton: z.boolean().optional(),
  /**
   * Required widgets cannot be deleted and always have a placement. A widget
   * whose module was later disabled is kept but flagged `suspended` so the
   * client never silently loses work.
   */
  required: z.boolean().optional(),
  suspended: z.boolean().optional(),

  /**
   * LEGACY, ACCEPT-FOR-READS ONLY: a drafting flag saved by the earliest editors.
   * The builder never writes this field and nothing reads it.
   *
   * This is NOT a visibility rule. It deliberately means nothing to the POS: the
   * generated app has no equivalent concept and must not gain one. A separate
   * conditional-visibility system would be a different feature with different
   * semantics (and a licensing surface), and conflating the two would let an
   * operator believe a hidden widget is hidden from customers when it is not.
   */
  hidden: z.boolean().optional(),

  /**
   * Locked against dragging and resizing. Page-level, not per-breakpoint: a
   * shell widget that is fixed on desktop must also be fixed on tablet, or the
   * nav bar would be pinned on one breakpoint and free on another.
   *
   * `Placement.locked` still exists in the schema for documents written before
   * this field, and `store/locking.ts` keeps the two in agreement so there is
   * exactly one rule rather than two that can disagree.
   */
  locked: z.boolean().optional(),

  /**
   * Display name override, set by renaming in the layers panel. Falls back to
   * the registry's translated name. Editor-facing: the POS renders the widget's
   * own props, not this.
   */
  label: z.string().min(1).max(80).optional(),

  /**
   * Targeted style override; absent means the widget follows the theme exactly.
   * Written by the inspector's Style tab. Applied on the widget frame via the
   * single CSS-variable helper in `widgets/styleOverrides.ts`.
   */
  style: styleOverrideSchema.optional(),

  /**
   * Declarative visibility rules; absent means "always visible". Written by the
   * inspector's Visibility tab. Evaluated by `widgets/visibility.ts` at render
   * time against the current preview context — NEVER against the builder's own
   * selection or layers hiding. The generated POS must evaluate the same rules.
   */
  visibility: visibilitySchema.optional(),
});
export type WidgetInstance = z.infer<typeof widgetInstanceSchema>;

/**
 * STACKING ORDER IS ARRAY ORDER.
 *
 * There is no `zIndex` field. `page.instances` is ordered back-to-front, so the
 * layers panel's "bring forward / send backward" moves the entry within that
 * array. A separate numeric `zIndex` would be a second source of truth for the
 * same fact, and the two would drift the first time a widget was duplicated,
 * deleted or imported.
 */

/**
 * One placement list per breakpoint. Declared with `satisfies` against
 * `Record<Breakpoint, ...>` so adding a breakpoint to `BREAKPOINTS` without
 * adding it here is a compile error.
 */
const placementMapShape = {
  desktop: z.array(placementSchema),
  tablet: z.array(placementSchema),
  mobile: z.array(placementSchema),
} satisfies Record<Breakpoint, z.ZodType<Placement[]>>;

/** One page of the POS. `placements` holds the union of all instance boxes. */
/**
 * Default grid gap, px. Lives in the contract because the page schema needs it as a
 * fallback and the contract may not import from `components/`; `gridMetrics.ts`
 * re-exports it as `GUTTER` so the canvas has one name for the number.
 */
export const DEFAULT_GRID_GAP = 8;

export const pageSchema = z.object({
  pageId: widgetInstanceIdSchema,
  name: z.string().min(1).max(80),
  /**
   * Gutter between this page's grid cells, px.
   *
   * Optional, and absent means {@link DEFAULT_GRID_GAP}. It is a page field rather
   * than a design token because it is a property of the page's grid, not of the
   * tenant's brand: two pages on one POS can have different densities. Both
   * renderers read it through `metricsFor`, so the editor and the preview cannot
   * disagree about it, and the value travels in the document for the POS.
   */
  gridGap: z.number().int().min(0).max(48).optional(),
  /**
   * Per-page background override, hex. Optional; absent means the page inherits
   * the tenant `tokens.color.background`. It is a page field rather than a design
   * token because two pages on one POS can use different surfaces...
   * Both renderers map it onto `--pb-bg`; the editor and the preview cannot
   * disagree about it, and the value travels in the document for the POS.
   */
  background: hexColorSchema.optional(),
  /** Canonical POS nav id this page is shown on, when it targets one. */
  requiresModule: savedPageSchema.optional(),
  /**
   * Canonical POS nav ids this page may appear on. `undefined` means all of them.
   * A license change re-evaluates this list; it never rewrites it.
   */
  allowedPages: z.array(savedPageSchema).optional(),
  /**
   * License modules this PAGE requires to be offered in the Pages panel.
   * `undefined`/`[]` means always available, like the four built-in reference
   * pages. Distinct from `requiresModule` above (which names the POS nav
   * destination this page targets, not a license gate) — the name mirrors
   * `WidgetInstance.requiresModule` instead, which IS a license gate.
   *
   * A page whose module is later disabled is never removed or auto-added: the
   * Pages panel shows it suspended (same pattern as a module-gated widget),
   * so re-enabling the module restores it with every customization intact.
   */
  requiredModules: z.array(savedModuleSchema).optional(),
  instances: z.array(widgetInstanceSchema),
  placements: z.object(placementMapShape),
});
export type Page = z.infer<typeof pageSchema>;

/**
 * The root persisted object. Stored at
 * `formData.configuration.layoutDocument`.
 */
export const layoutDocumentSchema = z.object({
  schemaVersion: z.literal(DOCUMENT_SCHEMA_VERSION),
  tokens: designTokensSchema,
  pages: z.array(pageSchema).min(1),
  activePageId: widgetInstanceIdSchema,
  defaultBreakpoint: z.enum(BREAKPOINTS).default(DEFAULT_BREAKPOINT),
  /**
   * The POS shell (sidebar style). OPTIONAL: absent means today's shell (see
   * `contract/shell.ts`), so documents saved before it existed are unchanged and
   * no schema version bump or migration is needed.
   */
  shell: shellSchema.optional(),
  /** The design this document was last built from (informational, see `designs/`). */
  design: appliedDesignSchema.optional(),
  /**
   * How the POS shows the theme: `light`, `dark` (the theme's colours on a dark base,
   * the brand colour kept) or `auto` (follows the computer). OPTIONAL: absent means the
   * palette decides (a dark theme is dark), so older documents are unchanged and no
   * schema version bump is needed. Read by the POS (pos-template/src/theme/posTheme.js).
   */
  appearance: z.enum(['light', 'dark', 'auto']).optional(),
});
export type LayoutDocument = z.infer<typeof layoutDocumentSchema>;

/** Column count for a breakpoint, re-exported for callers that only want the contract. */
export { BREAKPOINT_COLUMNS, type Breakpoint } from './breakpoints';
export type { DesignTokens, PageId };