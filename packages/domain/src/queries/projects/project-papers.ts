import {
  DocumentRequirementKeySchema,
  DomainError,
  hasGrant,
  isSensitiveKind,
  ProjectOfCompanyInput,
  ProjectPapersDto,
  type DocumentKind,
  type DocumentRequirementKey,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { istDay } from '../../projects/schedule';
import { lastFourByDocument } from '../documents/documents';
import { parseQueryInput } from '../parse-input';
import { readMilestones } from './project-dto';
import { ROOFTOP_STAGES } from './project-facts';
import { readApplication, stageMissingDocuments } from './subsidy';

/*
 * The Papers tab of a project (docs/runs/phase7/vs-projects.md, point 16): what is needed now, what
 * is filed, and what the later steps ask for.
 */

type PapersContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The most papers the tab lists; older ones stay on record. */
const FILED_MAX = 200;

/** The project's steps in their order with the current one, by its flow. */
async function stepsOf(
  ctx: PapersContext,
  project: { id: string; entityId: number; flow: string; state: string },
): Promise<{ keys: string[]; current: string | null }> {
  const running = project.state === 'active' || project.state === 'on_hold';
  if (project.flow === 'surya_ghar') {
    const app = await readApplication(ctx.tx, project.entityId, project.id);
    const stage = running ? (ROOFTOP_STAGES.find((s) => s === app?.state) ?? null) : null;
    return { keys: [...ROOFTOP_STAGES], current: stage };
  }
  const steps = await readMilestones(ctx.tx, project.id);
  return {
    keys: steps.map((s) => s.key),
    current: running ? (steps.find((s) => s.state === 'open')?.key ?? null) : null,
  };
}

/**
 * Whether the reader files the customer's papers, as `documents.document.file` and
 * `app.documents_missing()` have it: `documents.write` for the company, or for their own customers
 * when this is one. Being on the project gives no such right.
 */
async function mayFilePapers(
  ctx: PapersContext,
  project: { entityId: number; accountId: string },
): Promise<boolean> {
  const { permissions, id } = ctx.principal;
  if (hasGrant(permissions, 'documents.write', 'entity')) return true;
  if (!hasGrant(permissions, 'documents.write', 'own')) return false;
  const ae = schema.accountEntities;
  const [own] = await ctx.tx
    .select({ id: ae.id })
    .from(ae)
    .where(
      and(
        eq(ae.entityId, project.entityId),
        eq(ae.accountId, project.accountId),
        eq(ae.ownerId, id),
      ),
    )
    .limit(1);
  return own !== undefined;
}

/**
 * The papers asked for whose every accepted kind is an identity or bank paper, which
 * `documents.document.file` takes only from a holder of `documents.sensitive.read`.
 */
function closedPapers(
  asked: readonly { requirementKey: string; acceptedKinds: readonly string[] }[],
): string[] {
  const kinds = new Map<string, string[]>();
  for (const { requirementKey, acceptedKinds } of asked) {
    kinds.set(requirementKey, [...(kinds.get(requirementKey) ?? []), ...acceptedKinds]);
  }
  return [...kinds]
    .filter(([, accepted]) => accepted.every((kind) => isSensitiveKind(kind as DocumentKind)))
    .map(([key]) => key);
}

/** The papers filed for the project, and its customer's that belong to no single project. */
export function filedPapersQuery(
  ctx: Pick<RequestContext, 'tx'>,
  project: { id: string; entityId: number; accountId: string },
) {
  const d = schema.documents;
  return ctx.tx
    .select({
      id: d.id,
      fileId: d.fileId,
      kind: d.kind,
      requirementKey: d.requirementKey,
      sensitive: d.sensitive,
      filedAt: d.filedAt,
      projectId: d.projectId,
      filedBy: sql<string | null>`case when ${d.filedByKind} = 'person' then
        (select w.display_name from principals w where w.id = ${d.filedBy}) end`,
    })
    .from(d)
    .where(
      and(
        eq(d.entityId, project.entityId),
        eq(d.accountId, project.accountId),
        isNull(d.unfiledAt),
        or(eq(d.projectId, project.id), isNull(d.projectId)),
      ),
    )
    .orderBy(desc(d.filedAt), desc(d.id))
    .limit(FILED_MAX);
}

/**
 * A project's papers for whoever reads the project; not found otherwise. The papers themselves come
 * under their own row policy, so a reader without `documents.read` sees none, and one without
 * `documents.sensitive.read` no identity or bank paper: a paper asked for that is filed and not
 * theirs to open is named as filed, and nothing more is said of it.
 */
export async function readProjectPapers(
  ctx: PapersContext,
  rawInput: unknown,
  now = new Date(),
): Promise<ProjectPapersDto> {
  const input = parseQueryInput(ProjectOfCompanyInput, rawInput, 'projects.papers.list');
  checkPermission(ctx.principal, 'projects.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({
      id: p.id,
      entityId: p.entityId,
      accountId: p.accountId,
      flow: p.flow,
      state: p.state,
    })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  const { keys, current } = await stepsOf(ctx, project);

  const q = schema.documentRequirements;
  const asked = await ctx.tx
    .select({
      stepKey: q.stepKey,
      requirementKey: q.requirementKey,
      acceptedKinds: q.acceptedKinds,
    })
    .from(q)
    .where(
      and(
        eq(q.entityId, project.entityId),
        eq(q.flow, project.flow),
        eq(q.active, true),
        eq(q.mandatory, true),
      ),
    )
    .orderBy(asc(q.position), asc(q.requirementKey));
  const place = (key: string) => keys.indexOf(key);
  const steps = [...new Set(asked.map((r) => r.stepKey))]
    .filter((key) => place(key) >= 0)
    .sort((a, b) => place(a) - place(b));

  // A paper two steps ask for is needed once, at the first of them; one of a step already behind
  // the project is not asked for again.
  const missing = new Set<DocumentRequirementKey>();
  const missingOf: Record<string, DocumentRequirementKey[]> = {};
  const firstAsked = new Map<DocumentRequirementKey, string>();
  for (const stepKey of steps) {
    const lacks = await stageMissingDocuments(ctx.tx, project.id, stepKey);
    const behind = current === null || place(stepKey) < place(current);
    if (!behind && lacks.length > 0) missingOf[stepKey] = lacks;
    for (const key of lacks) {
      missing.add(key);
      if (behind) continue;
      if (!firstAsked.has(key)) firstAsked.set(key, stepKey);
    }
  }
  const needed = [...firstAsked].map(([requirementKey, stepKey]) => ({ requirementKey, stepKey }));

  const rows = await filedPapersQuery(ctx, project);
  const lastFour = await lastFourByDocument(
    ctx.tx,
    rows.filter((r) => r.sensitive).map((r) => r.id),
  );
  const seen = new Set(rows.map((r) => r.requirementKey));
  // Only of the steps this project has: a paper of another step was never asked for here, so its
  // absence from `missing` says nothing.
  const filedUnseen = asked
    .filter((r) => place(r.stepKey) >= 0)
    .map((r) => DocumentRequirementKeySchema.parse(r.requirementKey))
    .filter((key, at, all) => !seen.has(key) && !missing.has(key) && all.indexOf(key) === at);

  const r = schema.documentRequests;
  // The last ask of the current step and of each later one still missing a paper.
  const askedOf = [...new Set(needed.map((n) => n.stepKey))];
  const asks =
    askedOf.length === 0
      ? []
      : await ctx.tx
          .selectDistinctOn([r.stepKey], {
            stepKey: r.stepKey,
            at: r.requestedAt,
            on: r.requestedOn,
            outcome: r.sendOutcome,
          })
          .from(r)
          .where(and(eq(r.projectId, project.id), inArray(r.stepKey, askedOf)))
          .orderBy(r.stepKey, desc(r.requestedOn));
  const s = schema.surveys;
  const [survey] = await ctx.tx
    .select({ state: s.state })
    .from(s)
    .where(eq(s.projectId, project.id))
    .limit(1);
  const i = schema.documentIntakes;
  const [waiting] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(i)
    .where(and(eq(i.projectId, project.id), eq(i.state, 'masked'), isNotNull(i.classifiedAt)));

  return ProjectPapersDto.parse({
    entityId: project.entityId,
    projectId: project.id,
    accountId: project.accountId,
    stepKey: current,
    neededNow: needed.filter((n) => n.stepKey === current),
    neededLater: needed.filter((n) => n.stepKey !== current),
    missingOf,
    filed: rows.map((row) => ({
      documentId: row.id,
      fileId: row.fileId,
      kind: row.kind,
      requirementKey: row.requirementKey,
      sensitive: row.sensitive || isSensitiveKind(row.kind as DocumentKind),
      filedAt: row.filedAt.toISOString(),
      filedBy: row.filedBy,
      ofProject: row.projectId !== null,
      lastFour: lastFour.get(row.id) ?? [],
    })),
    filedUnseen,
    asks: Object.fromEntries(
      asks.map((ask) => [
        ask.stepKey,
        {
          askedAt: ask.at.toISOString(),
          askedToday: ask.on === istDay(now),
          outcome: ask.outcome,
        },
      ]),
    ),
    toFile: waiting?.n ?? 0,
    mayFile: await mayFilePapers(ctx, project),
    fileElsewhere: hasGrant(ctx.principal.permissions, 'documents.sensitive.read', 'own')
      ? []
      : closedPapers(asked),
    // As `activeProject()` takes a survey and its photos: an active project's, not sent in yet.
    surveyOpen: project.state === 'active' && survey?.state !== 'submitted',
  });
}
