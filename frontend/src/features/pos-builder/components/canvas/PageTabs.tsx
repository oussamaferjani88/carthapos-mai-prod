import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { isModuleSetAvailable } from '../../registry/moduleIds';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { useActivePage, useCanvasMode } from '../../store/selectors';
import { SALES_PAGE_ID } from '../../templates/posPages';
import { pageDisplayName } from '../panels/pageDisplayName';
import { isPageShown, isReadyMadePage } from '../panels/pageKinds';
import { BAR_EDGES, tabsThatOverflow } from './tabsThatOverflow';

/**
 * The till's pages under the preview, one tap each, the till screen first. Looking at a
 * page is a VIEW change (`ui/setCurrentPage`): no unsaved mark, no undo entry. Pages whose
 * module the shop did not take are left out. While trying, the till's own menu navigates.
 * One line that never scrolls: what does not fit is behind « + 3 ».
 */
export function PageTabs() {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const active = useActivePage();
  const previewing = useCanvasMode() === 'preview';
  const bar = useRef<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = useState<readonly number[]>([]);

  const all = currentDocument(state).pages;
  const ids = all.map((page) => page.pageId);
  // The pages to arrange first, the till's finished screens after them.
  const rank = (pageId: string) => (pageId === SALES_PAGE_ID ? 0 : isReadyMadePage(pageId) ? 2 : 1);
  const pages = all
    .filter(
      (page) => isPageShown(page.pageId, ids) && isModuleSetAvailable(page.requiredModules ?? [], state.ui.enabledModules),
    )
    .sort((a, b) => rank(a.pageId) - rank(b.pageId));
  const names = pages.map((page) => pageDisplayName(page, t, i18n.language));
  const activeIndex = pages.findIndex((page) => page.pageId === active.pageId);
  const signature = names.join('|');

  const measure = useCallback(() => {
    const line = bar.current;
    const room = line?.parentElement?.clientWidth ?? 0;
    if (!line || room === 0) return;
    const tabs = [...line.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const hidden = tabs.map((tab) => tab.hidden);
    for (const tab of tabs) tab.hidden = false;
    const widths = tabs.map((tab) => {
      const style = getComputedStyle(tab);
      return tab.getBoundingClientRect().width + (Number.parseFloat(style.marginInlineStart) || 0) + 2;
    });
    // Back as React left them: it hides them itself on the next render.
    tabs.forEach((tab, index) => {
      tab.hidden = hidden[index]!;
    });
    const next = tabsThatOverflow(widths, room - BAR_EDGES, activeIndex);
    setOverflow((before) => (before.join() === next.join() ? before : next));
    // The names and the open page change the widths.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, activeIndex]);

  useLayoutEffect(() => {
    measure();
    const holder = bar.current?.parentElement;
    if (!holder || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(holder);
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [measure, previewing]);

  if (previewing) return null;

  const more = overflow.flatMap((index) => (pages[index] && index !== activeIndex ? [{ page: pages[index]!, name: names[index]! }] : []));
  const show = (pageId: string) => dispatch({ type: 'ui/setCurrentPage', pageId });

  return (
    <div className="pbe-page-tabs-holder">
    <div ref={bar} className="pbe-page-tabs" role="tablist" aria-label={t('frame.pageTabs')} data-testid="page-tabs">
      {pages.map((page, index) => (
        <button
          key={page.pageId}
          type="button"
          role="tab"
          aria-selected={page.pageId === active.pageId}
          data-testid={`page-tab-${page.pageId}`}
          data-ready-made={isReadyMadePage(page.pageId) ? 'true' : undefined}
          hidden={more.some((entry) => entry.page === page)}
          onClick={() => show(page.pageId)}
        >
          {names[index]}
        </button>
      ))}
      {more.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="pbe-page-more"
              aria-label={t('frame.morePages', { total: more.length })}
              title={t('frame.morePages', { total: more.length })}
              data-testid="page-tabs-more"
            >
              <Plus aria-hidden />
              {more.length}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="end"
            className="min-w-[180px] rounded-lg font-sans text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
          >
            {more.map(({ page, name }) => (
              <DropdownMenuItem key={page.pageId} data-testid={`page-more-${page.pageId}`} onSelect={() => show(page.pageId)}>
                {name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
    </div>
  );
}
