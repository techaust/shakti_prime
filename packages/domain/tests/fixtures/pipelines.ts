import { newId } from '@shakti/contracts';
import { asMigrator, testTag } from '@shakti/db/testing';

// Pipelines a test makes for itself, since the seeded ones are shared set-up the other suites read.

const STAGE_KEYS = ['new', 'contacted', 'qualified', 'quoted', 'won', 'lost'] as const;

export interface TestPipeline {
  id: string;
  key: string;
  stages: Record<(typeof STAGE_KEYS)[number], string>;
}

/** Makes pipelines with the six standard stages, and removes them with their leads. */
export function pipelineMaker() {
  const tag = testTag(8);
  const ids: string[] = [];
  return {
    /** `entityId` null for a pipeline shared by all companies. */
    make: async (entityId: number | null = null): Promise<TestPipeline> => {
      const id = newId();
      const key = `c3-${tag}-${ids.length.toString()}`;
      ids.push(id);
      const stages = Object.fromEntries(
        STAGE_KEYS.map((k) => [k, newId()]),
      ) as TestPipeline['stages'];
      await asMigrator(async (m) => {
        await m`insert into pipelines (id, entity_id, key, name, segment)
                values (${id}, ${entityId}, ${key}, 'Test pipeline', 'farmer_pumps')`;
        for (const [i, k] of STAGE_KEYS.entries()) {
          const kind = k === 'won' || k === 'lost' ? k : 'open';
          await m`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position, kind)
                  values (${stages[k]}, ${id}, ${entityId}, ${k},
                          ${k.charAt(0).toUpperCase() + k.slice(1)}, ${i + 1}, ${kind})`;
        }
      });
      return { id, key, stages };
    },
    clean: async (): Promise<void> => {
      await asMigrator(async (m) => {
        await m`delete from opportunities where pipeline_id = any(${ids}::uuid[])`;
        await m`delete from pipeline_stages where pipeline_id = any(${ids}::uuid[])`;
        await m`delete from pipelines where id = any(${ids}::uuid[])`;
      });
    },
  };
}

/** Every stage of the pipeline, archived ones too, as the database holds them, by position. */
export async function stagesOf(pipelineId: string) {
  return asMigrator(
    (m) => m<
      {
        id: string;
        key: string;
        name: string;
        position: number;
        kind: string;
        archived: boolean;
        rules: unknown;
      }[]
    >`
      select id, key, name, position, kind, archived_at is not null as archived,
             stage_exit_rules_json as rules
        from pipeline_stages where pipeline_id = ${pipelineId} order by position`,
  );
}
