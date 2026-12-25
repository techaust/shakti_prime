// The project page (docs/runs/phase7/vs-projects.md, points 7 to 12): what the person may do on it
// and the one move that closes where the project stands. Pure functions, so the page, its own
// pages and their tests share them. The commands decide again on every press.

import type {
  PermissionKey,
  ProjectBoardRowDto,
  ProjectDto,
  ProjectMilestoneDto,
  ProjectPapersDto,
  Scope,
  SubsidyFlowDto,
} from '@shakti/contracts';
import { PAPER_GIVERS } from './document-values';
import { ROOFTOP_STAGES } from './rooftop-stages';
import { mayMove, stageMove, type StageMove } from './subsidy';

/** What the reader may do with one project, from their grants and whether they are on it. */
export interface ProjectRights {
  /** Runs every project of the company (`projects.write` for it). */
  manages: boolean;
  /** Writes this one: a manager of the company, or somebody on it. */
  writes: boolean;
  /** Records the portal's and the electricity company's answers. */
  decides: boolean;
  /** Signs off quality checks. */
  signs: boolean;
  /** Books and confirms visits. */
  schedules: boolean;
  /** Reads every customer of the company. */
  readsCustomers: boolean;
  /** Reads their own customers, whom they write to. */
  writesToCustomer: boolean;
  /** Reads any customer, whose handover kit they may then open. */
  readsAnyCustomer: boolean;
  readsCosts: boolean;
  /** Adds and reverses charges. */
  writesCosts: boolean;
  /** Reads the order's figures too. */
  readsMoney: boolean;
  readsCompany: boolean;
}

/** `holds` asks the person's grants (`screenAccess()`). */
export function projectRights(
  me: string,
  holds: (key: PermissionKey, scope: Scope) => boolean,
  project: Pick<ProjectDto, 'ownerId' | 'assigneeIds'>,
): ProjectRights {
  const can = (key: PermissionKey, scope: Scope = 'entity') => holds(key, scope);
  const manages = can('projects.write');
  const onIt = project.ownerId === me || project.assigneeIds.includes(me);
  return {
    manages,
    writes: manages || (can('projects.write', 'own') && onIt),
    decides: can('projects.gate.approve'),
    signs: can('projects.qc.signoff'),
    schedules: can('projects.schedule.write'),
    readsCustomers: can('crm.account.read'),
    // An engineer reads the project's place, not its customer, whoever else is theirs.
    writesToCustomer: can('crm.account.read', 'own') && !can('projects.write', 'own'),
    readsAnyCustomer: can('crm.account.read', 'own'),
    readsCosts: can('finance.cost.read'),
    writesCosts: can('projects.cost.write'),
    readsMoney: can('finance.read'),
    readsCompany: can('projects.read'),
  };
}

/** The act that closes where a project stands, or begins or ends it. */
export type ProjectMove =
  | { kind: 'start' }
  | { kind: 'step'; step: Pick<ProjectMilestoneDto, 'key' | 'title'> }
  | { kind: 'finish' }
  | { kind: 'stage'; move: StageMove };

/**
 * The one move of a project going on that the reader may make: the next step marked done, or the
 * project finished; for a rooftop its subsidy steps started, or its stage's own move. A stage with
 * an approval has none, since the answer moves it.
 */
export function projectMove(
  project: Pick<ProjectDto, 'state' | 'flow' | 'milestones'>,
  flow: Pick<SubsidyFlowDto, 'stage' | 'loadEnhancementRequired'> | null | undefined,
  rights: ProjectRights,
): ProjectMove | undefined {
  if (project.state !== 'active') return undefined;
  if (project.flow === 'standard') {
    const step = project.milestones.find((m) => m.state === 'open');
    if (step === undefined) return rights.manages ? { kind: 'finish' } : undefined;
    return rights.writes ? { kind: 'step', step: { key: step.key, title: step.title } } : undefined;
  }
  if (flow === undefined) return undefined;
  if (flow === null) return rights.manages ? { kind: 'start' } : undefined;
  const next = stageMove(flow.stage, flow.loadEnhancementRequired);
  const may =
    next !== undefined &&
    mayMove(next.holder, {
      write: rights.writes,
      manage: rights.manages,
      decide: rights.decides,
      signQc: rights.signs,
    });
  return may ? { kind: 'stage', move: next.move } : undefined;
}

/** Where a rooftop's stage stands on the line: past, here, or to come. */
export function stageState(
  key: (typeof ROOFTOP_STAGES)[number],
  flow: Pick<SubsidyFlowDto, 'stage'> | null | undefined,
): 'done' | 'now' | 'next' {
  if (flow === null || flow === undefined || flow.stage === 'cancelled') return 'next';
  if (flow.stage === 'completed') return 'done';
  const here = ROOFTOP_STAGES.indexOf(flow.stage);
  const at = ROOFTOP_STAGES.indexOf(key);
  return at < here ? 'done' : at === here ? 'now' : 'next';
}

/**
 * The day a rooftop's stage ended, only where the product holds it: the survey's, an approval's
 * and the subsidy's. The days on which its other stages ended are not kept.
 */
export function stageDay(
  key: (typeof ROOFTOP_STAGES)[number],
  flow: SubsidyFlowDto,
  surveyedAt: string | null,
): string | null {
  const decided = (gate: string) => flow.gates.find((g) => g.gate === gate)?.decidedAt ?? null;
  switch (key) {
    case 'survey':
      return surveyedAt;
    case 'portal_registration':
      return flow.registeredOn ?? decided(key);
    case 'feasibility':
      return flow.feasibilityApprovedOn ?? decided(key);
    case 'net_metering':
      return flow.netMeterInstalledOn ?? decided(key);
    case 'dbt_tracking':
      return flow.subsidyCreditedOn;
    default:
      return null;
  }
}

/** What waits behind a tab: how many things, and whether this person can do any of them. */
export interface TabWait {
  count: number;
  /** Marked for whoever can do something there; for everybody else it is a plain count. */
  mine: boolean;
}

/** The papers to file and the check to sign, on their tabs. */
export function tabWaits(
  papers: Pick<ProjectPapersDto, 'neededNow' | 'toFile' | 'mayFile' | 'fileElsewhere'> | undefined,
  row: { waiting: Pick<ProjectBoardRowDto['waiting'], 'kind' | 'action'> } | null | undefined,
  rights: Pick<ProjectRights, 'writes'>,
): Record<'papers' | 'checks', TabWait> {
  const kind = row?.waiting.kind;
  return {
    papers: {
      count: papers === undefined ? 0 : papers.neededNow.length + papers.toFile,
      mine:
        papers !== undefined &&
        ((papers.mayFile &&
          (papers.toFile > 0 ||
            papers.neededNow.some(
              (need) => !papers.fileElsewhere.includes(need.requirementKey),
            ))) ||
          (rights.writes &&
            papers.neededNow.some((need) => PAPER_GIVERS[need.requirementKey] === 'customer'))),
    },
    checks: {
      count: kind === 'check_to_sign' || kind === 'check_returned' ? 1 : 0,
      mine: row !== null && row !== undefined && row.waiting.action !== null,
    },
  };
}
