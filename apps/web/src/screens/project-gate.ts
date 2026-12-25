import type { SubsidyFlowDto, SubsidyGateDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate } from './format';

/** The approval of the stage a rooftop stands at; none at a stage without one. */
export function gateHere(flow: SubsidyFlowDto | null): SubsidyGateDto | undefined {
  return flow?.gates.find((gate) => gate.gate === flow.stage);
}

/** "Feasibility, sent by Kavita, handed in on 12-12-2026": what went out, as a form names it. */
export async function gateSent(
  gate: SubsidyGateDto,
  people: readonly { id: string; name: string }[],
): Promise<string> {
  const t = await getTranslations('projects.gateSent');
  const gates = await getTranslations('subsidy.gates');
  const by = people.find((person) => person.id === gate.submittedBy)?.name;
  const day =
    gate.handedInOn !== null
      ? t('handedIn', { date: formatDate(gate.handedInOn) })
      : gate.submittedAt === null
        ? undefined
        : t('sent', { date: formatDate(gate.submittedAt) });
  return [gates(gate.gate), by === undefined ? undefined : t('by', { name: by }), day]
    .filter((words) => words !== undefined)
    .join(', ');
}
