import type { ChecklistDraft } from '../capture/draft-kinds';
import { t } from '../i18n';
import type { ChecklistAnswer } from './job-actions';
import type { checklistOf, JobRecords } from './job-records';

type Checklist = NonNullable<ReturnType<typeof checklistOf>>;
export type ChecklistItem = Checklist['items'][number];
type Inspection = JobRecords['inspections'][number];

/** The most photos one photo item takes (`QC_PHOTOS_PER_ITEM_MAX`). */
export const PHOTOS_PER_ITEM = 5;
/** The longest words an item takes (`QC_TEXT_MAX`). */
export const WORDS_MAX = 500;

export const NOTHING_ANSWERED: ChecklistDraft = { answers: {}, typed: {} };

/** Whether anything was answered or changed on this phone since the checklist was opened. */
const untouched = (draft: ChecklistDraft): boolean => draft.at === undefined && holdsNothing(draft);
export const holdsNothing = (draft: ChecklistDraft): boolean =>
  Object.keys(draft.answers).length === 0 && Object.keys(draft.typed).length === 0;

/** A typed number, a comma read as a point; undefined for anything else. */
function numberOf(typed: string): number | undefined {
  const value = Number(typed.trim().replace(',', '.'));
  return typed.trim() === '' || !Number.isFinite(value) ? undefined : value;
}

/** The bounds of a number, in words: under its box, and in what is wrong with it. */
export function boundsOf(item: ChecklistItem, of: 'hint' | 'wrong' = 'hint'): string | undefined {
  const { min, max } = item;
  const between = of === 'hint' ? 'checklist.between' : 'checklist.wrong.between';
  const atLeast = of === 'hint' ? 'checklist.atLeast' : 'checklist.wrong.atLeast';
  const atMost = of === 'hint' ? 'checklist.atMost' : 'checklist.wrong.atMost';
  if (min !== null && max !== null) return t(between, { min, max });
  if (min !== null) return t(atLeast, { min });
  return max === null ? undefined : t(atMost, { max });
}

/** What is still wrong with an item's answer, said on that item, or undefined when it is right. */
export function problemOf(item: ChecklistItem, draft: ChecklistDraft): string | undefined {
  const typed = draft.typed[item.key] ?? '';
  const answer = draft.answers[item.key];
  switch (item.kind) {
    case 'yes_no':
      return typeof answer === 'boolean' ? undefined : t('checklist.wrong.choice');
    case 'photo_required':
      return Array.isArray(answer) && answer.length > 0 ? undefined : t('checklist.wrong.photo');
    case 'text':
      return typed.trim() === '' ? t('checklist.wrong.words') : undefined;
    case 'number': {
      if (typed.trim() === '') return t('checklist.wrong.number');
      const value = numberOf(typed);
      if (value === undefined) return t('survey.notNumber');
      return (item.min !== null && value < item.min) || (item.max !== null && value > item.max)
        ? boundsOf(item, 'wrong')
        : undefined;
    }
  }
}

/** Whether an item has been touched: a box half typed shows its error before anything is sent. */
export const typedWrong = (item: ChecklistItem, draft: ChecklistDraft): boolean =>
  item.kind === 'number' && (draft.typed[item.key] ?? '').trim() !== '';

export const answeredCount = (items: readonly ChecklistItem[], draft: ChecklistDraft): number =>
  items.filter((item) => problemOf(item, draft) === undefined).length;

/** The answers as the office takes them, once no item has a problem. */
export function answersOf(
  items: readonly ChecklistItem[],
  draft: ChecklistDraft,
): { key: string; value: ChecklistAnswer }[] {
  return items.flatMap((item) => {
    const typed = (draft.typed[item.key] ?? '').trim();
    const value =
      item.kind === 'number'
        ? numberOf(typed)
        : item.kind === 'text'
          ? typed
          : draft.answers[item.key];
    return value === undefined ? [] : [{ key: item.key, value }];
  });
}

/**
 * The answers of a checklist that was sent back, ready to be corrected: each as it was sent, for
 * the person to change what the reason names. A photo is offered again only to who took it, since
 * the office takes nobody else's. The phone keeps the newest checklist only and cannot see what a
 * newer one changed in an item, so after a change of the list every answer is given again.
 */
export function earlierAnswers(
  checklist: Checklist,
  inspection: Inspection | undefined,
  person: string,
): ChecklistDraft {
  if (inspection?.state !== 'rejected' || inspection.checklistId !== checklist.checklistId) {
    return NOTHING_ANSWERED;
  }
  const draft: ChecklistDraft = { answers: {}, typed: {} };
  for (const { key, kind } of checklist.items) {
    const value = inspection.answers.find((a) => a.key === key)?.value;
    if (kind === 'yes_no' && typeof value === 'boolean') draft.answers[key] = value;
    if (kind === 'number' && typeof value === 'number') draft.typed[key] = String(value);
    if (kind === 'text' && typeof value === 'string') draft.typed[key] = value;
    if (kind === 'photo_required' && Array.isArray(value) && inspection.submittedBy === person) {
      draft.answers[key] = [...value];
    }
  }
  return draft;
}

/** What the form holds: what was changed on this phone, or else the answers that came back. */
export const formOf = (kept: ChecklistDraft, earlier: ChecklistDraft): ChecklistDraft =>
  untouched(kept) ? earlier : kept;

/** Every photo the office already has of a step's checks: none of them is uploaded again. */
export const officePhotos = (inspections: readonly Inspection[]): string[] =>
  inspections.flatMap((i) => i.answers.flatMap((a) => (Array.isArray(a.value) ? a.value : [])));

/** An answer that was sent, in words, to be read. */
export function answerWords(value: ChecklistAnswer | undefined): string {
  if (value === undefined) return t('checklist.noAnswer');
  if (typeof value === 'boolean') return t(value ? 'checklist.yes' : 'checklist.no');
  if (Array.isArray(value)) return t('checklist.photos', { count: value.length });
  return String(value);
}
