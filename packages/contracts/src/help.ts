import { z } from 'zod';
import { EntityIdSchema, IdSchema } from './ids';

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
