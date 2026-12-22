import {
  COLOR_ROLES,
  type ColorRole,
  type WidgetPropControl,
  type WidgetPropSpec,
  type WidgetPropValue,
} from '../../contract/widgetDefinition';
import { widgetDefinition } from '../../widgets/registry';
import { ICON_NAMES, isKnownIcon } from '../../widgets/icons';

/**
 * VALIDATION AND COERCION, AS PURE FUNCTIONS.
 *
 * WHY THIS IS NOT IN THE COMPONENTS. The rule the inspector has to keep is "invalid
 * input never reaches the store". A check written inside a React component is only
 * enforced while that component happens to be mounted, and the same rule then has to
 * be re-implemented by the layout fields, the page settings, and whatever imports
 * the store next. So the rules live here, where they can be tested exhaustively and
 * called from one place.
 *
 * Two jobs, kept apart on purpose:
 *
 *   - `coercePropValue`  — what a value must become to be storable. Never fails;
 *     always returns something the document can hold.
 *   - `validatePropValue` — whether what the user typed is acceptable AT ALL, and
 *     which error to show. A rejection is reported inline and nothing is dispatched.
 *
 * Order matters: validate first, so a value the user is still typing is not silently
 * rewritten under their cursor.
 */

/** Why a value was refused. Each maps to one translated message. */
export type PropIssueKind =
  | 'required'
  | 'not-a-number'
  | 'below-minimum'
  | 'above-maximum'
  | 'not-an-integer'
  | 'too-long'
  | 'not-an-option'
  | 'not-a-role'
  | 'not-an-icon'
  | 'not-a-list'
  | 'list-too-long'
  | 'list-item-too-long'
  | 'unsupported-control';

export interface PropIssue {
  readonly kind: PropIssueKind;
  /** Number the message can interpolate, when it has one. */
  readonly limit?: number;
}

// A string discriminant rather than a boolean: `strict` is OFF in the repository gate
// (`npm run typecheck`), and under `strict: false` TypeScript does not narrow a union
// on a boolean property. Same bug and same answer as the reducer's `'problems' in
// resolved` quirk; a `status` literal narrows in both grammar modes.
export type PropValidation =
  | { readonly status: 'ok' }
  | { readonly status: 'refused'; readonly issue: PropIssue };

const OK: PropValidation = { status: 'ok' };

function refuse(kind: PropIssueKind, limit?: number): PropValidation {
  return { status: 'refused', issue: limit === undefined ? { kind } : { kind, limit } };
}

/** Longest single line a list item may hold. Bound so one entry cannot fill a box. */
export const LIST_ITEM_MAX_LENGTH = 60;

/** Absolute ceiling on a text prop, applied when the schema declares none. */
export const TEXT_FALLBACK_MAX_LENGTH = 280;

function textLimit(spec: WidgetPropSpec): number {
  const control = spec.control;
  if (control.kind === 'text' || control.kind === 'textarea') {
    return control.maxLength ?? TEXT_FALLBACK_MAX_LENGTH;
  }
  return TEXT_FALLBACK_MAX_LENGTH;
}

/** Roles a `color` control may bind to, narrowed by the schema when it says so. */
export function rolesFor(control: WidgetPropControl): readonly ColorRole[] {
  if (control.kind !== 'color') return [];
  return control.roles ?? COLOR_ROLES;
}

/**
 * Whether a raw value is acceptable for this prop.
 *
 * Numbers arrive as strings from an `<input type="number">`, and an empty field as
 * `''` — neither is a number, but both are legitimate intermediate states while the
 * user is typing. `''` is therefore only refused when the schema has no default to
 * fall back on, and a non-numeric string is always refused, because silently
 * discarding "abc" would show the user a field that rejected nothing.
 */
export function validatePropValue(spec: WidgetPropSpec, raw: unknown): PropValidation {
  const control = spec.control;

  switch (control.kind) {
    case 'text':
    case 'textarea': {
      if (typeof raw !== 'string') return refuse('not-an-option');
      return raw.length > textLimit(spec) ? refuse('too-long', textLimit(spec)) : OK;
    }

    case 'number': {
      if (raw === '' || raw === null || raw === undefined) {
        return spec.defaultValue === undefined ? refuse('required') : OK;
      }
      const value = typeof raw === 'number' ? raw : Number(raw);
      if (typeof raw === 'boolean' || (typeof raw === 'string' && raw.trim() === '')) {
        return refuse('not-a-number');
      }
      if (!Number.isFinite(value)) return refuse('not-a-number');
      if (control.step === 1 && !Number.isInteger(value)) return refuse('not-an-integer');
      if (control.min !== undefined && value < control.min) return refuse('below-minimum', control.min);
      if (control.max !== undefined && value > control.max) return refuse('above-maximum', control.max);
      return OK;
    }

    case 'toggle':
      return typeof raw === 'boolean' ? OK : refuse('not-an-option');

    case 'select':
    case 'alignment': {
      if (typeof raw !== 'string') return refuse('not-an-option');
      // Widened to string on purpose: `alignment` narrows to a literal union, and
      // checking membership against that union is the whole test — a value outside it
      // is what we are detecting.
      const values: readonly string[] =
        control.kind === 'select'
          ? control.options.map((option) => option.value)
          : (control.options as readonly string[]);
      return values.includes(raw) ? OK : refuse('not-an-option');
    }

    case 'color': {
      if (typeof raw !== 'string') return refuse('not-a-role');
      return rolesFor(control).includes(raw as ColorRole) ? OK : refuse('not-a-role');
    }

    case 'icon':
      return isKnownIcon(raw) ? OK : refuse('not-an-icon');

    case 'list': {
      if (!Array.isArray(raw)) return refuse('not-a-list');
      if (control.maxItems !== undefined && raw.length > control.maxItems) {
        return refuse('list-too-long', control.maxItems);
      }
      for (const item of raw) {
        if (typeof item !== 'string') return refuse('not-a-list');
        if (item.length > LIST_ITEM_MAX_LENGTH) return refuse('list-item-too-long', LIST_ITEM_MAX_LENGTH);
      }
      return OK;
    }

    default: {
      // An unknown kind is not a crash and not a silent pass: it is reported, and the
      // caller renders the read-only row.
      const exhaustive: never = control;
      void exhaustive;
      return refuse('unsupported-control');
    }
  }
}

/**
 * The value to store, or `undefined` when the value must not be stored.
 *
 * Every value here is one the document can hold. In particular a number is coerced to
 * a finite number and a list is copied, so no caller can put a `NaN`, an object or a
 * shared array reference into the document.
 */
export function coercePropValue(
  spec: WidgetPropSpec,
  raw: unknown,
): WidgetPropValue | undefined {
  const control = spec.control;

  switch (control.kind) {
    case 'number': {
      const value = typeof raw === 'number' ? raw : Number(raw);
      if (raw === '' || !Number.isFinite(value)) {
        return typeof spec.defaultValue === 'number' ? spec.defaultValue : undefined;
      }
      // Clamped, not refused: the slider already prevents this, and a typed value
      // that lands outside the range is better clamped than dropped.
      let next = value;
      if (control.min !== undefined) next = Math.max(control.min, next);
      if (control.max !== undefined) next = Math.min(control.max, next);
      return control.step === 1 ? Math.round(next) : next;
    }

    case 'toggle':
      return typeof raw === 'boolean' ? raw : typeof spec.defaultValue === 'boolean' ? spec.defaultValue : false;

    case 'text':
    case 'textarea':
      return typeof raw === 'string' ? raw : typeof spec.defaultValue === 'string' ? spec.defaultValue : '';

    case 'select':
    case 'alignment':
    case 'color':
    case 'icon':
      return typeof raw === 'string' ? raw : typeof spec.defaultValue === 'string' ? spec.defaultValue : '';

    case 'list': {
      if (!Array.isArray(raw)) {
        return Array.isArray(spec.defaultValue) ? [...spec.defaultValue] : [];
      }
      const items = raw
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.slice(0, LIST_ITEM_MAX_LENGTH));
      return control.maxItems === undefined ? items : items.slice(0, control.maxItems);
    }

    default: {
      const exhaustive: never = control;
      void exhaustive;
      return undefined;
    }
  }
}

/** Every icon name the picker offers, for the icon control. */
export const OFFERED_ICONS = ICON_NAMES;

/** The prop specs of a widget type, or an empty schema for an unknown type. */
export function propsForType(type: string): Readonly<Record<string, WidgetPropSpec>> {
  return widgetDefinition(type)?.props ?? {};
}