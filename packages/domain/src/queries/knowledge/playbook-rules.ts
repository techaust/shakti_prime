import {
  CountPlaybookInput,
  DomainError,
  PLAYBOOK_RULES_FROM_FILE,
  PlaybookCountsDto,
  PlaybookPeopleDto,
  PlaybookReviewInput,
  RulesFromFileDto,
  RulesFromFileInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, exists, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

// What the Playbook's screens read beside its list and its review sheet (`./playbook`), whose
// readers also feed the assistants and stay as they are. Row security keeps each read to the
// companies of the request and the group's, and to the audiences the reader holds.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The counts' statement, by the list's own conditions. */
export function playbookCountQuery(ctx: Ctx, input: z.output<typeof CountPlaybookInput>) {
  const d = schema.playbookDirectives;
  return ctx.tx
    .select({ state: d.state, rules: sql<number>`count(*)::int` })
    .from(d)
    .where(
      and(
        input.type === null ? undefined : eq(d.type, input.type),
        input.company === null
          ? undefined
          : input.company === 'group'
            ? isNull(d.entityId)
            : eq(d.entityId, input.company),
      ),
    )
    .groupBy(d.state);
}

/** How many rules the Playbook's list would show in each state, of a type and a company. */
export async function countPlaybook(ctx: Ctx, rawInput: unknown): Promise<PlaybookCountsDto> {
  checkPermission(ctx.principal, 'knowledge.playbook.draft', 'all');
  const input = parseQueryInput(CountPlaybookInput, rawInput, 'knowledge.playbook.counts');
  const rows = await playbookCountQuery(ctx, input);
  const of = (state: string) => rows.find((r) => r.state === state)?.rules ?? 0;
  return PlaybookCountsDto.parse({
    draft: of('draft'),
    approved: of('approved'),
    retired: of('retired'),
  });
}

/** The rules' statement: those made from a file the caller reads, and one row more. */
export function rulesFromFileQuery(ctx: Ctx, knowledgeFileId: string) {
  const d = schema.playbookDirectives;
  const k = schema.knowledgeFiles;
  return ctx.tx
    .select({
      id: d.id,
      entityId: d.entityId,
      type: d.type,
      title: d.title,
      state: d.state,
      sourcePosition: d.sourcePosition,
    })
    .from(d)
    .where(
      and(
        eq(d.sourceFileId, knowledgeFileId),
        exists(
          ctx.tx
            .select({ one: sql`1` })
            .from(k)
            .where(eq(k.id, knowledgeFileId)),
        ),
      ),
    )
    .orderBy(asc(d.sourcePosition), asc(d.id))
    .limit(PLAYBOOK_RULES_FROM_FILE + 1);
}

/**
 * The Playbook's rules made from one vault file, in the file's order, whatever their state: for who
 * may draft rules, and none for a file the caller may not read.
 */
export async function listRulesFromFile(ctx: Ctx, rawInput: unknown): Promise<RulesFromFileDto> {
  checkPermission(ctx.principal, 'knowledge.playbook.draft', 'all');
  const input = parseQueryInput(RulesFromFileInput, rawInput, 'knowledge.playbook.from_file');
  const rows = await rulesFromFileQuery(ctx, input.knowledgeFileId);
  return RulesFromFileDto.parse({
    rules: rows.slice(0, PLAYBOOK_RULES_FROM_FILE),
    more: rows.length > PLAYBOOK_RULES_FROM_FILE,
  });
}

/** Who wrote one rule and who approved it, by name, for the rule the Playbook shows. */
export async function loadPlaybookPeople(ctx: Ctx, rawInput: unknown): Promise<PlaybookPeopleDto> {
  checkPermission(ctx.principal, 'knowledge.playbook.draft', 'all');
  const input = parseQueryInput(PlaybookReviewInput, rawInput, 'knowledge.playbook.people');
  const d = schema.playbookDirectives;
  const writer = alias(schema.principals, 'writer');
  const approver = alias(schema.principals, 'approver');
  const [row] = await ctx.tx
    .select({ writtenByName: writer.displayName, approvedByName: approver.displayName })
    .from(d)
    .leftJoin(writer, eq(writer.id, d.createdBy))
    .leftJoin(approver, eq(approver.id, d.approvedBy))
    .where(eq(d.id, input.directiveId))
    .limit(1);
  if (row === undefined) {
    throw new DomainError('not_found', `directive ${input.directiveId} is not visible`, {
      reason: 'playbook_directive_missing',
    });
  }
  return PlaybookPeopleDto.parse(row);
}
