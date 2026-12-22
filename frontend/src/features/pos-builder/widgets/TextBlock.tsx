import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { cardStyle, clampStyle, mutedTextStyle } from './styles';

/**
 * `text-block` — free-form copy (promo banner, allergen notice, shift note).
 *
 * The one widget whose default prop values are empty on purpose: the preview fills
 * them from the i18n namespace so a brand-new text block shows real words and the
 * operator can see how much fits, instead of two blank boxes.
 *
 * Body copy is clamped rather than clipped. Clamping fades the overflow instead of
 * cutting a word in half mid-line, and the `-webkit-line-clamp` property is the
 * only reliable cross-browser way to do it without measuring. The heading is
 * truncated, never dropped: it is what gives the block its role on the screen,
 * and the body is the part that gets the budget.
 */
export type TextLook = 'classic' | 'accent' | 'filled' | 'plain';

export interface TextBlockProps {
  readonly heading: string;
  readonly body: string;
  readonly align: 'left' | 'center' | 'right';
  readonly look?: TextLook;
}

/** How the note is set: on a card, with a coloured edge, filled with the main colour, or bare. */
const LOOKS: Readonly<Record<TextLook, CSSProperties>> = {
  classic: {},
  accent: { boxShadow: 'inset 6px 0 0 var(--pb-primary)', paddingInlineStart: 'calc(var(--pb-pad) + 10px)' },
  filled: { background: 'var(--pb-fill, var(--pb-primary))', borderColor: 'transparent', color: 'var(--pb-on-fill, var(--pb-on-primary, #FFFFFF))' },
  plain: { background: 'var(--pb-fill, transparent)', borderColor: 'transparent', boxShadow: 'none' },
};

export function TextBlock({ heading, body, align, look = 'classic' }: TextBlockProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const headingText = heading || t('widgets.textBlock.previewHeading');
  const bodyText = body || t('widgets.textBlock.previewBody');
  const textAlign = align === 'left' ? 'left' : align === 'center' ? 'center' : 'right';

  return (
    <div
      aria-label={headingText}
      data-pb-variant={look}
      style={{
        ...cardStyle({ textAlign }),
        ...LOOKS[look],
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: 4,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <h3
        className="m-0 w-full truncate"
        style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)', lineHeight: 1.25 }}
      >
        {headingText}
      </h3>
      <p
        className="m-0 w-full"
        style={{
          ...clampStyle(3),
          ...(look === 'filled' ? null : mutedTextStyle()),
          fontSize: 'calc(var(--pb-font-size) * 0.9)',
          lineHeight: 1.4,
        }}
      >
        {bodyText}
      </p>
    </div>
  );
}