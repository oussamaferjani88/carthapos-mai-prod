import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { isImageDataUri } from '../utils/brandUpload';
import { cardStyle } from './styles';

/**
 * `logo-image` — the client's uploaded logo.
 *
 * Singleton. When the Brand panel has uploaded a logo it travels as an IMAGE
 * data URI (`tokens.business.logo`) and is rendered through a plain `<img>`,
 * which cannot execute SVG markup the way an inlined SVG could. Without a logo
 * (or with any non-URI value, e.g. a legacy file path the builder cannot load),
 * it previews the INITIALS chip derived from the business name — the builder
 * must never fetch client assets, and a broken-image glyph in a canvas full of
 * otherwise-rendered widgets reads as a bug.
 *
 * `objectFit` drives the real element; for the chip it honors the prop by
 * changing the chip's own geometry so `cover` visibly differs from `contain`.
 */
export type LogoLook = 'classic' | 'plain' | 'round';

export interface LogoImageProps {
  readonly altText: string;
  readonly fit: 'contain' | 'cover';
  readonly initials: string;
  readonly logo?: string;
  readonly look?: LogoLook;
}

/** On a card, bare on the page, or in a circle. */
const LOOKS: Readonly<Record<LogoLook, CSSProperties>> = {
  classic: {},
  plain: { background: 'var(--pb-fill, transparent)', borderColor: 'transparent', boxShadow: 'none' },
  round: { width: 'auto', maxWidth: '100%', aspectRatio: '1', marginInline: 'auto', borderRadius: 999 },
};

export function LogoImage({ altText, fit, initials = 'CP', logo = '', look = 'classic' }: LogoImageProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const label = altText || t('widgets.logoImage.fallbackAlt');

  if (isImageDataUri(logo)) {
    return (
      <div
        role="img"
      data-pb-variant={look}
        aria-label={label}
        style={{
          ...cardStyle({ padding: 0 }),
        ...LOOKS[look],
          display: 'flex',
          minWidth: 0,
          height: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <img
          src={logo}
          alt=""
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: fit,
            borderRadius: 'inherit',
          }}
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      data-pb-variant={look}
      aria-label={label}
      style={{
        ...cardStyle({ padding: 0 }),
        ...LOOKS[look],
        display: 'flex',
        minWidth: 0,
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {fit === 'cover' ? (
        <span
          aria-hidden
          className="flex items-center justify-center"
          style={{
            width: '100%',
            height: '100%',
            background: 'var(--pb-primary)',
            color: 'var(--pb-on-primary, #FFFFFF)',
            fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 2)',
            fontWeight: 700,
            letterSpacing: 1,
            borderRadius: 'inherit',
          }}
        >
          {initials}
        </span>
      ) : (
        <span
          className="flex shrink-0 items-center justify-center"
          style={{
            width: 'var(--pb-target)',
            height: 'var(--pb-target)',
            borderRadius: 'var(--pb-radius)',
            background: 'var(--pb-primary)',
            color: 'var(--pb-on-primary, #FFFFFF)',
            fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.25)',
            fontWeight: 700,
          }}
        >
          {initials}
        </span>
      )}
    </div>
  );
}