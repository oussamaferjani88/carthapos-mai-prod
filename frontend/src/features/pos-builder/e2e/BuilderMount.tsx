import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

// The same global skin + i18n bootstrap the real portal entry runs
// (`src/main.tsx`), so the builder renders as it does behind the flag.
import '@/index.css';
import '@/i18n/config';

import PosBuilderApp from '../PosBuilderApp';

/**
 * Playwright e2e harness for the POS builder.
 *
 * Served ONLY by the vite dev server at
 * `/src/features/pos-builder/e2e/builder-harness.html` — `vite build` still
 * builds just `index.html`, so this page has zero effect on production bundles
 * and the chunk budgets. It exists so a real browser can mount the REAL
 * `PosBuilderApp` (real layout, real pointers, real HTML5 drag & drop) without
 * driving the legacy portal wizard, which needs a backend.
 */
const root = document.getElementById('root');
if (!root) {
  throw new Error('[builder-e2e] #root missing in builder-harness.html');
}

// The top bar's back button calls useNavigate, so the harness needs a router.
createRoot(root).render(
  <MemoryRouter>
    <PosBuilderApp
      projectKey="e2e"
      onSave={() => {}}
      onPublish={() => {}}
    />
  </MemoryRouter>,
);