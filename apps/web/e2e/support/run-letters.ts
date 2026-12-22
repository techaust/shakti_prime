/**
 * A run's number written in letters (0 as A, 1 as B, … 9 as J), for a free-text field that already
 * holds digits of its own. Every command masks an Aadhaar number in its text input to its last four
 * digits (docs/07-security.md §5): twelve digits in any grouping, the first 2 to 9, with a valid
 * check digit. A six-digit run beside "2026-27" makes twelve, an Aadhaar number for about one run
 * in twelve, and the field is then stored masked, so a journey looking for the text it typed finds
 * none. In letters the run still tells one run's rows apart and adds no digit.
 */
export function runLetters(run: string): string {
  return run.replace(/\d/g, (d) => String.fromCharCode(65 + Number(d)));
}
