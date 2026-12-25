import type { KnowledgeSourceType } from '@shakti/contracts';
import type { Route } from 'next';
import { KNOWLEDGE_SOURCE_VALUES } from './contract-values';

// Addresses of Files and the Playbook. Pure functions; browser code.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

/** A file's own page, at a place in its text when one is given, with the words that led there. */
export function fileHref(fileId: string, part?: number, find?: string): Route {
  const asked = new URLSearchParams();
  if (part !== undefined) asked.set('part', String(part));
  if (find !== undefined && find !== '') asked.set('find', find);
  const query = asked.size === 0 ? '' : `?${asked.toString()}`;
  return `/knowledge/files/${fileId}${query}${part === undefined ? '' : `#${partId(part)}`}` as Route;
}

/** The id a part of a file's text has on its page. */
export const partId = (part: number): string => `part-${String(part)}`;

/** The Playbook with one rule open. */
export const ruleHref = (ruleId: string): Route => `/knowledge/playbook?rule=${ruleId}` as Route;

/** The most letters the box of Files takes; the search inside files reads them all. */
export const FIND_MAX = 500;
/** The most letters a file's name is searched for. */
const NAME_MAX = 100;
/** The least letters either search takes. */
export const FIND_LEAST = 2;

/** What Files is asked to show, as its address says it. */
export interface FilesLook {
  /** The words in the box; empty when there are none. */
  find: string;
  kind: KnowledgeSourceType | null;
  /** One company, the files of every company (`group`), or all the reader sees. */
  company: number | 'group' | null;
}

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** What the address of Files asks for; a value it does not know is passed over. */
export function filesLook(params: Params, companyIds: readonly number[]): FilesLook {
  const find = (one(params.find) ?? '').trim().slice(0, FIND_MAX);
  const kind = KNOWLEDGE_SOURCE_VALUES.find((k) => k === params.kind) ?? null;
  const company =
    params.company === 'group'
      ? 'group'
      : (companyIds.find((id) => String(id) === params.company) ?? null);
  return { find: find.length < FIND_LEAST ? '' : find, kind, company };
}

/** The list a look asks for, as `listKnowledgeFiles` takes it. */
export const filesOf = ({ find, kind, company }: FilesLook) => ({
  query: find.slice(0, NAME_MAX),
  sourceType: kind,
  company,
});

/** Files with the words a file was found by, for the way back from it. */
export const filesHref = (find?: string): Route =>
  find === undefined || find === ''
    ? '/knowledge'
    : `/knowledge?${new URLSearchParams({ find }).toString()}`;

/** A name for a new file, from the file's own: without its ending, its joins as spaces. */
export const nameOfFile = (fileName: string): string =>
  fileName
    .replace(/\.[^.\s]{1,5}$/u, '')
    .replace(/[_\s]+/gu, ' ')
    .trim()
    .slice(0, 200);
