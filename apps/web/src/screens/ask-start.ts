import type en from '../../messages/en.json';
import type { ScreenAccess } from './access';

/** A question to begin with, by its words under `ask.start`. */
export type StartQuestion = keyof (typeof en)['ask']['start'];

/** How many a person is offered: enough to begin, few enough to read. */
const OFFERED = 6;

/**
 * The questions Ask offers on an empty page, each one that a lookup of Ask answers under the
 * person's own grants (`offered` in packages/domain/src/ai/ask/tools.ts), the ones for fewer
 * people first. Nothing Ask cannot look up is offered.
 */
export function startQuestions(can: ScreenAccess['can']): StartQuestion[] {
  const leads = can('crm.lead.read', 'own');
  const files = can('knowledge.vault.read.staff', 'all');
  const offered: [StartQuestion, boolean][] = [
    ['dealerCredit', can('sales.credit.write', 'entity')],
    ['salesThisMonth', leads],
    ['targets', leads],
    ['leadsByStage', leads],
    ['quotesWaiting', leads],
    ['newestOrders', leads],
    ['newestLeads', leads],
    ['item', true],
    ['rule', files],
    ['file', files],
  ];
  const open = offered.filter(([, may]) => may).map(([key]) => key);
  // A figure, a list and a paper: the last two places are kept for what stands in the files.
  const papers = open.filter((key) => key === 'rule' || key === 'file');
  return [
    ...open.filter((key) => !papers.includes(key)).slice(0, OFFERED - papers.length),
    ...papers,
  ];
}
