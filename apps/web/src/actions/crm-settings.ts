'use server';

import {
  ConfigScopeInput,
  CreateReferralPartnerInput,
  ListReferralPartnersInput,
  SetCommissionRuleInput,
  SetDispositionsInput,
  SavePipelineInput,
  SetReferralPartnerInput,
  SetScoreRulesInput,
  hasGrant,
  type CommissionRuleDto,
  type CommissionRuleRowDto,
  type DispositionListDto,
  type LeadSourceDto,
  type OpportunityState,
  type PipelineSettingsViewDto,
  type ReferralPartnerDto,
  type ReferralPartnerPageDto,
  type ReferralPartnerRowDto,
  type ScoreRuleDto,
  type ScoreRuleListDto,
} from '@shakti/contracts';
import {
  createReferralPartner as createReferralPartnerCommand,
  effectiveDispositions,
  executeCommand,
  executeQuery,
  listCodedReferralPartners as listCodedReferralPartnersQuery,
  listCommissionRules as listCommissionRulesQuery,
  listDispositions as listDispositionsQuery,
  listLeadSources,
  listPipelineSettings,
  listReferralPartners as listReferralPartnersQuery,
  listScoreRules as listScoreRulesQuery,
  openLeadsByStage,
  requestCoversAllCompanies,
  savePipeline as savePipelineCommand,
  setCommissionRule as setCommissionRuleCommand,
  setDispositions as setDispositionsCommand,
  setReferralPartner as setReferralPartnerCommand,
  setScoreRules as setScoreRulesCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

/**
 * The settings of the sales work: pipelines and stages, call results and scores, referral partners
 * (docs/03-roadmap-appendix/phase1.md §6.6). Thin wrappers (docs/06-api.md §4): parse → request
 * context → command or query → DTO. A change to what every company shares is made in the request the
 * person is viewing; the command refuses it unless that request acts for every company, which
 * `coversAll` tells the page, so that it offers nothing that would be refused.
 */

export interface PipelinesView {
  pipelines: PipelineSettingsViewDto[];
  /** Leads by stage id, a stage with none left out; null for a person who may not read leads. */
  leads: Record<string, number> | null;
  coversAll: boolean;
}

export interface PipelinesToChange extends PipelinesView {
  /** The open leads alone, which the callers' queue holds; `leads` has the later ones too. */
  openLeads: Record<string, number> | null;
}

/** The pipelines with the leads each stage holds, of the companies in view. */
async function readPipelines(
  context: Parameters<typeof openLeadsByStage>[0],
  states: readonly OpportunityState[],
): Promise<PipelinesView> {
  const pipelines = await listPipelineSettings(context);
  const leads: Record<string, number> = {};
  const readsLeads = hasGrant(context.principal.permissions, 'crm.lead.read', 'own');
  if (readsLeads) {
    const pipelineIds = pipelines.map((p) => p.pipeline.id);
    for (const held of await openLeadsByStage(context, { pipelineIds, states })) {
      leads[held.stageId] = (leads[held.stageId] ?? 0) + held.leads;
    }
  }
  return {
    pipelines,
    leads: readsLeads ? leads : null,
    coversAll: await requestCoversAllCompanies(context),
  };
}

/** Settings › Pipelines and stages: every pipeline with its open leads. */
export async function pipelineSettings(): Promise<ActionResult<PipelinesView>> {
  return toResult('pipelineSettings', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => readPipelines(context, ['open']), {
      name: 'pipelineSettings',
    });
  });
}

/**
 * The same for the page that changes a pipeline. It counts the leads to follow up later too, since
 * a stage that holds one cannot be removed either.
 */
export async function pipelinesToChange(): Promise<ActionResult<PipelinesToChange>> {
  return toResult('pipelinesToChange', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      async (context) => {
        const open = await readPipelines(context, ['open']);
        const { leads: later } = await readPipelines(context, ['nurture']);
        const all = { ...open.leads };
        for (const [stage, count] of Object.entries(later ?? {})) {
          all[stage] = (all[stage] ?? 0) + count;
        }
        return { ...open, openLeads: open.leads, leads: open.leads === null ? null : all };
      },
      { name: 'pipelinesToChange' },
    );
  });
}

export interface ScoreView {
  rules: ScoreRuleDto[];
  /** Every lead source, whose names the rules use. */
  sources: LeadSourceDto[];
  coversAll: boolean;
}

export interface CallResultsView extends ScoreView {
  /** The list callers of this company and business line get, with the scope it was set for. */
  applied: DispositionListDto;
}

/** Settings › Call results and scores, for one company or all, and one business line or every one. */
export async function callResults(rawInput: unknown): Promise<ActionResult<CallResultsView>> {
  return toResult('callResults', async () => {
    const principal = await signedIn();
    const input = parseInput(ConfigScopeInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      async (context) => ({
        applied: await effectiveDispositions(context, input.entityId, input.segment),
        rules: await listScoreRulesQuery(context, input),
        sources: await listLeadSources(context),
        coversAll: await requestCoversAllCompanies(context),
      }),
      { name: 'callResults' },
    );
  });
}

/** The score rules set for exactly one company and business line, for the page that changes them. */
export async function scoreRules(rawInput: unknown): Promise<ActionResult<ScoreView>> {
  return toResult('scoreRules', async () => {
    const principal = await signedIn();
    const input = parseInput(ConfigScopeInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      async (context) => ({
        rules: await listScoreRulesQuery(context, input),
        sources: await listLeadSources(context),
        coversAll: await requestCoversAllCompanies(context),
      }),
      { name: 'scoreRules' },
    );
  });
}

/** The call results of exactly one scope, for the page that changes them. */
export async function listDispositions(
  rawInput: unknown,
): Promise<ActionResult<DispositionListDto & { coversAll: boolean }>> {
  return toResult('listDispositions', async () => {
    const principal = await signedIn();
    const input = parseInput(ConfigScopeInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      async (context) => ({
        ...(await listDispositionsQuery(context, input)),
        coversAll: await requestCoversAllCompanies(context),
      }),
      { name: 'listDispositions' },
    );
  });
}

/** One page of the referral partners, by name. */
export async function listReferralPartners(
  rawInput: unknown,
): Promise<ActionResult<ReferralPartnerPageDto>> {
  return toResult('listReferralPartners', async () => {
    const principal = await signedIn();
    const input = parseInput(ListReferralPartnersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listReferralPartnersQuery(context, input),
      { name: 'listReferralPartners' },
    );
  });
}

/** Every referral partner with a code, for the commission form. */
export async function listCodedReferralPartners(): Promise<ActionResult<ReferralPartnerRowDto[]>> {
  return toResult('listCodedReferralPartners', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listCodedReferralPartnersQuery(context),
      { name: 'listCodedReferralPartners' },
    );
  });
}

export interface CommissionView {
  rules: CommissionRuleRowDto[];
  coversAll: boolean;
}

/** The live commission rules, the default's and each partner's. */
export async function listCommissionRules(): Promise<ActionResult<CommissionView>> {
  return toResult('listCommissionRules', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      async (context) => ({
        rules: await listCommissionRulesQuery(context),
        coversAll: await requestCoversAllCompanies(context),
      }),
      { name: 'listCommissionRules' },
    );
  });
}

async function settingsCommand<I, O>(
  action: string,
  schema: Schema<I>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<O>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as O;
  });
}

/** Saves a pipeline and all its stages at once, as the person left the form. */
export async function savePipeline(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PipelineSettingsViewDto>> {
  return settingsCommand(
    'savePipeline',
    SavePipelineInput,
    savePipelineCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setDispositions(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispositionListDto>> {
  return settingsCommand(
    'setDispositions',
    SetDispositionsInput,
    setDispositionsCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setScoreRules(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScoreRuleListDto>> {
  return settingsCommand(
    'setScoreRules',
    SetScoreRulesInput,
    setScoreRulesCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setReferralPartner(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReferralPartnerDto>> {
  return settingsCommand(
    'setReferralPartner',
    SetReferralPartnerInput,
    setReferralPartnerCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Adds a referral partner as a customer with no lead (owner, 05-10-2026). */
export async function createReferralPartner(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReferralPartnerRowDto>> {
  return settingsCommand(
    'createReferralPartner',
    CreateReferralPartnerInput,
    createReferralPartnerCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function setCommissionRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CommissionRuleDto>> {
  return settingsCommand(
    'setCommissionRule',
    SetCommissionRuleInput,
    setCommissionRuleCommand,
    rawInput,
    idempotencyKey,
  );
}
