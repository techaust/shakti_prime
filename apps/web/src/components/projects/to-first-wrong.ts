/**
 * After a form found something wrong by itself: the keyboard goes to the first field with an error,
 * which brings it into sight on a phone, as `useFieldFailure()` does for what the server refused.
 * A file's box is out of the keyboard's reach, so there it is the button that opens it; a choice
 * of one has its error under all of them, so there it is the one chosen, or the first.
 */
export function toFirstWrong() {
  // The errors are drawn by the time of the next frame.
  requestAnimationFrame(() => {
    const line = document.querySelector('#main-content [id$="-error"]');
    if (line === null) return;
    const id = line.id.slice(0, -'-error'.length);
    const control =
      document.getElementById(id) ??
      line.parentElement?.querySelector<HTMLElement>('input:checked, input') ??
      null;
    const reached =
      control?.tabIndex === -1
        ? document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)
        : null;
    (reached ?? control)?.focus();
  });
}
