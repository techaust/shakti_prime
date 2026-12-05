'use server';

// TC4 the connector's releases (docs/03-roadmap-appendix/phase5.md §9.2): Admin › Integrations ›
// Tally lists the releases published and publishes a new one, an Executive in person
// (`admin.integrations.write`). Thin wrappers (docs/06-api.md §4): parse → request context →
// command or query → DTO.

import { PublishTallyReleaseInput, type TallyReleaseDto } from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  listTallyReleases as listTallyReleasesQuery,
  publishTallyRelease as publishTallyReleaseCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** The releases published, newest version first. */
export async function listTallyReleases(): Promise<ActionResult<TallyReleaseDto[]>> {
  return toResult('listTallyReleases', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (ctx) => listTallyReleasesQuery(ctx),
      { name: 'listTallyReleases' },
    );
  });
}

/** Publishes a release from the four values on its GitHub release page. */
export async function publishTallyRelease(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TallyReleaseDto>> {
  return toResult('publishTallyRelease', async () => {
    const principal = await signedIn();
    const input = parseInput(PublishTallyReleaseInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: principal.entityIds, requestId: meta.requestId },
      publishTallyReleaseCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
