'use client';

import type { InboxPageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listInbox } from '../../actions/agents';
import type { inboxAddress } from '../../screens/inbox';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

const PAGE_SIZE = 50;

/** The next page of what waits, under the list, when there is one. */
export function InboxMore({
  cursor,
  group,
  company,
  onPage,
}: {
  cursor: string;
  onPage: (cursor: string, page: InboxPageDto) => void;
} & Pick<ReturnType<typeof inboxAddress>, 'group' | 'company'>) {
  const t = useTranslations('agentInbox.list');
  const more = useQuery<InboxPageDto>();
  return (
    <>
      <Button
        variant="secondary"
        className="self-start"
        pending={more.pending}
        onClick={() => {
          more.load(
            () =>
              listInbox({
                limit: PAGE_SIZE,
                cursor,
                ...(group === undefined ? {} : { group }),
                ...(company === undefined ? {} : { entityId: company }),
              }),
            (page) => {
              onPage(cursor, page);
            },
          );
        }}
      >
        {t('loadMore')}
      </Button>
      <FailureMessage failure={more.failure} />
    </>
  );
}
