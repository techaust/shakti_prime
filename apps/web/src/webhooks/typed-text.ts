import { normaliseIndianPhone } from '@shakti/contracts';
import { isAadhaarNumber, maskIdentityNumbers } from '@shakti/contracts/masking';

/**
 * The text a person typed in a provider's delivery, masked before `webhook_inbox` keeps it
 * (SECURITY §5, phase 2 design §5.1): an Aadhaar or bank account number keeps only its last four
 * digits, as `whatsapp_messages` keeps a message's text (`maskIdentityNumbers()`). Only the paths
 * each provider's verifier names are masked, never a whole payload's strings: a WhatsApp `wa_id` is
 * a twelve-digit phone number that can pass Aadhaar's check digit, and ids, times and amounts must
 * reach the worker as they came.
 */

/** One step into a payload: an object's key, or `*` for every item of an array or value of an object. */
export type TextPath = readonly string[];

/** `text` with every identity number in it masked to its last four digits. */
export function maskedText(text: string): string {
  return maskIdentityNumbers(text).text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * `node` with `update` applied to each value at `path`. An object or array in which nothing changed
 * is returned as it came, so a delivery with no number is stored byte for byte as before.
 */
export function updateAt(
  node: unknown,
  path: TextPath,
  update: (value: unknown) => unknown,
): unknown {
  const [step, ...rest] = path;
  if (step === undefined) return update(node);
  if (Array.isArray(node)) {
    if (step !== '*') return node;
    const out = node.map((item: unknown) => updateAt(item, rest, update));
    return out.some((item, i) => item !== node[i]) ? out : node;
  }
  if (!isRecord(node)) return node;
  const entries = Object.entries(node).map(([key, value]): [string, unknown] =>
    step === '*' || step === key ? [key, updateAt(value, rest, update)] : [key, value],
  );
  if (entries.every(([key, value]) => value === node[key])) return node;
  // Rebuilt from its entries, its keys in their order, so a key such as `__proto__` stays a key.
  return Object.fromEntries(entries);
}

/** `payload` with the strings at each of `paths` masked (`maskedText()`); other values stay. */
export function maskTextAt(payload: unknown, paths: readonly TextPath[]): unknown {
  return paths.reduce<unknown>(
    (node, path) =>
      updateAt(node, path, (value) => (typeof value === 'string' ? maskedText(value) : value)),
    payload,
  );
}

/** `node` with every string in it masked, at any depth; the same value when nothing changed. */
export function maskEveryString(node: unknown): unknown {
  if (typeof node === 'string') return maskedText(node);
  if (typeof node !== 'object' || node === null) return node;
  return updateAt(node, ['*'], maskEveryString);
}

/**
 * A lead form's answer as it is kept. The answer to a phone or email question stays as it came,
 * since the lead's number is needed, and so does any answer that is a phone number as the importer
 * reads one (a question of the form's own mapped to the phone):
 * - written after a `+`, as the command runner keeps a phone (`maskTypedIdentity()`), whatever its
 *   digits;
 * - written without one, unless its digits are a valid Aadhaar number, which such a phone cannot
 *   be told from.
 * Every other answer is masked.
 */
export function maskedAnswer(value: string, phoneOrEmailQuestion: boolean): string {
  if (phoneOrEmailQuestion) return value;
  if (normaliseIndianPhone(value) !== null) {
    if (value.trim().startsWith('+')) return value;
    if (!isAadhaarNumber(value.replace(/\D/g, ''))) return value;
  }
  return maskedText(value);
}
