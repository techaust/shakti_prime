import { hasGrant } from '@shakti/contracts';
import { Button, cn, Field, Input } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listSurplus } from '../../../../actions/returns';
import { SurplusLots } from '../../../../components/returns/surplus-lots';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { SURPLUS_VIEWS } from '../../../../screens/returns';
import { stockCompanies } from '../returns/companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-surplus'),
    (await getTranslations('returns'))('surplus.title'),
  );
}

type SurplusView = (typeof SURPLUS_VIEWS)[number];

const listHref = (entityId: number, view: SurplusView) =>
  `/inventory/surplus?company=${String(entityId)}&view=${view}` as Route;

/**
 * Inventory › Leftover stock (docs/03-roadmap-appendix/phase3.md §9.1, question 11 (a)): one
 * company's leftover stock at zero value, by state (available, held for a dispatch, used, written
 * off), each lot with its hub and bin. A holder of `inventory.stock.adjust` logs the leftovers of a
 * delivered dispatch by its number and writes an available lot off.
 */
export default async function SurplusPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-surplus'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const entityId = companyParam(query.company) ?? Number(Object.keys(companies)[0]);
  if (!(entityId in companies)) notFound();
  const asked = typeof query.view === 'string' ? query.view : 'available';
  const view: SurplusView = (SURPLUS_VIEWS as readonly string[]).includes(asked)
    ? (asked as SurplusView)
    : 'available';
  const t = await getTranslations('returns');
  const grants = access.entities.find((e) => e.entityId === entityId)?.grants ?? [];
  const canAdjust = hasGrant(grants, 'inventory.stock.adjust', 'entity');
  const page = await listSurplus({ entityId, state: view, limit: 50 });
  return (
    <Page title={t('surplus.title')} description={t('surplus.intro')}>
      {Object.keys(companies).length > 1 ? (
        <nav aria-label={t('companies')} className="flex flex-wrap gap-2">
          {Object.entries(companies).map(([id, name]) => (
            <Link
              key={id}
              href={listHref(Number(id), view)}
              aria-current={Number(id) === entityId ? 'page' : undefined}
              className={cn(
                'border-border rounded-md border px-3 py-1.5 text-sm',
                Number(id) === entityId && 'border-accent text-text font-medium',
              )}
            >
              {name}
            </Link>
          ))}
        </nav>
      ) : null}
      {canAdjust ? (
        <form
          action="/inventory/surplus/log"
          method="get"
          className="border-border flex flex-col gap-3 rounded-lg border p-4"
        >
          <h2 className="text-h3">{t('surplus.logHeading')}</h2>
          <input type="hidden" name="company" value={entityId} />
          <Field
            id="surplus-log-dispatch"
            label={t('surplus.dispatchNo')}
            helper={t('surplus.dispatchNoHelper')}
            actions={
              <Button type="submit" variant="secondary">
                {t('surplus.logLeftovers')}
              </Button>
            }
          >
            <Input
              name="dispatchNo"
              inputMode="numeric"
              maxLength={9}
              required
              autoComplete="off"
            />
          </Field>
        </form>
      ) : null}
      <nav
        aria-label={t('surplus.sections')}
        className="border-border flex flex-wrap gap-1 border-b"
      >
        {SURPLUS_VIEWS.map((v) => (
          <Link
            key={v}
            href={listHref(entityId, v)}
            aria-current={v === view ? 'page' : undefined}
            className={cn(
              'text-text-muted hover:text-text -mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 font-medium',
              v === view && 'border-accent text-text',
            )}
          >
            {t(`surplusStates.${v}`)}
          </Link>
        ))}
      </nav>
      {page.ok ? (
        <SurplusLots
          key={`${String(entityId)}-${view}-${page.data.items.map((l) => `${l.id}:${l.qty}`).join(',')}`}
          initial={page.data}
          entityId={entityId}
          state={view}
          canWriteOff={canAdjust}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
