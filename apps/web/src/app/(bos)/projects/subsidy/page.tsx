import { StatusBadge } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listSubsidyQueue } from '../../../../actions/subsidy';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { formatDate, formatCount } from '../../../../screens/format';
import { projectHref } from '../../../../screens/projects';
import { firstFailure } from '../../../../screens/result';
import { GATE_STATE_TONE, subsidyQueueHref } from '../../../../screens/subsidy';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('projects-subsidy'), (await getTranslations('subsidy'))('title'));
}

/**
 * Subsidy approvals (docs/03-roadmap-appendix/phase4.md §7.1): one company's PM Surya Ghar
 * projects per stage, and the approvals from the portal or the DISCOM waiting at their project's
 * stage, the longest waiting first, each opening its project's Subsidy tab. For those who send and
 * decide them (`projects.gate.approve`); `?company=` names the company.
 */
export default async function SubsidyQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('projects-subsidy'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('subsidy');
  const names = companyNames(access);
  const result = await listSubsidyQueue({ entityId });

  return (
    <Page title={t('title')} description={t('intro')}>
      {principal.entityIds.length > 1 ? (
        <nav aria-label={t('queue.company')} className="flex flex-wrap gap-2">
          {principal.entityIds.map((id) => (
            <Link
              key={id}
              href={subsidyQueueHref(id)}
              aria-current={id === entityId ? 'page' : undefined}
              className={
                id === entityId
                  ? 'border-accent bg-surface rounded-md border px-3 py-1.5 font-medium'
                  : 'border-border text-text-muted hover:text-text rounded-md border px-3 py-1.5'
              }
            >
              {names[id] ?? String(id)}
            </Link>
          ))}
        </nav>
      ) : null}
      {!result.ok ? (
        <FailureMessage failure={firstFailure(result)} />
      ) : (
        <>
          <section aria-labelledby="subsidy-stages" className="flex flex-col gap-3">
            <h2 id="subsidy-stages" className="text-base font-semibold">
              {t('queue.stagesTitle')}
            </h2>
            <dl className="border-border bg-surface grid grid-cols-2 gap-3 rounded-lg border p-4 sm:grid-cols-3 lg:grid-cols-5">
              {result.data.stages.map((s) => (
                <div key={s.stage} className="flex flex-col gap-0.5">
                  <dt className="text-text-muted text-sm">{t(`stages.${s.stage}`)}</dt>
                  <dd className="text-lg font-semibold tabular-nums" data-dynamic>
                    {formatCount(s.count)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="subsidy-waiting" className="flex flex-col gap-3">
            <h2 id="subsidy-waiting" className="text-base font-semibold">
              {t('queue.gatesTitle')}
            </h2>
            {result.data.gates.length === 0 ? (
              <p className="text-text-muted">{t('queue.empty')}</p>
            ) : (
              <div className="border-border bg-surface overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">{t('queue.caption')}</caption>
                  <thead className="text-text-muted">
                    <tr className="border-border border-b">
                      <th scope="col" className="px-4 py-2 font-medium">
                        {t('queue.columns.project')}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {t('queue.columns.customer')}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {t('queue.columns.approval')}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {t('queue.columns.status')}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {t('queue.columns.since')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.gates.map((g) => (
                      <tr key={g.gateId} className="border-border border-b last:border-b-0">
                        <th scope="row" className="px-4 py-2 font-medium">
                          <Link
                            href={`${projectHref(entityId, g.projectId)}?tab=subsidy` as Route}
                            className="text-accent-text hover:underline"
                          >
                            {g.projectNo}
                          </Link>
                        </th>
                        <td className="px-4 py-2">
                          {g.customerName ?? t('queue.noCustomer')}
                          {g.village === null ? null : (
                            <span className="text-text-muted block">{g.village}</span>
                          )}
                        </td>
                        <td className="px-4 py-2">{t(`gates.${g.gate}`)}</td>
                        <td className="px-4 py-2">
                          <StatusBadge tone={GATE_STATE_TONE[g.state]}>
                            {t(`gateStates.${g.state}`)}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2" data-dynamic>
                          {formatDate(g.stateChangedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.data.more ? (
              <p className="text-text-muted text-sm">
                {t('queue.more', { count: result.data.gates.length })}
              </p>
            ) : null}
          </section>
        </>
      )}
    </Page>
  );
}
