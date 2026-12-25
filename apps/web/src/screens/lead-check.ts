import { asksPlace, type BoxProblem, type CheckedBox, type LeadFormFields } from './lead-form';

// Which boxes of the new lead form are wrong, asked when Save is pressed. The form fetches it beside
// itself, so the page stands sooner.

/** The digits of an Indian mobile as people type it, without the country's or the trunk's. */
function mobileDigits(typed: string): string {
  const digits = typed.replaceAll(/\D/g, '').replace(/^00/, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
}

/**
 * What is wrong with a mobile number as it was typed, as far as a form can tell. A number of
 * another country (a leading +) is left to the command.
 */
export function phoneProblem(
  typed: string,
): (BoxProblem & { key: 'phone' | 'phoneDigits' | 'phoneStart' }) | undefined {
  const digits = mobileDigits(typed);
  if (digits === '') return { key: 'phone' };
  if (/^(\+|00)(?!91)/.test(typed.replaceAll(/[\s().-]/g, ''))) return undefined;
  if (digits.length !== 10) return { key: 'phoneDigits', count: digits.length };
  return /^[6-9]/.test(digits) ? undefined : { key: 'phoneStart' };
}

/**
 * Every box that is wrong, all at once (N1), as far as the form can tell; the command checks again
 * and answers what only it knows.
 */
export function leadProblems(
  f: LeadFormFields,
  known = false,
): Partial<Record<CheckedBox, BoxProblem>> {
  const problems: Partial<Record<CheckedBox, BoxProblem>> = {};
  if (f.entityId === '') problems.entityId = { key: 'company' };
  if (!known) {
    if (f.name.length < 2) problems.name = { key: 'name' };
    const phone = phoneProblem(f.phone);
    if (phone !== undefined) problems.phone = phone;
  }
  if (f.pipelineKey === '') problems.pipelineKey = { key: 'wants' };
  if (asksPlace(f)) {
    if (f.pin !== '' && !/^[1-9][0-9]{5}$/.test(f.pin)) problems.pin = { key: 'pin' };
    if (f.pin !== '' && f.village === '') problems.village = { key: 'villageForPin' };
    else if (f.village.length === 1) problems.village = { key: 'villageShort' };
  }
  return problems;
}
