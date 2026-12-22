import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react';

import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from '../../store/actions';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useZoom } from '../../store/selectors';
import { PreviewAsBar } from './PreviewAsBar';

/**
 * Under the till, beside the hint: how it is LOOKED AT (zoom) and, while
 * trying, "view as". Undo, the screen, Try and Finish are in the top bar.
 */
export function BuilderToolbar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const zoom = useZoom();

  const setZoom = (next: number) =>
    dispatch({ type: 'ui/setZoom', zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next)) });

  return (
    <div role="toolbar" aria-label={t('shell.title')} className="pbe-toolbar" data-testid="builder-toolbar">
      <div className="pbe-zoom" role="group" aria-label={t('topbar.zoomLevel')}>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          aria-disabled={zoom <= MIN_ZOOM}
          aria-label={t('topbar.zoomOut')}
          title={t('topbar.zoomOut')}
          onClick={() => setZoom(zoom - ZOOM_STEP)}
        >
          <Minus aria-hidden />
        </button>
        <span className="pbe-zoom-value" data-testid="topbar-zoom" aria-label={t('topbar.zoomLevel')}>
          {zoom}%
        </span>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          aria-disabled={zoom >= MAX_ZOOM}
          aria-label={t('topbar.zoomIn')}
          title={t('topbar.zoomIn')}
          onClick={() => setZoom(zoom + ZOOM_STEP)}
        >
          <Plus aria-hidden />
        </button>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost"
          title={t('topbar.fit')}
          data-testid="topbar-fit"
          onClick={() => window.dispatchEvent(new Event('pb:fit'))}
        >
          {t('topbar.fit')}
        </button>
      </div>

      {/* Only while trying: pins the preview to a role / order type / time. */}
      <PreviewAsBar />
    </div>
  );
}
