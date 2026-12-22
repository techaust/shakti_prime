import type { ReturnSheetDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ActionResult } from '../../../../../actions/result';
import { readReturnSheet } from '../../../../../actions/returns';
import { ReturnActionsBar } from '../../../../../components/returns/return-actions';
import { ReturnSheet } from '../../../../../components/returns/return-sheet';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';
import { returnActions } from '../../../../../screens/returns';
import { returnGrants, stockCompanies } from '../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-returns'),
    (await getTranslations('returns'))('sheet.title'),
  );
}

/**
 * The return sheet (docs/03-roadmap-appendix/phase3.md §9.1): the return, its lines and serials and
 * what was decided of each, and the moves its state allows the person. Read in the companies where
 * the person reads stock, so the address names no company; one the person may not read shows the
 * not-found screen.
 */
export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await getTranslations('returns');
  let result: ActionResult<ReturnSheetDto> | undefined;
  for (const entityId of Object.keys(stockCompanies(principal, access.entities)).map(Number)) {
    result = await readReturnSheet({ entityId, returnId: id });
    if (result.ok || result.error !== 'return_missing') break;
  }
  if (result === undefined || (!result.ok && result.error === 'return_missing')) notFound();
  if (!result.ok) {
    return (
      <Page title={t('sheet.title')}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const ret = result.data;
  const grants =
    access.entities.find((e) => e.entityId === ret.entityId)?.grants ?? principal.permissions;
  return (
    <Page
      title={t('sheet.heading', { number: ret.returnNo })}
      description={t('sheet.intro')}
      actions={
        <Button asChild variant="secondary">
          <Link href={`/inventory/returns?company=${String(ret.entityId)}` as Route}>
            {t('sheet.back')}
          </Link>
        </Button>
      }
    >
      <ReturnActionsBar
        ret={{
          id: ret.id,
          entityId: ret.entityId,
          returnNo: ret.returnNo,
          kind: ret.kind,
          lines: ret.lines,
          storageBins: ret.storageBins,
        }}
        allowed={returnActions(ret, returnGrants(grants))}
      />
      <ReturnSheet ret={ret} />
    </Page>
  );
}
