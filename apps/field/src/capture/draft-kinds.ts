import { commaProblem } from '@shakti/contracts';
import type { ChecklistAnswer } from '../jobs/job-actions';
import type { Stroke } from '../jobs/png';
import { numberTyped } from '../typed-number';
import {
  claimLines,
  typedDay,
  type CheckInType,
  type ClaimWork,
  type OpenClaim,
  type Position,
} from './capture';

/**
 * What each screen keeps of work not saved yet (`drafts.ts`), and what is left of it once a
 * command holds it.
 */

/** A survey answer as typed, and when, in milliseconds on the phone's clock. */
interface TypedAnswer {
  text: string;
  at: number;
  /**
   * The person emptied the box, which empties the answer at the office. An earlier version of the
   * app kept a blank box without this, and said that the office keeps the answer it has.
   */
  emptied?: true;
}
/** The answers typed and not saved, by field. */
export type SurveyDraft = Record<string, TypedAnswer>;

/** A checklist being filled: the choices and photos, and the numbers and words as typed. */
export interface ChecklistDraft {
  answers: Record<string, ChecklistAnswer>;
  typed: Record<string, string>;
  /** When it was last changed, in milliseconds on the phone's clock. */
  at?: number;
}

/** A signature drawn and a name typed, before Accept, which gives them the signature's id. */
export interface SignatureDraft {
  strokes: readonly Stroke[];
  name: string;
  signatureId?: string;
}

/** The photos taken of deliveries not recorded as arrived yet, by delivery: the local ids. */
export type ArrivalDraft = Record<string, string>;

/**
 * A check-in from the shutter until its command is kept: the phone is still finding the place, so
 * an app closed meanwhile sends it with none, or could not keep the command (`check-in.ts`).
 */
export interface CheckInDraft {
  id: string;
  type: CheckInType;
  entityId: number;
  /** When the photo was taken, by the office's clock as the phone last measured it. */
  at: string;
  /** The same by the phone's own clock. */
  deviceAt?: string;
  /** Where the person was, once the phone has found it. */
  position?: Position;
  /** The photo's local id. */
  photoId: string;
  /** The job it is made at, and that job's site when the office has one. */
  visit?: { projectId: string; siteId: string | null };
}

/** Each claim being filled is kept apart, under its own id. */
export const claimKind = (claimId: string) => `claim:${claimId}`;

/**
 * The draft as this version keeps it: the app kept one claim at a time under the kind `claim`, its
 * days in the contract's form, and that one goes on under its own id with its days as a person
 * types them. One of no claim (left as it was closed) holds nothing. A survey's box that it left
 * blank is let go of: it told the person that the office keeps the answer it has.
 */
export function carriedOver<T extends { kind: string; value: unknown }>(draft: T): T | undefined {
  if (draft.kind === 'survey') {
    const typed = Object.entries(draft.value as SurveyDraft);
    const value = typed.filter(([, { text, emptied }]) => text.trim() !== '' || emptied === true);
    if (value.length === typed.length) return draft;
    return value.length === 0 ? undefined : { ...draft, value: Object.fromEntries(value) };
  }
  if (draft.kind !== 'claim') return draft;
  const { claim, saved, ...work } = draft.value as ClaimWork;
  if (claim === null) return undefined;
  const typed = (kept: OpenClaim): OpenClaim => ({
    ...kept,
    lines: kept.lines.map((l) => ({
      ...l,
      spentOn: /^\d{4}-\d{2}-\d{2}$/.test(l.spentOn) ? typedDay(l.spentOn) : l.spentOn,
    })),
  });
  const value: ClaimWork = {
    ...work,
    claim: typed(claim),
    saved: saved === null ? null : typed(saved),
  };
  return { ...draft, kind: claimKind(claim.id), value };
}

/** The survey's fields answered by a choice, with their values. */
export const SURVEY_CHOICES: Readonly<Record<string, readonly string[]>> = {
  pumpType: ['submersible', 'surface'],
  drive: ['grid', 'solar'],
  pipeMaterial: ['hdpe', 'gi'],
};

/** What was typed as the survey keeps it; undefined when it is no number in a number's box. */
export function surveyAnswer(field: string, typed: string): string | number | undefined {
  return field === 'remarks' || SURVEY_CHOICES[field] !== undefined
    ? typed.trim()
    : numberTyped(typed);
}

/** A command of the person's not sent yet. */
export interface WaitingCommand {
  name: string;
  input: Record<string, unknown>;
}

function leftOfClaim(work: ClaimWork, waiting: readonly WaitingCommand[]): ClaimWork | undefined {
  const { claim } = work;
  if (claim === null) return work;
  const own = waiting.filter((w) => w.input.id === claim.id);
  if (own.some((w) => w.name === 'finance.expense.claim.submit')) return undefined;
  const kept = own.filter((w) => w.name.startsWith('finance.expense.claim.')).at(-1);
  if (kept === undefined) return work;
  const known = { ...claim, known: true };
  const same = JSON.stringify(claimLines(claim.lines)) === JSON.stringify(kept.input.lines);
  return { ...work, claim: known, ...(same ? { saved: known } : {}) };
}

/**
 * What is left unsaved of a draft an earlier run of the app kept. The app may have been closed
 * between keeping the command and clearing the draft, and what the command holds would come back
 * as not saved: a signature accepted twice, an answer dated again. `waiting` is read before this
 * run sends anything, so it still names every such command, oldest first.
 */
export function leftUnsaved(
  draft: { kind: string; projectId: string | null; value: unknown },
  waiting: readonly WaitingCommand[],
): unknown {
  const [form, stepKey] = draft.kind.split(':');
  const own = waiting.filter((w) => w.input.projectId === draft.projectId);
  switch (form) {
    case 'survey': {
      const answers = Object.assign(
        {},
        ...own.filter((w) => w.name === 'projects.survey.save').map((w) => w.input.answers),
      ) as Record<string, unknown>;
      const left = Object.entries(draft.value as SurveyDraft).filter(([field, typed]) => {
        // An answer the person emptied is null in the command. And an app from before "30,5" was
        // asked for again kept 30.5 of it: that save holds this box.
        const answer =
          typed.text.trim() === ''
            ? null
            : (surveyAnswer(field, typed.text) ??
              surveyAnswer(field, commaProblem(typed.text)?.withPoint ?? ''));
        // A box that is no number, or more than the survey takes, stays typed: no command holds it.
        return answer === undefined || answer !== answers[field];
      });
      return left.length === 0 ? undefined : Object.fromEntries(left);
    }
    // A step whose checklist waits to be sent cannot be filled: the draft is the one sent.
    case 'checklist':
      return own.some((w) => w.name === 'projects.qc.submit' && w.input.milestoneKey === stepKey)
        ? undefined
        : draft.value;
    case 'signature': {
      const { signatureId } = draft.value as SignatureDraft;
      return signatureId !== undefined && own.some((w) => w.input.signatureId === signatureId)
        ? undefined
        : draft.value;
    }
    case 'arrival': {
      const sent = new Set(own.map((w) => w.input.arrivalPhotoFileId));
      const left = Object.entries(draft.value as ArrivalDraft).filter(([, id]) => !sent.has(id));
      return left.length === 0 ? undefined : Object.fromEntries(left);
    }
    // The command has the check-in's own id, so it is the same one, however late the app was closed.
    case 'check-in':
      return waiting.some((w) => w.input.id === (draft.value as CheckInDraft).id)
        ? undefined
        : draft.value;
    case 'claim':
      return leftOfClaim(draft.value as ClaimWork, waiting);
    default:
      return draft.value;
  }
}
