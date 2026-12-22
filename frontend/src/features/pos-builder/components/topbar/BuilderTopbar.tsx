import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, History, Languages, MoreHorizontal, Pencil, Redo2, Search, Store, Undo2 } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useCanRedo, useCanUndo, useCanvasMode, useDesignTokens, useIsDirty } from '../../store/selectors';
import type { DevicePreset } from '../device/devicePreset';
import type { RightTabId } from '../rail/BuilderRail';
import { usePersistence } from '../../persistence/persistenceContext';
import {
  EDITOR_LANGUAGES,
  currentEditorLanguage,
  setEditorLanguage,
  type EditorLanguage,
} from '../../i18n/editorLanguage';

export type { DevicePreset } from '../device/devicePreset';

const DEVICES: readonly { id: DevicePreset; labelKey: string }[] = [
  { id: 'standard', labelKey: 'frame.till' },
  { id: 'compact', labelKey: 'frame.tablet' },
  { id: 'wide', labelKey: 'frame.large' },
];
/** The panels that are not the selected block, opened on the right from the "…" menu. */
const PANELS = [
  { id: 'history', icon: History },
  { id: 'shop', icon: Store },
] as const;

export interface BuilderTopbarProps {
  readonly device: DevicePreset;
  readonly onDeviceChange: (preset: DevicePreset) => void;
  /** Opens one of the "…" menu's panels on the right. */
  readonly onOpenPanel: (tab: RightTabId) => void;
  readonly onSave: () => void;
  readonly saving: boolean;
  /** Opens the command palette (also Ctrl/Cmd+K). */
  readonly onOpenCommands?: () => void;
  /** The back arrow; absent, it goes to the portal dashboard. */
  readonly onExit?: () => void;
}

/**
 * The top bar of the approved editor: back, the shop's name (edited in place, the Brand
 * section's 1-80 rule) over where you are and the save state; undo / redo, which screen,
 * « Essayer la caisse » and « Terminer le design ». The "…" menu holds what is not
 * drawing: search (Ctrl+K), history, the shop's details, the editor's language.
 */
export function BuilderTopbar({ onSave, saving, device, onDeviceChange, onOpenPanel, onOpenCommands, onExit }: BuilderTopbarProps) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const navigate = useNavigate();
  const dispatch = useBuilderDispatch();
  const dirty = useIsDirty();
  const tokens = useDesignTokens();
  const persistence = usePersistence();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const previewing = useCanvasMode() === 'preview';
  const [name, setName] = useState(tokens.business.name);

  useEffect(() => setName(tokens.business.name), [tokens.business.name]);

  const commitName = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setName(tokens.business.name);
      return;
    }
    setName(trimmed);
    if (trimmed === tokens.business.name) return;
    dispatch({ type: 'tokens/set', group: 'business', values: { ...tokens.business, name: trimmed } });
  };

  const handleSave = () => {
    if (persistence) {
      void persistence.publish();
      return;
    }
    onSave();
  };

  const isSaving = saving || (persistence?.saving ?? false);

  return (
    <header className="pbe-topbar" data-testid="builder-topbar">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          className="pbe-btn pbe-btn-secondary pbe-icon-btn"
          onClick={() => (onExit ? onExit() : navigate('/dashboard'))}
          title={t('topbar.back')}
          aria-label={t('topbar.back')}
        >
          <ArrowLeft aria-hidden />
        </button>
        <div className="flex min-w-0 flex-col">
        <input
          className="pbe-project-name"
          aria-label={t('topbar.projectName')}
          title={t('topbar.projectName')}
          data-testid="topbar-project-name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          onBlur={(event) => commitName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setName(tokens.business.name);
              event.currentTarget.blur();
            }
          }}
        />
        <span className="pbe-where">
          <span>{t('frame.subtitle')}</span>
          <span aria-hidden>·</span>
          <span
            className="pbe-status"
            role="status"
            aria-live="polite"
            data-dirty={dirty ? 'true' : undefined}
            data-testid="topbar-save-status"
          >
            {isSaving ? t('topbar.saving') : dirty ? t('topbar.unsavedStatus') : t('topbar.savedStatus')}
          </span>
        </span>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2">
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          disabled={!canUndo}
          onClick={() => dispatch({ type: 'history/undo' })}
          title={`${t('topbar.undo')} (Ctrl+Z)`}
          aria-label={t('topbar.undo')}
          aria-keyshortcuts="Control+Z"
          data-testid="toolbar-undo"
        >
          <Undo2 aria-hidden />
        </button>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn"
          disabled={!canRedo}
          onClick={() => dispatch({ type: 'history/redo' })}
          title={`${t('topbar.redo')} (Ctrl+Shift+Z)`}
          aria-label={t('topbar.redo')}
          aria-keyshortcuts="Control+Shift+Z"
          data-testid="toolbar-redo"
        >
          <Redo2 aria-hidden />
        </button>
        <div className="pbe-seg pbe-topbar-devices" role="group" aria-label={t('topbar.device')}>
          {DEVICES.map(({ id, labelKey }) => (
            <button key={id} type="button" aria-pressed={device === id} data-testid={`toolbar-device-${id}`} onClick={() => onDeviceChange(id)}>
              {t(labelKey)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="pbe-btn pbe-btn-secondary"
          aria-pressed={previewing}
          data-testid="topbar-try"
          title={previewing ? `${t('topbar.exitPreview')} (Esc)` : t('topbar.preview')}
          onClick={() => dispatch({ type: 'ui/setMode', mode: previewing ? 'edit' : 'preview' })}
        >
          {previewing ? <Pencil aria-hidden /> : null}
          <span>{previewing ? t('topbar.exitPreview') : t('topbar.preview')}</span>
        </button>
        <button
          type="button"
          className="pbe-btn pbe-btn-primary"
          onClick={handleSave}
          disabled={isSaving}
          data-testid="topbar-publish"
          title={t('topbar.save')}
        >
          <span>{isSaving ? t('topbar.saving') : t('topbar.save')}</span>
          {isSaving ? null : <ArrowRight aria-hidden />}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="pbe-btn pbe-btn-ghost pbe-icon-btn"
              aria-label={t('topbar.more')}
              title={t('topbar.more')}
              data-testid="topbar-more"
            >
              <MoreHorizontal aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="min-w-[180px] rounded-lg font-sans text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
          >
            {onOpenCommands ? (
              <DropdownMenuItem data-testid="topbar-commands" onSelect={onOpenCommands}>
                <Search className="me-2 h-4 w-4" aria-hidden />
                {t('frame.search')}
              </DropdownMenuItem>
            ) : null}
            {PANELS.map(({ id, icon: Icon }) => (
              <DropdownMenuItem key={id} data-testid={`more-${id}`} title={t(`rightRail.${id}Hint`)} onSelect={() => onOpenPanel(id)}>
                <Icon className="me-2 h-4 w-4" aria-hidden />
                {t(`rightRail.${id}`)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {/* The EDITOR's language (this screen). The generated POS's language is the
                Brand panel's "Language of the generated POS". */}
            <DropdownMenuLabel className="text-[12px] font-medium" title={t('editorLanguage.hint')}>
              <Languages className="me-2 inline h-4 w-4 align-text-bottom" aria-hidden />
              {t('editorLanguage.label')}
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={currentEditorLanguage(i18n.language)}
              onValueChange={(value) => void setEditorLanguage(value as EditorLanguage)}
            >
              {EDITOR_LANGUAGES.map((language) => (
                <DropdownMenuRadioItem
                  key={language}
                  value={language}
                  lang={language}
                  data-testid={`topbar-editor-language-${language}`}
                >
                  {t(`editorLanguage.${language}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
