// Keyboard helpers shared by the screens' shortcuts and the top bar's Help key. Browser code.

/** Whether a key press belongs to a field being typed in, not to the workspace. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
