import { useTranslation } from 'react-i18next';
import { Files, Maximize, Palette, PanelsTopLeft, ShoppingCart, Store, type LucideIcon } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';

/**
 * The five sections of the approved editor, in the order a shop owner meets them:
 * Modèle et thème, Marque, Mise en page (menu + blocks), Écran de caisse, Pages.
 * The settings of what is selected open on the right; history and the shop's
 * details are in the top bar's "…" menu.
 */
const RAIL_ITEMS = [
  { id: 'templates', icon: Palette },
  { id: 'appearance', icon: Store },
  { id: 'widgets', icon: PanelsTopLeft },
  { id: 'sale', icon: ShoppingCart },
  { id: 'pages', icon: Files },
] as const satisfies readonly { id: string; icon: LucideIcon }[];

export type RailItemId = (typeof RAIL_ITEMS)[number]['id'];

export const DEFAULT_RAIL_ITEM: RailItemId = 'templates';

/** What the right panel can show: the selected block, or one of the "…" menu's panels. */
export type RightTabId = 'block' | 'history' | 'shop';

export interface BuilderRailProps {
  readonly activeItem: RailItemId;
  /** Whether the left panel is showing `activeItem` right now. */
  readonly panelOpen: boolean;
  /** Clicking the active item while its panel is open collapses it (the shell decides). */
  readonly onItemClick: (id: RailItemId) => void;
  readonly onToggleFocus: () => void;
}

export function BuilderRail({ activeItem, panelOpen, onItemClick, onToggleFocus }: BuilderRailProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);

  return (
    <nav data-testid="builder-rail" aria-label={t('rail.label')} className="pbe-rail">
      {RAIL_ITEMS.map((item) => (
        <RailButton
          key={item.id}
          icon={item.icon}
          label={t(`rail.${item.id}`)}
          hint={t(`rail.${item.id}Hint`)}
          active={panelOpen && activeItem === item.id}
          testId={`rail-item-${item.id}`}
          onClick={() => onItemClick(item.id)}
        />
      ))}

      <button
        type="button"
        className="pbe-rail-item mt-auto"
        title={`${t('shell.focusToggle')} (\\)`}
        aria-label={t('shell.focusToggle')}
        aria-keyshortcuts={'\\'}
        data-testid="rail-focus-toggle"
        onClick={onToggleFocus}
      >
        <Maximize aria-hidden />
      </button>
    </nav>
  );
}

function RailButton({
  icon: Icon,
  label,
  hint,
  active,
  testId,
  onClick,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly hint: string;
  readonly active: boolean;
  readonly testId: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="pbe-rail-item"
      aria-pressed={active}
      aria-expanded={active}
      title={hint}
      data-testid={testId}
      onClick={onClick}
    >
      <Icon aria-hidden />
      <span className="pbe-rail-label">{label}</span>
    </button>
  );
}
