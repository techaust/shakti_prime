import { redirect } from 'next/navigation';
import { navRequires } from '../../../nav';
import { screenAccess } from '../../../screens/access';
import { PAIRS_HREF } from '../../../screens/pairs';

export const dynamic = 'force-dynamic';

/** The pairs that may be one record are a view of the customers list; their old address opens it. */
export default async function DuplicatesPage() {
  await screenAccess(navRequires('duplicates'));
  redirect(PAIRS_HREF);
}
