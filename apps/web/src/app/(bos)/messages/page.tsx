import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listChats, loadThread } from '../../../actions/messaging';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { CHAT_VIEWS } from '../../../screens/contract-values';
import { companyParam, isOneOf } from '../../../screens/customers';
import { formatCount } from '../../../screens/format';
import { chatHref } from '../../../screens/messaging/links';
import { MessagesScreen } from '../../../screens/messaging/messages-screen';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('messages'), (await getTranslations('messaging'))('title'));
}

/**
 * Messages (docs/runs/phase7/vs-leads.md, point 5): the WhatsApp chats the person may answer, those
 * that wait for us first (`?view=answered` and `?view=all` for the others), and one chat beside
 * them; a notice of a waiting chat opens it here (`?company=<id>&thread=<id>`).
 */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access } = await screenAccess(navRequires('messages'));
  const query = await searchParams;
  const t = await getTranslations('messaging');
  const view =
    typeof query.view === 'string' && isOneOf(CHAT_VIEWS, query.view) ? query.view : 'waiting';
  const raw = Array.isArray(query.thread) ? query.thread[0] : query.thread;
  const entityId = companyParam(query.company);
  const [page, asked] = await Promise.all([
    listChats({ view }),
    raw !== undefined && UUID.test(raw) && entityId !== undefined
      ? loadThread({ entityId, threadId: raw })
      : undefined,
  ]);
  const waiting = page.ok ? (page.data.waiting ?? 0) : 0;
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      // On a phone an open chat has the screen to itself, without the title and the views.
      className="max-md:has-[[data-chat-open]]:*:not-last:hidden"
      tabs={
        <PageTabs label={t('viewsLabel')}>
          {CHAT_VIEWS.map((name) => (
            <PageTab
              key={name}
              asChild
              current={name === view}
              {...(name === 'waiting' && waiting > 0
                ? {
                    count: formatCount(waiting),
                    urgentText: t('waitingCount', { count: waiting }),
                  }
                : {})}
            >
              <Link href={chatHref(name)}>{t(`view.${name}`)}</Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      {page.ok ? (
        // One part of the page, with what it says of the signal: the rest goes behind an open chat.
        <div className="flex min-w-0 flex-col gap-5">
          <MessagesScreen
            // Another view is another list.
            key={view}
            view={view}
            initial={page.data}
            companies={companyNames(access)}
            {...(asked?.ok === true && entityId !== undefined
              ? { initialThread: { entityId, threadId: asked.data.thread.id, view: asked.data } }
              : {})}
          />
        </div>
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
