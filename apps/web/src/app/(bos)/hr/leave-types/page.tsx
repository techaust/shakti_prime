import { executeQuery, requestCoversAllCompanies } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listLeaveTypes } from '../../../../actions/hr';
import { LeaveTypesScreen } from '../../../../components/hr/leave-types-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';
import { settingCompanies } from '../companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-leave-types'),
    (await getTranslations('hr.leaveTypes'))('title'),
  );
}

/**
 * HR › Kinds of leave (docs/03-roadmap-appendix/phase5.md §5): what people can ask for in each
 * company and in all of them, and whether it is paid.
 */
export default async function LeaveTypesPage() {
  const screen = await screenAccess(navRequires('hr-leave-types'));
  const { principal, access } = screen;
  const t = await getTranslations('hr');
  const [list, coversGroup] = await Promise.all([
    listLeaveTypes({ includeArchived: true }),
    executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
      name: 'hr.leaveTypes.coversAll',
    }),
  ]);
  const failure = firstFailure(list);
  if (!list.ok || failure !== undefined) {
    return (
      <Page title={t('leaveTypes.title')} description={t('leaveTypes.intro')} width="detail">
        {failure === undefined ? null : (
          <ReadFailed title={t('leaveTypes.failed')} failure={failure} />
        )}
      </Page>
    );
  }
  return (
    <DrawnFor>
      <LeaveTypesScreen
        initial={list.data}
        companies={settingCompanies(principal, access, coversGroup, t('wholeGroup'))}
        coversGroup={coversGroup}
        canChooseAll={canChooseAllCompanies(screen)}
      />
    </DrawnFor>
  );
}
