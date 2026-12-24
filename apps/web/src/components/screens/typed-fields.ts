/** What a field held before: its value and its tick. */
export type Held = readonly [value: string, checked: boolean | undefined];

/**
 * The fields the person has been to on this page, with what each held before; undefined for one
 * changed without being come to (a tick by its label, or the browser filled it in). Only noted
 * here, from the page's start and in every page's first load; `workInHand()` judges them.
 */
export const fields = new Map<EventTarget, Held | undefined>();

export const heldBy = (field: EventTarget): Held => {
  const { value, checked } = field as HTMLInputElement;
  return [value, checked];
};

const come = ({ target, type }: Event) => {
  if (target === null || !('value' in target) || fields.has(target)) return;
  fields.set(target, type === 'input' ? undefined : heldBy(target));
};

/** Follows what the person types on the page, until the function it answers is called. */
export function watchFields(): () => void {
  const heard = ['focusin', 'pointerdown', 'input'];
  for (const type of heard) document.addEventListener(type, come, true);
  return () => {
    for (const type of heard) document.removeEventListener(type, come, true);
    fields.clear();
  };
}

/** Another page has taken the place of the one the fields were on. */
export function leftFields(): void {
  fields.clear();
}
