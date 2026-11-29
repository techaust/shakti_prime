import { ConnectorReleaseResponse, TallyReleaseDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

// TC4 the connector's releases (docs/03-roadmap-appendix/phase5.md §9.2): the latest one for a
// connector, through `app.tally_release_latest()`, and the list an Executive reads.

type Ctx = Pick<RequestContext, 'tx'>;

const iso = (value: string | Date): string => new Date(value).toISOString();

/**
 * `GET /connector/tally/release`: the highest version published, asked as the connector itself;
 * undefined before the first.
 */
export async function readLatestTallyRelease(
  ctx: Ctx,
): Promise<ConnectorReleaseResponse | undefined> {
  const [row] = (await ctx.tx.execute(sql`
    select version, download_url, sha256, signature, published_at
      from app.tally_release_latest()`)) as unknown as {
    version: string;
    download_url: string;
    sha256: string;
    signature: string;
    published_at: string | Date;
  }[];
  if (row === undefined) return undefined;
  return ConnectorReleaseResponse.parse({
    version: row.version,
    url: row.download_url,
    sha256: row.sha256,
    signature: row.signature,
    publishedAt: iso(row.published_at),
  });
}

/**
 * Admin › Integrations › Tally (`admin.integrations.write`): the releases published, newest version
 * first, under the viewer's own policies. A handful a year; the newest twenty are shown.
 */
export async function listTallyReleases(ctx: Ctx, limit = 20): Promise<TallyReleaseDto[]> {
  const rows = (await ctx.tx.execute(sql`
    select r.id, r.version, r.download_url, r.sha256, r.signature, r.published_at,
           p.display_name
      from tally_connector_releases r
      left join principals p on p.id = r.published_by
     order by string_to_array(r.version, '.')::int[] desc
     limit ${limit}`)) as unknown as {
    id: string;
    version: string;
    download_url: string;
    sha256: string;
    signature: string;
    published_at: string | Date;
    display_name: string | null;
  }[];
  return rows.map((r) =>
    TallyReleaseDto.parse({
      id: r.id,
      version: r.version,
      url: r.download_url,
      sha256: r.sha256,
      signature: r.signature,
      publishedAt: iso(r.published_at),
      publishedBy: r.display_name,
    }),
  );
}
