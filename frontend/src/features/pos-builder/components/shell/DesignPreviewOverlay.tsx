import { useEffect, useMemo } from 'react';

import { applyDesign } from '../../designs/applyDesign';
import { designById } from '../../designs/registry';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { usePreviewMode, useZoom } from '../../store/selectors';
import { PreviewCanvas } from '../canvas/PreviewCanvas';
import { BuilderDeviceFrame } from '../device/BuilderDeviceFrame';
import type { DevicePreset } from '../topbar/BuilderTopbar';

export interface DesignPreviewOverlayProps {
  readonly designId: string;
  readonly device: DevicePreset;
}

/** Keeps the isolated preview at the editor's zoom. */
function ZoomSync({ zoom }: { readonly zoom: number }) {
  const dispatch = useBuilderDispatch();
  useEffect(() => {
    dispatch({ type: 'ui/setZoom', zoom });
  }, [dispatch, zoom]);
  return null;
}

/**
 * The whole design, live, over the canvas while its card is hovered.
 *
 * Rendered from `applyDesign(current document, design)` inside its OWN
 * `BuilderProvider`: the editor's store is only READ, never written, so the
 * preview is not undoable, never dirties the document and disappears the moment
 * the card is left. It shows the page being edited, in the editor's zoom and
 * device, and ignores the pointer so the canvas underneath stays as it was.
 */
export function DesignPreviewOverlay({ designId, device }: DesignPreviewOverlayProps) {
  const state = useBuilderState();
  const zoom = useZoom();
  const palette = usePreviewMode();
  const design = designById(designId);
  const source = currentDocument(state);
  const document = useMemo(() => (design ? applyDesign(source, design) : null), [design, source]);
  if (!design || !document) return null;

  return (
    <div
      className="pbe-design-preview"
      data-testid="design-preview-overlay"
      data-design={designId}
      aria-hidden
    >
      <BuilderProvider
        key={designId}
        document={document}
        enabledModules={state.ui.enabledModules}
        currentPageId={document.pages.some((page) => page.pageId === state.ui.currentPageId) ? state.ui.currentPageId : null}
      >
        <ZoomSync zoom={zoom} />
        <BuilderDeviceFrame preset={device}>
          <PreviewCanvas mode={palette} />
        </BuilderDeviceFrame>
      </BuilderProvider>
    </div>
  );
}
