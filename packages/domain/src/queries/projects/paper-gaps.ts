import {
  DiscomPackRecordsSchema,
  DomainError,
  HandoverKitGapsSchema,
  type DiscomPackRecords,
  type HandoverKitGaps,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/*
 * What a project's papers would print without, asked before they are made
 * (docs/03-roadmap-appendix/phase4.md §8.3, §9.1): read through definers that answer only a person
 * who could open the paper, from the same functions its printer reads.
 */

type ReadContext = Pick<RequestContext, 'tx' | 'principal'>;

/** The definer's answer; its refusal of a project the caller may not open is `forbidden`. */
async function ask(ctx: ReadContext, call: SQL): Promise<unknown> {
  checkPermission(ctx.principal, 'projects.read', 'own');
  try {
    const rows = (await ctx.tx.execute(sql`select ${call} as answer`)) as unknown as {
      answer: unknown;
    }[];
    return rows[0]?.answer;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    if ((cause as { code?: unknown }).code === '42501') {
      throw new DomainError(
        'forbidden',
        'the paper is not this caller’s to open',
        {},
        { cause: e },
      );
    }
    throw e;
  }
}

/** The records a gate's pack for the electricity company would be made of now. */
export async function loadDiscomPackPreview(
  ctx: ReadContext,
  gateId: string,
): Promise<DiscomPackRecords> {
  return DiscomPackRecordsSchema.parse(
    await ask(ctx, sql`app.discom_pack_preview(${gateId}::uuid)`),
  );
}

/** What a project's handover kit would lack now, before or after the handover. */
export async function handoverKitGaps(
  ctx: ReadContext,
  projectId: string,
): Promise<HandoverKitGaps> {
  return HandoverKitGapsSchema.parse(
    await ask(ctx, sql`app.handover_kit_gaps(${projectId}::uuid)`),
  );
}
