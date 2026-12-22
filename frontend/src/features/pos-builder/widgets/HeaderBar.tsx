import { cardStyle, mutedTextStyle, truncateStyle } from './styles';

/**
 * `header-bar` — business identity strip.
 *
 * Required and singleton: the POS always has one, so it is never removed and never
 * duplicated. At `minSize` (4 columns) the app title is dropped rather than
 * truncated to nothing, because a half-word reads worse than no word.
 *
 * The root is a `div`, not a `header`: `WidgetFrame` already provides the labelled
 * landmark, and a nested `banner` would add a second landmark for the same box.
 * Nor does it carry its own `sr-only` name — that would print the raw i18n key as
 * text, which is exactly what `noRawKeyInRender` forbids.
 */
export interface HeaderBarProps {
  readonly businessName: string;
  readonly appTitle: string;
  readonly showBusinessName: boolean;
  readonly showAppTitle: boolean;
  readonly align: 'left' | 'center' | 'right';
}

export function HeaderBar({
  businessName,
  appTitle,
  showBusinessName,
  showAppTitle,
  align,
}: HeaderBarProps) {
  const justify = align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end';

  const primary = showBusinessName ? businessName : appTitle;
  const secondary = showBusinessName && showAppTitle ? appTitle : '';

  return (
    <div
      style={{
        ...cardStyle(),
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--pb-gap)',
        justifyContent: justify,
        height: '100%',
      }}
    >
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <strong
          style={{
            ...truncateStyle,
            fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.15)',
            lineHeight: 1.2,
          }}
        >
          {primary}
        </strong>
        {/* Secondary line only survives while the box is wide enough for it. */}
        {secondary ? (
          <span
            className="@[26rem]:block hidden"
            style={{ ...mutedTextStyle(), ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.85)' }}
          >
            {secondary}
          </span>
        ) : null}
      </div>
      {showBusinessName ? (
        <span
          aria-hidden
          className="@[26rem]:hidden ml-auto hidden"
          style={{
            width: 'var(--pb-target)',
            height: 'var(--pb-target)',
            borderRadius: 'var(--pb-radius)',
            background: 'var(--pb-primary)',
            flexShrink: 0,
          }}
        />
      ) : null}
    </div>
  );
}