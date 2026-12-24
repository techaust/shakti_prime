import { KNOWLEDGE_READ_PERMISSION, type KnowledgeSensitivity } from '@shakti/contracts';
import { UPLOAD_LIMITS, uploadMaxBytes } from '@shakti/domain';
import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listKnowledgeFiles } from '../../../actions/knowledge';
import { RelatedPages } from '../../../components/assistants/related-pages';
import { AddFileButton } from '../../../components/knowledge/add-file-button';
import { FilesList } from '../../../components/knowledge/files-list';
import { FoundInside } from '../../../components/knowledge/found-inside';
import { FailureMessage } from '../../../components/screens/failure';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import {
  KNOWLEDGE_SENSITIVITY_VALUES,
  KNOWLEDGE_SOURCE_VALUES,
} from '../../../screens/contract-values';
import { FIND_LEAST, filesLook, filesOf } from '../../../screens/knowledge';
import { relatedPages } from '../../../screens/related-pages';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('knowledge'), (await getTranslations('knowledge'))('title'));
}

/** A vault upload's limits, for the uploader to check before it sends a byte. */
function vaultLimit() {
  const found = UPLOAD_LIMITS.knowledge;
  if (found === undefined) throw new Error('no upload limits for the vault');
  return {
    contentTypes: [...found.contentTypes],
    maxBytes: found.maxBytes,
    recordingMaxBytes: uploadMaxBytes(found, 'audio/wav'),
  };
}

/**
 * Files (docs/03-roadmap-appendix/phase1.md §8.4, PRD AI-01): the vault's files the caller may
 * read, found by their name and by the words inside them from one box; the box and the filters
 * stand in the address. An Executive or a GM adds files.
 */
export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId, can } = await screenAccess(navRequires('knowledge'));
  const t = await getTranslations('knowledge');
  const canWrite = can('knowledge.vault.write', 'all');
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
  const look = filesLook(await searchParams, principal.entityIds);
  const narrowed = look.kind !== null || look.company !== null;
  const related = relatedPages(can, 'files');
  const page = await listKnowledgeFiles(filesOf(look));
  const list = page.ok ? (
    <FilesList
      initial={page.data}
      look={look}
      companyNames={names}
      tellsWho={canWrite}
      empty={
        look.find !== '' ? (
          <p className="text-text-muted">{t('found.noName')}</p>
        ) : narrowed ? (
          <EmptyState title={t('list.none.title')} message={t('list.none.message')} />
        ) : (
          <EmptyState title={t('list.empty.title')} message={t('list.empty.message')} />
        )
      }
    />
  ) : (
    <FailureMessage failure={firstFailure(page)} />
  );
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      {...(canWrite
        ? {
            primary: (
              <AddFileButton
                writer={{
                  // Who a writer may let find a file: those they are among themselves.
                  sensitivities: KNOWLEDGE_SENSITIVITY_VALUES.filter((s: KnowledgeSensitivity) =>
                    can(KNOWLEDGE_READ_PERMISSION[s], 'all'),
                  ),
                  limit: vaultLimit(),
                  companies,
                  allCompanies: activeEntityId === undefined,
                }}
              />
            ),
          }
        : {})}
    >
      <RelatedPages pages={related} />
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'find', label: t('filters.findLabel'), least: FIND_LEAST }}
        filters={[
          {
            param: 'kind',
            label: t('filters.kind'),
            all: t('filters.everyKind'),
            options: KNOWLEDGE_SOURCE_VALUES.map((value) => ({
              value,
              label: t(`source.${value}`),
            })),
          },
          {
            param: 'company',
            label: t('filters.company'),
            all: t('filters.everyCompany'),
            options: [
              { value: 'group', label: t('filters.groupOnly') },
              ...companies.map((c) => ({ value: String(c.id), label: c.name })),
            ],
          },
        ]}
      />
      {look.find === '' ? (
        list
      ) : (
        <>
          <section aria-labelledby="files-named" className="flex min-w-0 flex-col gap-3">
            <h2 id="files-named" className="text-h3">
              {t('found.names')}
            </h2>
            {list}
          </section>
          <FoundInside
            key={look.find}
            find={look.find}
            filtered={narrowed}
            canAsk={related.includes('ask')}
          />
        </>
      )}
    </Page>
  );
}
