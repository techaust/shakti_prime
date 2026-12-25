import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatCount } from '../../screens/format';
import type { MoneyCompany, OtherCompany } from '../../screens/money-company';

export interface CompaniesWaitingProps {
  company: Pick<MoneyCompany, 'others'>;
  /**
   * How much waits in one company, by the area's own count under the reader's own rights: what its
   * page says once it is opened. Undefined when it cannot be read; the company then stays out.
   */
  count: (entityId: number) => Promise<number | undefined>;
  /** The same page for that company, whose name in the address is `param`. */
  href: (param: string | undefined) => Route;
}

/**
 * What waits in the reader's other companies, beside the choice of the company (W44): a money page
 * shows one company at a time, and says here where else there is something to do. The page does not
 * wait for these counts.
 */
export function CompaniesWaiting(props: CompaniesWaitingProps) {
  if (props.company.others.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <Waiting {...props} />
    </Suspense>
  );
}

export async function Waiting({ company, count, href }: CompaniesWaitingProps) {
  const counted = await Promise.all(
    company.others.map(async (other): Promise<[OtherCompany, number]> => [
      other,
      (await count(other.entityId)) ?? 0,
    ]),
  );
  const waiting = counted.filter(([, waits]) => waits > 0);
  if (waiting.length === 0) return null;
  const t = await getTranslations('money');
  return (
    <nav aria-label={t('waitsElsewhere')} className="text-body-dense">
      <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <li aria-hidden className="text-text-muted">
          {t('waitsElsewhere')}
        </li>
        {waiting.map(([{ entityId, name, param }, waits]) => (
          <li key={entityId}>
            <Link href={href(param)} className="text-accent-text hover:underline">
              {t('companyWaits', { company: name, count: formatCount(waits) })}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
