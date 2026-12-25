import type { ProjectBoardRowDto, WaitingVisitDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { istTime } from '../../screens/visit-links';
import { useStepName } from './use-step-name';

export type WaitingRow = Pick<
  ProjectBoardRowDto,
  'waiting' | 'flow' | 'step' | 'daysWaited' | 'late' | 'daysLate'
>;

/** How many papers a line of the list names before it only counts them. */
const PAPERS_NAMED = 2;

export const listed = (names: readonly string[]) =>
  new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(names);

/**
 * What a project waits for in words, from the one rule (`projectWaiting()`), short for a line of
 * the lists. The sentences of the project's page stand on these (`useBandWords()`), apart from
 * them, since the lists run in the browser and never say them.
 */
export function useWaitingWords() {
  const t = useTranslations('projects.waiting');
  const gates = useTranslations('subsidy.gates');
  const stages = useTranslations('subsidy.stages');
  const docs = useTranslations('documents.requirement');
  const stepName = useStepName();

  /** The project's step or stage by its name; undefined once none is left, or none has begun. */
  const placeName = ({ flow, step }: Pick<WaitingRow, 'flow' | 'step'>): string | undefined => {
    if (step.key === null) return undefined;
    return flow === 'surya_ghar'
      ? stages(step.key as Parameters<typeof stages>[0])
      : stepName({ key: step.key, title: step.title });
  };
  const papers = (row: WaitingRow) => row.waiting.papers.map((key) => docs(key));
  /** What an ask names: the customer's papers, and those it leaves out. */
  const askWords = ({ waiting }: WaitingRow) => ({
    papers: waiting.fromCustomer.map((key) => docs(key)).join(', '),
    notAsked: waiting.papers
      .filter((key) => !waiting.fromCustomer.includes(key))
      .map((key) => docs(key))
      .join(', '),
  });
  const visitWords = (key: 'line' | 'detail', visit: WaitingVisitDto) => {
    const values = {
      day: formatDate(visit.startsAt),
      from: istTime(visit.startsAt),
      to: istTime(visit.endsAt),
    };
    return visit.who === null
      ? t(`${key}.visit_kept`, values)
      : t(`${key}.visit_kept_who`, { ...values, who: visit.who });
  };
  const authority = ({ waiting }: WaitingRow) =>
    waiting.gate === 'portal_registration' ? 'portal' : 'authority';
  const handedIn = (key: 'line' | 'detail', { waiting }: WaitingRow) =>
    waiting.handedInOn !== null
      ? t(`${key}.handedIn`, { date: formatDate(waiting.handedInOn) })
      : waiting.since !== null
        ? t(`${key}.sentOn`, { date: formatDate(waiting.since) })
        : undefined;

  /** The badge of a line in the lists. */
  function badge(row: WaitingRow): string {
    const { kind } = row.waiting;
    return t(`badge.${kind === 'with_authority' ? authority(row) : kind}`);
  }

  /** The words under the badge. */
  function line(row: WaitingRow): string | undefined {
    const { waiting } = row;
    switch (waiting.kind) {
      case 'on_hold':
      case 'approval_returned':
      case 'check_returned':
        return waiting.reason ?? undefined;
      case 'check_to_sign':
        if (waiting.own) return t('line.check_to_sign_own');
        return waiting.by === null ? undefined : t('line.check_to_sign', { name: waiting.by });
      case 'papers_to_file':
        return t('line.papers_to_file', { count: waiting.toFile });
      case 'papers_missing':
      case 'customer_asked': {
        const names = papers(row);
        const over = names.length - PAPERS_NAMED;
        return t('line.papers_missing', {
          papers:
            over > 0
              ? t('line.andMore', {
                  papers: names.slice(0, PAPERS_NAMED).join(', '),
                  count: over,
                })
              : listed(names),
        });
      }
      case 'approval_to_send':
        return waiting.gate === null
          ? undefined
          : t('line.approval_to_send', { gate: gates(waiting.gate) });
      case 'visit_to_confirm':
      case 'visit_booked':
        return waiting.visit === null ? undefined : visitWords('line', waiting.visit);
      case 'with_authority':
        return handedIn('line', row);
      case 'goods':
        return t(`line.goods_${waiting.goods === 'on_the_way' ? 'on_the_way' : 'waiting'}`);
      default:
        return t(`line.${waiting.kind}`);
    }
  }

  return { badge, line, placeName, papers, askWords, visitWords, authority, handedIn };
}

/** The words of `useWaitingWords()`, for the parts it is handed to. */
export type WaitingWords = ReturnType<typeof useWaitingWords>;
