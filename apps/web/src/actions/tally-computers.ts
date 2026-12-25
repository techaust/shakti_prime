'use server';

// Settings › Tally (docs/runs/phase7/vs-settings-systems.md point 2): the office computers that read
// Tally, how each is doing, and whether this request may change them. The connectors' commands are
// in `tally.ts`.

import type { ConnectorHealth, TallyConnectorDto } from '@shakti/contracts';
import {
  connectorHealth,
  executeQuery,
  listTallyConnectors,
  readTallyConnectorHealth,
  requestCoversAllCompanies,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { requestMeta, signedIn } from './support';

export interface TallyComputers {
  /** Every computer, those that read Tally first, each as it answers now. */
  computers: { connector: TallyConnectorDto; health: ConnectorHealth['health'] }[];
  /** Each company of the request that a computer reads, with what came in last. */
  companies: ConnectorHealth[];
  /** A computer serves every company, so it is changed only in a request for all (ADR 0016). */
  coversGroup: boolean;
  /** When this was read. */
  at: string;
}

export async function tallyComputers(): Promise<ActionResult<TallyComputers>> {
  return toResult('tallyComputers', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    const now = new Date();
    return executeQuery(
      principal,
      { requestId },
      async (context) => {
        const connectors = await listTallyConnectors(context);
        return {
          computers: connectors.map((connector) => ({
            connector,
            health: connectorHealth(
              connector.lastHeartbeatAt === null ? undefined : new Date(connector.lastHeartbeatAt),
              now,
            ),
          })),
          companies: await readTallyConnectorHealth(context, now),
          coversGroup: await requestCoversAllCompanies(context),
          at: now.toISOString(),
        };
      },
      { name: 'tallyComputers' },
    );
  });
}
