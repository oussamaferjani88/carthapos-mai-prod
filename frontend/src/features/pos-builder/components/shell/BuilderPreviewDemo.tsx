import type { ReactNode } from 'react';

import { PreviewDemoHost } from '../../demo/DemoProvider';
import { useBuilderState } from '../../store/builderContext';
import { useActivePage, useCanvasMode } from '../../store/selectors';

/**
 * One demo session for the whole editor while previewing, so the top bar's
 * "Voir en tant que" and the POS frame act on the same users, pages and ticket.
 * In Edit mode it exposes no demo (RBAC exists only in Preview).
 */
export function BuilderPreviewDemo({ children }: { readonly children: ReactNode }) {
  const mode = useCanvasMode();
  const pageId = useActivePage().pageId;
  const enabledModules = useBuilderState().ui.enabledModules;
  return (
    <PreviewDemoHost active={mode === 'preview'} pageId={pageId} enabledModules={enabledModules}>
      {children}
    </PreviewDemoHost>
  );
}
