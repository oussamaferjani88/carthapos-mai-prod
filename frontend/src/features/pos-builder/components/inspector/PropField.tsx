import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GripVertical, Trash2 } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import type { WidgetPropSpec } from '../../contract/widgetDefinition';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDesignTokens } from '../../store/selectors';
import { iconFor } from '../../widgets/icons';
import { KPI_TINT_OPTIONS, kpiTint, type KpiTint } from '../../widgets/styles';
import { iconsFor } from './cardOptions';
import {
  LIST_ITEM_MAX_LENGTH,
  OFFERED_ICONS,
  coercePropValue,
  rolesFor,
  validatePropValue,
  type PropIssue,
} from './inspectorModel';

/**
 * THE CONTROL GENERATOR.
 *
 * One component reads a `WidgetPropSpec` and renders the control that spec describes.
 * Nothing about a specific widget appears in this file: adding a prop to the registry
 * adds a row to the inspector, and a widget that has never been heard of gets its
 * form from the same place as one that has.
 *
 * WHY NATIVE CONTROLS. Every control here is a plain `<input>`, `<select>`,
 * `<textarea>` or `<button>`, not a Radix composite. That is a deliberate trade:
 * a composite widget gives nicer keyboard behaviour for free but needs pointer events
 * and a portal, neither of which jsdom has, so an inspector built on them could only
 * ever be verified by hand. Native controls are keyboard-complete on their own, are
 * reachable by role, and can be driven in a test with `fireEvent` — so the accessibility
 * claims in the tests are the same claims a screen reader makes.
 *
 * WHEN A VALUE IS COMMITTED, which differs per control and is the whole of the
 * coalescing design:
 *
 *   - Text and textarea DRAFT locally and commit on blur or Enter. Committing per
 *     keystroke would push one undo entry per character and make the history ring
 *     useless; committing on blur means one focus session is one edit, which is what
 *     a person means by "I changed that field".
 *   - A number's slider DEBOUNCES. One drag can fire dozens of change events, so they
 *     share a single gesture id and land as one history entry; the numeric field next
 *     to it commits immediately, because a typed number has no continuous phase.
 *   - Toggles, selects, colour roles, icons and list operations commit AT ONCE. There
 *     is no in-between state to coalesce.
 *
 * A gesture id is minted per interaction and then FORGOTTEN. Reusing one would be
 * worse than having none: `openCoalesceKey` is not reset by any other commit, so a
 * recycled id silently folds a later, unrelated edit into an earlier undo entry.
 *
 * INVALID INPUT NEVER REACHES THE STORE. Every commit runs through
 * `validatePropValue` first; on refusal nothing is dispatched, the draft is kept so
 * the user does not lose what they typed, and the reason is shown inline against the
 * field.
 */

export interface PropFieldProps {
  readonly name: string;
  readonly spec: WidgetPropSpec;
  /** The stored value, defaults already applied by the caller. */
  readonly value: unknown;
  /** Called with a value the document can hold, and a gesture id when continuous. */
  readonly onCommit: (name: string, value: unknown, gestureId?: string) => void;
  /** The card's type, for the icons that suit it. */
  readonly type?: string;
  /** What an empty text field stands for. */
  readonly placeholder?: string;
  /** Rendered as the field's hint text. */
  readonly help?: string;
}

/** Monotonic per-instance suffix for gesture ids. */
const isTint = (value: string): value is KpiTint => (KPI_TINT_OPTIONS as readonly string[]).includes(value);

let gestureSeq = 0;
function nextGestureId(): string {
  gestureSeq += 1;
  return `inspector-${gestureSeq}`;
}

/** How long a slider drag keeps extending the same history entry. */
const SLIDER_DEBOUNCE_MS = 400;
/** Up to this many whole numbers, a person picks one instead of sliding to it. */
const SHORT_RANGE = 6;
/** Up to this many choices, all of them show side by side. */
const FEW_OPTIONS = 4;
const SHORT_LABEL = 14;

export function PropField({ name, spec, value, onCommit, type = '', placeholder, help }: PropFieldProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tokens = useDesignTokens();
  const [allIcons, setAllIcons] = useState(false);
  const fieldId = useId();
  const helpId = `${fieldId}-help`;
  const errorId = `${fieldId}-error`;

  const label = t(`inspector.props.${spec.labelKey}`);
  const control = spec.control;

  // A rejected value is held here so the field can show it back instead of silently
  // reverting to what the store holds.
  const [draft, setDraft] = useState<string | null>(null);
  const [issue, setIssue] = useState<PropIssue | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureRef = useRef<string | null>(null);
  const pendingRef = useRef<{ value: unknown; gestureId: string } | null>(null);

  useEffect(
    () => () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    },
    [],
  );

  const fail = useCallback((next: unknown): boolean => {
    const verdict = validatePropValue(spec, next);
    if (verdict.status === 'ok') {
      setIssue(null);
      return false;
    }
    setIssue(verdict.issue);
    return true;
  }, [spec]);

  const commit = useCallback(
    (next: unknown, gestureId?: string) => {
      if (fail(next)) return;
      const coerced = coercePropValue(spec, next);
      if (coerced === undefined) {
        setIssue({ kind: 'unsupported-control' });
        return;
      }
      setDraft(null);
      onCommit(name, coerced, gestureId);
    },
    [fail, name, onCommit, spec],
  );

  /** A discrete change: validated and stored at once, no gesture. */
  const commitNow = useCallback(
    (next: unknown) => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      gestureRef.current = null;
      commit(next);
    },
    [commit],
  );

  /**
   * A continuous change: extends the open gesture and commits after a pause.
   *
   * The pending commit lives in a ref rather than in the timer closure, because
   * `flushContinuous` has to be able to fire it NOW — when the pointer comes up — and
   * a timer that gets cleared would take its payload with it.
   */
  const commitContinuous = useCallback(
    (next: unknown) => {
      if (fail(next)) return;
      const coerced = coercePropValue(spec, next);
      if (coerced === undefined) return;
      setDraft(null);
      gestureRef.current ??= nextGestureId();
      pendingRef.current = { value: coerced, gestureId: gestureRef.current };
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(flushContinuous, SLIDER_DEBOUNCE_MS);
    },
    // `flushContinuous` is stable for the life of the field, so it is safe to omit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fail, onCommit, spec],
  );

  /** Commits whatever the open gesture has accumulated, immediately. */
  const flushContinuous = useCallback(() => {
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = null;
    const pending = pendingRef.current;
    pendingRef.current = null;
    gestureRef.current = null;
    if (pending !== null) onCommit(name, pending.value, pending.gestureId);
  }, [name, onCommit]);

  const describedBy = [help ? helpId : null, issue ? errorId : null].filter(Boolean).join(' ');
  const invalid = issue !== null;

  /** The message for a refusal. `errors.*` exists for every issue kind. */
  const errorText = (current: PropIssue): string => {
    if (current.kind === 'unsupported-control') return t('inspector.errors.unsupportedControl');
    const template = t(`inspector.errors.${issueKey(current.kind)}`, { limit: current.limit ?? 0 });
    return template;
  };

  const shell = (children: React.ReactNode) => (
    <div
      // A switch sits at the end of its label's row; every other control goes under its label.
      className={control.kind === 'toggle' ? 'pbe-check flex-wrap' : 'pbe-field'}
      data-testid={`prop-${name}`}
      data-prop-control={control.kind}
    >
      <Label htmlFor={fieldId} className={control.kind === 'toggle' ? 'text-[15px] font-normal' : 'pbe-field-label'}>
        {label}
      </Label>
      {children}
      {help ? (
        <p id={helpId} className="basis-full text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
      {invalid ? (
        <p id={errorId} role="alert" className="basis-full text-xs text-destructive">
          {errorText(issue)}
        </p>
      ) : null}
    </div>
  );

  switch (control.kind) {
    case 'text': {
      const shown = draft ?? (typeof value === 'string' ? value : '');
      return shell(
        <Input
          id={fieldId}
          value={shown}
          maxLength={control.maxLength}
          placeholder={placeholder ?? control.placeholder}
          aria-invalid={invalid}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            // Validated live so the message appears while typing, but NOT committed.
            void fail(event.target.value);
          }}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(event.currentTarget.value);
            }
          }}
        />,
      );
    }

    case 'textarea': {
      const shown = draft ?? (typeof value === 'string' ? value : '');
      return shell(
        <Textarea
          id={fieldId}
          value={shown}
          rows={3}
          maxLength={control.maxLength}
          aria-invalid={invalid}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            void fail(event.target.value);
          }}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              commit(event.currentTarget.value);
            }
          }}
        />,
      );
    }

    case 'number': {
      const numeric = typeof value === 'number' ? value : Number(spec.defaultValue ?? 0);
      const shown = draft ?? String(numeric);
      const min = control.min;
      const max = control.max;
      const step = control.step ?? 1;
      if (step === 1 && min !== undefined && max !== undefined && max - min < SHORT_RANGE) {
        return shell(
          <div role="radiogroup" aria-label={label} className="pbe-seg pbe-seg-tight">
            {Array.from({ length: max - min + 1 }, (_, index) => min + index).map((choice) => (
              <button key={choice} type="button" role="radio" aria-checked={choice === numeric} onClick={() => commitNow(choice)}>
                {choice}
              </button>
            ))}
          </div>,
        );
      }
      return shell(
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="range"
              aria-label={t('inspector.controls.sliderFor', { label })}
              className="flex-1 accent-primary"
              min={min}
              max={max}
              step={step}
              value={shown === '' ? String(min ?? 0) : shown}
              disabled={min === undefined || max === undefined}
              onChange={(event) => commitContinuous(event.target.value)}
              // Flush on release and on keyboard release, so the canvas stops showing
              // a stale number the moment the interaction ends rather than 400ms after.
              onPointerUp={flushContinuous}
              onKeyUp={flushContinuous}
              onBlur={flushContinuous}
            />
            <Input
              id={fieldId}
              type="number"
              className="w-20"
              min={min}
              max={max}
              step={step}
              value={shown}
              aria-invalid={invalid}
              aria-describedby={describedBy === '' ? undefined : describedBy}
              onChange={(event) => {
                setDraft(event.target.value);
                void fail(event.target.value);
              }}
              onBlur={(event) => commitNow(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitNow(event.currentTarget.value);
                }
              }}
            />
          </div>
        </div>,
      );
    }

    case 'toggle': {
      const on = value === true;
      return shell(
        <button
          id={fieldId}
          type="button"
          role="switch"
          aria-checked={on}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          className={cn(
            'inline-flex h-5 w-9 items-center rounded-full border transition-colors',
            on ? 'bg-primary' : 'bg-muted',
          )}
          onClick={() => commitNow(!on)}
        >
          <span className={cn('block h-4 w-4 rounded-full bg-background transition-transform', on && 'translate-x-4')} />
        </button>,
      );
    }

    case 'select': {
      const options = control.options.map((option) => ({ value: option.value, text: t(option.labelKey) }));
      if (options.length === KPI_TINT_OPTIONS.length && options.every((option) => isTint(option.value))) {
        return shell(
          <div role="radiogroup" aria-label={label} className="pbe-dots">
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                className="pbe-dot"
                aria-checked={value === option.value}
                aria-label={option.text}
                title={option.text}
                style={{ background: option.value === 'primary' ? tokens.color.primary : kpiTint(option.value as KpiTint).fg }}
                onClick={() => commitNow(option.value)}
              />
            ))}
          </div>,
        );
      }
      if (options.length <= FEW_OPTIONS && options.every((option) => option.text.length <= SHORT_LABEL)) {
        return shell(
          <div role="radiogroup" aria-label={label} className="pbe-seg pbe-seg-wrap">
            {options.map((option) => (
              <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => commitNow(option.value)}>
                {option.text}
              </button>
            ))}
          </div>,
        );
      }
      return shell(
        <select
          id={fieldId}
          className="pbe-select"
          value={typeof value === 'string' ? value : ''}
          aria-invalid={invalid}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => commitNow(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
        </select>,
      );
    }

    case 'alignment': {
      return shell(
        <div role="radiogroup" aria-label={label} className="pbe-seg">
          {control.options.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={value === option}
              onClick={() => commitNow(option)}
            >
              {t(`inspector.alignment.${option}`)}
            </button>
          ))}
        </div>,
      );
    }

    case 'color': {
      const roles = rolesFor(control);
      const current = typeof value === 'string' ? value : roles[0] ?? 'primary';
      return shell(
        <div role="radiogroup" aria-label={label} className="pbe-dots">
          {roles.map((role) => (
            <button
              key={role}
              type="button"
              role="radio"
              className="pbe-dot"
              aria-checked={current === role}
              title={t(`inspector.roles.${role}`)}
              style={{ background: tokens.color[role] }}
              onClick={() => commitNow(role)}
            >
              <span className="sr-only">{t(`inspector.roles.${role}`)}</span>
            </button>
          ))}
        </div>,
      );
    }

    case 'icon': {
      const current = typeof value === 'string' ? value : '';
      const names = allIcons ? OFFERED_ICONS : iconsFor(type, current);
      return shell(
        <>
          <div role="radiogroup" aria-label={label} className="pbe-icons">
            {names.map((name) => {
              const Icon = iconFor(name);
              return (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={current === name}
                  aria-label={t('inspector.controls.iconNumber', { number: names.indexOf(name) + 1 })}
                  data-icon={name}
                  onClick={() => commitNow(name)}
                >
                  {Icon ? <Icon aria-hidden /> : null}
                </button>
              );
            })}
          </div>
          <button type="button" className="pbe-link" aria-expanded={allIcons} onClick={() => setAllIcons((open) => !open)}>
            {t(allIcons ? 'inspector.controls.fewerIcons' : 'inspector.controls.moreIcons')}
          </button>
        </>,
      );
    }

    case 'list': {
      const items = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
      const atLimit = control.maxItems !== undefined && items.length >= control.maxItems;
      return shell(
        <ul className="space-y-1">
          {items.map((item, index) => (
            <li key={`${index}-${item}`} className="flex items-center gap-1">
              <GripVertical aria-hidden className="h-3 w-3 text-muted-foreground" />
              <Input
                aria-label={t('inspector.controls.itemNumber', { number: index + 1 })}
                value={item}
                maxLength={LIST_ITEM_MAX_LENGTH}
                onChange={(event) => {
                  const next = [...items];
                  next[index] = event.target.value;
                  commitNow(next);
                }}
              />
              <button
                type="button"
                aria-label={t('inspector.controls.moveUp')}
                disabled={index === 0}
                className="rounded border px-1 text-xs disabled:opacity-40"
                onClick={() => commitNow(swap(items, index, index - 1))}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={t('inspector.controls.moveDown')}
                disabled={index === items.length - 1}
                className="rounded border px-1 text-xs disabled:opacity-40"
                onClick={() => commitNow(swap(items, index, index + 1))}
              >
                ↓
              </button>
              <button
                type="button"
                aria-label={t('inspector.controls.removeItem')}
                className="rounded border p-1"
                onClick={() => commitNow(items.filter((_, at) => at !== index))}
              >
                <Trash2 aria-hidden className="h-3 w-3" />
              </button>
            </li>
          ))}
          {items.length === 0 ? (
            <li className="text-xs text-muted-foreground">{t('inspector.controls.emptyList')}</li>
          ) : null}
          <li>
            <button
              type="button"
              className="w-full rounded-md border border-dashed px-2 py-1 text-xs"
              disabled={atLimit}
              onClick={() => commitNow([...items, ''])}
            >
              {t('inspector.controls.addItem')}
            </button>
          </li>
        </ul>,
      );
    }

    default: {
      // THE FALLBACK. A control kind this generator does not know is shown, labelled
      // and read-only — never dropped silently (the field would look unset) and never
      // thrown on (an unrecognised kind in a saved document must not break the panel).
      const shown =
        value === undefined || value === null
          ? '—'
          : Array.isArray(value)
            ? value.join(', ')
            : String(value);
      return shell(
        <p className="rounded-md border bg-muted/40 px-2 py-1 text-sm" data-testid={`prop-readonly-${name}`}>
          {shown}
        </p>,
      );
    }
  }

}

/** Swaps two entries, returning a new array. Out-of-range indexes are a no-op. */
function swap(items: readonly string[], from: number, to: number): string[] {
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  const moved = next[from] as string;
  next[from] = next[to] as string;
  next[to] = moved;
  return next;
}

/** Maps a refusal kind onto its `inspector.errors.*` key. */
function issueKey(kind: Exclude<PropIssue['kind'], 'unsupported-control'>): string {
  switch (kind) {
    case 'required':
      return 'required';
    case 'not-a-number':
      return 'notANumber';
    case 'not-an-integer':
      return 'notAnInteger';
    case 'below-minimum':
      return 'belowMinimum';
    case 'above-maximum':
      return 'aboveMaximum';
    case 'too-long':
      return 'tooLong';
    case 'not-an-option':
      return 'notAnOption';
    case 'not-a-role':
      return 'notARole';
    case 'not-an-icon':
      return 'notAnIcon';
    case 'not-a-list':
      return 'notAList';
    case 'list-too-long':
      return 'listTooLong';
    case 'list-item-too-long':
      return 'listItemTooLong';
    default: {
      const exhaustive: never = kind;
      void exhaustive;
      return 'unsupportedControl';
    }
  }
}