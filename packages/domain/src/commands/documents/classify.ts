import {
  ClassifyDocumentInput,
  DocumentIntakeMoved,
  DocumentKindSchema,
  DocumentRequirementKeySchema,
  newId,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { decideFiling, type RequestedRequirement } from '../../documents/filing-decision';
import { transition } from '../../state-machines/define-machine';
import { documentFilingMachine } from '../../state-machines/machines/document-filing';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';
import { DOCUMENT_PLATFORM, intakeRecordOf, readIntakeFacts, type IntakeFacts } from './intake';

/*
 * J7 (docs/03-roadmap-appendix/phase4.md §7.5 point 3, §2 question 9): the classifier's answer on
 * a masked copy, acted on by the platform alone (`documents.classify`, ADR 0020). The answer is
 * already held to the closed list of kinds and a number from 0 to 1 by the input; no other word
 * of the model reaches this command.
 */

/** The requirements of the request's step that it asked for and that are still on, in order. */
async function requestedRequirements(
  ctx: CommandContext,
  facts: IntakeFacts,
): Promise<RequestedRequirement[]> {
  const r = schema.documentRequirements;
  const rows = await ctx.tx
    .select({ requirementKey: r.requirementKey, acceptedKinds: r.acceptedKinds })
    .from(r)
    .where(
      and(
        eq(r.entityId, facts.entity_id),
        eq(r.flow, facts.flow),
        eq(r.stepKey, facts.step_key),
        eq(r.active, true),
        inArray(r.requirementKey, facts.requirement_keys),
      ),
    )
    .orderBy(asc(r.position), asc(r.requirementKey));
  return rows.map((row) => ({
    requirementKey: DocumentRequirementKeySchema.parse(row.requirementKey),
    acceptedKinds: z.array(DocumentKindSchema).parse(row.acceptedKinds),
  }));
}

/** Whether the company is in its trial: every document waits for a person (on with no row). */
async function inTrial(ctx: CommandContext, entityId: number): Promise<boolean> {
  const s = schema.documentSettings;
  const [row] = await ctx.tx
    .select({ trial: s.trial })
    .from(s)
    .where(eq(s.entityId, entityId))
    .limit(1);
  return row?.trial ?? true;
}

/** Whether the masking step hid an identity or bank number in the copy. */
function identityPaper(facts: IntakeFacts): boolean {
  const kept = facts.masked_scan?.lastFour;
  return (kept?.aadhaar.length ?? 0) > 0 || (kept?.bankAccount.length ?? 0) > 0;
}

/**
 * `documents.intake.classify` (the platform, `documents.classify`): files the masked copy against
 * the requirement of the request that takes the suggested kind when the answer's confidence is at
 * or above `WORKSHOP_DEFAULTS.documents.classifyThreshold`, the chat's number is the project's
 * customer's and the company's trial is off (`file`, as the platform: the copy is the project's
 * own customer's, the sender theirs, the answer sure); otherwise the document waits for a person
 * with the suggested kind, the confidence and the first reason (`decideFiling()`). An identity or
 * bank paper is filed only as one, and keeps only the last four digits of its number. Once per
 * document: a later call answers where it stands and changes nothing.
 */
export const classifyDocument = defineCommand({
  name: 'documents.intake.classify',
  permission: 'documents.classify',
  minScope: 'entity',
  input: ClassifyDocumentInput,
  output: DocumentIntakeMoved,
  auditFields: ['intakeState', 'documentKind', 'confidencePct', 'requirementKey', 'reviewReason'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = await readIntakeFacts(ctx, input.entityId, input.intakeId);
    if (facts.classified_at !== null || facts.state !== 'masked') {
      return { intakeId: facts.id, state: facts.state, reviewReason: facts.review_reason };
    }
    // Decided on the answer as given (review L2); stored to the three decimals the record keeps.
    const answer = input.answer;
    const stored = (confidence: number) => Math.round(confidence * 1000) / 1000;
    const threshold = WORKSHOP_DEFAULTS.documents.classifyThreshold;
    const trial = await inTrial(ctx, facts.entity_id);
    const decision = decideFiling({
      trial,
      senderIsCustomer: facts.sender_is_customer,
      identityPaper: facts.sensitive || identityPaper(facts),
      answer,
      threshold,
      requested: await requestedRequirements(ctx, facts),
    });

    if (!decision.file) {
      await ctx.tx.execute(sql`
        select app.document_intake_classified(${facts.id}::uuid, ${answer?.kind ?? null},
                                              ${answer === null ? null : stored(answer.confidence)}::numeric,
                                              ${decision.because}, null, null,
                                              ${threshold}::numeric)`);
      ctx.audit({
        aggregateType: 'document_intake',
        aggregateId: facts.id,
        entityId: facts.entity_id,
        before: { intakeState: facts.state },
        after: {
          intakeState: 'masked',
          documentKind: answer?.kind ?? null,
          confidencePct: answer === null ? null : Math.round(answer.confidence * 100),
          reviewReason: decision.because,
        },
      });
      return { intakeId: facts.id, state: 'masked' as const, reviewReason: decision.because };
    }

    // The machine's guard sees the real answer and the trial again (review L1).
    const needsReview = trial || !(decision.confidence >= threshold);
    const { to } = transition(documentFilingMachine, intakeRecordOf(facts, needsReview), 'file', {
      actor: DOCUMENT_PLATFORM,
      now: ctx.now,
      params: {},
    });
    const documentId = newId();
    await ctx.tx.execute(sql`
      select app.document_intake_classified(${facts.id}::uuid, ${decision.kind},
                                            ${stored(decision.confidence)}::numeric, null,
                                            ${decision.requirementKey}, ${documentId}::uuid,
                                            ${threshold}::numeric)`);
    ctx.audit({
      aggregateType: 'document_intake',
      aggregateId: facts.id,
      entityId: facts.entity_id,
      before: { intakeState: facts.state },
      after: {
        intakeState: to,
        documentKind: decision.kind,
        confidencePct: Math.round(decision.confidence * 100),
        requirementKey: decision.requirementKey,
      },
    });
    return { intakeId: facts.id, state: to, reviewReason: null };
  },
});
