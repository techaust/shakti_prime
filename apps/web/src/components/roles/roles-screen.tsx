import type { RoleSummaryDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDate } from '../../screens/format';

/**
 * Admin › Roles: each staff role with one sentence on what it is for and how many people hold it; a
 * row opens what the role can do. The sentence is about the role as it was set up, so one an
 * Executive has changed says since when.
 */
export function RolesScreen({ roles }: { roles: readonly RoleSummaryDto[] }) {
  const t = useTranslations('adminRoles');
  const names = useTranslations('roles');
  if (roles.length === 0) return <EmptyState message={t('empty')} />;
  return (
    <div className="flex flex-col gap-3">
      <PlainTable
        caption={t('caption')}
        rows={roles}
        rowKey={(role) => role.key}
        columns={[
          {
            id: 'role',
            header: t('columns.role'),
            primary: true,
            cell: (role) => (
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Link
                  href={`/admin/roles/${role.key}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {names(role.key)}
                </Link>
                {role.customisedAt === null ? null : (
                  <StatusBadge>
                    {t('customised', { date: formatDate(role.customisedAt) })}
                  </StatusBadge>
                )}
              </span>
            ),
          },
          {
            id: 'about',
            header: t('columns.about'),
            phonePlace: 'own',
            phoneLabel: null,
            cell: (role) => <span className="text-text-muted">{t(`about.${role.key}`)}</span>,
          },
          {
            id: 'people',
            header: t('columns.people'),
            phoneLabel: null,
            align: 'end',
            numeric: true,
            cell: (role) => t('peopleCount', { count: role.holderCount }),
          },
        ]}
      />
      {roles.some((role) => role.customisedAt !== null) ? (
        <p className="text-text-muted text-body-dense">{t('aboutChanged')}</p>
      ) : null}
    </div>
  );
}
