import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRound } from 'lucide-react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useCanvasMode } from '../../store/selectors';
import { useDemo } from '../../demo/demoContext';
import { selectCurrentUser, selectUsers } from '../../demo/demoState';
import { SUPER_ADMIN_ID } from '../../demo/rbac';
import { usePreviewAccess } from '../canvas/previewAccess';
import { EDITOR_ROOT_CLASS } from '../shell/editorStyles';

/**
 * "Voir en tant que": runs the preview as one of the demo POS users (RBAC: their
 * pages, their landing page, their permissions), and pins an order type and a time
 * of day. The user lives in the demo session, so switching is UI-only too.
 *
 * A small button in the TOP BAR (shown only while previewing) that opens a popover.
 * It used to float over the canvas, where it sat on the POS header and hid its
 * chips; living in the top bar, nothing of it stays over the POS frame. Same
 * controls, same test ids, same UI-only `ui/setPreviewContext` dispatch: pinning is
 * never undoable and never marks the document dirty.
 */
export function PreviewAsBar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const mode = useCanvasMode();
  const [open, setOpen] = useState(false);
  const demo = useDemo();
  const access = usePreviewAccess();

  if (mode !== 'preview' || !demo) return null;

  const currentUser = selectCurrentUser(demo.state);
  const pinned = currentUser !== undefined && currentUser.id !== SUPER_ADMIN_ID;

  /** Switches the demo user and opens their landing page, in the demo and on the canvas. */
  const switchUser = (userId: string) => {
    const target = selectUsers(demo.state).find((user) => user.id === userId);
    const landing = target ? access.landingFor(target) : null;
    demo.dispatch({ type: 'rbac/switchUser', userId, landingPageId: landing });
    if (target?.active && landing) dispatch({ type: 'ui/setCurrentPage', pageId: landing });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost"
          aria-pressed={pinned}
          title={t('topbar.previewAs')}
          data-testid="preview-as-trigger"
        >
          <UserRound aria-hidden />
          <span>{t('topbar.previewAs')}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className={`${EDITOR_ROOT_CLASS} w-auto rounded-xl p-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)]`}
      >
        <div className="pbe-preview-as" data-testid="preview-as" role="group" aria-label={t('topbar.previewAs')}>
            <label className="flex items-center justify-between gap-3 text-[#5A6267]">
              {t('topbar.previewAsUser')}
              <select
                value={demo.state.currentUserId}
                data-testid="preview-as-user"
                onChange={(event) => switchUser(event.target.value)}
              >
                {selectUsers(demo.state).map((user) => (
                  <option key={user.id} value={user.id} disabled={!user.active}>
                    {user.active
                      ? `${user.name} — ${t(`roles.${user.role}`)}`
                      : `${user.name} — ${t('rbac.inactive')}`}
                  </option>
                ))}
              </select>
            </label>
        </div>
      </PopoverContent>
    </Popover>
  );
}
