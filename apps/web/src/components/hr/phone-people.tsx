import type { PhonePersonDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDateTime } from '../../screens/format';
import { personPhonesHref } from '../../screens/staff';

/**
 * People › Phones (fu-phone-empty): the people who have signed in to Shakti Field, by name. A name
 * opens the person's phones, where one is signed out, or emptied when it is lost.
 */
export async function PhonePeople({
  rows,
  companies,
}: {
  rows: readonly PhonePersonDto[];
  /** The companies' names, when the reader sees several. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = await getTranslations('hr.phones');
  return (
    <PlainTable
      caption={t('caption')}
      columns={[
        {
          id: 'name',
          header: t('columns.name'),
          primary: true,
          cell: (r) => (
            <>
              <Link
                href={personPhonesHref(r.userId)}
                aria-label={t('openLabel', { name: r.name })}
                className="font-medium"
              >
                {r.name}
              </Link>
              {companies === undefined ? null : (
                <span className="text-text-muted text-body-dense block font-normal">
                  {r.entityIds.map((id) => companies[id] ?? String(id)).join(', ')}
                </span>
              )}
            </>
          ),
        },
        {
          id: 'phones',
          header: t('columns.phones'),
          cell: (r) => (
            <span className="flex flex-wrap items-center gap-2">
              {t('count', { signedIn: r.signedIn, phones: r.phones })}
              {r.emptying === 0 ? null : (
                <StatusBadge tone="warning">{t('emptying', { count: r.emptying })}</StatusBadge>
              )}
            </span>
          ),
        },
        {
          id: 'lastUsed',
          header: t('columns.lastUsed'),
          cell: (r) => (r.lastSeenAt === null ? t('neverUsed') : formatDateTime(r.lastSeenAt)),
        },
      ]}
      rows={rows}
      rowKey={(r) => r.userId}
    />
  );
}
