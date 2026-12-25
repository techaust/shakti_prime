// Keyboard helpers shared by the screens' shortcuts and the top bar's Help key. Browser code.

/** Boxes one ticks or chooses and never types in. */
const PRESSED = new Set(['checkbox', 'radio']);

/**
 * Whether a key press belongs to a field being typed in, not to the workspace. A tick or a choice
 * keeps the keyboard after it is pressed, and takes no letters: the workspace's keys go on there.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (target instanceof HTMLInputElement) return !PRESSED.has(target.type);
  return tag === 'TEXTAREA' || tag === 'SELECT';
}
