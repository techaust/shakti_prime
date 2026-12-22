import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../../ids';

/**
 * Feature flags (docs/03-roadmap-appendix/phase4.md §6.4, docs/04-architecture.md): a key that is
 * on or off for the group, and optionally for one company, which then wins over the group's row
 * for that company. `GET /me` and the server read them; an Executive writes them
 * (`admin.flags.write`).
 */
export const FeatureFlagKeySchema = z.string().regex(/^[a-z][a-z0-9_.]{1,63}$/);
export type FeatureFlagKey = z.infer<typeof FeatureFlagKeySchema>;

/**
 * Calling from the screen (click-to-dial), on in every company until an Executive turns it off for
 * one (or for the group, a company's own row winning): callers then dial by hand.
 */
export const CLICK_TO_DIAL_FLAG = 'calls.click_to_dial' satisfies FeatureFlagKey;

/** `admin.flag.set`: switches a flag on or off for the group (`entityId` null) or one company. */
export const SetFeatureFlagInput = z
  .object({
    key: FeatureFlagKeySchema,
    entityId: EntityIdSchema.nullable(),
    enabled: z.boolean(),
  })
  .strict();
export type SetFeatureFlagInput = z.infer<typeof SetFeatureFlagInput>;

/** Settings › Companies › Numbers: turns calling from the screen on or off for one company. */
export const SetClickToDialInput = z
  .object({ entityId: EntityIdSchema, enabled: z.boolean() })
  .strict();
export type SetClickToDialInput = z.infer<typeof SetClickToDialInput>;

export const FeatureFlagDto = z
  .object({
    id: IdSchema,
    key: FeatureFlagKeySchema,
    entityId: EntityIdSchema.nullable(),
    enabled: z.boolean(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type FeatureFlagDto = z.infer<typeof FeatureFlagDto>;
