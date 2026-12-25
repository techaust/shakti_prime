import {
  hasGrant,
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_LIMITS,
  type ImplementedImportKind,
} from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import {
  CustomersIcon,
  DirectionsIcon,
  ItemIcon,
  LeadsIcon,
  OpenIcon,
  StockIcon,
  VendorsIcon,
  WarrantyIcon,
} from '@shakti/ui/icons';
import type { LucideIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listImportKinds } from '../../../../actions/imports';
import { ReadyFileButton, UploadForm } from '../../../../components/imports/upload-form';
import { ReadAgain } from '../../../../components/procurement/read-again';
import { PageErrorSentences } from '../../../../i18n/client-messages';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { addressValue } from '../../../../screens/buying-list';
import { isForEveryCompany } from '../../../../screens/import-file';
import { IMPORT_FIELDS_BY_KIND, REQUIRED_COLUMNS } from '../../../../screens/import-wizard';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('imports'), (await getTranslations('buying.imports'))('add'));
}

const KIND_ICON: Record<ImplementedImportKind, LucideIcon> = {
  leads: LeadsIcon,
  accounts: CustomersIcon,
  vendors: VendorsIcon,
  items: ItemIcon,
  opening_stock: StockIcon,
  installed_base: WarrantyIcon,
  pin_codes: DirectionsIcon,
};
/** The order they are offered in; the check that every kind has a place is the type's. */
const ORDER = (Object.keys(KIND_ICON) as ImplementedImportKind[]).filter((kind) =>
  IMPLEMENTED_IMPORT_KINDS.includes(kind),
);

const IMPORTS = '/imports';

/**
 * A new import: first what the file holds, of the kinds the person may bring in with the companies
 * at the top (`listImportKinds()`, the rights `imports.job.create` asks), then the file.
 * `?kind=items`, the way in from the list it fills, goes straight to the file, as does being
 * allowed one kind only.
 */
export default async function NewImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('imports'));
  const query = await searchParams;
  const [t, imports, fields, found] = await Promise.all([
    getTranslations('buying.imports'),
    getTranslations('imports'),
    getTranslations('imports.fields'),
    listImportKinds(),
  ]);
  const companies = access.entities
    .filter(
      (e) =>
        principal.entityIds.includes(e.entityId) && hasGrant(e.grants, 'imports.write', 'entity'),
    )
    .map((e) => ({ id: e.entityId, name: e.entityName }));
  const kinds = found.ok ? ORDER.filter((kind) => found.data.includes(kind)) : [];
  const asked = addressValue(query.kind);
  const kind = kinds.find((k) => k === asked) ?? (kinds.length === 1 ? kinds[0] : undefined);
  const back = { href: IMPORTS, label: t('title') } as const;

  if (!found.ok) {
    const failure = firstFailure(found);
    return (
      <Page title={t('holds.title')} back={back} width="form">
        {failure === undefined ? null : <ReadAgain title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  if (companies.length === 0 || kinds.length === 0) {
    return (
      <Page title={t('holds.title')} back={back} width="form">
        <EmptyState title={t('noCompany.title')} message={t('noCompany.note')} />
      </Page>
    );
  }
  if (kind === undefined) {
    return (
      <Page title={t('holds.title')} back={back} width="form">
        <ul className="divide-border border-border flex flex-col divide-y border-b">
          {kinds.map((k) => {
            const Icon = KIND_ICON[k];
            return (
              <li key={k}>
                <Link
                  href={`/imports/new?kind=${k}`}
                  className="hover:bg-highlight max-md:min-h-control-phone -mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors duration-(--motion-fast) ease-out"
                >
                  <Icon aria-hidden className="text-text-muted size-4.5 shrink-0" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{imports(`kinds.${k}`)}</span>
                    <span className="text-text-muted">{t(`about.${k}`)}</span>
                  </span>
                  <OpenIcon aria-hidden className="text-text-subtle size-4 shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Page>
    );
  }
  const needed = REQUIRED_COLUMNS[kind];
  const helpful = IMPORT_FIELDS_BY_KIND[kind].filter((field) => !needed.includes(field));
  return (
    <PageErrorSentences keys={['import_file_type', 'import_file_empty']}>
      <DrawnFor>
        <UploadForm
          key={kind}
          title={t('from.title', { kind })}
          description={t(`more.${kind}`)}
          back={kinds.length === 1 ? back : { href: '/imports/new', label: t('holds.title') }}
          companies={companies}
          asksCompany={!isForEveryCompany(kind)}
          kind={kind}
          limits={{ maxFileBytes: IMPORT_LIMITS.maxFileBytes, maxRows: IMPORT_LIMITS.maxRows }}
        >
          <div className="bg-surface-2 flex flex-col gap-4 rounded-lg p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ['needed', needed],
                  ['helpful', helpful],
                ] as const
              ).map(([part, list]) => (
                <section
                  key={part}
                  aria-labelledby={`import-${part}`}
                  className="flex flex-col gap-1"
                >
                  <h2 id={`import-${part}`} className="font-semibold">
                    {t(`from.${part}`)}
                  </h2>
                  <ul className="flex list-disc flex-col gap-0.5 pl-5">
                    {list.map((field) => (
                      <li key={field}>{fields(field)}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="text-text-muted min-w-0 flex-1 basis-56">{t('from.ready')}</p>
              <ReadyFileButton kind={kind} />
            </div>
          </div>
        </UploadForm>
      </DrawnFor>
    </PageErrorSentences>
  );
}
