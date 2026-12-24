import { reportLibrary } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ReportList } from '../../../components/reports/find-report';
import { Page } from '../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { reportPath } from '../../../screens/report-library';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('reports'), (await getTranslations('reports'))('title'));
}

/**
 * Reports (docs/runs/phase7/vs-insight.md point 1, BLUEPRINT §8.10): the one library, every report
 * the person's grants read, by the work it is about. A report they cannot read is not listed, so a
 * person without `finance.cost.read` reads of no stock value and no job costs. Whoever reads none is
 * told whose the reports are and where their own figures stand; no menu brings them here.
 */
export default async function ReportsPage() {
  const { principal, can } = await screenAccess(navRequires('reports'));
  const reads = navAnyOf('reports').some((grant) => can(grant.key, grant.scope));
  const t = await getTranslations('reports');
  const words = await getTranslations('reportPages.library');
  const groups = (reads ? reportLibrary(principal.permissions) : []).map(({ group, reports }) => ({
    id: group,
    name: words(`groups.${group}`),
    reports: reports.map(({ report, dates }) => ({
      id: report,
      href: reportPath(report),
      name: words(`reports.${report}.name`),
      line: words(`reports.${report}.line`),
      dates: words(`dates.${dates}`),
    })),
  }));
  return (
    <Page width="detail" title={t('title')}>
      {groups.length === 0 ? (
        <EmptyState
          message={words('empty')}
          action={
            <Button asChild>
              <Link href="/home">{words('home')}</Link>
            </Button>
          }
        />
      ) : (
        <ReportList
          groups={groups}
          findLabel={words('find')}
          nothingFound={words('nothingFound')}
        />
      )}
    </Page>
  );
}
