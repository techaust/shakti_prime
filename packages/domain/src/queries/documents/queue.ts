import { DomainError } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq } from 'drizzle-orm';

/*
 * J7 A document waiting for a person (docs/03-roadmap-appendix/phase4.md §7.5
 * points 1 and 5), read under row security: a document taken in and an ask are read with their
 * project (`projects.read` per scope); the masked copy of an identity paper opens only with
 * `documents.sensitive.read`.
 */

/** A document waiting for a person, as the caller reads it, with what its filing is checked on. */
export interface WaitingIntake {
  id: string;
  entity_id: number;
  state: 'pending' | 'scanning' | 'masked' | 'ready' | 'rejected';
  scan_clean: boolean | null;
  sender_is_customer: boolean;
  sensitive: boolean;
  suggested_kind: string | null;
  masked_file_id: string | null;
  masked_account_id: string | null;
  project_account_id: string;
}

/**
 * The document taken in, under the caller's read of its project; one of another company, or of a
 * project the caller does not read, is not found. The masked copy's customer is read through a
 * definer of J3's kind only as its id, so the machine compares it with the project's.
 */
export async function readWaitingIntake(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  intakeId: string,
): Promise<WaitingIntake> {
  const i = schema.documentIntakes;
  const p = schema.projects;
  const [row] = await ctx.tx
    .select({
      id: i.id,
      entity_id: i.entityId,
      state: i.state,
      scan_clean: i.scanClean,
      sender_is_customer: i.senderIsCustomer,
      sensitive: i.sensitive,
      suggested_kind: i.suggestedKind,
      masked_file_id: i.maskedFileId,
      intake_account_id: i.accountId,
      project_account_id: p.accountId,
    })
    .from(i)
    .innerJoin(p, and(eq(p.id, i.projectId), eq(p.entityId, i.entityId)))
    .where(and(eq(i.id, intakeId), eq(i.entityId, entityId)))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `document intake ${intakeId} is not visible`, {
      reason: 'document_intake_missing',
    });
  }
  // The copy is made for the intake's customer by the platform's definer (the caller does not
  // read it as a filed document yet); the filing definer checks the file itself again.
  return {
    id: row.id,
    entity_id: row.entity_id,
    state: row.state as WaitingIntake['state'],
    scan_clean: row.scan_clean,
    sender_is_customer: row.sender_is_customer,
    sensitive: row.sensitive,
    suggested_kind: row.suggested_kind,
    masked_file_id: row.masked_file_id,
    masked_account_id: row.masked_file_id === null ? null : row.intake_account_id,
    project_account_id: row.project_account_id,
  };
}

/** A company's document settings (phase4 §2 question 9): in the trial while it has no row. */
export async function readDocumentSettings(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
): Promise<{ entityId: number; trial: boolean }> {
  const s = schema.documentSettings;
  const [row] = await ctx.tx
    .select({ trial: s.trial })
    .from(s)
    .where(eq(s.entityId, entityId))
    .limit(1);
  return { entityId, trial: row?.trial ?? true };
}
