import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listChecklists } from '../../../../actions/project-qc';
import { ChecklistsScreen } from '../../../../components/projects/checklists-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-checklists'),
    (await getTranslations('checklists'))('title'),
  );
}

/**
 * Settings › Checklists (docs/03-roadmap-appendix/phase4.md §7.3, `projects.write` for every
 * company): each business line's steps with their quality checklist for one company, the one
 * being viewed or chosen with `?company=`, and a new version published by the Executive.
 */
export default async function ChecklistsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-checklists'));
  const { principal, access, activeEntityId } = screen;
  const asked = companyParam((await searchParams).company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('checklists');
  const checklists = await listChecklists({ entityId });
  const names = companyNames(access);
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {checklists.ok ? (
        <ChecklistsScreen
          key={entityId}
          entityId={entityId}
          initial={checklists.data}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <FailureMessage failure={firstFailure(checklists)} />
      )}
    </Page>
  );
}
