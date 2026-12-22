import { createContext, useContext } from 'react';

/**
 * The design being previewed by HOVER (or keyboard focus) in the gallery.
 *
 * UI-only and OUTSIDE the builder store on purpose: the preview is rendered from
 * the design's own document in an isolated provider (`DesignPreviewOverlay`), so
 * hovering can never be undone, never marks the document dirty and never leaks
 * into what is saved.
 */
export interface DesignPreviewState {
  readonly previewId: string | null;
  readonly setPreviewId: (id: string | null) => void;
}

export const DesignPreviewContext = createContext<DesignPreviewState>({
  previewId: null,
  setPreviewId: () => undefined,
});
DesignPreviewContext.displayName = 'DesignPreviewContext';

export function useDesignPreview(): DesignPreviewState {
  return useContext(DesignPreviewContext);
}
