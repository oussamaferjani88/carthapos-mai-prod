import { useActivePage, useCanvasMode, usePreviewMode } from '../../store/selectors';
import { isReadyMadePage } from '../panels/pageKinds';

import { EditableCanvas } from './EditableCanvas';
import { PreviewCanvas } from './PreviewCanvas';

/**
 * The canvas host: picks the editor or the preview, and nothing else.
 *
 * WHY THE SWITCH IS HERE AND NOT IN THE SHELL. Both canvases need the same
 * selectors, the same device frame and the same mount point, and the mode is the
 * only thing that differs between them. Putting the choice here means the shell
 * has one canvas slot and no `mode === 'edit' ? ... : ...` branch, and a caller
 * that forgets to switch gets the preview rather than a broken editor.
 *
 * WHY THE PREVIEW IS NOT A PROP OF `EditableCanvas`. The two renderers share no
 * code beyond `gridGeometry` and the token helpers, and merging them would mean
 * every preview render passed props only the editor uses. Keeping them separate
 * means the preview cannot accidentally grow a drag handle or a dispatch, which
 * is what makes it trustworthy as a "what the client sees" view.
 *
 * Only one is mounted at a time, so a drag in flight cannot leave a listener
 * attached to a hidden canvas.
 */

export function BuilderCanvas() {
  const canvasMode = useCanvasMode();
  const { pageId } = useActivePage();
  // The light/dark palette comes from the store (`ui/setPreviewMode`, owned by
  // the Theme panel): UI-only, scoped to the canvas frame, never a global class.
  const palette = usePreviewMode();
  return (
    <div className="relative flex h-full w-full flex-1 flex-col">
      {canvasMode === 'edit' && !isReadyMadePage(pageId) ? <EditableCanvas mode={palette} /> : <PreviewCanvas mode={palette} />}
    </div>
  );
}

export { EditableCanvas } from './EditableCanvas';
export { PreviewCanvas } from './PreviewCanvas';