import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';

import type { Page } from '../../contract/layoutDocument';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';

const DEFAULT_GAP = 8;
const MAX_GAP = 48;
const GAPS = [['tight', 4], ['normal', DEFAULT_GAP], ['airy', 16]] as const;
/** A colour well fires on every pixel of a drag: one change is kept once the hand rests. */
const COLOR_REST_MS = 400;

/** The page being arranged: its name, the space between its cards, its background. */
export function PageSettings({ page }: { readonly page: Page }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const tokens = useDesignTokens();
  const gap = page.gridGap ?? DEFAULT_GAP;

  const [name, setName] = useState(page.name);
  const [exactGap, setExactGap] = useState(String(gap));
  const [issue, setIssue] = useState<string | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setName(page.name);
    setExactGap(String(gap));
    setIssue(null);
  }, [page.pageId, page.name, gap]);
  useEffect(() => () => {
    if (rest.current !== null) clearTimeout(rest.current);
  }, []);

  const save = (patch: Partial<Page>) => dispatch({ type: 'page/upsert', page: { ...page, ...patch } });

  const commitName = (raw: string) => {
    const next = raw.trim();
    const valid = next.length >= 1 && next.length <= 80;
    setName(valid ? next : page.name);
    setIssue(valid ? null : t('pageSettings.nameError'));
    if (valid && next !== page.name) save({ name: next });
  };
  const commitGap = (raw: string) => {
    const next = Number(raw);
    const valid = raw.trim() !== '' && Number.isInteger(next) && next >= 0 && next <= MAX_GAP;
    setExactGap(String(valid ? next : gap));
    setIssue(valid ? null : t('pageSettings.gapError', { max: MAX_GAP }));
    if (valid && next !== gap) save({ gridGap: next });
  };
  const onEnter = (commit: (value: string) => void) => (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    commit(event.currentTarget.value);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="inspector-page-settings">
      <label className="pbe-field">
        <span className="pbe-field-label">{t('pageSettings.name')}</span>
        <Input
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          onBlur={(event) => commitName(event.target.value)}
          onKeyDown={onEnter(commitName)}
        />
      </label>

      <div className="pbe-field">
        <span className="pbe-field-label">{t('pageSettings.gridGap')}</span>
        <div className="pbe-seg" role="radiogroup" aria-label={t('pageSettings.gridGap')}>
          {GAPS.map(([id, value]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={gap === value}
              data-testid={`page-gap-${id}`}
              onClick={() => {
                if (gap !== value) save({ gridGap: value });
              }}
            >
              {t(`pageSettings.gaps.${id}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="pbe-field">
        <span className="pbe-field-label">{t('pageSettings.background')}</span>
        <div className="pbe-dots">
          <button
            type="button"
            className="pbe-dot-auto"
            aria-pressed={page.background === undefined}
            aria-checked={page.background === undefined}
            role="radio"
            data-testid="page-background-theme"
            onClick={() => {
              if (rest.current !== null) clearTimeout(rest.current);
              if (page.background !== undefined) save({ background: undefined });
            }}
          >
            {t('styleTab.inherit')}
          </button>
          <label className="pbe-dot pbe-dot-custom" data-active={page.background === undefined ? undefined : 'true'} title={t('styleTab.customHex')}>
            <span aria-hidden style={page.background === undefined ? undefined : { background: page.background }}>
              {page.background === undefined ? '+' : ''}
            </span>
            <input
              type="color"
              aria-label={t('pageSettings.background')}
              value={(page.background ?? tokens.color.background).slice(0, 7)}
              onChange={(event) => {
                const next = event.target.value.toUpperCase();
                if (rest.current !== null) clearTimeout(rest.current);
                rest.current = setTimeout(() => save({ background: next }), COLOR_REST_MS);
              }}
            />
          </label>
        </div>
      </div>

      <details className="pbe-disclosure" data-testid="page-settings-more">
        <summary className="pbe-field-label">{t('frame.advanced')}</summary>
        <label className="pbe-field pt-3">
          <span className="pbe-field-label">{t('pageSettings.exactGap')}</span>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_GAP}
            value={exactGap}
            onChange={(event) => setExactGap(event.target.value)}
            onBlur={(event) => commitGap(event.target.value)}
            onKeyDown={onEnter(commitGap)}
          />
        </label>
      </details>

      <p role="status" aria-live="polite" className="text-[12px] text-destructive empty:hidden">{issue ?? ''}</p>
    </div>
  );
}
