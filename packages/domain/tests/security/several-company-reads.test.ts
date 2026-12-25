import { describe, expect, it } from 'vitest';
import {
  scanSeveralCompanyReads,
  SEVERAL_COMPANY_READS,
  severalCompanyReads,
  type FoundRead,
} from './several-company-reads';

/**
 * A team belongs to one company, so a request for several shows a team lead only their own rows
 * (AUDIT M24). Every read of the web app and the assistants whose scope is not one company stands
 * in the list of `several-company-reads.ts` with what makes it right for them; a new one fails here
 * until someone decides.
 */

/** What a failure of the list asks for. */
const ADD =
  'the source and packages/domain/tests/security/several-company-reads.ts differ: a read of rows a team decides is read company by company (readAcrossCompanies()) or narrowed to the record’s company (companyScope()); then add the call there under the reason that is true of it, or take out the one that is gone';

const scan = scanSeveralCompanyReads();

const byFile = (reads: [string, string][]): Record<string, string[]> => {
  const files: Record<string, string[]> = {};
  for (const [file, call] of reads) (files[file] ??= []).push(call);
  return Object.fromEntries(
    Object.entries(files)
      .map(([file, calls]) => [file, calls.sort()] as const)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
};
const listed = SEVERAL_COMPANY_READS.flatMap((g) =>
  Object.entries(g.calls).flatMap(([file, calls]) =>
    calls.map((call): [string, string] => [file, call]),
  ),
);
const found = byFile(scan.map((r) => [r.file, r.call]));

describe('the reads of several companies at once', () => {
  it('stand in the list, each once for each call, with a reason', () => {
    expect(found, ADD).toEqual(byFile(listed));
    for (const group of SEVERAL_COMPANY_READS) expect(group.reason).not.toBe('');
  });

  it('are missed by the list when any one entry is taken out', () => {
    for (const [i] of listed.entries()) {
      expect(byFile(listed.filter((_, at) => at !== i))).not.toEqual(found);
    }
  });

  it('listed as read company by company go through a query or a scope that does', () => {
    const wordOf = (read: FoundRead) =>
      SEVERAL_COMPANY_READS.find((g) => g.calls[read.file]?.includes(read.call) === true);
    const plain = scan.filter((r) => {
      const group = wordOf(r);
      const wrapper = /(^|\.)(companyRead|reads?) /.test(r.call);
      return (
        !wrapper &&
        (group?.word === 'across' || r.call.endsWith(' companyRead')) &&
        !/\b(\w+Across|customerPairScope|dismissScope|readAcrossCompanies)\(/.test(r.within)
      );
    });
    expect(plain.map((r) => `${r.file} ${r.call}`)).toEqual([]);
  });
});

describe('a scope is one company', () => {
  const calls = (code: string, file = 'apps/web/src/actions/example.ts') =>
    severalCompanyReads(file, code).map((r) => r.call);

  it('when it names one, or none, and not when it is chosen, spread or handed in', () => {
    const run = (scope: string) =>
      calls(`async function list(input) { return executeQuery(p, ${scope}, (c) => q(c)); }`);
    for (const scope of [
      '{ entityIds: [input.entityId], requestId }',
      '{ ...given, entityIds: [entityId] }',
      '{ entityIds: [] }',
    ]) {
      expect(run(scope), scope).toEqual([]);
    }
    for (const scope of [
      '{ requestId }',
      '{}',
      'scope',
      '{ entityIds: p.entityIds }',
      '{ entityIds: [...p.entityIds] }',
      '{ entityIds: [1, 2] }',
      '{ entityIds: [entityId], ...given }',
      'input.entityId === undefined ? { requestId } : { entityIds: [input.entityId] }',
      '{ ...customerScope(p, input.entityId), requestId }',
    ]) {
      expect(run(scope), scope).toEqual(['list q']);
    }
  });

  it('through a constant or a small function of the file, unless it is anything else somewhere', () => {
    const scoped = `const scope = { entityIds: [id] };
      const scopeOf = (entityId) => ({ entityIds: [entityId] });`;
    expect(calls(`${scoped} executeQuery(p, scope, q); executeQuery(p, scopeOf(1), q);`)).toEqual(
      [],
    );
    expect(calls(`${scoped} function f(scope) { return executeQuery(p, scope, q); }`)).toEqual([
      'f q',
    ]);
  });

  it('and the call is found by its other names', () => {
    expect(
      calls(`import { companyRead } from './support'; const x = companyRead(p, r, 'x');`),
    ).toEqual(['x companyRead']);
    expect(
      calls(`import { executeQuery as run, listOnes as ones } from '@shakti/domain';
        const all = () => run(p, {}, (c) => ones(c));`),
    ).toEqual(['all listOnes']);
    expect(
      calls(`const a = () => read(ctx, 'a', q);`, 'packages/domain/src/ai/ask/tools.ts'),
    ).toEqual(['a q']);
  });

  it('and the call is held to every query it runs, not to the first alone', () => {
    expect(
      calls(`import { hasGrant, listOnes, listTwos } from '@shakti/domain';
        const all = () => executeQuery(p, {}, async (c) => {
          const ones = await listOnes(c);
          return hasGrant(p, 'x') ? [ones, await listTwos(c), await listOnes(c)] : [ones];
        });`),
    ).toEqual(['all listOnes, listTwos']);
    // A statement written out in the call has no name of its own.
    expect(
      calls(`import { and, eq } from 'drizzle-orm';
        const one = () => executeQuery(p, {}, (c) => c.tx.select().from(t).where(and(eq(a, b))));`),
    ).toEqual(['one and']);
  });

  it('and what the assistants’ `reads()` is handed is named, called at once or given to a list', () => {
    const tools = 'packages/domain/src/ai/ask/tools.ts';
    expect(calls(`const a = () => reads(ctx, 'a')({}, (c) => listLeads(c, {}));`, tools)).toEqual([
      'a listLeads',
    ]);
    expect(calls(`const a = () => listLeadsAcross(p, reads(ctx, 'a'), {});`, tools)).toEqual([
      'a listLeadsAcross',
    ]);
  });
});

/** The reason a listed call stands under. */
const reasonOf = (file: string, call: string) =>
  SEVERAL_COMPANY_READS.find((g) => g.calls[file]?.includes(call) === true)?.reason;

describe('a reason is no wider than it is true', () => {
  it('says “as seeded” of a read whose grant is company-wide but whose rows a team may decide', () => {
    for (const [file, call] of [
      [
        'apps/web/src/actions/crm-settings.ts',
        'listCodedReferralPartners listCodedReferralPartners',
      ],
      [
        'apps/web/src/actions/crm-settings.ts',
        'listCommissionRules listCommissionRules, requestCoversAllCompanies',
      ],
      ['apps/web/src/actions/crm-settings.ts', 'pipelineSettings readPipelines'],
      ['apps/web/src/actions/crm-settings.ts', 'listReferralPartners listReferralPartners'],
      ['apps/web/src/actions/home.ts', 'homeMargins.group homeMarginsGroup'],
      ['apps/web/src/actions/job-costs.ts', 'readJobCostSummary readJobCostSummary'],
      ['apps/web/src/actions/lead-sources.ts', 'unownedIngestLeads listUnownedIngestLeads'],
      ['apps/web/src/actions/voice.ts', 'readVoiceCommands listVoiceCommands'],
      [
        'apps/web/src/observability/integration-health.ts',
        'readIntegrationHealth.whatsapp readWhatsAppCounts',
      ],
      ['packages/domain/src/ai/ask/tools.ts', 'dealerCredit.run.rows listDealerCredit'],
    ] as const) {
      expect(reasonOf(file, call), call).toMatch(/^For the roles as seeded: /);
    }
  });

  it('says of the counts of Teams who is given them', () => {
    for (const call of [
      'countOpenLeads countOpenLeads',
      'listTeamPeople listTeamPeople',
      'loadTeams teamsScreen',
    ]) {
      expect(reasonOf('apps/web/src/actions/teams.ts', call), call).toMatch(
        /^Open leads are counted only for whoever reads every lead/,
      );
    }
  });

  it('holds a member’s queue and board to a company, not to one’s own rows', () => {
    for (const [file, call] of [
      ['apps/web/src/actions/calling.ts', 'listCallQueue listCallQueue'],
      ['apps/web/src/actions/converting.ts', 'loadConvertingBoard loadConvertingBoard'],
    ] as const) {
      expect(reasonOf(file, call), call).toMatch(/^Always with a company: /);
    }
  });
});
