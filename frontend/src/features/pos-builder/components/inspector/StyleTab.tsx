import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';

import type { ColorRole } from '../../contract/widgetDefinition';
import type { WidgetStyleOverride } from '../../contract/layoutDocument';
import { hexColorExtendedSchema, shadowIntensitySchema } from '../../contract/designTokens';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDesignTokens } from '../../store/selectors';
import { useGestureIds } from '../canvas/useGestureIds';

/**
 * The colours and the shape of one card, or of every selected card at once.
 *
 * `main` is what a shop owner reaches for: corners, background, text, shadow, each as
 * something to look at. `more` holds the exact values (colour codes, pixels, weight).
 *
 * A field left « Comme le thème » is stored as `undefined`, so a later theme change still
 * reaches the card. With several cards selected, a field they disagree on is « mixed » and
 * shows no choice until one is made for all.
 */
export interface StyleTabProps {
  readonly part: 'main' | 'more';
  readonly style: WidgetStyleOverride | undefined;
  readonly mixed: ReadonlySet<string>;
  readonly onCommit: (style: WidgetStyleOverride, gestureId: string) => void;
}

const SHAPES = [
  { id: 'theme', value: undefined, preview: 6, matches: (radius: number | undefined) => radius === undefined },
  { id: 'square', value: 0, preview: 0, matches: (radius: number | undefined) => radius !== undefined && radius <= 2 },
  {
    id: 'rounded',
    value: 12,
    preview: 6,
    matches: (radius: number | undefined) => radius !== undefined && radius > 2 && radius <= 16,
  },
  { id: 'veryRounded', value: 24, preview: 12, matches: (radius: number | undefined) => radius !== undefined && radius > 16 },
] as const;

const PIXEL_STEPS = [0, 2, 4, 6, 8, 12, 16, 20, 24].map(String);
const FONT_WEIGHT_STEPS = [300, 400, 500, 600, 700, 800].map(String);
const ALIGN_STEPS = ['left', 'center', 'right'] as const;
const SHADOW_STEPS = shadowIntensitySchema.options as readonly string[];

const INHERIT = '__inherit__';
const MIXED = '__mixed__';
const NUMBER_FIELDS: ReadonlySet<string> = new Set(['radius', 'padding', 'fontWeight']);
type ColorField = 'backgroundColor' | 'textColor';
/** The theme colours that make sense as a background and as a text. */
const ROLES: Readonly<Record<ColorField, readonly ColorRole[]>> = {
  backgroundColor: ['cardBackground', 'background', 'primary', 'secondary', 'accent', 'text'],
  textColor: ['text', 'muted', 'primary', 'secondary', 'accent', 'cardBackground'],
};
/** A colour well fires on every pixel of a drag: one change is kept once the hand rests. */
const COLOR_REST_MS = 300;

export function StyleTab({ part, style, mixed, onCommit }: StyleTabProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tokens = useDesignTokens();
  const nextGesture = useGestureIds();

  const patch = (field: keyof WidgetStyleOverride, value: string | number | undefined) =>
    onCommit({ ...(style ?? {}), [field]: value }, nextGesture());
  const unsettled = (field: keyof WidgetStyleOverride) => mixed.has(field) && style?.[field] === undefined;

  const colour = (field: ColorField) => {
    const value = style?.[field];
    const hex = typeof value === 'string' && value.startsWith('#') ? value : null;
    const isRole = typeof value === 'string' && hex === null;
    const roles = isRole && !ROLES[field].includes(value as ColorRole) ? [...ROLES[field], value as ColorRole] : ROLES[field];
    const label = t(`styleTab.${field}`);
    return (
      <div className="pbe-field" key={field}>
        <span className="pbe-field-label">{label}</span>
        <div className="pbe-dots" role="radiogroup" aria-label={label} data-testid={`style-${field}`}>
          <button
            type="button"
            role="radio"
            className="pbe-dot-auto"
            aria-checked={value === undefined && !unsettled(field)}
            data-testid={`style-${field}-inherit`}
            onClick={() => patch(field, undefined)}
          >
            {t('styleTab.inherit')}
          </button>
          {roles.map((role) => (
            <button
              key={role}
              type="button"
              role="radio"
              className="pbe-dot"
              aria-checked={value === role}
              aria-label={t(`inspector.roles.${role}`)}
              title={t(`inspector.roles.${role}`)}
              data-testid={`style-${field}-${role}`}
              style={{ background: tokens.color[role] }}
              onClick={() => patch(field, role)}
            />
          ))}
          <ColorWell
            label={t('styleTab.customHex')}
            value={hex}
            fallback={tokens.color[field === 'textColor' ? 'text' : 'cardBackground']}
            testId={`style-${field}-custom`}
            onPick={(next) => patch(field, next)}
          />
        </div>
      </div>
    );
  };

  const choices = (
    field: keyof WidgetStyleOverride,
    steps: readonly string[],
    label: string,
    display: (value: string) => string,
  ) => {
    const value = style?.[field];
    const current = unsettled(field) ? MIXED : value === undefined ? INHERIT : String(value);
    return (
      <label className="pbe-field" key={field}>
        <span className="pbe-field-label">{label}</span>
        <select
          className="pbe-select"
          value={current}
          data-testid={`style-${field}`}
          onChange={(event) => {
            const next = event.target.value;
            if (next === INHERIT) patch(field, undefined);
            else if (next !== MIXED) patch(field, NUMBER_FIELDS.has(field) ? Number(next) : next);
          }}
        >
          <option value={INHERIT}>{t('styleTab.inherit')}</option>
          {current === MIXED ? <option value={MIXED}>{t('styleTab.mixed')}</option> : null}
          {(current === MIXED || current === INHERIT || steps.includes(current) ? steps : [...steps, current]).map((step) => (
            <option key={step} value={step}>
              {display(step)}
            </option>
          ))}
        </select>
      </label>
    );
  };

  if (part === 'more') {
    return (
      <div className="pbe-simple" data-testid="style-more">
        {(['backgroundColor', 'textColor'] as const).map((field) => (
          <HexField
            key={field}
            label={t('styleTab.hexOf', { field: t(`styleTab.${field}`) })}
            value={style?.[field]}
            testId={`style-${field}-hex`}
            onPick={(next) => patch(field, next)}
          />
        ))}
        {choices('radius', PIXEL_STEPS, t('styleTab.radius'), (value) => `${value} px`)}
        {choices('padding', PIXEL_STEPS, t('styleTab.padding'), (value) => `${value} px`)}
        {choices('fontWeight', FONT_WEIGHT_STEPS, t('styleTab.fontWeight'), (value) => t(`styleTab.weights.${value}`, value))}
        {choices('textAlign', ALIGN_STEPS, t('styleTab.textAlign'), (value) => t(`styleTab.align.${value}`))}
      </div>
    );
  }

  const radius = typeof style?.radius === 'number' ? style.radius : undefined;
  return (
    <div className="pbe-simple" data-testid="style-tab">
      <div className="pbe-field">
        <span className="pbe-field-label">{t('styleTab.shape')}</span>
        <div className="pbe-shapes" role="radiogroup" aria-label={t('styleTab.shape')} data-testid="style-shape">
          {SHAPES.map((shape) => {
            const active = !unsettled('radius') && shape.matches(radius);
            return (
              <button
                key={shape.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`style-shape-${shape.id}`}
                onClick={() => {
                  // Re-picking the shape that is on must not round an exact value away.
                  if (!active) patch('radius', shape.value);
                }}
              >
                <span aria-hidden data-dashed={shape.id === 'theme' ? 'true' : undefined} style={{ borderRadius: shape.preview }} />
                {t(`styleTab.shapes.${shape.id}`)}
              </button>
            );
          })}
        </div>
      </div>
      {colour('backgroundColor')}
      {colour('textColor')}
      {choices('shadow', SHADOW_STEPS, t('styleTab.shadow'), (value) => t(`styleTab.shadowLevel.${value}`))}
    </div>
  );
}

/** The system colour picker, as one more swatch. */
function ColorWell({
  label,
  value,
  fallback,
  testId,
  onPick,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly fallback: string;
  readonly testId: string;
  readonly onPick: (hex: string) => void;
}) {
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (rest.current !== null) clearTimeout(rest.current);
  }, []);
  const shown = (value ?? fallback).slice(0, 7);
  return (
    <label className="pbe-dot pbe-dot-custom" data-active={value === null ? undefined : 'true'} title={label}>
      <span aria-hidden style={value === null ? undefined : { background: value }}>{value === null ? '+' : ''}</span>
      <input
        type="color"
        aria-label={label}
        data-testid={testId}
        value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : '#000000'}
        onChange={(event) => {
          const next = event.target.value.toUpperCase();
          if (rest.current !== null) clearTimeout(rest.current);
          rest.current = setTimeout(() => onPick(next), COLOR_REST_MS);
        }}
      />
    </label>
  );
}

/** An exact colour code, for a shop with a brand book. */
function HexField({
  label,
  value,
  testId,
  onPick,
}: {
  readonly label: string;
  readonly value: unknown;
  readonly testId: string;
  readonly onPick: (hex: string) => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const stored = typeof value === 'string' && value.startsWith('#') ? value : '';
  const [draft, setDraft] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  useEffect(() => {
    setDraft(null);
    setRejected(false);
  }, [stored]);

  const apply = (raw: string) => {
    const text = raw.trim();
    if (text === '' || text === stored) {
      setDraft(null);
      setRejected(false);
      return;
    }
    const parsed = hexColorExtendedSchema.safeParse(text);
    setRejected(!parsed.success);
    if (parsed.success) onPick(parsed.data);
  };

  return (
    <label className="pbe-field">
      <span className="pbe-field-label">{label}</span>
      <Input
        value={draft ?? stored}
        placeholder="#0F766E"
        data-testid={testId}
        aria-invalid={rejected || undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setRejected(false);
        }}
        onBlur={(event) => apply(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {rejected ? (
        <span className="text-[12px] text-destructive" role="alert" data-testid={`${testId}-rejected`}>
          {t('styleTab.rejected.hostile')}
        </span>
      ) : null}
    </label>
  );
}
