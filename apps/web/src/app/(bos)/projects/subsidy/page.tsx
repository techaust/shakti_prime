import { redirect } from 'next/navigation';
import { approvalsAddress, approvalsHref } from '../../../../screens/approvals';

/**
 * The approvals of PM Surya Ghar projects had a page of their own; they stand on Papers and
 * approvals now, and its address goes on opening them, with the company it names. It listed what
 * lay with the portal and the electricity company, which is what waits for others.
 */
export default async function SubsidyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { company } = await searchParams;
  redirect(
    approvalsHref('waiting', { ...approvalsAddress({ company }).filters, group: 'approval' }),
  );
}
