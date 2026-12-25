import {
  CallerProfileAsRead,
  CallerProfileDto,
  CustomerLanguageSchema,
  DialPhoneDto,
  DomainError,
  newId,
  SegmentSchema,
  SetCallerProfileInput,
  SetDialPhoneInput,
  SetPresenceInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { dialPhoneTaken } from '../../queries/calls/provider-calls';
import { requireEntity } from './opportunity-shared';

type ProfileRow = typeof schema.callerProfiles.$inferSelect;

function toDto(row: ProfileRow): CallerProfileDto {
  return CallerProfileDto.parse({
    userId: row.userId,
    entityId: row.entityId,
    isConverter: row.isConverter,
    presence: row.presence,
    maxOpen: row.maxOpen,
    languages: row.languages.map((l) => CustomerLanguageSchema.parse(l)),
    segments: row.segments.map((s) => SegmentSchema.parse(s)),
  });
}

function profileFields(row: ProfileRow | undefined) {
  return row === undefined
    ? null
    : {
        isConverter: row.isConverter,
        presence: row.presence,
        maxOpen: row.maxOpen,
        languages: row.languages.join(', '),
        segments: row.segments.join(', '),
      };
}

async function ownProfile(ctx: Pick<CommandContext, 'tx'>, userId: string, entityId: number) {
  const cp = schema.callerProfiles;
  const [row] = await ctx.tx
    .select()
    .from(cp)
    .where(and(eq(cp.userId, userId), eq(cp.entityId, entityId)))
    .limit(1);
  return row;
}

/**
 * `crm.caller_profile.set` (PRD TEL-02, docs/03-roadmap-appendix/phase1.md §8.2): a person's part in the
 * handover in one company: whether they are a Lead Converter, the most open leads they take, and
 * the languages and business lines they take (a blank list takes all). For whoever holds
 * `crm.lead.assign`: a Sales Team Lead for their team, a General Manager for the company, an
 * Executive for any. The person must work on leads in the company (`app.caller_profile_people()`
 * lists them under the caller's scope). Their presence is theirs alone and is not changed here. The
 * form saves the four together, so it sends the ones it opened with (`seen`).
 */
export const setCallerProfile = defineCommand({
  name: 'crm.caller_profile.set',
  permission: 'crm.lead.assign',
  minScope: 'team',
  peopleOnly: true,
  input: SetCallerProfileInput,
  output: CallerProfileDto,
  auditFields: ['isConverter', 'presence', 'maxOpen', 'languages', 'segments'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const people = (await ctx.tx.execute(
      sql`select user_id from app.caller_profile_people(${input.entityId}::smallint)
           where user_id = ${input.userId}::uuid`,
    )) as unknown as { user_id: string }[];
    if (people.length === 0) {
      throw new DomainError('not_found', `${input.userId} is not a person you set up here`, {
        reason: 'profile_person_missing',
      });
    }
    // A person may have no profile yet, so two managers take turns by name.
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(pg_catalog.hashtextextended(
            'caller-profile:' || ${input.entityId}::text || ':' || ${input.userId}::text, 0))`,
    );
    const before = await ownProfile(ctx, input.userId, input.entityId);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: {
          isConverter: before?.isConverter ?? false,
          maxOpen: before?.maxOpen ?? null,
          languages: before?.languages ?? [],
          segments: before?.segments ?? [],
        },
        dto: CallerProfileAsRead,
        // The person writes the same row when they say they are present or away.
        by: {},
      });
    }
    const cp = schema.callerProfiles;
    const settings = {
      isConverter: input.isConverter,
      maxOpen: input.maxOpen,
      languages: [...new Set(input.languages)].sort(),
      segments: [...new Set(input.segments)].sort(),
    };
    const [row] = await ctx.tx
      .insert(cp)
      .values({
        id: newId(),
        userId: input.userId,
        entityId: input.entityId,
        ...settings,
        updatedBy: ctx.principal.id,
      })
      .onConflictDoUpdate({
        target: [cp.userId, cp.entityId],
        set: { ...settings, updatedBy: ctx.principal.id },
      })
      .returning();
    if (!row) throw new DomainError('internal', 'caller profile upsert returned no row');
    ctx.audit({
      aggregateType: 'caller_profile',
      aggregateId: row.id,
      entityId: input.entityId,
      before: profileFields(before),
      after: profileFields(row),
    });
    return toDto(row);
  },
});

/**
 * `crm.caller_profile.set_presence`: the caller's own presence in one company, present to take
 * qualified leads from the handover, away not to. Only the caller's own row, never another
 * person's (the row policy and the guard trigger); a person with no profile yet gets one that
 * is not a Lead Converter until a manager says so.
 */
export const setPresence = defineCommand({
  name: 'crm.caller_profile.set_presence',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: SetPresenceInput,
  output: CallerProfileDto,
  auditFields: ['presence'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const before = await ownProfile(ctx, ctx.principal.id, input.entityId);
    const cp = schema.callerProfiles;
    const [row] = await ctx.tx
      .insert(cp)
      .values({
        id: newId(),
        userId: ctx.principal.id,
        entityId: input.entityId,
        presence: input.presence,
        updatedBy: ctx.principal.id,
      })
      .onConflictDoUpdate({
        target: [cp.userId, cp.entityId],
        set: { presence: input.presence, updatedBy: ctx.principal.id },
      })
      .returning();
    if (!row) throw new DomainError('internal', 'caller profile upsert returned no row');
    if (before?.presence !== row.presence) {
      ctx.audit({
        aggregateType: 'caller_profile',
        aggregateId: row.id,
        entityId: input.entityId,
        before: before === undefined ? null : { presence: before.presence },
        after: { presence: row.presence },
      });
    }
    return toDto(row);
  },
});

/**
 * `crm.caller_profile.set_dial_phone` (docs/03-roadmap-appendix/phase2.md §6.3): the caller's own
 * phone in one company, which click-to-dial rings first before the customer's; null clears it.
 * Only the caller's own row, never another person's (the insert policy and the guard trigger); a
 * person with no profile yet gets one that is not a Lead Converter until a manager says so. A
 * phone another person of the company holds is refused (`dial_phone_in_use`), since an incoming
 * call to the IVR rings, and pops on the screen of, its holder. For a person who dials
 * (`calls.dial`), people only.
 */
export const setDialPhone = defineCommand({
  name: 'crm.caller_profile.set_dial_phone',
  permission: 'calls.dial',
  minScope: 'own',
  peopleOnly: true,
  input: SetDialPhoneInput,
  output: DialPhoneDto,
  auditFields: ['dialPhone'],
  // One person's phone in a company: the IVR's incoming call rings whoever holds it (T4).
  constraintReasons: { caller_profiles_entity_dial_phone_unique: 'dial_phone_in_use' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    // The caller's own phone: never a customer's number nor a company's (checked again at each dial).
    if (input.phone !== null && (await dialPhoneTaken(ctx, input.phone))) {
      throw new DomainError('validation_failed', "the dial phone is not the caller's own", {
        reason: 'dial_phone_not_own',
        issues: [{ path: 'phone', message: 'dial_phone_not_own' }],
      });
    }
    const before = await ownProfile(ctx, ctx.principal.id, input.entityId);
    const cp = schema.callerProfiles;
    const [row] = await ctx.tx
      .insert(cp)
      .values({
        id: newId(),
        userId: ctx.principal.id,
        entityId: input.entityId,
        dialPhoneE164: input.phone,
        updatedBy: ctx.principal.id,
      })
      .onConflictDoUpdate({
        target: [cp.userId, cp.entityId],
        set: { dialPhoneE164: input.phone, updatedBy: ctx.principal.id },
      })
      .returning();
    if (!row) throw new DomainError('internal', 'caller profile upsert returned no row');
    // Every save of the phone is on the trail, its digits masked to the last four.
    ctx.audit({
      aggregateType: 'caller_profile',
      aggregateId: row.id,
      entityId: input.entityId,
      before: { dialPhone: before?.dialPhoneE164 ?? null },
      after: { dialPhone: row.dialPhoneE164 },
    });
    return { entityId: row.entityId, dialPhone: row.dialPhoneE164 };
  },
});
