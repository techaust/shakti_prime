import { KNOWLEDGE_WAITING_STALE_SECONDS, type KnowledgeFileTextDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  getKnowledgeFile,
  getKnowledgeFileText,
  playKnowledgeRecording,
} from '../../../../../actions/knowledge';
import { listRulesFromFile } from '../../../../../actions/playbook';
import { readHolding } from '../../../../../components/knowledge/parts';
import { KnowledgeFileScreen } from '../../../../../components/knowledge/knowledge-file-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { filesHref, FIND_MAX, idParam, partParam } from '../../../../../screens/knowledge';
import { firstFailure } from '../../../../../screens/result';
import { PageErrorSentences } from '../../../../../i18n/client-messages';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('knowledge'), (await getTranslations('knowledge'))('file.title'));
}

/**
 * One Knowledge Vault file (docs/03-roadmap-appendix/phase2.md §6.4): its text at the place the
 * address names (`?part=`, with the words it was found by in `?find=`), where it stands, for a
 * recording (K3) its player, through the short-lived address the file checks' store signs, and for
 * a person who writes rules the ones it gave. A file the caller may not read, or an address that
 * names none, shows the not-found screen.
 */
export default async function KnowledgeFilePage({
  params,
  searchParams,
}: {
  params: Promise<{ knowledgeFileId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('knowledge'));
  const id = idParam((await params).knowledgeFileId);
  if (id === undefined) notFound();
  const asked = await searchParams;
  const part = partParam(asked.part);
  const find = typeof asked.find === 'string' ? asked.find.trim().slice(0, FIND_MAX) : '';
  const writesRules = can('knowledge.playbook.draft', 'all');
  const textFrom = (from: number) => getKnowledgeFileText({ knowledgeFileId: id, from });
  const [file, placed, rules] = await Promise.all([
    getKnowledgeFile(id),
    textFrom(part === undefined ? 0 : readHolding(part)),
    writesRules ? listRulesFromFile({ knowledgeFileId: id }) : undefined,
  ]);
  if (!file.ok && ['knowledge_file_missing', 'forbidden'].includes(file.error)) notFound();
  if (!file.ok) {
    const t = await getTranslations('knowledge');
    return (
      <Page
        title={t('file.title')}
        width="detail"
        back={{ href: filesHref(find), label: t('title') }}
      >
        <FailureMessage failure={firstFailure(file)} />
      </Page>
    );
  }
  const vault = file.data;
  // A place that has gone since the address was made: the text from its start, and the page says so.
  const text =
    placed.ok && placed.data.parts.length === 0 && placed.data.total > 0
      ? await textFrom(0)
      : placed;
  const none: KnowledgeFileTextDto = { knowledgeFileId: id, total: 0, parts: [], next: null };
  // A recording is played from its checked upload; one the store cannot sign shows a sentence.
  const played = vault.sourceType === 'audio' ? await playKnowledgeRecording(vault.id) : undefined;
  const archived = played?.ok === false && played.error === 'knowledge_file_archived';
  const names = companyNames(access);
  const canWrite = can('knowledge.vault.write', 'all');
  return (
    <PageErrorSentences keys={[vault.errorReason, archived ? 'knowledge_file_archived' : null]}>
      <DrawnFor>
        <KnowledgeFileScreen
          key={vault.id}
          initial={vault}
          text={text.ok ? text.data : none}
          textFailure={firstFailure(text)}
          company={vault.entityId === null ? undefined : names[vault.entityId]}
          {...(canWrite
            ? {
                keeper: {
                  // A file of the whole group is changed in a request for every company (ADR 0016).
                  entityId: vault.entityId ?? principal.entityIds[0] ?? 0,
                  waitingStaleSeconds: KNOWLEDGE_WAITING_STALE_SECONDS,
                },
              }
            : {})}
          {...(rules === undefined
            ? {}
            : rules.ok
              ? { rules: rules.data }
              : { rulesFailure: firstFailure(rules) })}
          part={part}
          find={find}
          audio={{ ...(played?.ok === true ? { url: played.data.url } : {}), archived }}
        />
      </DrawnFor>
    </PageErrorSentences>
  );
}
