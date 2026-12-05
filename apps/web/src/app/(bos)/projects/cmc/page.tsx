import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cmcRegisterCounts, listCmcRegister } from '../../../../actions/project-handover';
import { CmcRegister } from '../../../../components/projects/cmc-register';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { formatCount } from '../../../../screens/format';
import {
  CMC_REGISTER_STATES,
  cmcRegisterHref,
  cmcRegisterState,
} from '../../../../screens/handover';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('projects-cmc'), (await getTranslations('projects.cmc'))('title'));
}

/**
 * The CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07): one company's maintenance
 * contracts of PM Surya Ghar installations, counted by state and listed for one state (due first),
 * the soonest end first; Renew for a holder of `projects.write` for the company. For those who
 * read the company's projects (`projects.read`, entity); `?company=` names the company and
 * `?state=` the state.
 */
export default async function CmcRegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('projects-cmc'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const state = cmcRegisterState(typeof query.state === 'string' ? query.state : undefined);
  const t = await getTranslations('projects.cmc');
  const states = await getTranslations('projects.handover.cmc.states');
  const names = companyNames(access);
  const [counts, page] = await Promise.all([
    cmcRegisterCounts({ entityId }),
    listCmcRegister({ entityId, state }),
  ]);
  const linkClass = (current: boolean) =>
    current
      ? 'border-accent bg-surface rounded-md border px-3 py-1.5 font-medium'
      : 'border-border text-text-muted hover:text-text rounded-md border px-3 py-1.5';

  return (
    <Page title={t('title')} description={t('intro')}>
      {principal.entityIds.length > 1 ? (
        <nav aria-label={t('company')} className="flex flex-wrap gap-2">
          {principal.entityIds.map((id) => (
            <Link
              key={id}
              href={cmcRegisterHref(id, state)}
              aria-current={id === entityId ? 'page' : undefined}
              className={linkClass(id === entityId)}
            >
              {names[id] ?? String(id)}
            </Link>
          ))}
        </nav>
      ) : null}
      {!counts.ok ? (
        <FailureMessage failure={firstFailure(counts)} />
      ) : (
        <nav aria-label={t('states')} className="flex flex-wrap gap-2">
          {CMC_REGISTER_STATES.map((s) => (
            <Link
              key={s}
              href={cmcRegisterHref(entityId, s)}
              aria-current={s === state ? 'page' : undefined}
              className={linkClass(s === state)}
            >
              {states(s)}{' '}
              <span className="tabular-nums" data-dynamic>
                {formatCount(counts.data[s])}
              </span>
            </Link>
          ))}
        </nav>
      )}
      {!page.ok ? (
        <FailureMessage failure={firstFailure(page)} />
      ) : (
        <CmcRegister
          key={`${String(entityId)}-${state}`}
          entityId={entityId}
          state={state}
          initial={page.data}
          canRenew={hasGrant(principal.permissions, 'projects.write', 'entity')}
        />
      )}
    </Page>
  );
}
