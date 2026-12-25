import type { Segment } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

/*
 * What a settings form holds when it has just been opened: a save sends it, and is refused when
 * the setting is no longer so (`src/command/changed-meanwhile.ts`).
 */

interface Scope {
  entityId: number | null;
  segment: Segment | null;
}

/** The save of a list of call results or score rules from a page opened at this moment. */
export async function withOpened<I extends Scope>(
  table: 'call_dispositions' | 'lead_score_rules',
  input: I,
): Promise<I & { opened: string[] }> {
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from ${m(table)}
       where entity_id is not distinct from ${input.entityId}::smallint
         and segment is not distinct from ${input.segment}::text and archived_at is null
       order by position`,
  );
  return { ...input, opened: rows.map((r) => r.id) };
}

/** The version of a line's steps, or of a step's checklist, a form opened at this moment shows. */
export async function openedVersion(of: {
  entityId: number;
  segment: string;
  stepKey?: string;
}): Promise<number> {
  const { entityId, segment, stepKey } = of;
  const [row] = await asMigrator((m) =>
    stepKey === undefined
      ? m<{ version: number }[]>`
          select coalesce(max(version), 0)::int as version from project_flow_templates
           where entity_id = ${entityId} and segment = ${segment}`
      : m<{ version: number }[]>`
          select coalesce(max(version), 0)::int as version from checklists
           where entity_id = ${entityId} and segment = ${segment} and step_key = ${stepKey}`,
  );
  return row?.version ?? 0;
}
