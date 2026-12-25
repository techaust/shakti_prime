import { redirect } from 'next/navigation';
import { navRequires } from '../../../../nav';
import { screenAccess } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { withQuery } from '../../../../screens/grown-list';
import { formerLeftovers, RETURNS_PATH } from '../../../../screens/returns';

export const dynamic = 'force-dynamic';

/**
 * Leftover stock is a tab of Returns and leftovers. This address of before leads there, for the menu
 * and for old links, with the company and the state it names.
 */
export default async function SurplusPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess(navRequires('inventory-surplus'));
  const query = await searchParams;
  const company = companyParam(query.company);
  redirect(
    withQuery(RETURNS_PATH, {
      company: company === undefined ? undefined : String(company),
      ...formerLeftovers(query.view),
    }),
  );
}
