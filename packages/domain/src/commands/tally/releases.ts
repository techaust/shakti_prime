import { DomainError, newId, PublishTallyReleaseInput, TallyReleaseDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { listTallyReleases } from '../../queries/tally/releases';
import { assertTallyGroupScope } from './group-scope';

// TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2): an Executive
// (`admin.integrations.write`, a person) publishes a release CI built and signed, from its GitHub
// release page, through `app.tally_release_publish()`. The BOS stores where the release is and
// what CI signed; the connector trusts only the signature it verifies itself, so the BOS checks the
// shapes, the address and that the version is newer, nothing more. A release is the whole group's, so
// it is published only in a request for every company (ADR 0016). No agent and no platform
// principal publishes one.

/** `tally.release.publish`: the newest release of the connector, append-only. */
export const publishTallyRelease = defineCommand({
  name: 'tally.release.publish',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: PublishTallyReleaseInput,
  output: TallyReleaseDto,
  auditFields: ['releaseVersion', 'downloadUrl', 'sha256'],
  unmaskedFields: [
    // The file's SHA-256 in hex and CI's signature in base64, kept whole: masking would break them.
    'sha256',
    'signature',
  ],
  constraintReasons: {
    tally_connector_releases_version_unique: 'tally_release_not_newer',
    tally_release_not_newer: 'tally_release_not_newer',
  },
  async handler(ctx, input) {
    await assertTallyGroupScope(ctx);
    const id = newId();
    await ctx.tx.execute(sql`
      select app.tally_release_publish(${id}::uuid, ${input.version}::text, ${input.url}::text,
                                       ${input.sha256}::text, ${input.signature}::text)`);
    ctx.audit({
      aggregateType: 'tally_connector_release',
      aggregateId: id,
      entityId: null,
      after: { releaseVersion: input.version, downloadUrl: input.url, sha256: input.sha256 },
    });
    const published = (await listTallyReleases(ctx, 1))[0];
    if (published?.id !== id)
      throw new DomainError('internal', 'the release just published is not the newest');
    return published;
  },
});
