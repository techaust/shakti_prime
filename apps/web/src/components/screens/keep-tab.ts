/** What a screen holds that is in no field: a live talk. */
export const kept = new Set<object>();

/** Keeps the tab from being loaded again until the function it answers is called. */
export function keepTab(): () => void {
  const part = {};
  kept.add(part);
  return () => {
    kept.delete(part);
  };
}
