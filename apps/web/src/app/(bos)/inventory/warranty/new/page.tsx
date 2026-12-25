import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { NewClaimForm } from '../../../../../components/inventory/new-claim-form';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { CLAIMS_PATH } from '../../../../../screens/warranty';
import { grantsIn } from '../../dispatch/read';
import { stockCompanies } from '../../returns/companies';
import { claimRights } from '../companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-warranty'),
    (await getTranslations('warranty'))('begin.title'),
  );
}

/**
 * Start a warranty claim (docs/03-roadmap-appendix/phase3.md §7.5), in the companies of the top bar
 * where the person holds `inventory.warranty.write`; for anyone else the page does not exist.
 */
export default async function NewClaimPage() {
  const { principal, access } = await screenAccess(navRequires('inventory-warranty'));
  const companies = Object.fromEntries(
    Object.entries(stockCompanies(principal, access.entities)).filter(
      ([id]) => claimRights(grantsIn(principal, access, Number(id))).works,
    ),
  );
  if (Object.keys(companies).length === 0) notFound();
  const t = await getTranslations('warranty');
  return (
    <DrawnFor>
      <NewClaimForm companies={companies} back={{ href: CLAIMS_PATH, label: t('title') }} />
    </DrawnFor>
  );
}
