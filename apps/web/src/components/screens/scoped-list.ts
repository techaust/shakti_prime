import type { ActionResult } from '../../actions/result';
import type { CommandFailure } from './use-command';

/**
 * The list a settings screen shows for one company (or one company and business line) at a time.
 * `data` is only ever the list of `scope`: it goes the moment another scope is chosen or a read of
 * it fails, so a screen can never save what one company has over another's.
 */
export interface ScopedList<S, T> {
  scope: S;
  /** The scope's list; undefined while it is read and after its read failed. */
  data: T | undefined;
  /** Why the scope's list is not shown; undefined while it is being read. */
  failure: CommandFailure | undefined;
  /** The number of the read whose answer is waited for; an answer to an earlier one is dropped. */
  ask: number;
}

export type ScopedListStep<S, T> =
  | { type: 'ask'; ask: number; scope: S; keep: boolean }
  | { type: 'answer'; ask: number; result: ActionResult<T> }
  | { type: 'update'; scope: S; change: (data: T) => T };

/** What the screen holds after another scope is chosen, an answer arrives or the list is edited. */
export function scopedListAfter<S, T>(
  list: ScopedList<S, T>,
  step: ScopedListStep<S, T>,
): ScopedList<S, T> {
  switch (step.type) {
    case 'ask':
      return {
        scope: step.scope,
        data: step.keep ? list.data : undefined,
        failure: undefined,
        ask: step.ask,
      };
    case 'answer':
      if (step.ask !== list.ask) return list;
      return step.result.ok
        ? { ...list, data: step.result.data, failure: undefined }
        : {
            ...list,
            data: undefined,
            failure: {
              error: step.result.error,
              reference: step.result.reference,
              field: step.result.field,
              attempt: step.ask,
            },
          };
    case 'update':
      return list.data === undefined || !Object.is(step.scope, list.scope)
        ? list
        : { ...list, data: step.change(list.data) };
  }
}
