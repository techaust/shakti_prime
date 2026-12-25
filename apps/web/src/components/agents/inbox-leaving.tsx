'use client';

import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { LeaveQuestion } from '../screens/leave-question';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** An answer that has not arrived while the person is on the way out. */
export interface Unsent {
  /** The items in the words of their kind: "Reply to Asha". */
  what: readonly string[];
  /** The person had changed something in one of them. */
  typed: boolean;
  /** Goes all the same. */
  leave: () => void;
}

/** The list, its filters and its items are one page; Decided, a record and the menu are not. */
const inInbox = (address: URL): boolean =>
  address.pathname === '/inbox' && address.searchParams.get('view') !== 'decided';

/**
 * What the Agent Inbox says to a person on the way out: words typed and not sent are asked about
 * first, and a last answer that did not arrive before a sign-out or a change of company is said,
 * with what stays undone. Fetched once the page stands.
 */
export function InboxLeaving({
  typed,
  unsent,
  waiting,
  onStay,
}: {
  /** The items with words the person changed and has not sent. */
  typed: readonly string[];
  unsent: Unsent | undefined;
  /** The page sends the last answer before it is left. */
  waiting: boolean;
  onStay: () => void;
}) {
  const t = useTranslations('agentInbox.leaving');
  const guard = useLeaveGuard(typed.length > 0, {
    within: inInbox,
    words: {
      title: t('typedTitle'),
      body: t('typed', { count: typed.length, what: typed[0] ?? '' }),
    },
  });
  return (
    <>
      <div role="status">
        {waiting ? (
          <div className="shadow-2 rounded-xl">
            <NoticeBand tone="plain" title={t('waiting')} />
          </div>
        ) : null}
      </div>
      {guard.question}
      {unsent === undefined ? null : (
        <LeaveQuestion
          words={{
            title: t('unsentTitle'),
            body: [
              t('unsent', { count: unsent.what.length, what: unsent.what[0] ?? '' }),
              ...(unsent.typed ? [t('unsentWords')] : []),
            ].join(' '),
          }}
          onStay={onStay}
          onLeave={() => {
            onStay();
            unsent.leave();
          }}
        />
      )}
    </>
  );
}
