import { STAFF_ROLE_KEYS, type StaffRoleKey } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getRoleGrants } from '../../../../../actions/admin';
import { RoleEditor } from '../../../../../components/roles/role-editor';
import { ReadFailed } from '../../../../../components/companies/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { navRequires } from '../../../../../nav';
import { formatDate } from '../../../../../screens/format';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const isStaffRole = (key: string): key is StaffRoleKey =>
  (STAFF_ROLE_KEYS as readonly string[]).includes(key);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roleKey: string }>;
}): Promise<Metadata> {
  const { roleKey } = await params;
  const roles = await getTranslations('roles');
  const t = await getTranslations('adminRoles');
  return screenTitle(
    navRequires('admin-roles'),
    isStaffRole(roleKey) ? t('roleTitle', { role: roles(roleKey) }) : t('title'),
  );
}

/**
 * One staff role's permissions (docs/03-roadmap-appendix/phase1.md §6.2): the catalogue grouped by module, a
 * scope for each, and the save that signs the role's holders out. An agent role or any other key
 * meets the not-found screen: agents keep their fixed sets (docs/07-security.md §3.3).
 */
export default async function RolePage({ params }: { params: Promise<{ roleKey: string }> }) {
  const { access } = await screenAccess(navRequires('admin-roles'));
  const { roleKey } = await params;
  if (!isStaffRole(roleKey)) notFound();
  const page = await getRoleGrants({ roleKey });
  if (!page.ok) {
    const t = await getTranslations('adminRoles');
    const roles = await getTranslations('roles');
    return (
      <Page title={roles(roleKey)} back={{ href: '/admin/roles', label: t('back') }} width="form">
        <ReadFailed failure={firstFailure(page)} />
      </Page>
    );
  }
  const t = await getTranslations('adminRoles');
  const { customisedAt } = page.data.role;
  return (
    <DrawnFor>
      <RoleEditor
        initial={page.data}
        holdsRole={access.entities.some((e) => e.roleKey === roleKey)}
        badge={
          customisedAt === null ? undefined : (
            <StatusBadge>{t('customised', { date: formatDate(customisedAt) })}</StatusBadge>
          )
        }
        notice={
          page.data.groupScope ? undefined : (
            <div role="note">
              <NoticeBand tone="plain" title={t('groupScopeNotice')} />
            </div>
          )
        }
      />
    </DrawnFor>
  );
}
