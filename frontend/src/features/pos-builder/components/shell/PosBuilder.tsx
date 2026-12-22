import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { registerBuilderI18n, POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { applyStoredEditorLanguage } from '../../i18n/editorLanguage';
import { BuilderRail, DEFAULT_RAIL_ITEM, type RailItemId, type RightTabId } from '../rail/BuilderRail';
import { BuilderTopbar, type DevicePreset } from '../topbar/BuilderTopbar';
import { BuilderToolbar } from '../topbar/BuilderToolbar';
import { PageTabs } from '../canvas/PageTabs';
import { isReadyMadePage } from '../panels/pageKinds';
import { BuilderPanel } from '../panels/BuilderPanel';
import type { AppearanceSection } from '../panels/AppearancePanel';
import { RightPanel } from '../panels/RightPanel';
import { BuilderCanvas } from '../canvas/BuilderCanvas';
import { SelectionToolbar } from '../canvas/SelectionToolbar';
import { useCanvasGesture } from '../canvas/useCanvasGesture';
import { BuilderDeviceFrame } from '../device/BuilderDeviceFrame';
import { useBuilderDispatch } from '../../store/builderContext';
import { useActivePage, useCanvasMode, useSelectedInstanceIds } from '../../store/selectors';
import { BuilderPreviewDemo } from './BuilderPreviewDemo';
import { usePersistence } from '../../persistence/persistenceContext';
import { INSPECTOR_OVERLAY_BREAKPOINT_PX, useIsWideViewport, useMinWidth } from './useIsWideViewport';
import { useAutoFit } from '../../hooks/useAutoFit';
import { GuardrailToaster } from './GuardrailToaster';
import { PanelDrawer } from './PanelDrawer';
import { CommandPalette } from './CommandPalette';
import { WelcomeCard } from './WelcomeCard';
import { DesignPreviewOverlay } from './DesignPreviewOverlay';
import { DesignPreviewContext } from '../../designs/designPreview';
import { welcomeStorageKey } from './welcomeStorage';
import { EDITOR_ROOT_CLASS, injectEditorStyles } from './editorStyles';
import { isCommandShortcut, isFocusShortcut } from './focusShortcut';
import { PersistenceUI } from '../../persistence/PersistenceUI';

registerBuilderI18n();

export interface PosBuilderProps {
  readonly onSave?: () => void;
  /**
   * True when the project opened with no saved layout (no draft, no stored
   * `layoutDocument`): the welcome card is offered once.
   */
  readonly firstRun?: boolean;
  /** Namespaces the welcome card's "dismissed" flag per project. */
  readonly projectKey?: string;
  /** The top bar's back arrow (absent: back to the portal dashboard). */
  readonly onExit?: () => void;
}

/**
 * The editor shell, Figma-style:
 *
 * - top bar: back, name, save state, search, Continue;
 * - LEFT rail + panel: the design tools (templates, identity, sale screen,
 *   pages, dashboard, blocks);
 * - the canvas, with a floating bar under it (undo / redo, device, zoom, free
 *   mode, view-as, Try);
 * - RIGHT panel + rail: the selected block, layers, history, shop settings.
 *
 * LAYOUT STATE IS LOCAL UI STATE. Which panel or tab is open, focus mode, a
 * dismissed side, the command palette and the welcome card never touch the
 * builder store: not undoable, not persisted (bar the welcome flag), never dirty.
 *
 * >= 1440px both sides dock beside the canvas. 1280-1439px (laptops) they take
 * turns, so neither ever covers the canvas. < 1280px both become drawers.
 */
export function PosBuilderShell({ onSave, firstRun = false, projectKey = 'unsaved', onExit }: PosBuilderProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  // The editor's own language preference (Top bar "…" → Editor language), per browser.
  useEffect(() => applyStoredEditorLanguage(), []);
  const dispatch = useBuilderDispatch();
  const persistence = usePersistence();
  const isWide = useIsWideViewport();
  const roomy = useMinWidth(INSPECTOR_OVERLAY_BREAKPOINT_PX);
  // A new shop starts on its templates; a returning one on its identity.
  const [activeItem, setActiveItem] = useState<RailItemId>(firstRun ? 'templates' : DEFAULT_RAIL_ITEM);
  const [rightTab, setRightTab] = useState<RightTabId>('block');
  // Docked open where both sides fit beside the till; elsewhere it opens on a selection.
  const [rightOpen, setRightOpen] = useState(roomy);
  // Open by default where it fits beside the canvas; on a narrow screen it would
  // cover the canvas on arrival, so it waits to be asked for.
  const [leftOpen, setLeftOpen] = useState(isWide);
  const [focusMode, setFocusMode] = useState(false);
  const [dismissedSelection, setDismissedSelection] = useState<string | null>(null);
  const [device, setDevice] = useState<DevicePreset>('standard');
  const [saving, setSaving] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // The design hovered in the gallery: previewed over the canvas, never stored.
  const [designPreviewId, setDesignPreviewId] = useState<string | null>(null);
  const designPreview = useMemo(
    () => ({ previewId: designPreviewId, setPreviewId: setDesignPreviewId }),
    [designPreviewId],
  );
  const [appearanceFocus, setAppearanceFocus] = useState<{ section: AppearanceSection; nonce: number } | null>(
    null,
  );
  const mode = useCanvasMode();
  const page = useActivePage();
  const selectedIds = useSelectedInstanceIds();
  useAutoFit(device);

  useLayoutEffect(() => injectEditorStyles(), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isCommandShortcut(event)) {
        event.preventDefault();
        setPaletteOpen((value) => !value);
        return;
      }
      if (!isFocusShortcut(event)) return;
      event.preventDefault();
      setFocusMode((value) => !value);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectionKey = selectedIds.join('|');

  // A drawer dismissed for one selection must not stay shut for the next one.
  useEffect(() => {
    if (selectionKey === '') setDismissedSelection(null);
    // Selecting a block always shows that block on the right.
    else setRightTab('block');
  }, [selectionKey]);
  const leftVisible = leftOpen && !focusMode;
  const wantsBlock = selectedIds.length > 0 && dismissedSelection !== selectionKey;
  const wantsInspector = mode === 'edit' && !focusMode && (rightOpen || wantsBlock);

  // NEVER CHANGE THE LAYOUT UNDER A POINTER. Pressing an unselected widget selects
  // it; if that slid the docked inspector in, the canvas would narrow and the frame
  // re-centre DURING the drag that press starts, so the grid moved under a widget
  // still held by the cursor and it landed a column or more away. While a press on
  // the canvas is held, the inspector keeps the state it had; it follows the
  // selection once the pointer is released.
  const canvasGesture = useCanvasGesture();
  const [settledInspector, setSettledInspector] = useState(wantsInspector);
  useEffect(() => {
    if (!canvasGesture) setSettledInspector(wantsInspector);
  }, [canvasGesture, wantsInspector]);
  const inspectorVisible = canvasGesture ? settledInspector : wantsInspector;

  // Laptop widths (1280–1439 px, e.g. 1366): both side panels plus the canvas do not
  // fit, and a floating inspector hid the very block being edited. There the two side
  // panels take turns: the inspector docks and the left panel steps aside while a block
  // is selected, and comes back when the selection is cleared.
  const sidesTakeTurns = isWide && !roomy;
  const leftShown = leftVisible && !(sidesTakeTurns && inspectorVisible);

  const openPanel = (id: RailItemId) => {
    setFocusMode(false);
    // Asking for a left panel while the inspector holds the side: the inspector yields.
    if (sidesTakeTurns && inspectorVisible) closeRight();
    setActiveItem(id);
    setLeftOpen(true);
  };

  const handleRailClick = (id: RailItemId) => {
    if (!focusMode && id === activeItem && leftShown) {
      setLeftOpen(false);
      return;
    }
    openPanel(id);
  };

  function closeRight() {
    setRightOpen(false);
    if (selectionKey !== '') setDismissedSelection(selectionKey);
  }

  const openRight = (tab: RightTabId) => {
    setFocusMode(false);
    setRightTab(tab);
    setRightOpen(true);
    if (dismissedSelection === selectionKey) setDismissedSelection(null);
  };

  const openAppearance = (section: AppearanceSection) => {
    // Themes live in « Modèle et thème » now; the brand stays in « Marque ».
    if (section === 'themes') {
      openPanel('templates');
      return;
    }
    openPanel('appearance');
    setAppearanceFocus({ section, nonce: Date.now() });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (onSave) await onSave();
    } finally {
      setSaving(false);
    }
  };

  const publish = () => {
    if (persistence) {
      void persistence.publish();
      return;
    }
    void handleSave();
  };

  const panel = (
    <BuilderPanel item={activeItem} appearanceFocus={appearanceFocus} onEditBlock={() => openRight('block')} />
  );
  const inspector = <RightPanel tab={rightTab} onClose={closeRight} />;

  return (
    <DesignPreviewContext.Provider value={designPreview}>
    {/* One demo session for the whole editor while previewing: the top bar's
        "Voir en tant que" and the POS frame act on the same users and page. */}
    <BuilderPreviewDemo>
    <div
      className={`${EDITOR_ROOT_CLASS} flex h-full w-full flex-col`}
      data-testid="builder-root"
      data-pb-focus={focusMode ? 'true' : undefined}
    >
      <GuardrailToaster />
      <PersistenceUI />
      <BuilderTopbar device={device} onDeviceChange={setDevice} onOpenPanel={openRight} onSave={handleSave} saving={saving} onOpenCommands={() => setPaletteOpen(true)} onExit={onExit} />
      <div className="pbe-body">
        <BuilderRail
          activeItem={activeItem}
          panelOpen={leftShown}
          onItemClick={handleRailClick}
          onToggleFocus={() => setFocusMode((value) => !value)}
        />

        {isWide ? (
          <aside
            className="pbe-side pbe-side-left"
            data-state={leftShown ? 'open' : 'closed'}
            data-testid="builder-left-panel"
            aria-label={t(`rail.${activeItem}`)}
            aria-hidden={leftShown ? undefined : true}
          >
            {leftShown ? <div className="pbe-side-inner">{panel}</div> : null}
          </aside>
        ) : (
          <PanelDrawer side="left" open={leftVisible} onOpenChange={setLeftOpen} title={t(`rail.${activeItem}`)}>
            {panel}
          </PanelDrawer>
        )}

        <main className="pbe-canvas-area" data-testid="builder-canvas-area">
          <div className="pbe-canvas-viewport" data-testid="builder-canvas-viewport">
            <BuilderDeviceFrame preset={device}>
              <BuilderCanvas />
            </BuilderDeviceFrame>
          </div>
          {designPreviewId && mode === 'edit' ? (
            <DesignPreviewOverlay designId={designPreviewId} device={device} />
          ) : null}
          <SelectionToolbar />
          {firstRun && mode === 'edit' ? (
            <WelcomeCard
              storageKey={welcomeStorageKey(projectKey)}
              onThemes={() => openAppearance('themes')}
              onBrand={() => openAppearance('brand')}
              onTry={() => dispatch({ type: 'ui/setMode', mode: 'preview' })}
            />
          ) : null}
          <footer className="pbe-underbar">
            <PageTabs />
            <div className="pbe-underbar-row">
              <p className="pbe-hint">{mode === 'edit' ? t(isReadyMadePage(page.pageId) ? 'pagesSection.readyMadeHint' : 'frame.hint') : null}</p>
              <BuilderToolbar />
            </div>
          </footer>
        </main>

        {isWide ? (
          <aside
            className="pbe-side pbe-side-right"
            data-state={inspectorVisible ? 'open' : 'closed'}
            data-testid="builder-inspector-panel"
            aria-label={t('shell.rightPanel')}
            aria-hidden={inspectorVisible ? undefined : true}
          >
            {inspectorVisible ? <div className="pbe-side-inner">{inspector}</div> : null}
          </aside>
        ) : (
          <PanelDrawer
            side="right"
            open={inspectorVisible}
            onOpenChange={(open) => {
              if (!open) closeRight();
            }}
            title={t(`rightRail.${rightTab}`)}
          >
            {inspector}
          </PanelDrawer>
        )}
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onDeviceChange={setDevice}
        onTogglePanels={() => setFocusMode((value) => !value)}
        onPublish={publish}
      />
    </div>
    </BuilderPreviewDemo>
    </DesignPreviewContext.Provider>
  );
}

export function PosBuilder({ onSave }: PosBuilderProps) {
  return <PosBuilderShell onSave={onSave} />;
}

export default PosBuilder;
