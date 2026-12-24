const CHARACTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The last character of a GSTIN, worked out from the fourteen before it: each is worth its place
 * in 0 to 9 and A to Z, every second one doubled, and a value of 36 or more counts as its two
 * digits in base 36. The character completes the sum to a multiple of 36, so one mistyped letter
 * or digit, or two neighbours the wrong way round, leaves it wrong.
 */
export function gstinCheckCharacter(first14: string): string {
  let sum = 0;
  for (const [index, character] of [...first14].entries()) {
    const value = CHARACTERS.indexOf(character) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(value / 36) + (value % 36);
  }
  return CHARACTERS.charAt((36 - (sum % 36)) % 36);
}

/** Whether a GSTIN's own check character is right. */
export function gstinChecks(gstin: string): boolean {
  return (
    /^[0-9A-Z]{15}$/.test(gstin) && gstinCheckCharacter(gstin.slice(0, 14)) === gstin.charAt(14)
  );
}
