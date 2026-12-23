import { z } from 'zod';
import { FileSha256Schema } from './api/files';
import { EntityIdSchema, IdSchema } from './ids';
import type { StaffRoleKey } from './roles';

/*
 * In-app help and feedback (HP1, docs/03-roadmap-appendix/phase7.md §4): the help panel shows the
 * help of the screen a person is on, and its feedback button files what they wrote to the
 * Executives' notification centre.
 */

/** The longest feedback a person may send, in characters. */
export const HELP_FEEDBACK_MAX_LENGTH = 1000;

/**
 * The screen feedback is about: the id of its menu item (`apps/web/src/nav.ts`), or `general` for
 * a screen outside the menu. A code, never free text, so it may travel in an event and a notice.
 */
export const HelpScreenSchema = z.string().regex(/^[a-z][a-z0-9-]{0,59}$/);

/** `help.feedback.submit`: what a person wrote about a screen, in the company they work in. */
export const SubmitFeedbackInput = z
  .object({
    entityId: EntityIdSchema,
    screen: HelpScreenSchema,
    text: z.string().trim().min(1).max(HELP_FEEDBACK_MAX_LENGTH),
  })
  .strict();
export type SubmitFeedbackInput = z.infer<typeof SubmitFeedbackInput>;

export const FeedbackSubmittedDto = z.object({ id: IdSchema }).strict();
export type FeedbackSubmittedDto = z.infer<typeof FeedbackSubmittedDto>;

/** The one-page guides, one per kind of work (BLUEPRINT §15), in this order. */
export const GUIDES = [
  'tele-caller',
  'sales',
  'store',
  'accounts',
  'project',
  'general-manager',
  'executive',
] as const;
export const GuideSchema = z.enum(GUIDES);
export type Guide = z.infer<typeof GuideSchema>;

/**
 * The guide each staff role downloads. HR Admin has none: the guides are the seven of BLUEPRINT
 * §15's training plan, and HR's screens have their own help.
 */
export const ROLE_GUIDES: Record<StaffRoleKey, Guide | undefined> = {
  executive: 'executive',
  general_manager: 'general-manager',
  sales_team_lead: 'sales',
  tele_caller_cc: 'tele-caller',
  tele_caller_lc: 'sales',
  store_manager: 'store',
  inventory_manager: 'store',
  project_manager: 'project',
  field_engineer: 'project',
  accounts: 'accounts',
  hr_admin: undefined,
};

/** The guide a role downloads; undefined for a role with none, an agent or the platform. */
export function guideFor(roleKey: string): Guide | undefined {
  return Object.hasOwn(ROLE_GUIDES, roleKey) ? ROLE_GUIDES[roleKey as StaffRoleKey] : undefined;
}

/**
 * The version a guide's print job carries: its place in `GUIDES`, from 1. A print job names its
 * variant by its version, as a purchase order's names its copy as approved or cancelled.
 */
export function guideVersion(guide: Guide): number {
  return GUIDES.indexOf(guide) + 1;
}

/** The guide a print job's version names; undefined for a version no guide has. */
export function guideOfVersion(version: number): Guide | undefined {
  return GUIDES[version - 1];
}

/**
 * `help.guide.request`: the caller's own role's guide, printed in a company they work in. The
 * server gives its `edition`, the SHA-256 of the guide as it prints now (words, template, styles
 * and fonts), and `bucket`, the store that would hold it and open it; a browser never does.
 */
export const RequestGuideInput = z
  .object({
    entityId: EntityIdSchema,
    edition: FileSha256Schema,
    bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/),
  })
  .strict();
export type RequestGuideInput = z.infer<typeof RequestGuideInput>;

/** The guide and its file: stored already, or being printed, which the panel waits for. */
export const GuideRequestedDto = z.object({ fileId: IdSchema, guide: GuideSchema }).strict();
export type GuideRequestedDto = z.infer<typeof GuideRequestedDto>;
