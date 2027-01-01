import { z } from 'zod';

import { designTokensSchema, type DesignTokens } from '../contract/designTokens';
import type { Page } from '../contract/layoutDocument';
import { shellSchema, type Shell } from '../contract/shell';
import { widgetTypeSchema, type WidgetType } from '../contract/widgetTypes';

/**
 * A DESIGN changes the whole design of the POS: the shell (sidebar style), how
 * each widget is drawn (variants) and the page layouts, plus a starting look.
 *
 * Three independent layers:
 *   1. Design  = shell + widget variants + page layouts (+ default visual tokens)
 *   2. Theme   = colours only (the font comes with the model, and is chosen under « Police ») (`templates/themePresets.ts`), applied on top
 *                of any design without touching shell, variants or layouts
 *   3. Individual edits, made afterwards; everything stays editable.
 *
 * A design is DATA (validated below) plus a `pages()` builder that reuses the
 * reference blueprints (`templates/posPages.ts`) and overrides only what it changes.
 */

/** The visual token groups a design may set; never business, locale or features. */
export const DESIGN_TOKEN_GROUPS = ['color', 'shape', 'motion', 'shell', 'typography', 'controls'] as const;
export type DesignTokenGroup = (typeof DESIGN_TOKEN_GROUPS)[number];

export type DesignTokenOverrides = {
  readonly [Group in DesignTokenGroup]?: Partial<DesignTokens[Group]>;
};

export interface Design {
  readonly id: string;
  /** Full i18n keys under the builder namespace. */
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly tokens: DesignTokenOverrides;
  readonly shell: Shell;
  /** The variant each widget type is drawn with; types not listed stay classic. */
  readonly widgetVariants: Readonly<Partial<Record<WidgetType, string>>>;
  /** The design's pages (Dashboard, Sales, Stock, Reports, Settings), freshly built. */
  readonly pages: () => readonly Page[];
}

const shape = designTokensSchema.shape;

/** The data half of a design (everything but `pages`), validated in tests. */
export const designDataSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
  nameKey: z.string().min(1),
  descriptionKey: z.string().min(1),
  tokens: z
    .object({
      color: shape.color.partial(),
      shape: shape.shape.partial(),
      motion: shape.motion.partial(),
      shell: shape.shell.partial(),
      typography: shape.typography.partial(),
      controls: shape.controls.partial(),
    })
    .partial()
    .strict(),
  shell: shellSchema,
  widgetVariants: z.record(widgetTypeSchema, z.string().min(1)),
});
