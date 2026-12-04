import { hasGrant, type PermissionGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { REPORT_LIBRARY } from '../../../screens/reports';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('reports'), (await getTranslations('reports'))('title'));
}

/**
 * Reports (`reports.read`, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §8.10): the library,
 * each report the viewer's grants read, with what it shows. A report the viewer cannot read is
 * not listed, so a person without `finance.cost.read` sees no stock valuation, and (RP1b) no
 * job-cost variance, and only a reader of every payee's statement sees the incentive statements.
 */
export default async function ReportsPage() {
  const { principal } = await screenAccess(navRequires('reports'));
  const t = await getTranslations('reports');
  const holds = (g: PermissionGrant) => hasGrant(principal.permissions, g.key, g.scope);
  // RP1b: an entry may need one of several grants (`anyOf`), as the incentive statements do.
  const held = REPORT_LIBRARY.filter(
    (entry) =>
      entry.requires.every(holds) && (entry.anyOf === undefined || entry.anyOf.some(holds)),
  );
  return (
    <Page width="detail" title={t('title')} description={t('intro')}>
      {held.length === 0 ? (
        <p className="text-text-muted">{t('libraryEmpty')}</p>
      ) : (
        <ul aria-label={t('library')} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {held.map((entry) => (
            <li key={entry.key}>
              <Link
                href={entry.href as Route}
                className="bg-surface border-border hover:border-border-strong hover:bg-surface-2 flex h-full flex-col gap-1 rounded-lg border p-4 transition-colors duration-(--motion-fast) ease-out"
              >
                <span className="font-semibold">{t(`entries.${entry.key}.title`)}</span>
                <span className="text-text-muted text-sm">{t(`entries.${entry.key}.line`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
