'use client';

import type { InboxPageDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ActionResult } from '../../actions/result';
import { inboxHref } from '../../screens/inbox';
import { ErrorFact, FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

// What the Agent Inbox says in place of an item or above its list. Each loads when it is needed.

/** An answer that did not go through, while another item is open: why, and the way back to it. */
export function Refused({
  what,
  reason,
  gone,
  waits,
  onOpen,
}: {
  /** The item in the words of its kind: "Reply to Asha". */
  what: string;
  reason: string;
  /** It has left the inbox meanwhile, so nothing of it waits there. */
  gone: boolean;
  /** It was read again, and it still waits here. */
  waits: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations('agentInbox.refused');
  return (
    <NoticeBand
      tone="failed"
      title={t('title', { what })}
      detail={
        <>
          <ErrorFact reason={reason} />
          {waits && !gone ? ` ${t('kept')}` : null}
        </>
      }
      action={
        <Button variant="secondary" onClick={onOpen}>
          {t('open')}
        </Button>
      }
    />
  );
}

/** The address names an item that is not in this person's inbox. */
export function Gone() {
  const t = useTranslations('agentInbox.list');
  return (
    <NoticeBand
      tone="plain"
      title={t('gone')}
      action={
        <Link
          href={inboxHref({ view: 'decided' })}
          className="text-accent-text underline-offset-4 hover:underline"
        >
          {t('seeDecided')}
        </Link>
      }
    />
  );
}

/** Nothing waits, or nothing of the kind or company chosen. */
export function Nothing({ filtered, waits }: { filtered: boolean; waits: boolean }) {
  const t = useTranslations('agentInbox.empty');
  const other = filtered || waits;
  return (
    <EmptyState
      title={t(other ? 'ofKind' : 'title')}
      message={t(other ? 'ofKindMessage' : 'message')}
      action={
        <Button asChild variant="secondary">
          <Link href={other ? inboxHref() : '/'}>{t(other ? 'showAll' : 'home')}</Link>
        </Button>
      }
    />
  );
}

/** The next page of what waits, under the list, when there is one. */
export function More({
  cursor,
  read,
  onPage,
}: {
  cursor: string;
  read: (cursor: string) => Promise<ActionResult<InboxPageDto>>;
  onPage: (cursor: string, page: InboxPageDto) => void;
}) {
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
            () => read(cursor),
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
