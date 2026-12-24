import {
  hasGrant,
  type PermissionKey,
  type Principal,
  type ReturnSourceRowDto,
} from '@shakti/contracts';
import type { UserAccess } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listReturnSources } from '../../actions/return-work';
import { companyParam } from '../../screens/customers';
import { formatDate } from '../../screens/format';
import { readGrown, stepsParam, withQuery } from '../../screens/grown-list';
import { firstFailure } from '../../screens/result';
import {
  customerReturnHref,
  LEFTOVERS_LOG_PATH,
  logLeftoversHref,
  RETURN_NEW_PATH,
  RETURNS_PATH,
  supplierReturnHref,
} from '../../screens/returns';
import { GrowList } from '../screens/grow-list';
import { ReadFailed } from '../screens/read-failed';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';

/** What is started: goods back from a customer or to a vendor, or leftovers of a job. */
export type SourcePurpose = 'customer' | 'supplier' | 'leftovers';

/** The right each needs in the company of what it starts from. */
export const SOURCE_RIGHT = {
  customer: 'inventory.stock.adjust',
  supplier: 'procurement.grn.write',
  leftovers: 'inventory.stock.adjust',
} as const satisfies Record<SourcePurpose, PermissionKey>;

/** The companies where the person may start it, by id. */
export function sourceCompanies(
  purpose: SourcePurpose,
  principal: Pick<Principal, 'entityIds'>,
  access: UserAccess,
): Record<number, string> {
  return Object.fromEntries(
    access.entities
      .filter(
        (e) =>
          principal.entityIds.includes(e.entityId) &&
          hasGrant(e.grants, 'inventory.stock.read', 'entity') &&
          hasGrant(e.grants, SOURCE_RIGHT[purpose], 'entity'),
      )
      .map((e) => [e.entityId, e.entityName]),
  );
}

/**
 * Where a return or leftovers start (docs/03-roadmap-appendix/phase3.md §9.1): the last deliveries,
 * or receipts for goods that go back to a vendor, with a search by number or name. One whose goods
 * are all back already, or whose order is closed, says so in place of its link; leftovers may be
 * logged from any delivery.
 */
export async function SourceFinder({
  purpose,
  query,
  principal,
  access,
}: {
  purpose: SourcePurpose;
  query: Readonly<Record<string, string | string[] | undefined>>;
  principal: Principal;
  access: UserAccess;
}) {
  const companies = sourceCompanies(purpose, principal, access);
  const ids = Object.keys(companies).map(Number);
  const asked = companyParam(query.company);
  const [first] = ids;
  if (first === undefined || (asked !== undefined && !(asked in companies))) notFound();
  // Over several companies a list takes the right in each of them, so it stands on one company
  // while the person holds the right in some alone.
  const inAll = principal.entityIds.every((id) => id in companies);
  const entityId = asked ?? (ids.length === 1 || !inAll ? first : undefined);
  const scope = entityId === undefined ? {} : { entityId };
  const company = asked === undefined ? undefined : String(asked);
  const typed = query.q ?? query.dispatchNo;
  const q =
    typeof typed === 'string' && typed.trim() !== '' ? typed.trim().slice(0, 80) : undefined;
  const steps = stepsParam(query.show);
  const kind = purpose === 'supplier' ? 'supplier' : 'customer';
  const path = purpose === 'leftovers' ? LEFTOVERS_LOG_PATH : RETURN_NEW_PATH;
  const both =
    purpose !== 'leftovers' &&
    Object.keys(sourceCompanies('customer', principal, access)).length > 0 &&
    Object.keys(sourceCompanies('supplier', principal, access)).length > 0;

  const recent = () =>
    readGrown(steps, ({ limit, ...page }) =>
      listReturnSources({ ...scope, kind, limit: Math.min(limit, 50), ...page }),
    );
  const found =
    q === undefined ? undefined : await listReturnSources({ ...scope, kind, q, limit: 50 });
  const none = found?.ok === true && found.data.items.length === 0;
  // A number that names nothing is answered above the last ones, which stay in sight.
  const list = found === undefined || none ? await recent() : found;
  const rows = list.ok ? list.data.items : [];
  const failure = firstFailure(list);
  const t = await getTranslations('returns.find');
  const several = ids.length > 1 && entityId === undefined ? companies : undefined;

  return (
    <Page
      width="form"
      back={{
        href: withQuery(RETURNS_PATH, {
          company,
          view: purpose === 'leftovers' ? 'leftovers' : undefined,
        }),
        label: purpose === 'leftovers' ? t('leftovers') : t('returns'),
      }}
      title={purpose === 'leftovers' ? t('logTitle') : t('returnTitle')}
      description={t(`about.${purpose}`)}
      {...(both
        ? {
            tabs: (
              <PageTabs label={t('where')}>
                {(['customer', 'supplier'] as const).map((each) => (
                  <PageTab key={each} asChild current={each === purpose}>
                    <Link
                      href={
                        withQuery(RETURN_NEW_PATH, {
                          company,
                          to: each === 'supplier' ? 'vendor' : undefined,
                        }) as Route
                      }
                    >
                      {t(`tabs.${each}`)}
                    </Link>
                  </PageTab>
                ))}
              </PageTabs>
            ),
          }
        : {})}
    >
      <ListFilters
        label={t('searchLabel')}
        search={{ param: 'q', label: t(`search.${kind}`), least: 1 }}
        filters={
          ids.length > 1
            ? [
                {
                  param: 'company',
                  label: t('company'),
                  all: inAll ? t('anyCompany') : (companies[first] ?? ''),
                  options: Object.entries(companies)
                    .filter(([id]) => inAll || Number(id) !== first)
                    .map(([value, label]) => ({ value, label })),
                },
              ]
            : []
        }
      />
      {none ? (
        <NoticeBand
          tone="plain"
          title={t(`none.${kind}`, { text: q ?? '' })}
          detail={t(`noneNote.${kind}`)}
        />
      ) : null}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {list.ok ? (
        <Section title={found === undefined || none ? t(`lately.${kind}`) : t('found')}>
          {rows.length === 0 ? (
            <EmptyState title={t(`empty.${kind}`)} message={t(`emptyNote.${kind}`)} />
          ) : (
            <Sources purpose={purpose} rows={rows} companies={several} />
          )}
        </Section>
      ) : null}
      {list.ok && list.data.more ? <p className="text-text-muted">{t('more')}</p> : null}
      {list.ok && (found === undefined || none) ? (
        <GrowList
          shown={rows.length}
          steps={steps}
          more={list.data.nextCursor !== null}
          href={withQuery(path, {
            company,
            to: purpose === 'supplier' ? 'vendor' : undefined,
            show: String(steps + 1),
          })}
        />
      ) : null}
    </Page>
  );
}

/** The deliveries or receipts to choose from, each with whom it went to or came from. */
async function Sources({
  purpose,
  rows,
  companies,
}: {
  purpose: SourcePurpose;
  rows: readonly ReturnSourceRowDto[];
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = await getTranslations('returns.find');
  const kind = purpose === 'supplier' ? 'supplier' : 'customer';
  const hrefOf = (row: ReturnSourceRowDto) =>
    purpose === 'leftovers'
      ? logLeftoversHref(row.entityId, row.sourceId)
      : purpose === 'supplier'
        ? supplierReturnHref(row.entityId, row.sourceId)
        : customerReturnHref(row.entityId, row.sourceId);
  /** Why nothing can come back from it any more. */
  const over = (row: ReturnSourceRowDto) =>
    purpose === 'leftovers'
      ? undefined
      : row.nothingLeft
        ? t(`over.nothingLeft.${kind}`)
        : row.orderTakesReturn === false
          ? t(`over.orderClosed.${kind}`)
          : undefined;
  return (
    <PlainTable
      caption={t(`lately.${kind}`)}
      rows={rows}
      rowKey={(row) => row.sourceId}
      columns={[
        {
          id: 'who',
          header: t(`columns.${kind}`),
          primary: true,
          cell: (row) => {
            const name = row.party ?? t('partyHidden');
            const facts = [
              ...(row.place === null ? [] : [row.place]),
              t(`source.${kind}`, { number: row.sourceNo }),
              ...(row.orderNo === null ? [] : [row.orderNo]),
              ...(companies?.[row.entityId] === undefined ? [] : [companies[row.entityId]]),
            ];
            return (
              <span className="flex min-w-0 flex-col">
                {over(row) === undefined ? (
                  <Link href={hrefOf(row)} className="font-semibold hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span className="font-semibold">{name}</span>
                )}
                <span className="text-text-muted text-body-dense">{facts.join(', ')}</span>
              </span>
            );
          },
        },
        {
          id: 'held',
          header: t('columns.held'),
          cell: (row) => (
            <span className="text-text-muted">
              {over(row) ??
                (row.lines > 1
                  ? t('firstAndMore', { item: row.firstItem, count: row.lines - 1 })
                  : row.firstItem)}
            </span>
          ),
        },
        {
          id: 'day',
          header: t('columns.date'),
          align: 'end',
          numeric: true,
          cell: (row) => <time dateTime={row.at}>{formatDate(row.at)}</time>,
        },
      ]}
    />
  );
}

/** What a source that takes nothing more says, with the way to another. */
export async function SourceClosed({
  title,
  message,
  back,
}: {
  title: string;
  message: string;
  back: { href: string; label: string };
}) {
  return (
    <Page width="form" title={title} back={back}>
      <EmptyState
        title={message}
        message={(await getTranslations('returns.find'))('closedNote')}
        action={
          <Button asChild variant="secondary">
            <Link href={back.href as Route}>{back.label}</Link>
          </Button>
        }
      />
    </Page>
  );
}
