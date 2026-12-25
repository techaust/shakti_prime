import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { getMyExpenses } from '../../../../../actions/expenses';
import { ClaimEditor } from '../../../../../components/expenses/claim-editor';
import {
  claimHolding,
  editLine,
  newLine,
  type Editing,
} from '../../../../../components/expenses/claim-lines';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { istDate } from '../../../../../screens/attendance';
import { clientId } from '../../../../../screens/client-id';
import { MY_CLAIMS_HREF, myClaimHref } from '../../../../../screens/my-work';
import { oneParam } from '../../../../../screens/money-company';
import { receiptLimit } from '../../../../../screens/receipt-limit';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-expenses'), (await getTranslations('expenses'))('newTitle'));
}

/**
 * A new claim (docs/runs/phase7/vs-people.md point 15). `?copy=` starts it with the spends and
 * receipts of a claim turned down; once another claim holds them, that claim opens instead.
 */
export default async function NewClaimPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('my-expenses'));
  const [t, words, read, query] = await Promise.all([
    getTranslations('expenses'),
    getTranslations('myWork'),
    getMyExpenses(),
    searchParams,
  ]);
  const page = {
    title: t('newTitle'),
    back: { href: MY_CLAIMS_HREF, label: words('yourClaims') },
    width: 'form' as const,
  };
  if (!read.ok) {
    const failure = firstFailure(read);
    return (
      <Page {...page}>
        {failure === undefined ? null : (
          <ReadFailed title={words('claims.failed')} failure={failure} />
        )}
      </Page>
    );
  }
  const { claims, companies, progress, projects, claimedProjects } = read.data;
  const [first] = companies;
  if (first === undefined) {
    return (
      <Page {...page}>
        <EmptyState title={words('notOnStaff.title')} message={words('claims.notOnStaffNote')} />
      </Page>
    );
  }
  const copy = oneParam(query.copy);
  let editing: Editing = { id: clientId(), entityId: first, known: false, lines: [newLine()] };
  let copyOf: string | undefined;
  if (copy !== undefined) {
    const claim = claims.find((c) => c.id === copy && c.state === 'rejected');
    if (claim === undefined) notFound();
    const held = claimHolding(claim, claims);
    if (held !== undefined) redirect(myClaimHref(held.id));
    editing = {
      ...editing,
      entityId: claim.entityId,
      lines: claim.lines.map((l) => editLine(l, clientId())),
    };
    const at = progress.find((p) => p.claimId === claim.id)?.rejectedAt;
    copyOf = istDate(at ?? claim.updatedAt);
  }
  const names = companyNames(screen.access);
  return (
    <DrawnFor>
      <ClaimEditor
        editing={editing}
        {...(copyOf === undefined ? {} : { copyOf })}
        screen={{ projects, claimedProjects }}
        companies={companies.map((id) => ({ id, name: names[id] ?? '' }))}
        receiptLimit={receiptLimit()}
      />
    </DrawnFor>
  );
}
