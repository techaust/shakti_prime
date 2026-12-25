import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { inboxWaiting, listInbox, listInboxDecided } from '../../../actions/agents';
import { InboxDecided } from '../../../components/agents/inbox-decided';
import { InboxScreen } from '../../../components/agents/inbox-screen';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { PageErrorSentences } from '../../../i18n/client-messages';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { inboxAddress, inboxHref, openOf } from '../../../screens/inbox';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('inbox'), (await getTranslations('agentInbox'))('title'));
}

/**
 * The Agent Inbox (docs/03-roadmap-appendix/phase1.md §7.1, `agents.inbox.act`): the assistants'
 * suggestions waiting for the caller's decision, in the companies being viewed, and what was
 * decided in the last 30 days. Carrying one out runs it as the caller, under the caller's own
 * permissions. The view, the filters and the item chosen are in the address.
 */
export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, principal, can } = await screenAccess(navRequires('inbox'));
  const t = await getTranslations('agentInbox');
  const address = inboxAddress(await searchParams);
  const decided = address.view === 'decided';
  // Only the companies being viewed: one of them needs no name beside each item.
  const companies = Object.fromEntries(
    Object.entries(companyNames(access)).filter(([id]) => principal.entityIds.includes(Number(id))),
  );
  const waiting = inboxWaiting();
  const body = decided
    ? decidedBody(address, companies, principal.id)
    : waitingBody(address, companies, principal.id, waiting, can('crm.lead.assign', 'team'));
  const [counted, shown] = await Promise.all([waiting, body]);
  const tabs = (
    <PageTabs label={t('tabs.label')}>
      <PageTab
        asChild
        current={!decided}
        {...(counted.ok ? { count: openOf(counted.data.groups) } : {})}
      >
        <Link href={inboxHref()}>{t('tabs.waiting')}</Link>
      </PageTab>
      <PageTab asChild current={decided}>
        <Link href={inboxHref({ view: 'decided' })}>{t('tabs.decided')}</Link>
      </PageTab>
    </PageTabs>
  );
  return (
    <Page
      title={t('title')}
      description={decided ? t('decided.intro') : t('intro')}
      tabs={tabs}
      width="detail"
      // On a phone an open item has the page to itself, with the way back above it.
      className="max-md:has-[[data-beside-open]]:[&>div:first-child]:sr-only max-md:has-[[data-beside-open]]:[&>nav]:hidden"
    >
      {shown}
    </Page>
  );
}

type Address = ReturnType<typeof inboxAddress>;

async function waitingBody(
  { group, company, item }: Address,
  companies: Record<number, string>,
  person: string,
  waiting: ReturnType<typeof inboxWaiting>,
  givesLeads: boolean,
) {
  const [page, named, counted] = await Promise.all([
    listInbox({
      limit: PAGE_SIZE,
      ...(group === undefined ? {} : { group }),
      ...(company === undefined ? {} : { entityId: company }),
    }),
    // The item an address names may stand further down the list than its first page.
    item === undefined ? undefined : listInbox({ limit: 1, itemId: item }),
    waiting,
  ]);
  if (!page.ok) return <FailureMessage failure={firstFailure(page)} />;
  const opened = named?.ok === true ? (named.data.items[0] ?? null) : undefined;
  return (
    <PageErrorSentences
      keys={[...page.data.items, ...(opened == null ? [] : [opened])].map((i) => i.refusalReason)}
    >
      <InboxScreen
        initial={page.data}
        counts={counted.ok ? counted.data.groups : []}
        companies={companies}
        person={person}
        givesLeads={givesLeads}
        opened={opened}
        openedFailure={named === undefined ? undefined : firstFailure(named)}
      />
    </PageErrorSentences>
  );
}

async function decidedBody(
  { after }: Address,
  companies: Record<number, string>,
  viewerId: string,
) {
  const page = await listInboxDecided({
    limit: PAGE_SIZE,
    ...(after === undefined ? {} : { cursor: after }),
  });
  if (!page.ok) return <FailureMessage failure={firstFailure(page)} />;
  return <InboxDecided page={page.data} viewerId={viewerId} companies={companies} after={after} />;
}
