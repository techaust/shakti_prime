import {
  IdSchema,
  hasGrant,
  KnowledgeFileFactsDto,
  KNOWLEDGE_EMBEDDING_DIMENSIONS,
  KNOWLEDGE_SEARCH_LIMIT,
  KnowledgeFilePageDto,
  KnowledgeHitDto,
  ListKnowledgeFilesInput,
  DomainError,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { KNOWLEDGE_FILE_COLUMNS, knowledgeFileDto } from '../../commands/knowledge/shared';
import { opensArchived } from './vault-upload';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The vault list's page size. */
export const KNOWLEDGE_PAGE_SIZE = 50;

const VaultCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** What the vault list is narrowed to; every file with no filter. */
export type KnowledgeListFilter = Omit<z.output<typeof ListKnowledgeFilesInput>, 'cursor'>;

/**
 * The vault list's statement: one page and one row more, after the cursor's row, of the files whose
 * name has the words, of one kind and one company or the group. The spikes `pnpm spike:knowledge`
 * and `tests/spike/assistants-explain.ts` explain this same statement.
 */
export function knowledgeListQuery(
  ctx: Ctx,
  after: { t: string; id: string } | undefined,
  filter: KnowledgeListFilter = { query: '', sourceType: null, company: null },
) {
  const k = schema.knowledgeFiles;
  return (
    ctx.tx
      // Named columns: a recording's transcript is never read for the list.
      .select({ file: KNOWLEDGE_FILE_COLUMNS, createdText: sql<string>`${k.createdAt}::text` })
      .from(k)
      .where(
        and(
          or(inArray(k.entityId, [...ctx.entityIds]), isNull(k.entityId)),
          ne(k.state, 'archived'),
          filter.query === '' ? undefined : ilike(k.title, containsPattern(filter.query)),
          filter.sourceType === null ? undefined : eq(k.sourceType, filter.sourceType),
          filter.company === null
            ? undefined
            : filter.company === 'group'
              ? isNull(k.entityId)
              : eq(k.entityId, filter.company),
          after === undefined
            ? undefined
            : sql`(${k.createdAt}, ${k.id}) < (${after.t}::text::timestamptz, ${after.id}::uuid)`,
        ),
      )
      .orderBy(desc(k.createdAt), desc(k.id))
      .limit(KNOWLEDGE_PAGE_SIZE + 1)
  );
}

/**
 * The vault files the caller may read (docs/03-roadmap-appendix/phase1.md §8.4): of the request's companies and
 * the whole group's, of a sensitivity the caller holds (`knowledge_files_read`), archived ones left
 * out, newest first, keyset on `(created_at, id)`, narrowed by name, kind and company. Every staff role holds
 * `knowledge.vault.read.staff`, the screen's own permission.
 */
export async function listKnowledgeFiles(
  ctx: Ctx,
  rawInput: unknown,
): Promise<KnowledgeFilePageDto> {
  const input = parseQueryInput(ListKnowledgeFilesInput, rawInput, 'knowledge.files.list');
  checkPermission(ctx.principal, 'knowledge.vault.read.staff', 'all');
  const after = input.cursor === null ? undefined : decodeCursor(VaultCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = await knowledgeListQuery(ctx, after, input);
  const page = rows.slice(0, KNOWLEDGE_PAGE_SIZE);
  const last = page.at(-1);
  return KnowledgeFilePageDto.parse({
    files: page.map((r) => knowledgeFileDto(r.file)),
    nextCursor:
      rows.length > KNOWLEDGE_PAGE_SIZE && last !== undefined
        ? encodeCursor({ t: last.createdText, id: last.file.id })
        : null,
  });
}

/**
 * One vault file the caller may read, for its page (K3): the list's fields with a recording's
 * transcript, by primary key under `knowledge_files_read` (its company and sensitivity), archived
 * or not; undefined when the caller may not read it. An archived recording keeps its transcript from
 * whoever may not open it (`opensArchived()`). Who added the file is named to who may change the
 * vault.
 */
export async function getKnowledgeFile(
  ctx: Ctx,
  rawId: unknown,
): Promise<KnowledgeFileFactsDto | undefined> {
  const id = parseQueryInput(IdSchema, rawId, 'knowledge.files.get');
  checkPermission(ctx.principal, 'knowledge.vault.read.staff', 'all');
  const k = schema.knowledgeFiles;
  const by = schema.principals;
  const [found] = await ctx.tx
    .select({ row: k, addedByName: by.displayName })
    .from(k)
    .leftJoin(by, eq(by.id, k.createdBy))
    .where(and(eq(k.id, id), or(inArray(k.entityId, [...ctx.entityIds]), isNull(k.entityId))))
    .limit(1);
  if (found === undefined) return undefined;
  const { row, addedByName } = found;
  return KnowledgeFileFactsDto.parse({
    ...knowledgeFileDto(row),
    transcript: row.state === 'archived' && !opensArchived(ctx) ? null : row.transcript,
    transcriptCorrectedAt: row.transcriptCorrectedAt?.toISOString() ?? null,
    addedByName: hasGrant(ctx.principal.permissions, 'knowledge.vault.write', 'all')
      ? addedByName
      : null,
  });
}

const QueryVector = z.array(z.number()).length(KNOWLEDGE_EMBEDDING_DIMENSIONS);

/**
 * The search's own setting, for its transaction only: the HNSW scan goes on past the passages the
 * policies filter out until it has enough (pgvector's iterative scan, ADR 0011).
 */
export const ITERATIVE_SCAN = sql`select set_config('hnsw.iterative_scan', 'relaxed_order', true)`;

/**
 * The search's statement (`query` is the question's embedding as pgvector text): the nearest
 * `most` passages the caller reads, found through the HNSW index under the read policy, then put
 * in exact order with their file's title, without those farther than `farthest`. The spike
 * `pnpm spike:knowledge` explains this same statement.
 */
export function knowledgeSearchSql(query: string, most: number, farthest = 2): SQL {
  return sql`
    with nearest as materialized (
      select c.knowledge_file_id, c.position, c.chunk_text,
             c.embedding <=> ${query}::vector as distance
        from knowledge_chunks c
       order by c.embedding <=> ${query}::vector
       limit ${most}
    )
    select n.knowledge_file_id, f.title, n.position, n.chunk_text, n.distance
      from nearest n
      join knowledge_files f on f.id = n.knowledge_file_id
     where n.distance <= ${farthest}
     order by n.distance, n.knowledge_file_id, n.position`;
}

/**
 * The staff search (docs/03-roadmap-appendix/phase1.md §8.4, ADR 0011): the passages nearest the question's
 * embedding by cosine distance, run as the caller, so row security keeps to the companies of the
 * request and the group's and to the sensitivities the caller holds before anything is ranked.
 * The HNSW index is read with iterative scan (`relaxed_order`), so passages the policies filter
 * out do not leave the answer short; the few found are put back in exact order. Each passage
 * comes with its file's title. `farthest` leaves out passages farther than it, so a search can find
 * nothing: the staff search asks for `KNOWLEDGE_FARTHEST_MATCH`; without it every distance counts.
 */
export async function searchKnowledge(
  ctx: Ctx,
  vector: readonly number[],
  limit: number = KNOWLEDGE_SEARCH_LIMIT,
  farthest?: number,
): Promise<KnowledgeHitDto[]> {
  checkPermission(ctx.principal, 'knowledge.vault.read.staff', 'all');
  const query = JSON.stringify(QueryVector.parse(vector));
  const most = Math.max(1, Math.min(limit, KNOWLEDGE_SEARCH_LIMIT));
  await ctx.tx.execute(ITERATIVE_SCAN);
  const rows = (await ctx.tx.execute(knowledgeSearchSql(query, most, farthest))) as unknown as {
    knowledge_file_id: string;
    title: string;
    position: number;
    chunk_text: string;
    distance: number;
  }[];
  return rows.map((r) =>
    KnowledgeHitDto.parse({
      knowledgeFileId: r.knowledge_file_id,
      title: r.title,
      position: r.position,
      text: r.chunk_text,
      // Cosine distance runs from 0 to 2; rounding can step a hair past either end.
      distance: Math.min(2, Math.max(0, r.distance)),
    }),
  );
}
