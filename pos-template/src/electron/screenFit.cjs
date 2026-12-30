/**
 * Small screens. The till's pages are drawn for at least 1200 x 720: on a smaller terminal
 * (1024 x 768) or a Windows display scale of 150 %, the whole window is shown a little
 * smaller, instead of cutting the ticket's words and pushing its payment keys off the screen.
 * The editor's « Compact » screen shows the same (`components/device/presets.ts`).
 */
const FIT = { width: 1200, height: 720 };
const SMALLEST = 0.6;

/** The zoom of a window whose content is `width` x `height`; 1 when the pages fit. */
function zoomFor(width, height) {
  if (!(width > 0) || !(height > 0)) return 1;
  const zoom = Math.min(1, width / FIT.width, height / FIT.height);
  return Math.max(SMALLEST, Math.floor(zoom * 100) / 100);
}

/** Keeps a window at the zoom its size asks for. */
function fitWindow(window) {
  const apply = () => {
    if (window.isDestroyed() || window.isMinimized()) return;
    const { width, height } = window.getContentBounds();
    const zoom = zoomFor(width, height);
    if (Math.abs(window.webContents.getZoomFactor() - zoom) > 0.001) window.webContents.setZoomFactor(zoom);
  };
  window.on('resize', apply);
  window.webContents.on('did-finish-load', apply);
}

module.exports = { FIT, zoomFor, fitWindow };
