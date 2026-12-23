import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { movedReportAddress } from '../../../../screens/report-addresses';
import type { Query } from '../../../../screens/report-choices';

export const dynamic = 'force-dynamic';

/** The stock reports are in the one library: a saved link goes on there with its choices kept. */
export default async function StockReportsMoved({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  redirect(movedReportAddress('/inventory/reports', await searchParams) as Route);
}
