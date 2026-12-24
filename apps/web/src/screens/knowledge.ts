import type { Route } from 'next';

// Addresses of Files and the Playbook. Pure functions; browser code.

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One value of an address, when it is a word and not a list. */
const one = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** An id an address names, or none when it is not one. */
export function idParam(value: string | string[] | undefined): string | undefined {
  const id = one(value);
  return id !== undefined && UUID.test(id) ? id.toLowerCase() : undefined;
}

/** A place in a file's text, counted from 1 as people do. */
export function partParam(value: string | string[] | undefined): number | undefined {
  const part = one(value);
  return part !== undefined && /^[1-9]\d{0,4}$/.test(part) ? Number(part) : undefined;
}

/** A file's own page, at a place in its text when one is given. */
export const fileHref = (fileId: string, part?: number): Route =>
  (part === undefined
    ? `/knowledge/files/${fileId}`
    : `/knowledge/files/${fileId}?part=${String(part)}#part-${String(part)}`) as Route;

/** The Playbook with one rule open. */
export const ruleHref = (ruleId: string): Route => `/knowledge/playbook?rule=${ruleId}` as Route;
