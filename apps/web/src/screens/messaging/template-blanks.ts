/** The most blanks a template's message may have (`RegisterWhatsAppTemplateInput.params`). */
const MAX_BLANKS = 20;

/** How WhatsApp writes the nth blank of a message: `{{1}}`, `{{2}}`. */
export const blankMark = (n: number): string => `{{${String(n)}}}`;

/**
 * How many blanks an approved message has, read from its text, or undefined when they are not
 * numbered from 1 with none left out, as WhatsApp fills them: one used twice counts once, and a
 * blank with a name in place of a number, or braces left open, is not one the system can fill.
 */
export function countBlanks(message: string): number | undefined {
  const numbers = new Set<number>();
  const rest = message.replaceAll(/\{\{\s*([1-9]\d?)\s*\}\}/g, (_, n: string) => {
    numbers.add(Number(n));
    return '';
  });
  if (rest.includes('{{') || rest.includes('}}')) return undefined;
  const highest = Math.max(0, ...numbers);
  return highest === numbers.size && highest <= MAX_BLANKS ? highest : undefined;
}
