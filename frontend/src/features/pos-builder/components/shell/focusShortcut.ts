import { isTypingTarget } from '../canvas/useCanvasShortcuts';

/**
 * `\` toggles focus mode (both side panels hidden, the canvas takes the room).
 *
 * Only Meta is refused, not Ctrl/Alt: on an AZERTY keyboard `\` IS AltGr+8, which
 * Windows reports as Ctrl+Alt. The typing guard is the canvas shortcuts' own, so
 * a backslash typed into a field stays a character.
 */
export function isFocusShortcut(event: KeyboardEvent): boolean {
  return event.key === '\\' && !event.metaKey && !isTypingTarget(event.target);
}

/**
 * Ctrl+K (Cmd+K on macOS) opens the command palette. Unlike `\` it is allowed
 * while typing: an accelerator never produces a character, and reaching the
 * palette from a focused field is the point of having one.
 */
export function isCommandShortcut(event: KeyboardEvent): boolean {
  return event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
}
