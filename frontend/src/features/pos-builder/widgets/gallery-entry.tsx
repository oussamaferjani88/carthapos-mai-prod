import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { registerBuilderI18n } from '../i18n/register';
import { WidgetGallery } from './WidgetGallery';
import '../page-styles.css';
import '../fonts/fonts.css';

/**
 * DEV-ONLY entry point for the widget gallery: `pnpm gallery` serves this file
 * directly, and `vite dev --mode gallery` can too.
 *
 * It is a separate entry rather than a route in the builder, and that is the whole
 * point: the gallery must be reachable in development and absent from the
 * production bundle. Because it is never imported by `PosBuilderApp`, no
 * production chunk contains it and `gallery.prod.test.ts` asserts that.
 *
 * `pnpm preview` (a production build) serves this file too, and it renders the
 * gallery — but that is a developer running a local production build, not a
 * client, and the gallery route does not exist in `frontend/src`, so nothing on
 * the deployed site can reach it.
 */
const container = document.getElementById('root');
if (!container) throw new Error('[pos-builder] gallery entry needs #root');

registerBuilderI18n();

createRoot(container).render(
  <StrictMode>
    <WidgetGallery />
  </StrictMode>,
);