import { useMemo, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, Package2, Search } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { useActivePage, useCurrentBreakpoint } from '../../store/selectors';
import type { WidgetDefinition } from '../../contract/widgetDefinition';
import { WIDGET_DEFINITIONS } from '../../widgets/registry';
import { iconFor } from '../../widgets/icons';
import { addWidgetAction } from './addWidget';
import { isBlockOffered, isReadyMadePage } from './pageKinds';
import { ReadyMadeNote } from './ReadyMadeNote';
import {
  beginPaletteDrag,
  endPaletteDrag,
  PALETTE_DRAG_TYPE,
  paletteDragType,
} from '../canvas/paletteDragBus';
import {
  blockedReason,
  matchesQuery,
  paletteCategoryOf,
  PALETTE_CATEGORIES,
  type PaletteCategory,
} from './paletteModel';

/** What the panel needs to know about the current document to decide availability. */
const LONG_LIST = 12;

interface PaletteContext {
  readonly enabledModules: readonly string[];
  readonly presentTypes: ReadonlySet<string>;
}

/**
 * The widgets panel: the library a widget is dragged from.
 *
 * TWO WAYS TO ADD, ON PURPOSE. `dragstart` publishes the type on the palette bus
 * and the canvas makes room under the pointer; a plain CLICK puts the widget where its
 * kind belongs. The click path exists because a drag needs a pointer, and the
 * keyboard shortcut that duplicates a widget cannot be its only alternative — a
 * keyboard-only operator would otherwise have no way to add anything at all.
 *
 * WHY THE BUS AND NOT `dataTransfer`. See `paletteDragBus.ts`: `getData` is
 * unreadable during `dragover`, so the canvas could not size the droppable widget.
 * `dataTransfer` is still set, because a real drop needs it and a future native
 * drag source would read it.
 *
 * WHY BOTH PATHS GO THROUGH THE REDUCER. `widget/add` is the only way a widget
 * enters the document, so a click and a drop land in the same undo ring and meet
 * the same guardrails. A panel that mutated the document itself would let a click
 * bypass a refusal that a drag would have hit.
 */
export function WidgetsPanel({ bare = false }: { /** Inside a block that already has the title. */ readonly bare?: boolean } = {}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const page = useActivePage();
  const breakpoint = useCurrentBreakpoint();
  const [query, setQuery] = useState('');
  // A chip narrows the grid to one category; `all` keeps every group, with headings.
  const [category, setCategory] = useState<PaletteCategory | 'all'>('all');

  const enabledModules = state.ui.enabledModules;
  const presentTypes = useMemo(
    () => new Set(page.instances.map((instance) => instance.type)),
    [page.instances],
  );

  const context = useMemo(
    () => ({ enabledModules, presentTypes }),
    [enabledModules, presentTypes],
  );

  const offered = useMemo(
    () => WIDGET_DEFINITIONS.filter((definition) => isBlockOffered(page.pageId, definition.type)),
    [page.pageId],
  );
  // A short list needs neither a search nor filters.
  const long = offered.length > LONG_LIST;

  const groups = useMemo(() => {
    const visible = offered.filter((definition) =>
      matchesQuery(
        query,
        t(`palette.${definition.labelKey}`),
        t(`palette.${definition.descriptionKey}`),
      ),
    );
    return PALETTE_CATEGORIES.filter((entry) => category === 'all' || entry === category)
      .map((entry) => ({
        category: entry,
        definitions: visible.filter((definition) => paletteCategoryOf(definition) === entry),
      }))
      .filter((group) => group.definitions.length > 0);
  }, [query, t, category, offered]);

  const totalMatches = groups.reduce((sum, group) => sum + group.definitions.length, 0);

  const add = (definition: WidgetDefinition) => {
    dispatch(addWidgetAction(definition, { pageId: page.pageId, breakpoint }));
  };

  if (isReadyMadePage(page.pageId)) return <ReadyMadeNote />;

  return (
    <section className={bare ? 'flex flex-col gap-3' : 'flex h-full min-h-0 flex-col gap-3 p-3'} data-testid="panel-widgets">
      <header className="space-y-1">
        {bare ? null : <h2 className="text-[15px] font-semibold">{t('palette.title')}</h2>}
        <p className="text-[12px] text-[#5A6267]">{t('panels.widgetsHint')}</p>
      </header>

      {long ? (
        <>
          <label className="flex h-9 items-center gap-2 rounded-lg border border-[#E3E1DC] px-2">
            <Search aria-hidden className="size-4 shrink-0 opacity-60" />
            <span className="sr-only">{t('palette.search')}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('palette.search')}
              className="w-full bg-transparent text-[13px] outline-none"
            />
          </label>

          <div className="pbe-chips" role="group" aria-label={t('palette.categoriesLabel')}>
            {(['all', ...PALETTE_CATEGORIES] as const).map((entry) => (
              <button
                key={entry}
                type="button"
                className="pbe-chip"
                aria-pressed={category === entry}
                data-testid={`palette-chip-${entry}`}
                onClick={() => setCategory(entry)}
              >
                {entry === 'all' ? t('palette.allCategories') : t(`palette.categories.${entry}`)}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {totalMatches === 0 ? (
        <p className="text-xs text-muted-foreground" role="status">
          {t('palette.empty')}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {groups.map((group) => (
          <PaletteGroup
            key={group.category}
            category={group.category}
            definitions={group.definitions}
            onAdd={add}
            context={context}
          />
        ))}
      </div>
    </section>
  );
}

function PaletteGroup({
  category,
  definitions,
  onAdd,
  context,
}: {
  readonly category: PaletteCategory;
  readonly definitions: readonly WidgetDefinition[];
  readonly onAdd: (definition: WidgetDefinition) => void;
  readonly context: PaletteContext;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  // A block of a module the shop did not choose is not listed.
  const entries = definitions.filter((definition) => blockedReason(definition, context) !== 'module');
  if (entries.length === 0) return null;

  return (
    <div className="mb-4">
      <h3 className="pbe-section-title mb-2">{t(`palette.categories.${category}`)}</h3>
      <ul className="grid grid-cols-2 gap-2">
        {entries.map((definition) => (
          <PaletteEntry
            key={definition.type}
            definition={definition}
            blocked={blockedReason(definition, context)}
            onAdd={onAdd}
          />
        ))}
      </ul>
    </div>
  );
}

/**
 * One draggable entry.
 *
 * A blocked entry is not `disabled`: a disabled button cannot be focused, so a
 * keyboard operator could neither discover nor read WHY the widget is unavailable.
 * It stays focusable and carries the reason as visible text plus an accessible
 * description, and only the DRAG is refused.
 */
function PaletteEntry({
  definition,
  blocked,
  onAdd,
}: {
  readonly definition: WidgetDefinition;
  readonly blocked: 'module' | 'singleton' | null;
  readonly onAdd: (definition: WidgetDefinition) => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const label = t(`palette.${definition.labelKey}`);
  const description = t(`palette.${definition.descriptionKey}`);
  const Icon = iconFor(definition.icon) ?? Package2;
  const reason = blocked === null ? null : t(`palette.blocked.${blocked}`);

  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (blocked !== null) {
      // Refuse the DRAG, not the click: the entry stays usable for a click.
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData(PALETTE_DRAG_TYPE, definition.type);
    event.dataTransfer.setData('text/plain', definition.type);
    event.dataTransfer.effectAllowed = 'copy';
    // Published before the canvas can see any dragover.
    beginPaletteDrag(definition.type);
  };

  // WITHOUT THIS THE BUS NEVER CLEARS. `dragend` fires on the source for every
  // outcome that ends the gesture — a successful drop, a refused drop, a drag that
  // started outside the window, and Escape. Clearing on `drop` alone left the last
  // dragged type published, so the next pointer to enter the canvas was greeted
  // with a ghost of a widget the operator had already finished dragging.
  const onDragEnd = () => {
    // Scoped to THIS entry's type. A browser fires `dragend` on the source element,
    // and only one drag can be in flight, so the check is belt-and-braces — but it
    // means a dragend from an entry whose drag was refused can never tear down a
    // gesture that some other entry legitimately started.
    if (paletteDragType() === definition.type) endPaletteDrag();
  };

  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        draggable={blocked === null}
        // `undefined`, not `false`: React stringifies an explicit `aria-disabled={false}`
        // as the ATTRIBUTE `aria-disabled="false"`, which screen readers announce as a
        // disabled control. An absent attribute is the honest signal.
        aria-disabled={blocked === null ? undefined : true}
        aria-describedby={blocked === null ? undefined : `palette-block-${definition.type}`}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={() => {
          if (blocked === null) onAdd(definition);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (blocked === null) onAdd(definition);
        }}
        data-testid={`palette-entry-${definition.type}`}
        data-pb-blocked={blocked ?? undefined}
        // The reason doubles as the tooltip, so hovering a locked tile explains it.
        title={reason ?? description}
        className="pbe-tile cursor-grab"
      >
        <span className="pbe-tile-icon" aria-hidden>
          <Icon />
        </span>
        {blocked !== null ? <Lock aria-hidden className="pbe-tile-lock" /> : null}
        <span className="pbe-tile-name">{label}</span>
        <span className="pbe-tile-desc">{description}</span>
        {reason !== null ? (
          <span id={`palette-block-${definition.type}`} className="sr-only">
            {reason}
          </span>
        ) : null}
      </div>
    </li>
  );
}