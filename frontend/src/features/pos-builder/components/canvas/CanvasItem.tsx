import { memo, type PointerEvent as ReactPointerEvent } from 'react';

import type { DesignTokens } from '../../contract/designTokens';
import type { Placement, WidgetInstance } from '../../contract/layoutDocument';
import { WidgetRenderer } from '../../widgets/WidgetRenderer';

import { placeStyle } from './cardGesture';

export interface CanvasItemProps {
  readonly instance: WidgetInstance;
  readonly placement: Placement;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly mode: 'light' | 'dark';
  readonly tokens: DesignTokens;
  readonly selected: boolean;
  readonly enabled: boolean;
  readonly label: string;
  readonly disabledLabel: string;
  /** Set when a visibility rule hides this card under the current context. */
  readonly hiddenLabel: string | undefined;
  /** The borders and corners that can be pulled (`e`, `s`, `se`…). */
  readonly handles: readonly string[];
  readonly onSelect: (id: string, additive: boolean) => void;
  readonly onPress: (event: ReactPointerEvent<HTMLDivElement>, id: string) => void;
  readonly onHandlePress: (event: ReactPointerEvent<HTMLElement>, id: string, handle: string) => void;
}

/** The drawing inside a card: not rendered again while cards only slide. */
const CardContent = memo(WidgetRenderer);

/** One card of the canvas. Memoised: during a drag only the cards whose box changes render. */
export const CanvasItem = memo(function CanvasItem({
  instance,
  placement,
  left,
  top,
  width,
  height,
  mode,
  tokens,
  selected,
  enabled,
  label,
  disabledLabel,
  hiddenLabel,
  handles,
  onSelect,
  onPress,
  onHandlePress,
}: CanvasItemProps) {
  const id = instance.instanceId;
  return (
    <div
      data-testid={`canvas-box-${id}`}
      data-pb-placement={`${placement.x},${placement.y},${placement.w},${placement.h}`}
      data-pb-selected={selected ? 'true' : undefined}
      data-pb-locked={placement.locked === true ? 'true' : undefined}
      data-pb-visibility={hiddenLabel ? 'hidden' : undefined}
      className="pb-card"
      style={placeStyle({ left, top, width, height })}
      // On press rather than on click, so a card is selected the moment it is picked up.
      onPointerDown={(event) => onPress(event, id)}
      // Pictures inside a card have a native drag of their own.
      onDragStart={(event) => event.preventDefault()}
      tabIndex={0}
      role="option"
      aria-selected={selected ? true : undefined}
      aria-label={enabled ? label : `${label} — ${disabledLabel}`}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(id, event.shiftKey);
        }
      }}
    >
      <div className="pb-card-body">
        <CardContent
          instance={instance}
          tokens={tokens}
          mode={mode}
          enabled={enabled}
          label={label}
          disabledLabel={disabledLabel}
        />
      </div>
      {hiddenLabel ? (
        <span className="pb-hidden-badge" data-testid={`visibility-badge-${id}`}>
          {hiddenLabel}
        </span>
      ) : null}
      {selected ? <div className="pb-selection" data-testid={`canvas-selection-${id}`} /> : null}
      {handles.map((handle) => (
        <span
          key={handle}
          className="pb-handle"
          data-edge={handle}
          data-testid={`canvas-handle-${id}-${handle}`}
          onPointerDown={(event) => onHandlePress(event, id, handle)}
          aria-hidden
        />
      ))}
    </div>
  );
});
