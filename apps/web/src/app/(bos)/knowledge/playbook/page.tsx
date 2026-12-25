import { EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  countPlaybook,
  listPlaybook,
  loadPlaybookPeople,
  loadPlaybookReview,
} from '../../../../actions/playbook';
import { RelatedPages } from '../../../../components/assistants/related-pages';
import { DraftRules, NewRule } from '../../../../components/knowledge/new-rule';
import { PlaybookScreen } from '../../../../components/knowledge/playbook-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { PLAYBOOK_STATE_VALUES, PLAYBOOK_TYPE_VALUES } from '../../../../screens/contract-values';
import { playbookHref, playbookLook, rulesOf } from '../../../../screens/playbook';
import { relatedPages } from '../../../../screens/related-pages';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('knowledge-playbook'),
    (await getTranslations('playbook'))('title'),
  );
}

/**
 * The Playbook (docs/03-roadmap-appendix/phase2.md §5.4, PRD AI-01): the rules to approve, in force
 * and retired, each list beside the rule the address names. An Executive or GM writes, edits and
 * retires drafts; an Executive approves, retires an approved rule and settles a clash.
 */
export default async function PlaybookPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('knowledge-playbook'));
  const { principal, access, activeEntityId, can } = screen;
  const t = await getTranslations('playbook');
  const look = playbookLook(await searchParams, principal.entityIds);
  const listed = listPlaybook(rulesOf(look));
  // With none named, the first of the list stands beside it where there is room.
  const about =
    look.rule === undefined
      ? listed.then((list) => (list.ok ? list.data.directives[0]?.id : undefined))
      : Promise.resolve(look.rule);
  const opened = about.then((directiveId) =>
    directiveId === undefined
      ? undefined
      : Promise.all([loadPlaybookReview({ directiveId }), loadPlaybookPeople({ directiveId })]),
  );
  const [page, counts, open] = await Promise.all([
    listed,
    countPlaybook({ type: look.type, company: look.company }),
    opened,
  ]);
  const [review, people] = open ?? [];
  const rule = review?.ok === true ? review.data : undefined;
  const gone =
    look.rule !== undefined &&
    review?.ok === false &&
    ['playbook_directive_missing', 'forbidden'].includes(review.error);
  // A link to a rule alone, from a file or an answer of Ask: its own list stands beside it.
  if (look.state === undefined && look.rule !== undefined && rule !== undefined) {
    redirect(playbookHref({ ...look, state: rule.directive.state }));
  }
  const state = look.state ?? 'draft';
  const narrowed = look.type !== null || look.company !== null;
  const names = companyNames(access);
  const writer = {
    companies: principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) })),
    allCompanies: activeEntityId === undefined,
    readsManagement: can('knowledge.vault.read.management', 'all'),
  };
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={<NewRule writer={writer} />}
      secondary={<DraftRules writer={writer} />}
      tabs={
        <PageTabs label={t('tabs.label')}>
          {PLAYBOOK_STATE_VALUES.map((each) => (
            <PageTab
              key={each}
              asChild
              current={each === state}
              {...(counts.ok ? { count: counts.data[each] } : {})}
            >
              <Link href={playbookHref({ ...look, state: each, rule: undefined })}>
                {t(`tabs.${each}`)}
              </Link>
            </PageTab>
          ))}
        </PageTabs>
      }
      // On a phone an open rule has the page and the bar of buttons to itself.
      className="max-md:has-[[data-beside-open]]:[&>div:first-child]:sr-only max-md:has-[[data-beside-open]]:[&>div:first-child_[data-action-bar]]:hidden max-md:has-[[data-beside-open]]:[&>nav]:hidden max-md:has-[[data-beside-open]]:[&>[role=search]]:hidden"
    >
      <RelatedPages pages={relatedPages(can, 'playbook')} />
      <ListFilters
        label={t('filters.label')}
        wraps
        // A list with other rules has another one beside it, or none.
        startsOver={['rule']}
        filters={[
          {
            param: 'kind',
            label: t('filters.type'),
            all: t('filters.anyType'),
            options: PLAYBOOK_TYPE_VALUES.map((value) => ({ value, label: t(`type.${value}`) })),
          },
          {
            param: 'company',
            label: t('filters.company'),
            all: t('filters.anyCompany'),
            options: [
              { value: 'group', label: t('filters.everyCompany') },
              ...writer.companies.map((c) => ({ value: String(c.id), label: c.name })),
            ],
          },
        ]}
      />
      {page.ok ? (
        <PlaybookScreen
          look={look}
          page={page.data}
          review={rule}
          people={people?.ok === true ? people.data : undefined}
          gone={gone}
          ruleFailure={
            look.rule === undefined || review === undefined || gone
              ? undefined
              : firstFailure(review)
          }
          writer={writer}
          canApprove={can('knowledge.playbook.approve', 'all')}
          empty={
            narrowed ? (
              <EmptyState title={t('list.none.title')} message={t('list.none.message')} />
            ) : (
              <EmptyState
                title={t(`list.nothing.${state}.title`)}
                message={t(`list.nothing.${state}.message`)}
                {...(state === 'retired'
                  ? {}
                  : { action: <NewRule writer={writer} label={t('writeButton')} /> })}
              />
            )
          }
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
