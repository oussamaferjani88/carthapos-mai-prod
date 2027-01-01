import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDemo, useDemoState } from '../../demo/demoContext';
import { selectCurrentUser } from '../../demo/demoState';
import { canAccessPage } from '../../demo/rbac';
import { usePreviewAccess } from '../canvas/previewAccess';
import { DemoProvider } from '../../demo/DemoProvider';
import { useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { useActivePage, useEffectiveTokens, usePreviewMode, useZoom } from '../../store/selectors';
import { tokenVariables } from '../../widgets/tokens';

import type { DevicePreset } from '../topbar/BuilderTopbar';
import { pageRadius, pageStyleAttributes, pageStyleOf } from '../../designs/pageStyles';
import { PosChromeShell, type ChromeData } from './chrome/PosChromeShell';
import { SIDEBAR_NAV_ITEMS } from './chrome/sidebarNav';
import { useLiveClock } from './chrome/useLiveClock';
import { FrameSizeContext, useFrameSize } from './frameSize';
import { PRESET_SIZES } from './presets';
import { shellOf, sideOf, type HeaderTone, type SidebarSide, type SidebarTone, type SidebarVariant } from '../../contract/shell';

/**
 * The terminal frame: the fixed POS shell plus the editable grid.
 *
 * The frame is a faithful copy of the generated POS shell (FIDELITY_SPEC §B).
 * Sidebar, header and footer are FIXED CHROME painted here, outside the editable
 * grid; the `children` (the canvas) fill only the content rectangle between them.
 * The chrome never appears in the document, the layers panel or a drag, because
 * nothing here writes to the store.
 *
 * PREVIEW IS LIVE. In edit mode the rail and the clock are an inert picture of
 * the shell. In preview the frame mounts a {@link DemoProvider} around the SAME
 * chrome, so the sidebar navigates the demo and the clock ticks — while the
 * builder document stays untouched (navigation is a UI-only action, see
 * `ui/setCurrentPage`). Edit mode renders exactly as before.
 *
 * ZOOM IS APPLIED BY ONE WRAPPER: a sizer div of `W*zoom/100` by `H*zoom/100`
 * containing the frame with `transform: scale(zoom/100)` and
 * `transform-origin: top left`. The chrome scales WITH the frame, so at 100% the
 * whole terminal is 1:1 and the grid area is exactly `gridAreaSize(W, H)`.
 */
export interface BuilderDeviceFrameProps {
  readonly preset: DevicePreset;
  readonly children?: ReactNode;
}

type FrameTokens = ReturnType<typeof useEffectiveTokens>;

export function BuilderDeviceFrame({ preset, children }: BuilderDeviceFrameProps) {
  const zoom = useZoom();
  const size = PRESET_SIZES[preset];
  const scale = zoom / 100;
  const sizerWidth = Math.round(size.width * scale);
  const sizerHeight = Math.round(size.height * scale);

  // The chrome is driven by the same tokens and licence the canvases preview, so
  // the shell can never disagree with the widgets it frames.
  const tokens = useEffectiveTokens();
  // The theme's variables for the whole terminal (header, menu, footer, page), light or
  // dark: without them only the blocks followed the theme.
  const palette = usePreviewMode();
  const variables = useMemo(() => tokenVariables(tokens, { mode: palette }), [tokens, palette]);
  const enabledModules = useBuilderState().ui.enabledModules;
  const mode = useBuilderState().ui.mode;
  const activePageId = useActivePage().pageId;
  // The shell (sidebar style) belongs to the document; absent means the rail.
  const document = currentDocument(useBuilderState());
  const shell = shellOf(document);
  // The pages that are not made of blocks follow the model, as in the till.
  const corners = pageRadius(document);
  const sidebar = shell.sidebar;
  const tone = shell.tone ?? 'brand';
  const side = sideOf(shell);
  const header = shell.header ?? 'light';
  // The shell hosts one demo for the editor (so "Voir en tant que" in the top
  // bar and the POS share a session); rendered alone, the frame mounts its own.
  const outerDemo = useDemo();

  return (
    // 24px around the frame (the Fit margin): keep in step with `FIT_PADDING`/`FIT_PADDING_Y` in `hooks/useAutoFit.ts`.
    <div className="flex min-h-full min-w-full items-center justify-center p-6">
      <div
        style={{
          width: sizerWidth,
          height: sizerHeight,
        }}
        data-testid="device-frame-sizer"
      >
        <div
          data-testid="device-frame"
          data-preset={preset}
          data-pb-sidebar={sidebar}
          data-pb-mode={palette}
          {...pageStyleAttributes(pageStyleOf(document))}
          style={{
            ...variables,
            ...(corners === null ? null : { '--pg-radius': `${corners}px` }),
            background: 'var(--pb-bg)',
            color: 'var(--pb-text)',
            fontFamily: 'var(--pb-font)',
            width: size.width,
            height: size.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className="flex overflow-hidden rounded-lg border shadow-lg"
        >
          <FrameSizeContext.Provider value={{ preset, width: size.width, height: size.height, sidebar }}>
            {mode === 'preview' ? (
              outerDemo ? (
                <PreviewFrameChrome tokens={tokens} enabledModules={enabledModules} sidebar={sidebar} tone={tone} side={side} header={header}>
                  {children}
                </PreviewFrameChrome>
              ) : (
                <DemoProvider initialPageId={activePageId}>
                  <PreviewFrameChrome tokens={tokens} enabledModules={enabledModules} sidebar={sidebar} tone={tone} side={side} header={header}>
                    {children}
                  </PreviewFrameChrome>
                </DemoProvider>
              )
            ) : (
              <EditFrameChrome
                tokens={tokens}
                enabledModules={enabledModules}
                activePageId={activePageId}
                sidebar={sidebar}
                tone={tone}
                side={side}
                header={header}
              >
                {children}
              </EditFrameChrome>
            )}
          </FrameSizeContext.Provider>
        </div>
      </div>
    </div>
  );
}

interface ChromeProps {
  readonly tokens: FrameTokens;
  readonly enabledModules: readonly string[];
  readonly sidebar: SidebarVariant;
  readonly tone: SidebarTone;
  readonly side: SidebarSide;
  readonly header: HeaderTone;
  readonly children?: ReactNode;
}

/**
 * The editor's chrome data: the document tokens; in Preview the live clock and the
 * demo's signed-in user (the reference admin otherwise).
 */
function chromeData(tokens: FrameTokens, now?: Date, user?: { readonly name: string; readonly role: string }): ChromeData {
  return {
    businessName: tokens.business.name,
    logo: tokens.business.logo || undefined,
    primaryColor: tokens.color.primary,
    footerText: tokens.business.footerText,
    now,
    user,
  };
}

/** Edit mode: an inert copy of the shell. No demo, no ticking. */
function EditFrameChrome({
  tokens,
  enabledModules,
  activePageId,
  sidebar,
  tone,
  side,
  header,
  children,
}: ChromeProps & { readonly activePageId: string }) {
  return (
    <PosChromeShell
      data={chromeData(tokens)}
      navigation={{ enabledModules, activeId: activePageId }}
      sidebar={sidebar}
      tone={tone}
      side={side}
      header={header}
    >
      {children}
    </PosChromeShell>
  );
}

/**
 * Preview mode: the shell drives the demo. Must render inside a
 * {@link DemoProvider} — it reads the demo state and dispatch.
 */
function PreviewFrameChrome({ tokens, enabledModules, sidebar, tone, side, header, children }: ChromeProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const demo = useDemoState();
  const access = usePreviewAccess();
  const clock = useLiveClock({ active: true });
  const user = selectCurrentUser(demo);
  // The labeled menu folded to its icons: the page is laid out in the wider area.
  const [menuClosed, setMenuClosed] = useState(false);
  const outer = useFrameSize();
  const folded = menuClosed && sidebar === 'labeled';
  const frame = useMemo(() => (outer && folded ? { ...outer, sidebar: 'rail' as const } : outer), [outer, folded]);

  // Only the reference pages the document actually contains are navigable; the
  // rest of the rail stays visible but inert (task A).
  const pageIds = currentDocument(useBuilderState()).pages.map((page) => page.pageId);
  // Resolve each rail item to the page it opens (`products` -> `stock`), then keep
  // only the destinations the document actually contains.
  const availablePageIds = SIDEBAR_NAV_ITEMS.map((item) => item.pageId ?? item.id).filter((id) =>
    pageIds.includes(id),
  );

  // RBAC: a destination the demo user cannot open (no Lecture) is not shown.
  const allowedNavIds = SIDEBAR_NAV_ITEMS.filter((item) => canAccessPage(user, item.id)).map((item) => item.id);

  return (
    <PosChromeShell
      data={chromeData(tokens, clock, user ? { name: user.name, role: t(`roles.${user.role}`) } : undefined)}
      navigation={{
        enabledModules,
        activeId: demo.currentPageId,
        onNavigate: access.navigate,
        availablePageIds,
        allowedIds: allowedNavIds,
      }}
      sidebar={sidebar}
      tone={tone}
      side={side}
      header={header}
      menuClosed={menuClosed}
      onMenuClosedChange={setMenuClosed}
    >
      <FrameSizeContext.Provider value={frame}>{children}</FrameSizeContext.Provider>
    </PosChromeShell>
  );
}
