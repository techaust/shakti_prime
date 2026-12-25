import {
  KNOWLEDGE_TEXT_PARTS,
  KnowledgeFileTextDto,
  ReadKnowledgeFileTextInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { OWN_END_CHARS, ownTexts } from '../../knowledge/chunk';
import { parseQueryInput } from '../parse-input';
import { opensArchived } from './vault-upload';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The passages' statement: a read's parts from `from`, and before them the few that say where the
 * words of the first one begin: back to the nearest passage long enough for its end to be its own
 * (`ownTexts()`), or to the file's first. The spike `tests/spike/assistants-explain.ts` explains
 * this same statement.
 */
export function fileTextQuery(ctx: Ctx, knowledgeFileId: string, from: number) {
  const c = schema.knowledgeChunks;
  const start = sql`coalesce((
    select max(b.position) from knowledge_chunks b
     where b.knowledge_file_id = ${knowledgeFileId}::uuid and b.position < ${from}
       and char_length(b.chunk_text) >= ${OWN_END_CHARS}), 0)`;
  return ctx.tx
    .select({ position: c.position, text: c.chunkText })
    .from(c)
    .where(
      and(
        eq(c.knowledgeFileId, knowledgeFileId),
        sql`${c.position} >= ${start}`,
        lt(c.position, from + KNOWLEDGE_TEXT_PARTS),
      ),
    )
    .orderBy(asc(c.position));
}

/** How many passages the caller reads of the file. */
export function fileTextCountQuery(ctx: Ctx, knowledgeFileId: string) {
  const c = schema.knowledgeChunks;
  return ctx.tx
    .select({ total: sql<number>`count(*)::int` })
    .from(c)
    .where(eq(c.knowledgeFileId, knowledgeFileId));
}

/**
 * The text of one vault file as the assistants read it, `KNOWLEDGE_TEXT_PARTS` parts from the place
 * asked for (a search hit's position), every word once: read by the file's company and sensitivity
 * (`knowledge_files_read`, `knowledge_chunks_read`), so undefined when the caller may not read the
 * file. An archived file has no passage left, and to who may not open it (`opensArchived()`) it is
 * not there. The passages themselves, as the search and the assistants read them, stay as stored.
 */
export async function readKnowledgeFileText(
  ctx: Ctx,
  rawInput: unknown,
): Promise<KnowledgeFileTextDto | undefined> {
  const input = parseQueryInput(ReadKnowledgeFileTextInput, rawInput, 'knowledge.files.text');
  checkPermission(ctx.principal, 'knowledge.vault.read.staff', 'all');
  const k = schema.knowledgeFiles;
  const [file] = await ctx.tx
    .select({ id: k.id, state: k.state })
    .from(k)
    .where(
      and(
        eq(k.id, input.knowledgeFileId),
        or(inArray(k.entityId, [...ctx.entityIds]), isNull(k.entityId)),
      ),
    )
    .limit(1);
  if (file === undefined || (file.state === 'archived' && !opensArchived(ctx))) return undefined;
  const [count] = await fileTextCountQuery(ctx, file.id);
  const total = count?.total ?? 0;
  const rows = total === 0 ? [] : await fileTextQuery(ctx, file.id, input.from);
  const own = ownTexts(rows.map((r) => r.text));
  const parts = rows
    .map((r, i) => ({ position: r.position, text: own[i] ?? r.text }))
    .filter((p) => p.position >= input.from);
  const end = input.from + KNOWLEDGE_TEXT_PARTS;
  return KnowledgeFileTextDto.parse({
    knowledgeFileId: file.id,
    total,
    parts,
    next: end < total ? end : null,
  });
}
