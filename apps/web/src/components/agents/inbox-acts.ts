import {
  approveSuggestion,
  completeRoutedWork,
  dismissSuggestion,
  editSuggestion,
  listInbox,
  rejectSuggestion,
} from '../../actions/agents';
import type { ActionResult } from '../../actions/result';
import type { inboxAddress, InboxPress } from '../../screens/inbox';
import type { HeldAction } from '../screens/use-held';

// What a press on the Agent Inbox asks of the server, apart from the screen, which fetches it once
// it stands.

/** Sends one press by the action that exists for it. */
export function sendPress({ input, key }: HeldAction<InboxPress>): Promise<ActionResult<unknown>> {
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

/** One item as it is now, when it still waits for this person. */
export const readItem = ({ itemId, entityId }: Pick<InboxPress, 'itemId' | 'entityId'>) =>
  listInbox({ limit: 1, itemId, entityId });

const PAGE_SIZE = 50;

/** The page of the list after this one, under the same filters. */
export const readMore = ({
  cursor,
  group,
  company,
}: { cursor: string } & Pick<ReturnType<typeof inboxAddress>, 'group' | 'company'>) =>
  listInbox({
    limit: PAGE_SIZE,
    cursor,
    ...(group === undefined ? {} : { group }),
    ...(company === undefined ? {} : { entityId: company }),
  });
