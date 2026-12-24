import { z } from 'zod';

/**
 * `GET /api/v1/health`: liveness only, no dependencies touched. `commit` is the git commit the
 * deployment was built from (`BOS_COMMIT_SHA`, which the release sets), null for a build made
 * without it: a release checks with it that production serves the commit it deployed. The repository is public, so the commit tells no one more than
 * the code does.
 */
export const HealthResponse = z
  .object({
    status: z.literal('ok'),
    time: z.iso.datetime(),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .nullable(),
  })
  .strict();
export type HealthResponse = z.infer<typeof HealthResponse>;

/**
 * What `GET /api/v1/health` answers while the site is shut for maintenance, with status 503 and
 * nothing else: `time` is when the answer was made, so a kept one is told from the site's own, and
 * `commit` is `HealthResponse`'s. The tool that empties the database before go-live refuses to run without it
 * (docs/runs/phase7/production-only.md).
 */
export const ClosedResponse = z
  .object({
    status: z.literal('closed'),
    time: z.iso.datetime(),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .nullable(),
  })
  .strict();
export type ClosedResponse = z.infer<typeof ClosedResponse>;

const Check = z.enum(['ok', 'down']);

/**
 * The dependency checks behind `GET /api/v1/health/ready`: the application, reader (when the
 * queries have their own pool) and auth database connections, the shared key-value store (a set
 * and get round trip), the deployment configuration, the outbox (down when an event has waited
 * longer than the publisher should ever take), and the Realtime channel policies (down while the
 * spike-only send policy exists). They are logged with the request id, never answered: the route
 * is public, and which dependency is down is for the operators, not for whoever asks.
 */
export const ReadyChecks = z
  .object({
    database: Check,
    reader: Check,
    auth_database: Check,
    key_value: Check,
    config: Check,
    outbox: Check,
    /** Down while the Realtime spike's send policy exists (SR1-L12). */
    realtime_policies: Check,
  })
  .strict();
export type ReadyChecks = z.infer<typeof ReadyChecks>;

/**
 * `GET /api/v1/health/ready`: the overall status only. 200 with this body when every check
 * passes; otherwise 503 with the error envelope (`integration_unavailable`), which names no check.
 */
export const ReadyResponse = z
  .object({
    status: z.literal('ok'),
    time: z.iso.datetime(),
  })
  .strict();
export type ReadyResponse = z.infer<typeof ReadyResponse>;
