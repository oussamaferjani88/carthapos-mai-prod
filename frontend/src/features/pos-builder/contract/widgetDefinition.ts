import { z } from 'zod';

import { widgetTypeSchema, type WidgetType } from './widgetTypes';
import { designTokensSchema } from './designTokens';
import type { ModuleId } from '../registry/moduleIds';

/**
 * Declarative description of a widget: what it is called, which POS modules
 * gate it, and what props it accepts.
 *
 * The registry is the single source of truth for the widget palette, the
 * inspector's control list, and prop validation. Widget components themselves
 * are pure renderers and never read this metadata directly.
 */

/**
 * The colour roles a `color` control may bind to.
 *
 * These are the persisted `tokens.color` keys, derived from the schema rather than
 * re-listed: a role that is not a real token cannot be offered, and a new token
 * colour becomes offerable without editing this file.
 */
export type ColorRole = keyof z.infer<typeof designTokensSchema>['color'];

/** Every colour role, in the order the picker shows them. */
export const COLOR_ROLES: readonly ColorRole[] = Object.keys(
  designTokensSchema.shape.color.shape,
) as ColorRole[];

/** The same roles as a mutable tuple, for `z.enum()`. */
const COLOR_ROLE_KEYS = COLOR_ROLES as unknown as [ColorRole, ...ColorRole[]];

/**
 * Property descriptor used by the inspector to render a typed control.
 *
 * The union is CLOSED and every member is introspectable: the inspector generates a
 * form by reading this and nothing else, so a new kind is a compile error in the
 * generator until it is handled — which is the point. A control kind the generator
 * does not understand must degrade to a read-only row, never to a crash and never
 * to a silently missing field.
 */
export type WidgetPropControl =
  | { kind: 'text'; placeholder?: string; maxLength?: number }
  | { kind: 'textarea'; maxLength?: number }
  /**
   * `unit` names what the number counts, so the range helper can say "2-4 columns"
   * or "1-10 rows" instead of labelling every row count as columns. It never affects
   * the stored value, only the wording of the help text.
   */
  | { kind: 'number'; min?: number; max?: number; step?: number; unit?: 'column' | 'row' }
  | { kind: 'toggle' }
  | { kind: 'select'; options: ReadonlyArray<{ value: string; labelKey: string }> }
  /**
   * A colour ROLE, not a free hex field. `roles` narrows the picker to the roles
   * that make sense for this prop; omitted, every role is offered. The stored value
   * is the role name, so retinting a widget does not fork the brand palette — the
   * one place a widget may choose a colour, and it chooses from the token set.
   */
  | { kind: 'color'; roles?: readonly ColorRole[] }
  /** A single icon name, chosen from the registry's own icon set. */
  | { kind: 'icon' }
  /**
   * An ordered list of short strings (quick-action labels, bullet lines). Items are
   * edited one at a time and the order is meaningful, so the editor can add,
   * remove and reorder. `maxItems` bounds the list; `itemLabelKey` names one item.
   */
  | { kind: 'list'; maxItems?: number; itemLabelKey?: string }
  | { kind: 'alignment'; options: ReadonlyArray<'left' | 'center' | 'right'> };

/**
 * A value a widget prop can hold.
 *
 * Arrays are here because a `list` prop stores its items inline: the document's
 * `props` is a plain record, and a list of short strings needs no second storage
 * layer. Only `list` controls accept one, and `coercePropValue` enforces that.
 */
export type WidgetPropValue = string | number | boolean | readonly string[];

/** One configurable prop on a widget. */
export interface WidgetPropSpec {
  /** i18n key suffix, namespaced under `posBuilder.inspector.props`. */
  labelKey: string;
  control: WidgetPropControl;
  /** Optional default, applied by the factory when creating an instance. */
  defaultValue?: WidgetPropValue;
}

/** A prop schema: prop name -> spec. */
export type WidgetPropSchema = Readonly<Record<string, WidgetPropSpec>>;

export interface WidgetDefinition {
  type: WidgetType;
  /** i18n key suffix under `posBuilder.palette`. */
  labelKey: string;
  /** i18n key suffix under `posBuilder.palette`. */
  descriptionKey: string;
  /** Lucide icon name; resolved in the palette, not stored in the document. */
  icon: string;
  /**
   * Canonical POS module ids that gate this widget. `undefined` or `[]` means
   * ungated. Only ids from `registry/moduleIds.ts` are valid.
   */
  requiresModule?: readonly ModuleId[];
  /** At most one instance per page. */
  singleton?: boolean;
  /** Cannot be deleted; always has a placement. */
  required?: boolean;
  /** Sensible default box in the 12-column desktop grid. */
  defaultSize: { w: number; h: number };
  /**
   * Sensible default box on the 8-column tablet grid. Must fit in
   * `BREAKPOINT_COLUMNS.tablet` (8); the 4-column mobile grid is reflowed from
   * these by `clampPlacement`.
   */
  narrowDefaultSize?: { w: number; h: number };
  /**
   * Smallest box the widget can be dragged to. The preview uses this as its
   * degradation threshold, and `guardrails.clampPlacement` enforces it.
   * `h` is in grid rows; two rows (52px) is the touch-target floor
   * (`guardrails.MIN_TARGET_ROWS`).
   */
  minSize: { w: number; h: number };
  /** Largest box worth rendering; beyond it the widget just gets emptier. */
  maxSize: { w: number; h: number };
  props: WidgetPropSchema;
  /**
   * Ways of DRAWING this widget (see `widgets/variants/catalog.ts`), first one
   * `classic`. An instance picks one through its `variant` prop; absent means
   * classic.
   */
  variants?: readonly { readonly id: string; readonly nameKey: string }[];
}

/**
 * Structural check for a definition. Kept as a zod schema so the registry can
 * be validated in a test rather than trusted.
 */
export const widgetDefinitionSchema = z.object({
  type: widgetTypeSchema,
  labelKey: z.string().min(1),
  descriptionKey: z.string().min(1),
  icon: z.string().min(1),
  requiresModule: z.array(z.string().min(1)).optional(),
  singleton: z.boolean().optional(),
  required: z.boolean().optional(),
  defaultSize: z.object({
    w: z.number().int().min(1),
    h: z.number().int().min(1),
  }),
  narrowDefaultSize: z
    .object({ w: z.number().int().min(1), h: z.number().int().min(1) })
    .optional(),
  minSize: z.object({
    w: z.number().int().min(1),
    h: z.number().int().min(1),
  }),
  maxSize: z.object({
    w: z.number().int().min(1),
    h: z.number().int().min(1),
  }),
  variants: z
    .array(z.object({ id: z.string().min(1), nameKey: z.string().min(1) }))
    .min(2)
    .optional(),
  props: z.record(
    z.object({
      labelKey: z.string().min(1),
      control: z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('text'),
          placeholder: z.string().optional(),
          maxLength: z.number().optional(),
        }),
        z.object({
          kind: z.literal('textarea'),
          maxLength: z.number().optional(),
        }),
        z.object({
          kind: z.literal('number'),
          min: z.number().optional(),
          max: z.number().optional(),
          step: z.number().optional(),
          unit: z.enum(['column', 'row']).optional(),
        }),
        z.object({ kind: z.literal('toggle') }),
        z.object({
          kind: z.literal('select'),
          options: z.array(
            z.object({ value: z.string(), labelKey: z.string().min(1) }),
          ),
        }),
        z.object({
          kind: z.literal('color'),
          roles: z.array(z.enum(COLOR_ROLE_KEYS)).optional(),
        }),
        z.object({ kind: z.literal('icon') }),
        z.object({
          kind: z.literal('list'),
          maxItems: z.number().int().positive().optional(),
          itemLabelKey: z.string().min(1).optional(),
        }),
        z.object({
          kind: z.literal('alignment'),
          options: z.array(z.enum(['left', 'center', 'right'])),
        }),
      ]),
      defaultValue: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
    }),
  ),
});