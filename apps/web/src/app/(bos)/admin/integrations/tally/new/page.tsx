import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { tallyComputers } from '../../../../../../actions/tally-computers';
import { FailedRead } from '../../../../../../components/integrations/failed-read';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { ComputerSetup } from '../../../../../../components/tally/computer-setup';
import { navRequires } from '../../../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../../../screens/access';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-tally'),
    (await getTranslations('tallyConnectors.setup'))('title'),
  );
}

/**
 * Settings › Tally › Set up a computer, and a new key for one (`?computer=<id>`): the group's, so
 * only while every company is viewed. The key itself is never in the address or in what the
 * server sends with the page: the action that makes it answers it once.
 */
export default async function ComputerSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ computer?: string | string[] }>;
}) {
  const screen = await screenAccess(navRequires('admin-tally'));
  const t = await getTranslations('tallyConnectors');
  const { computer: asked } = await searchParams;
  const read = await tallyComputers();
  const back = { href: '/admin/integrations/tally', label: t('setup.back') };
  if (!read.ok || !read.data.coversGroup) {
    return (
      <Page title={t('setup.title')} back={back} width="form">
        {read.ok ? (
          <p>{t(canChooseAllCompanies(screen) ? 'groupNote' : 'groupAsk')}</p>
        ) : (
          <FailedRead failure={firstFailure(read)} />
        )}
      </Page>
    );
  }
  if (asked === undefined)
    return (
      <DrawnFor>
        <ComputerSetup />
      </DrawnFor>
    );
  const found = read.data.computers.find(
    (c) => c.connector.id === asked && c.connector.revokedAt === null,
  );
  // Stopped meanwhile, or an address from elsewhere: the page of the computers says how it stands.
  if (found === undefined) redirect('/admin/integrations/tally');
  const { id, name, keyHint, nextKeyHint } = found.connector;
  return (
    <DrawnFor>
      <ComputerSetup computer={{ id, name, keyHint, nextKeyHint }} />
    </DrawnFor>
  );
}
