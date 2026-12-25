import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getLeaveScreen } from '../../../../actions/hr';
import { ListPlace } from '../../../../components/finance/list-place';
import { AskLeaveLink } from '../../../../components/my-work/actions';
import { MyLeave } from '../../../../components/my-work/my-leave';
import { MyWorkPage } from '../../../../components/my-work/my-work-page';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-leave'), (await getTranslations('nav'))('myLeave'));
}

/**
 * My work, Leave (docs/runs/phase7/vs-people.md point 14, PRD HR-02): what leave the person has
 * left, and what they asked for with its answer, in each company whose staff list has them.
 */
export default async function MyLeavePage() {
  const screen = await screenAccess(navRequires('my-leave'));
  const [t, words, read] = await Promise.all([
    getTranslations('myWork.leave'),
    getTranslations('myWork'),
    getLeaveScreen(),
  ]);
  const failure = firstFailure(read);
  const names = companyNames(screen.access);
  const own = read.ok ? read.data.own : [];
  return (
    <MyWorkPage screen={screen} tab="leave" primary={own.length > 0 ? <AskLeaveLink main /> : null}>
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {read.ok ? (
        own.length === 0 ? (
          <EmptyState
            title={words(read.data.left ? 'hasLeft.title' : 'notOnStaff.title')}
            message={words(read.data.left ? 'hasLeft.note' : 'notOnStaff.note')}
          />
        ) : (
          <ListPlace label={words('yourLeave')}>
            <div className="flex min-w-0 flex-col gap-7">
              {own.map((record) => (
                <MyLeave
                  key={record.id}
                  screen={read.data}
                  record={record}
                  company={own.length > 1 ? (names[record.entityId] ?? '') : undefined}
                />
              ))}
            </div>
          </ListPlace>
        )
      ) : null}
    </MyWorkPage>
  );
}
