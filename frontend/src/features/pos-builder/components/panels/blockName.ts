import type { WidgetInstance } from '../../contract/layoutDocument';

/**
 * A block's name as the shop owner reads it: the name they gave it, the ticket as
 * « Ticket », a card by its own title (« Revenus du jour »), else the block's kind.
 */
export function blockName(instance: WidgetInstance, t: (key: string) => string): string {
  if (instance.label) return instance.label;
  if (instance.type === 'cart') return t('frame.ticket');
  const props = instance.props as Record<string, unknown>;
  for (const key of ['label', 'title'] as const) {
    const value = props[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  const camel = instance.type.replace(/-([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
  return t(`palette.${camel}.name`);
}
