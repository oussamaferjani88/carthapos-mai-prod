/**
 * `spacer` — deliberate empty space, for keeping a layout from feeling crowded.
 *
 * Renders an invisible region: an operator looking at a preview should see a gap,
 * and a screen reader should skip the gap rather than announce it. The one visible
 * affordance is a dashed outline, which is `aria-hidden` — the frame's own
 * accessible name is what a screen reader announces, so a nested label here would
 * only duplicate it (and, when the namespace is missing, print a raw key).
 *
 * It is still a widget in the registry (draggable, resizable, has min/max) so a
 * layout can be tuned with it — it is the cheapest way to make a 12-column grid
 * feel intentional.
 */
export interface SpacerProps {
  /** Reveal the outline. Off outside the builder so a generated POS shows nothing. */
  readonly showOutline: boolean;
}

export function Spacer({ showOutline }: SpacerProps) {
  return (
    <div
      role="presentation"
      aria-hidden={showOutline ? undefined : true}
      data-testid="widget-spacer"
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 'var(--pb-radius)',
        border: showOutline ? '1px dashed var(--pb-border)' : undefined,
      }}
    >
    </div>
  );
}