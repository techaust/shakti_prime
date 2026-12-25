import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getMyExpenses } from '../../../../actions/expenses';
import { NewClaimLink } from '../../../../components/my-work/actions';
import { MyClaims } from '../../../../components/my-work/my-claims';
import { MyWorkPage } from '../../../../components/my-work/my-work-page';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { istToday } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-expenses'), (await getTranslations('nav'))('myExpenses'));
}

/**
 * My work, Claims (docs/runs/phase7/vs-people.md point 15, PRD FIN-07): the person's expense claims
 * with where each is now. Each opens on a page of its own.
 */
export default async function MyClaimsPage() {
  const screen = await screenAccess(navRequires('my-expenses'));
  const [t, words, read] = await Promise.all([
    getTranslations('myWork.claims'),
    getTranslations('myWork'),
    getMyExpenses(),
  ]);
  const failure = firstFailure(read);
  const onStaff = read.ok && read.data.companies.length > 0;
  return (
    <MyWorkPage screen={screen} tab="claims" primary={onStaff ? <NewClaimLink /> : null}>
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {!read.ok ? null : read.data.claims.length > 0 ? (
        <MyClaims
          screen={read.data}
          companies={read.data.companies.length > 1 ? companyNames(screen.access) : undefined}
          today={istToday(new Date())}
        />
      ) : onStaff ? (
        <EmptyState title={t('emptyTitle')} message={t('emptyNote')} />
      ) : (
        <EmptyState title={words('notOnStaff.title')} message={t('notOnStaffNote')} />
      )}
    </MyWorkPage>
  );
}
