import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { tallyComputers } from '../../../../../actions/tally-computers';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import { Page } from '../../../../../components/shell/page';
import { TallyPageMore } from '../../../../../components/tally/tally-asks';
import { TallyOverview } from '../../../../../components/tally/tally-overview';
import { navRequires } from '../../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-tally'),
    (await getTranslations('tallyConnectors'))('title'),
  );
}

/**
 * Settings › Tally (`admin.integrations.write`; docs/03-roadmap-appendix/phase5.md §6.3,
 * docs/runs/phase7/vs-settings-systems.md point 2): the office computers that read Tally and the
 * companies they read. A computer, its keys and the versions serve the whole group (ADR 0016), so
 * while the request is for some of the companies only their links can be changed, and the page says
 * what to do instead. A computer is set up, and gets a new key, on a page of its own.
 */
export default async function TallyPage() {
  const screen = await screenAccess(navRequires('admin-tally'));
  const names = companyNames(screen.access);
  const t = await getTranslations('tallyConnectors');
  const read = await tallyComputers();
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      secondary={
        read.ok && read.data.coversGroup ? (
          <Button asChild variant="secondary">
            <Link href="/admin/integrations/tally/new">
              <AddIcon aria-hidden />
              {t('newHeading')}
            </Link>
          </Button>
        ) : undefined
      }
      more={
        read.ok ? (
          <TallyPageMore
            canPublish={read.data.coversGroup}
            choices={{
              computers: read.data.computers
                .filter((c) => c.connector.revokedAt === null)
                .map((c) => ({ id: c.connector.id, name: c.connector.name })),
              companies: screen.principal.entityIds.map((id) => ({
                id,
                name: names[id] ?? String(id),
              })),
            }}
          />
        ) : undefined
      }
    >
      {read.ok ? (
        <TallyOverview
          data={read.data}
          names={names}
          note={
            read.data.coversGroup
              ? undefined
              : t(canChooseAllCompanies(screen) ? 'groupNote' : 'groupAsk')
          }
        />
      ) : (
        <FailedRead failure={firstFailure(read)} />
      )}
    </Page>
  );
}
