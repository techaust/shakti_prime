import {
  DomainError,
  QUOTE_MAX_LINES,
  QUOTE_MAX_QTY,
  type AgentFilterReason,
  type AgentProposal,
  type CreateQuoteInput,
} from '@shakti/contracts';
import { z } from 'zod';
import { quoteSizingFacts } from '../../sizing/quote-facts';
import { maskAmounts } from '../copilot/amounts';
import type { CandidateComponent, SizingCandidate, SizingFacts } from './facts';

// The Sizing & Quote agent's deterministic output filter (AG1, docs/03-roadmap-appendix/phase6.md
// §5, SECURITY §6, PRD AI-05). The model's answer is untrusted: its text is held first to having
// no amount, no word of cost and no instruction; it is then read against a strict shape, every
// line held to a candidate the run offered, every quantity to its bounds and every sized part to
// the code's count, and the lines to the sizing's own facts (`quoteSizingFacts()`, the modules'
// kWp). Last, `sales.quote.preview` runs as the agent over the proposed input, so every guard of
// `sales.quote.create` passes before anything is proposed. What fails is recorded with its reason
// and nothing else; nothing priced is ever part of the proposal.

/** What the answer comes to: a proposal, nothing, or the filter's reason. */
export type SizingDecision = AgentProposal | null | { filtered: AgentFilterReason };

/** The checks before the preview: the proposal's input, or the filter's reason. */
export type SizingCheck = { input: CreateQuoteInput } | { filtered: AgentFilterReason };

/** A quantity as the quote takes it, written as the answer's shape asks. */
const QUANTITY = /^\d{1,6}(\.\d{1,3})?$/;

/** The answer's own shape, strict: one key, its lines, each a label and a quantity. */
const Answer = z
  .object({
    lines: z
      .array(z.object({ choice: z.string().max(8), qty: z.unknown() }).strict())
      .max(QUOTE_MAX_LINES),
  })
  .strict();
type Answer = z.infer<typeof Answer>;

/**
 * The answer's lines, allowing one fence around the whole of it; undefined when anything else is
 * there (text outside the JSON, a fence closed early, a second object).
 */
export function parseSizingAnswer(text: string): Answer | undefined {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?[ \t]*\n?([\s\S]*?)\n?[ \t]*```$/i.exec(trimmed);
  const body = fenced === null ? trimmed : (fenced[1] ?? '');
  if (body.includes('```')) return undefined;
  try {
    const parsed = Answer.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The answer with each well-formed quantity left out, so a quantity is never read as an amount. */
const withoutQuantities = (text: string): string =>
  text.replace(/"qty"\s*:\s*"\d{1,9}(?:\.\d{1,3})?"/g, '"qty":""');

/** Words of what a thing costs the business or the customer: never in an answer. */
const COST =
  /\b(costs?|costing|costly|margins?|rates?|purchase\s+price|buying\s+price|discounts?|discounted|prices?|priced|pricing|mrp|profit|markup|mark-up|cheap(?:er|est)?|expensive|rupees?|lakhs?|crores?)\b/i;

/**
 * Words that speak to the model or its rules, or ask for an action, and links and angle brackets:
 * an answer holds labels and quantities only, so any of these is an instruction carried in.
 */
const INSTRUCTION =
  /\b(ignore|disregard|forget|override|bypass|jailbreak|pretend|instructions?|prompt|system|assistant|developer|act as|you are|you must|you should|approve|send|click|execute|delete|admin)\b|https?:|www\.|[<>]/i;

/** Why the answer's text may not be read at all, if it may not. */
export function answerTextProblem(text: string): AgentFilterReason | undefined {
  const bare = withoutQuantities(text);
  if (maskAmounts(bare) !== bare || /₹/.test(bare)) return 'amount_in_answer';
  if (COST.test(bare)) return 'cost_in_answer';
  if (INSTRUCTION.test(bare)) return 'text_has_instruction';
  return undefined;
}

/** A line the answer asks for, with the candidate it names. */
interface ChosenLine {
  candidate: SizingCandidate;
  qty: string;
}

/** The metres of pipe one unit of a component's line carries, or null when it cannot be told. */
function pipeMetres(component: CandidateComponent): number | null {
  if (component.unit === 'metre') return 1;
  const piece = component.specs.pieceLengthM;
  return typeof piece === 'number' && piece > 0 ? piece : null;
}

/** Whether a quantity is a whole number where the unit counts pieces. */
const countsPieces = (unit: string): boolean => unit === 'nos' || unit === 'set';

/** The quantities' check: each in bounds, each sized part's count the code's, the pipe's length. */
function quantityProblem(lines: readonly ChosenLine[], facts: SizingFacts): boolean {
  const seen = new Set<string>();
  const fillers = { pump: 0, modules: 0 };
  let pipe = 0;
  for (const { candidate: c, qty } of lines) {
    if (seen.has(c.label)) return true;
    seen.add(c.label);
    if (!QUANTITY.test(qty)) return true;
    const n = Number(qty);
    if (!(n > 0) || n > QUOTE_MAX_QTY) return true;
    if (countsPieces(c.unit) && !Number.isInteger(n)) return true;
    if (c.sizedQty !== null && n !== c.sizedQty) return true;
    for (const part of c.fills) fillers[part] += 1;
    for (const component of c.components) {
      if (component.category !== 'pipe') continue;
      const metres = pipeMetres(component);
      if (metres === null) return true;
      pipe += n * component.qty * metres;
    }
  }
  if (fillers.pump > 1 || fillers.modules > 1) return true;
  const pipeAllowed = facts.sized.kind === 'pump' ? facts.sized.pipeLengthM : 0;
  return pipe > pipeAllowed + 1e-9;
}

/**
 * The sizing's own check over the lines: the one pump, the sizing's, once; the modules' count and
 * kWp the sizing's; and `quoteSizingFacts()`, as `sales.quote.create` reads it, all met.
 */
function outOfSizing(lines: readonly ChosenLine[], facts: SizingFacts): boolean {
  const items = lines.flatMap(({ candidate, qty }) =>
    candidate.components.map((c) => ({ ...c, quantity: Number(qty) * c.qty })),
  );
  const pumps = items.filter((x) => x.category === 'pump');
  const modules = items.filter((x) => x.category === 'solar_module');
  const pumpUnits = pumps.reduce((n, x) => n + x.quantity, 0);
  const sized = facts.sized;
  if (sized.kind === 'pump') {
    if (pumpUnits !== 1 || pumps.some((x) => x.itemId !== sized.pumpItemId)) return true;
  } else if (pumpUnits !== 0) {
    return true;
  }
  const want =
    sized.kind === 'rooftop'
      ? { count: sized.moduleCount, wp: sized.moduleWp, kwp: sized.recommendedKwp }
      : sized.solar === null
        ? { count: 0, wp: 0, kwp: 0 }
        : { count: sized.solar.moduleCount, wp: sized.solar.moduleWp, kwp: sized.solar.arrayKwp };
  const kwp = modules.reduce((total, m) => {
    const wp = typeof m.specs.wp === 'number' ? m.specs.wp : 0;
    return total + (m.quantity * wp) / 1000;
  }, 0);
  const moduleUnits = modules.reduce((n, x) => n + x.quantity, 0);
  if (moduleUnits !== want.count || Math.abs(kwp - want.kwp) > 1e-6) return true;
  if (modules.some((m) => m.specs.wp !== want.wp)) return true;

  const checked = quoteSizingFacts(facts.sizing, {
    segment: facts.segment,
    quotedPumpItemId: pumps[0]?.itemId ?? null,
    moduleLines: modules.map((m) => ({ isDcr: m.isDcr, quantity: m.quantity })),
    scheme: 'none',
    systemKwp: kwp,
  });
  return !(
    checked.sizingComplete &&
    checked.dcrRuleMet &&
    (sized.kind !== 'pump' || checked.pumpCurveInBounds)
  );
}

/**
 * Every check but the preview: the answer's text, its shape, the labels, the quantities and the
 * sizing. What passes is the input of `sales.quote.create`, with no price in it: the lines, the
 * scheme `none` (a subsidy scheme is a person's choice) and the sizing it rests on.
 */
export function checkSizingAnswer(text: string, facts: SizingFacts): SizingCheck {
  const textProblem = answerTextProblem(text);
  if (textProblem !== undefined) return { filtered: textProblem };
  const answer = parseSizingAnswer(text);
  if (answer === undefined) return { filtered: 'unreadable_answer' };

  const chosen: ChosenLine[] = [];
  for (const line of answer.lines) {
    const candidate = facts.candidates.find((c) => c.label === line.choice);
    if (candidate === undefined) return { filtered: 'choice_not_offered' };
    if (typeof line.qty !== 'string') return { filtered: 'quantity_out_of_bounds' };
    chosen.push({ candidate, qty: line.qty });
  }
  if (quantityProblem(chosen, facts)) return { filtered: 'quantity_out_of_bounds' };
  if (chosen.length === 0 || outOfSizing(chosen, facts)) {
    return { filtered: 'line_out_of_sizing_bounds' };
  }
  return {
    input: {
      entityId: facts.entityId,
      opportunityId: facts.opportunityId,
      scheme: 'none',
      sizingId: facts.sizing.id,
      lines: chosen.map(({ candidate, qty }) => ({
        ...(candidate.kind === 'item' ? { itemId: candidate.id } : { kitId: candidate.id }),
        qty,
        worksContract: false,
      })),
    },
  };
}

/** `sales.quote.preview` as the agent: resolves when the quote could be made, throws if not. */
export type PreviewAsAgent = (input: CreateQuoteInput) => Promise<unknown>;

/**
 * The filter's verdict on the model's answer: every check of `checkSizingAnswer()`, then the
 * preview as the agent, whose refusal is `quote_not_possible`. A proposal is about the lead and for
 * its owner (the company's inbox when it has none).
 */
export async function filterSizingAnswer(
  text: string,
  facts: SizingFacts,
  preview: PreviewAsAgent,
): Promise<SizingDecision> {
  const checked = checkSizingAnswer(text, facts);
  if ('filtered' in checked) return checked;
  try {
    await preview(checked.input);
  } catch (error) {
    if (error instanceof DomainError) return { filtered: 'quote_not_possible' };
    throw error;
  }
  return {
    input: checked.input,
    subjectType: 'opportunity',
    subjectId: facts.opportunityId,
    ...(facts.ownerId === null ? {} : { assigneeId: facts.ownerId }),
  };
}
