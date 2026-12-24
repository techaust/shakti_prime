import { redirect } from 'next/navigation';
import { approvalsAddress, approvalsHref } from '../../../../screens/approvals';

/**
 * The papers customers sent had a page of their own; they stand on Papers and approvals now, and
 * its address goes on opening them, with the company it names.
 */
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { company } = await searchParams;
  redirect(approvalsHref('todo', { ...approvalsAddress({ company }).filters, group: 'paper' }));
}
