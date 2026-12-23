import type { Route } from 'next';
import { notFound, redirect } from 'next/navigation';
import { movedReportAddress } from '../../../../../screens/report-addresses';
import type { Query } from '../../../../../screens/report-choices';

export const dynamic = 'force-dynamic';

/** A stock report's old address: a saved link goes on to the new one with its choices kept. */
export default async function StockReportMoved({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ report }, query] = await Promise.all([params, searchParams]);
  const moved = movedReportAddress(`/inventory/reports/${report}`, query);
  if (moved === undefined) notFound();
  redirect(moved as Route);
}
