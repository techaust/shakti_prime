import { z } from 'zod';
import { SemverSchema } from '../../api/common';
import {
  ReleaseSha256Schema,
  ReleaseSignatureSchema,
  tallyConnectorReleaseUrl,
  TallyUpdateProblemSchema,
} from '../../api/connector';
import { IdSchema } from '../../ids';

// TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2): an Executive
// (`admin.integrations.write`, a person) publishes each release CI built and signed, by pasting the
// four values from its GitHub release page. The BOS only says where the latest release is; the
// connector trusts nothing but the signature it verifies with the release key it was built with.

/**
 * `tally.release.publish`: a release of the connector. The address must be the release's own asset
 * on the repository's GitHub release page (`tallyConnectorReleaseUrl()`), and the version newer than
 * every release published before.
 */
export const PublishTallyReleaseInput = z
  .object({
    version: SemverSchema,
    url: z.string().trim().max(300),
    sha256: z
      .string()
      .trim()
      .transform((v) => v.toLowerCase())
      .pipe(ReleaseSha256Schema),
    signature: z.string().trim().pipe(ReleaseSignatureSchema),
  })
  .strict()
  .refine((v) => v.url === tallyConnectorReleaseUrl(v.version), {
    message: 'the address is not the release on the GitHub release page',
    path: ['url'],
  });
export type PublishTallyReleaseInput = z.input<typeof PublishTallyReleaseInput>;

/** A published release, as Admin › Integrations › Tally shows it. */
export const TallyReleaseDto = z
  .object({
    id: IdSchema,
    version: SemverSchema,
    url: z.string(),
    sha256: ReleaseSha256Schema,
    signature: ReleaseSignatureSchema,
    publishedAt: z.iso.datetime(),
    publishedBy: z.string().nullable(),
  })
  .strict();
export type TallyReleaseDto = z.infer<typeof TallyReleaseDto>;

/** A connector's last self-update that failed, as its heartbeat reported it. */
export const TallyUpdateReportDto = z
  .object({
    connectorId: IdSchema,
    version: SemverSchema,
    problem: TallyUpdateProblemSchema,
    reportedAt: z.iso.datetime(),
  })
  .strict();
export type TallyUpdateReportDto = z.infer<typeof TallyUpdateReportDto>;
