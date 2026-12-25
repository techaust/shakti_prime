import {
  approveSuggestion,
  completeRoutedWork,
  dismissSuggestion,
  editSuggestion,
  rejectSuggestion,
} from '../../actions/agents';
import type { ActionResult } from '../../actions/result';
import type { InboxPress } from '../../screens/inbox';
import type { HeldAction } from '../screens/use-held';

/** Sends one press of the inbox by the action that exists for it. */
export function send({ input, key }: HeldAction<InboxPress>): Promise<ActionResult<unknown>> {
  const { entityId, itemId, decision, changes } = input;
  const ref = { entityId, itemId };
  if (decision === 'approve') {
    return changes === undefined
      ? approveSuggestion(ref, key)
      : editSuggestion({ ...ref, changes }, key);
  }
  if (decision === 'reject') return rejectSuggestion(ref, key);
  return decision === 'dismiss' ? dismissSuggestion(ref, key) : completeRoutedWork(ref, key);
}
