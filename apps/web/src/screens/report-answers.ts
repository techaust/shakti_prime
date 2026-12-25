// The one sentence or two that answer a report's question (docs/runs/phase7/vs-insight.md, point 3):
// which sentence is true of the figures, and what it is filled with. Worked out here from the figures
// the page shows, never by a model; the words are the catalogue's (`reportPages.say`). A sentence
// never says "the most" of a tie, nor names a group the figures leave without a name. Pure.

import type {
  CustomerLoanState,
  FulfilmentFiguresDto,
  JobCostsAgainstBudgetDto,
  LeadsAndOrdersDto,
  LeadsAndOrdersRowDto,
  ProjectCycleDto,
  QuoteToOrderFiguresDto,
  SubsidyStage,
} from '@shakti/contracts';
import type en from '../../messages/en.json';
import { formatCount, formatRupees } from './format';

export type SayKey = keyof (typeof en)['reportPages']['say'];

/** A sentence of the catalogue with what fills it. */
export interface Said {
  say: SayKey;
  values: Record<string, string | number>;
}

const said = (say: SayKey, values: Said['values'] = {}): Said => ({ say, values });

/** A count twice: the number that chooses "lead" or "leads", and its words. */
const counted = (name: string, n: number) => ({ [name]: n, [`${name}Text`]: formatCount(n) });

/** Days as the screens write them, with their number for "day" or "days". */
const days = (name: string, n: number) => ({
  [name]: n,
  [`${name}Text`]: n.toLocaleString('en-IN'),
});

/** The rows with the most of a figure; none when it is nought everywhere. */
function most<T>(rows: readonly T[], figure: (row: T) => number): T[] {
  const top = Math.max(0, ...rows.map(figure));
  return top === 0 ? [] : rows.filter((row) => figure(row) === top);
}

/**
 * Where leads and orders come from: who brought the most orders and who the most leads. A caller or
 * a business line has no orders of its own, so there the leads that ordered are counted. `nameOf`
 * is a row's name as the table shows it.
 */
export function leadsAnswer(
  { rows, totals, truncated, groupBy }: LeadsAndOrdersDto,
  nameOf: (row: LeadsAndOrdersRowDto) => string,
): Said[] {
  if (totals.leads === 0) return [said('noLeads')];
  // Who works a lead has it; where it came from brought it.
  const brought = groupBy === 'source' || groupBy === 'campaign';
  const all = () =>
    brought
      ? said('ordersFromLeads', {
          ...counted('orders', totals.orders),
          ...counted('leads', totals.leads),
        })
      : said('leadsThatOrdered', {
          ...counted('won', totals.won),
          ...counted('leads', totals.leads),
        });
  const ordersOf = (row: LeadsAndOrdersRowDto) => (brought ? (row.orders ?? 0) : row.won);
  // Past the page's rows a smaller group may still have the most orders, so none is named.
  const bestOrders = truncated ? [] : most(rows, ordersOf);
  const bestLeads = most(rows, (row) => row.leads);
  const one = bestOrders.length === 1 ? bestOrders[0] : undefined;
  const answer: Said[] = [];
  if ((brought ? totals.orders : totals.won) === 0) {
    answer.push(
      said(brought ? 'noOrdersYet' : 'noneOrderedYet', { ...counted('leads', totals.leads) }),
    );
  } else if (one !== undefined && one.key !== null && rows.length > 1) {
    answer.push(
      said(brought ? 'mostOrders' : 'mostOrdered', {
        name: nameOf(one),
        ...counted('orders', ordersOf(one)),
        ...counted('leads', one.leads),
      }),
    );
  } else {
    answer.push(all());
  }
  const [top] = bestLeads;
  if (top === undefined || bestLeads.length > 1 || rows.length === 1) return answer;
  if (top === one && top.key !== null) {
    answer.push(brought ? said('alsoMostLeads') : said('alsoHadMostLeads', { name: nameOf(top) }));
  } else if (top.key === null) {
    if (groupBy !== 'segment') {
      answer.push(
        said(
          ({ source: 'noSource', campaign: 'noCampaign', caller: 'noCaller' } as const)[groupBy],
          {
            ...counted('leads', top.leads),
            ...counted('all', totals.leads),
          },
        ),
      );
    }
  } else {
    answer.push(
      said(brought ? 'mostLeads' : 'hadMostLeads', {
        name: nameOf(top),
        ...counted('leads', top.leads),
      }),
    );
  }
  return answer;
}

/** Orders from 100 leads, to the nearest whole one; null when there were no leads. */
export const ordersPer100 = ({ orders, leads }: { orders: number; leads: number }) =>
  leads === 0 ? null : Math.round((orders / leads) * 100);

export function quotesAnswer({ quotes, orders }: QuoteToOrderFiguresDto): Said[] {
  if (quotes === 0) return [said('noQuotes')];
  return [
    orders === 0
      ? said('noQuoteOrdered', { ...counted('quotes', quotes) })
      : said('quotesOrdered', { ...counted('orders', orders), ...counted('quotes', quotes) }),
  ];
}

export function deliveryAnswer(figures: FulfilmentFiguresDto): Said[] {
  const { orders, delivered, open, medianDays, p90Days, oldestOpenDays } = figures;
  if (orders === 0) return [said('noOrders')];
  const answer: Said[] = [
    medianDays === null || p90Days === null || delivered === 0
      ? said('noneDelivered', { ...counted('orders', orders) })
      : said('usualDelivery', { ...days('usual', medianDays), ...days('slow', p90Days) }),
  ];
  if (open > 0 && oldestOpenDays !== null) {
    answer.push(
      said('ordersOpen', { ...counted('open', open), ...days('oldest', oldestOpenDays) }),
    );
  }
  return answer;
}

/** Days for each project step: where projects wait the longest, and how many wait there now. */
export function stepsAnswer(
  { projects, rows, gates, kind }: ProjectCycleDto,
  stepName: (row: ProjectCycleDto['rows'][number]) => string,
  gateName: (gate: ProjectCycleDto['gates'][number]) => string,
): Said[] {
  const waiting = rows.reduce((n, row) => n + row.waitingNow, 0);
  if (projects === 0) {
    return [
      said('noProjects'),
      ...(waiting === 0 ? [] : [said('waitFromBefore', { ...counted('projects', waiting) })]),
    ];
  }
  if (kind === 'surya_ghar') {
    const answered = gates.filter((gate) => gate.medianDays !== null);
    const [slowest, another] = most(answered, (gate) => gate.medianDays ?? 0);
    return [
      slowest === undefined || another !== undefined
        ? said('projectsStarted', { ...counted('projects', projects) })
        : said('slowestApproval', {
            name: gateName(slowest),
            ...days('usual', slowest.medianDays ?? 0),
          }),
    ];
  }
  const timed = rows.filter((row) => row.medianDays !== null);
  if (timed.length === 0) return [said('noStepDone', { ...counted('projects', projects) })];
  const [slowest, another] = most(timed, (row) => row.medianDays ?? 0);
  if (slowest === undefined) {
    return [said('projectsStarted', { ...counted('projects', projects) }), said('stepsQuick')];
  }
  if (another !== undefined) return [said('projectsStarted', { ...counted('projects', projects) })];
  return [
    said('slowestStep', {
      name: stepName(slowest),
      ...days('usual', slowest.medianDays ?? 0),
      ...days('slow', slowest.p90Days ?? 0),
    }),
    slowest.waitingNow === 0
      ? said('nobodyWaits')
      : said('waitThere', { ...counted('projects', slowest.waitingNow) }),
  ];
}

/** Where the loans or the applications of the period stand now: those not at an end yet. */
export interface Standing {
  all: number;
  waiting: number;
  /** The longest any of them has waited where it stands; null when none waits. */
  oldestDays: number | null;
  ended: number;
}

function standing<T extends { oldestDays: number | null }>(
  rows: readonly T[],
  countOf: (row: T) => number,
  isEnd: (row: T) => boolean,
): Standing {
  const waiting = rows.filter((row) => !isEnd(row) && countOf(row) > 0);
  const sum = (list: readonly T[]) => list.reduce((n, row) => n + countOf(row), 0);
  const waits = waiting.flatMap((row) => (row.oldestDays === null ? [] : [row.oldestDays]));
  return {
    all: sum(rows),
    waiting: sum(waiting),
    oldestDays: waits.length === 0 ? null : Math.max(...waits),
    ended: sum(rows) - sum(waiting),
  };
}

const LOAN_ENDS: readonly CustomerLoanState[] = ['disbursed', 'rejected'];
const SUBSIDY_ENDS: readonly SubsidyStage[] = ['completed', 'cancelled'];

/** Whether a loan or an application there waits for nobody any more. */
export const loanEnded = (state: CustomerLoanState) => LOAN_ENDS.includes(state);
export const subsidyEnded = (stage: SubsidyStage) => SUBSIDY_ENDS.includes(stage);

export const loansStanding = (
  rows: readonly { state: CustomerLoanState; loans: number; oldestDays: number | null }[],
) =>
  standing(
    rows,
    (row) => row.loans,
    (row) => loanEnded(row.state),
  );

export const subsidiesStanding = (
  rows: readonly { stage: SubsidyStage; applications: number; oldestDays: number | null }[],
) =>
  standing(
    rows,
    (row) => row.applications,
    (row) => subsidyEnded(row.stage),
  );

export function standingAnswer(of: 'loans' | 'applications', now: Standing): Said[] {
  const words = (
    {
      loans: ['noLoans', 'noLoanWaits', 'loansWait'],
      applications: ['noApplications', 'noApplicationWaits', 'applicationsWait'],
    } as const
  )[of];
  if (now.all === 0) return [said(words[0])];
  const all = counted('all', now.all);
  if (now.waiting === 0 || now.oldestDays === null) return [said(words[1], all)];
  return [
    said(words[2], {
      ...all,
      ...counted('waiting', now.waiting),
      ...days('oldest', now.oldestDays),
    }),
  ];
}

/**
 * Job costs against budget: how many jobs used more material than their budget, and by how much
 * together. A job without a full budget is in neither number. When the read stopped at its limit the
 * numbers are of the jobs it read, and the sentence says so.
 */
export function jobsAnswer({ answer, budget }: JobCostsAgainstBudgetDto): Said[] {
  if (budget === null) return [];
  if (budget.jobs === 0) return [said('noJobs')];
  const jobs = budget.jobs - budget.withoutFullBudget;
  if (jobs === 0) return [said('noFullBudgets', { ...counted('jobs', budget.jobs) })];
  const values = {
    ...counted('over', budget.over),
    ...counted('jobs', jobs),
    overBy: formatRupees(budget.overBy),
  };
  if (answer.truncated) {
    return [
      said(budget.over === 0 ? 'firstJobsWithin' : 'firstJobsOver', {
        ...values,
        ...counted('read', budget.jobs),
      }),
    ];
  }
  return [said(budget.over === 0 ? 'jobsWithin' : 'jobsOver', values)];
}

/**
 * The jobs added up by business line or engineer: how many there are, and how many of them the
 * margin leaves out, since nothing is invoiced on them yet or all of it was credited.
 */
export function jobGroupsAnswer({ totals }: JobCostsAgainstBudgetDto['answer']): Said[] {
  if (totals.jobs === 0) return [said('noJobs')];
  const notYet = totals.noRevenueJobs - totals.creditedJobs;
  return [
    said('jobsConfirmed', counted('jobs', totals.jobs)),
    ...(notYet === 0 ? [] : [said('jobsNotInvoiced', counted('jobs', notYet))]),
    ...(totals.creditedJobs === 0
      ? []
      : [said('jobsCredited', counted('jobs', totals.creditedJobs))]),
  ];
}
