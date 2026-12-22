import { useTranslation } from 'react-i18next';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import {
  useActivePage,
  useCanvasMode,
  useCurrentBreakpoint,
  useDesignTokens,
} from '../../store/selectors';
import { THEME_PRESETS } from '../../templates/themePresets';
import { WIDGET_DEFINITIONS } from '../../widgets/registry';
import { useGestureIds } from '../canvas/useGestureIds';
import { addWidgetAction } from '../panels/addWidget';
import { isBlockOffered, isPageShown, isReadyMadePage } from '../panels/pageKinds';
import { blockedReason } from '../panels/paletteModel';
import { themeApplyActions } from '../panels/themeActions';
import type { DevicePreset } from '../topbar/BuilderTopbar';
import { EDITOR_ROOT_CLASS } from './editorStyles';
import { EDITOR_LANGUAGES, currentEditorLanguage, setEditorLanguage } from '../../i18n/editorLanguage';

const DEVICES: readonly { readonly id: DevicePreset; readonly labelKey: string }[] = [
  { id: 'compact', labelKey: 'topbar.deviceCompact' },
  { id: 'standard', labelKey: 'topbar.deviceStandard' },
  { id: 'wide', labelKey: 'topbar.deviceWide' },
];

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDeviceChange: (device: DevicePreset) => void;
  readonly onTogglePanels: () => void;
  readonly onPublish: () => void;
}

/**
 * Ctrl/Cmd+K: every editor action, typed. Each item dispatches exactly what the
 * matching button or shortcut dispatches (add = `addWidgetAction`, theme =
 * `themeApplyActions`, undo / redo / mode / page are the store's own actions),
 * so the palette is a faster route to existing behaviour, never a new one.
 */
export function CommandPalette({
  open,
  onOpenChange,
  onDeviceChange,
  onTogglePanels,
  onPublish,
}: CommandPaletteProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const editorLanguage = currentEditorLanguage(i18n.language);
  const page = useActivePage();
  const breakpoint = useCurrentBreakpoint();
  const mode = useCanvasMode();
  const tokens = useDesignTokens();
  const mintGestureId = useGestureIds();

  const run = (action: () => void) => () => {
    onOpenChange(false);
    action();
  };

  const presentTypes = new Set(page.instances.map((instance) => instance.type));
  const addable = WIDGET_DEFINITIONS.filter(
    (definition) =>
      !isReadyMadePage(page.pageId) &&
      isBlockOffered(page.pageId, definition.type) &&
      blockedReason(definition, { enabledModules: state.ui.enabledModules, presentTypes }) === null,
  );
  const all = currentDocument(state).pages;
  const pages = all.filter((entry) => isPageShown(entry.pageId, all.map((other) => other.pageId)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={`${EDITOR_ROOT_CLASS} max-w-[560px] overflow-hidden rounded-xl p-0 shadow-[0_8px_24px_rgba(0,0,0,0.12)]`}
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">{t('command.title')}</DialogTitle>
        <Command className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.04em] [&_[cmdk-item]]:rounded-lg [&_[cmdk-item]]:py-2 [&_[cmdk-item]]:text-[13px]">
          <CommandInput placeholder={t('command.placeholder')} data-testid="command-input" />
          <CommandList className="max-h-[380px]">
            <CommandEmpty>{t('command.empty')}</CommandEmpty>
            <CommandGroup heading={t('editorLanguage.label')}>
              {EDITOR_LANGUAGES.filter((language) => language !== editorLanguage).map((language) => (
                <CommandItem
                  key={language}
                  value={`${t('editorLanguage.label')} ${t(`editorLanguage.${language}`)}`}
                  data-testid={`command-editor-language-${language}`}
                  onSelect={run(() => void setEditorLanguage(language))}
                >
                  <span lang={language}>{t('editorLanguage.command', { name: t(`editorLanguage.${language}`) })}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading={t('command.groupActions')}>
              <CommandItem value={t('topbar.undo')} onSelect={run(() => dispatch({ type: 'history/undo' }))}>
                {t('topbar.undo')}
                <CommandShortcut>Ctrl+Z</CommandShortcut>
              </CommandItem>
              <CommandItem value={t('topbar.redo')} onSelect={run(() => dispatch({ type: 'history/redo' }))}>
                {t('topbar.redo')}
                <CommandShortcut>Ctrl+Shift+Z</CommandShortcut>
              </CommandItem>
              <CommandItem
                value={mode === 'preview' ? t('topbar.exitPreview') : t('topbar.preview')}
                data-testid="command-try"
                onSelect={run(() => dispatch({ type: 'ui/setMode', mode: mode === 'preview' ? 'edit' : 'preview' }))}
              >
                {mode === 'preview' ? t('topbar.exitPreview') : t('topbar.preview')}
                {mode === 'preview' ? <CommandShortcut>Esc</CommandShortcut> : null}
              </CommandItem>
              {DEVICES.map((device) => (
                <CommandItem
                  key={device.id}
                  value={t('command.device', { name: t(device.labelKey) })}
                  onSelect={run(() => onDeviceChange(device.id))}
                >
                  {t('command.device', { name: t(device.labelKey) })}
                </CommandItem>
              ))}
              <CommandItem
                value={t('command.zoomFit')}
                onSelect={run(() => window.dispatchEvent(new Event('pb:fit')))}
              >
                {t('command.zoomFit')}
              </CommandItem>
              <CommandItem value={t('shell.focusToggle')} onSelect={run(onTogglePanels)}>
                {t('shell.focusToggle')}
                <CommandShortcut>\</CommandShortcut>
              </CommandItem>
              <CommandItem value={t('topbar.save')} onSelect={run(onPublish)}>
                {t('topbar.save')}
              </CommandItem>
              {addable.map((definition) => {
                const name = t('command.addElement', { name: t(`palette.${definition.labelKey}`) });
                return (
                  <CommandItem
                    key={definition.type}
                    value={name}
                    data-testid={`command-add-${definition.type}`}
                    onSelect={run(() =>
                      dispatch(addWidgetAction(definition, { pageId: page.pageId, breakpoint })),
                    )}
                  >
                    {name}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup heading={t('command.groupNavigation')}>
              {pages.map((entry) => {
                const name = t('command.goToPage', { name: entry.name });
                return (
                  <CommandItem
                    key={entry.pageId}
                    value={name}
                    onSelect={run(() => dispatch({ type: 'page/activate', pageId: entry.pageId }))}
                  >
                    {name}
                  </CommandItem>
                );
              })}
              {THEME_PRESETS.map((preset) => {
                const name = t('command.applyTheme', { name: t(`theme.presets.${preset.labelKey}`) });
                return (
                  <CommandItem
                    key={preset.id}
                    value={name}
                    onSelect={run(() => {
                      for (const action of themeApplyActions(tokens, preset, mintGestureId())) dispatch(action);
                    })}
                  >
                    {name}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
