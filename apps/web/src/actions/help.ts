'use server';

// The help panel (HP1, docs/03-roadmap-appendix/phase7.md §4): the help of the screen a person is
// on, and the feedback they send from it.

import {
  DomainError,
  guideFor,
  RequestGuideInput,
  SubmitFeedbackInput,
  type FeedbackSubmittedDto,
  type GuideRequestedDto,
} from '@shakti/contracts';
import {
  executeCommand,
  requestGuide as requestGuideCommand,
  submitFeedback,
} from '@shakti/domain';
import type { AbstractIntlMessages } from 'next-intl';
import { currentSession } from '../auth/current-principal';
import { requireFileStore } from '../files/uploads';
import { guideEdition } from '../print/guide-edition';
import { screenHelp } from '../help/content';
import { helpFor, type HelpBlock } from '../help/markdown';
import { helpReader } from '../help/reader';
import { helpScreenOf, isHelpScreen } from '../help/registry';
import { panelWords } from '../i18n/panel-words';
import { visibleNav } from '../screens/menu-access';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** A screen's help as the panel shows it, and whether the caller's role has a guide. */
export interface HelpView {
  /** The help's screen: a menu item's id, or `general`. */
  screen: string;
  title: string;
  blocks: HelpBlock[];
  guide: boolean;
  /** The panel's own words, which no page carries. */
  words: AbstractIntlMessages;
}

/**
 * The help of the screen at `pathname` (its menu item's, or the general help), read from the
 * repository's Markdown and checked on the server; the panel draws its blocks as React elements.
 * A line that is about another role, or leads to a screen that is not in the caller's menu, is left
 * out here, so the browser is never sent it.
 * The path only picks a name of the registry, never a file.
 */
export async function loadHelp(pathname: unknown): Promise<ActionResult<HelpView>> {
  return toResult('loadHelp', async () => {
    const principal = await signedIn();
    const screen = helpScreenOf(typeof pathname === 'string' ? pathname : '');
    const help = await screenHelp(screen);
    const roles = (await currentSession())?.access.entities ?? [];
    const holds = helpReader(
      principal.permissions,
      roles.filter((r) => principal.entityIds.includes(r.entityId)).map((r) => r.roleKey),
    );
    const menu = visibleNav(principal.permissions).map((item): string => item.href);
    const opens = (href: string) => menu.includes(href);
    return {
      screen,
      title: help.title,
      blocks: helpFor(help.blocks, holds, opens),
      guide: guideFor(principal.roleKey) !== undefined,
      words: panelWords('help'),
    };
  });
}

const FeedbackInput = SubmitFeedbackInput.omit({ entityId: true });

/**
 * Sends the caller's feedback about a help screen to the Executives (`help.feedback.submit`), in
 * the first company the caller is viewing: a company is never taken from the browser.
 */
export async function sendFeedback(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<FeedbackSubmittedDto>> {
  return toResult('sendFeedback', async () => {
    const principal = await signedIn();
    const input = parseInput(FeedbackInput, rawInput);
    if (!isHelpScreen(input.screen)) {
      throw new DomainError('validation_failed', 'not a help screen', { screen: input.screen });
    }
    const entityId = principal.entityIds[0];
    if (entityId === undefined) throw new DomainError('forbidden', 'no company in the request');
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      submitFeedback,
      { ...input, entityId },
      commandOptions(meta, idempotencyKey),
    );
  });
}

/**
 * Asks for the caller's own role's one-page guide (`help.guide.request`), in the first company the
 * caller is viewing: the file printed before when the guide has not changed since, else one the
 * render worker prints. The panel waits for the file it answers and then opens it. Without a queue
 * the guide is printed before this answers; without a file store it is refused, as there is nowhere
 * to keep it.
 */
export async function requestGuide(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<GuideRequestedDto>> {
  return toResult('requestGuide', async () => {
    const principal = await signedIn();
    parseInput(RequestGuideInput.omit({ entityId: true, edition: true, bucket: true }), rawInput);
    const entityId = principal.entityIds[0];
    if (entityId === undefined) throw new DomainError('forbidden', 'no company in the request');
    const guide = guideFor(principal.roleKey);
    if (guide === undefined) throw new DomainError('not_found', 'no guide for this role');
    const { bucket } = requireFileStore();
    const edition = await guideEdition(guide);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [entityId], requestId: meta.requestId },
      requestGuideCommand,
      { entityId, edition, bucket },
      commandOptions(meta, idempotencyKey),
    );
  });
}
