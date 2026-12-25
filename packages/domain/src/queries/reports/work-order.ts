/**
 * The steps of one kind of project in the order the work is done, each once, from the checklists
 * its projects were made with, the newest first. The newest checklist's order holds; a step only an
 * older one has stands after the step it followed there, or, when it was that checklist's first,
 * before the next step the two share.
 */
export function workOrder(checklists: readonly (readonly string[])[]): string[] {
  const order: string[] = [];
  for (const steps of checklists) {
    steps.forEach((step, i) => {
      if (order.includes(step)) return;
      const before = steps[i - 1];
      if (before !== undefined) {
        order.splice(order.indexOf(before) + 1, 0, step);
        return;
      }
      const next = steps.find((s) => order.includes(s));
      order.splice(next === undefined ? order.length : order.indexOf(next), 0, step);
    });
  }
  return order;
}
