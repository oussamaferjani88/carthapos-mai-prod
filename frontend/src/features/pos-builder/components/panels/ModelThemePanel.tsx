import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { designStatus } from '../../designs/applyDesign';
import { DESIGNS } from '../../designs/registry';
import { THEME_PRESETS } from '../../templates/themePresets';
import { isDarkPalette } from '../../widgets/tokens';
import { ColorSwatches } from './ColorSwatches';
import { DesignGallery } from './DesignGallery';
import { Fold, FoldGroup } from './Fold';
import { useFolds } from './useFolds';
import { SectorTemplateList } from './TemplatesPanel';
import { ThemeGallery } from './ThemeGallery';
import { isPresetApplied } from './themeActions';
import { ThemePanel } from './ThemePanel';

type Appearance = 'light' | 'dark' | 'auto';
const APPEARANCES: readonly Appearance[] = ['light', 'dark', 'auto'];

/**
 * « Modèle et thème »: the whole look of the POS in one place, in three steps that
 * refine each other.
 *   1. Modèle: the STYLE (layout, block styles, menu frame, corners, type). Applying
 *      one keeps the colours.
 *   2. Thème: the COLOURS only (a palette recolours any model), with Clair / Sombre /
 *      Auto, saved with the document (`appearance`) and read by the POS.
 *   3. Vos couleurs: each colour of the theme, one by one.
 * At the bottom, a fresh start from the shop's trade (the sector templates).
 * One step is open at a time; a closed one shows what is chosen.
 */
export function ModelThemePanel() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const document = currentDocument(useBuilderState());
  // A theme that is itself dark is the dark mode: « Clair » has nothing to lighten.
  const darkTheme = isDarkPalette(document.tokens);
  const appearance: Appearance = darkTheme ? 'dark' : (document.appearance ?? 'light');

  const folds = useFolds('model');
  const model =
    DESIGNS.find((design) => designStatus(document, design) === 'applied') ??
    DESIGNS.find((design) => designStatus(document, design) === 'customised');
  const theme = THEME_PRESETS.find((preset) =>
    isPresetApplied(document.tokens, { ...preset, overrides: { color: preset.overrides.color } }),
  );

  const setAppearance = (value: Appearance) => {
    if (document.appearance !== value) dispatch({ type: 'appearance/set', appearance: value });
  };

  return (
    <div className="pbe-panel-scroll" data-testid="panel-model-theme">
      <h1 className="pbe-panel-title px-3 pt-2">{t('rail.templates')}</h1>
      <FoldGroup state={folds}>
      <Fold id="model" number={1} title={t('modelTheme.model')} value={model ? t(model.nameKey) : null} hint={t('modelTheme.modelHint')} testId="model-theme-model">
        <DesignGallery />
      </Fold>

      <Fold id="theme" number={2} title={t('modelTheme.theme')} value={theme ? t(`theme.presets.${theme.labelKey}`) : null} hint={t('modelTheme.themeHint')} testId="model-theme-theme">
        <div role="radiogroup" aria-label={t('modelTheme.appearance')} className="pbe-seg" data-testid="model-theme-appearance">
          {APPEARANCES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={appearance === value}
              disabled={darkTheme}
              data-testid={`appearance-${value}`}
              onClick={() => setAppearance(value)}
            >
              {t(`modelTheme.appearances.${value}`)}
            </button>
          ))}
        </div>
        {darkTheme ? <p className="text-[12px] text-[#5A6267]" data-testid="model-theme-dark-note">{t('modelTheme.darkTheme')}</p> : null}
        <ThemeGallery colorsOnly />
      </Fold>

      <Fold id="colors" number={3} title={t('modelTheme.colors')} hint={t('modelTheme.colorsHint')} testId="model-theme-colors">
        <ColorSwatches />
        <details className="pbe-disclosure" data-testid="model-theme-all-colors">
          <summary className="py-1 text-[12px] font-medium">{t('appearance.allColors')}</summary>
          <div className="pt-3">
            <ThemePanel part="colors" />
          </div>
        </details>
      </Fold>

      <Fold id="trade" title={t('modelTheme.trade')} hint={t('modelTheme.tradeHint')} testId="model-theme-trade">
        <SectorTemplateList />
      </Fold>
      </FoldGroup>
    </div>
  );
}
