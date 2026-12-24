import type { ProjectBoardRowDto, WaitingVisitDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { istTime } from '../../screens/visit-links';
import { useStepName } from './use-step-name';

type Row = Pick<
  ProjectBoardRowDto,
  'waiting' | 'flow' | 'step' | 'daysWaited' | 'late' | 'daysLate'
>;

/** How many papers a line of the list names before it only counts them. */
const PAPERS_NAMED = 2;

const listed = (names: readonly string[]) =>
  new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(names);

/** Somebody's own words, ended, so that they do not run into the sentence after them. */
const ended = (words: string) => {
  const said = words.trim();
  return /[.!?…]$/.test(said) ? said : `${said}.`;
};

/**
 * What a project waits for in words, from the one rule (`projectWaiting()`): short for a line of
 * the lists, and in a sentence for the band of the project's page. It has no script of its own, so
 * the server draws the band and the browser the lists with the same words.
 */
export function useWaitingWords() {
  const t = useTranslations('projects.waiting');
  const gates = useTranslations('subsidy.gates');
  const stages = useTranslations('subsidy.stages');
  const docs = useTranslations('documents.requirement');
  const outcomes = useTranslations('documents.ask.outcome');
  const stepName = useStepName();

  /** The project's step or stage by its name; undefined once none is left, or none has begun. */
  const placeName = ({ flow, step }: Pick<Row, 'flow' | 'step'>): string | undefined => {
    if (step.key === null) return undefined;
    return flow === 'surya_ghar'
      ? stages(step.key as Parameters<typeof stages>[0])
      : stepName({ key: step.key, title: step.title });
  };
  const papers = (row: Row) => row.waiting.papers.map((key) => docs(key));
  /** What an ask names: the customer's papers, and those it leaves out. */
  const askWords = ({ waiting }: Row) => ({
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
  const authority = ({ waiting }: Row) =>
    waiting.gate === 'portal_registration' ? 'portal' : 'authority';
  const handedIn = (key: 'line' | 'detail', { waiting }: Row) =>
    waiting.handedInOn !== null
      ? t(`${key}.handedIn`, { date: formatDate(waiting.handedInOn) })
      : waiting.since !== null
        ? t(`${key}.sentOn`, { date: formatDate(waiting.since) })
        : undefined;

  /** The badge of a line in the lists. */
  function badge(row: Row): string {
    const { kind } = row.waiting;
    return t(`badge.${kind === 'with_authority' ? authority(row) : kind}`);
  }

  /** The words under the badge. */
  function line(row: Row): string | undefined {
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

  /** The band's sentence. */
  function title(row: Row): string {
    const { waiting } = row;
    const gate = waiting.gate === null ? '' : gates(waiting.gate);
    const step = placeName(row) ?? '';
    switch (waiting.kind) {
      case 'with_authority':
        return t(`title.${authority(row)}`);
      case 'approval_returned':
      case 'approval_to_send':
        return t(`title.${waiting.kind}`, { gate });
      case 'papers_to_file':
        return t('title.papers_to_file', { count: waiting.toFile });
      case 'visit_to_book':
      case 'step_ready':
        return t(`title.${waiting.kind}`, { step });
      case 'goods':
        return t(`title.goods_${waiting.goods === 'on_the_way' ? 'on_the_way' : 'waiting'}`);
      default:
        return t(`title.${waiting.kind}`);
    }
  }

  function firstWords(row: Row): (string | undefined)[] {
    const { waiting } = row;
    const since = waiting.since === null ? '' : formatDate(waiting.since);
    switch (waiting.kind) {
      case 'on_hold':
        return [t('detail.on_hold', { date: since, reason: ended(waiting.reason ?? '') })];
      case 'approval_returned':
        return [
          waiting.reason === null
            ? undefined
            : t('detail.quoted', { reason: ended(waiting.reason) }),
        ];
      case 'check_returned':
        return [
          waiting.reason === null
            ? undefined
            : t('detail.check_returned', { reason: ended(waiting.reason) }),
        ];
      case 'check_to_sign':
        if (waiting.own) return [t('detail.check_to_sign_own', { date: since })];
        return [
          waiting.by === null
            ? undefined
            : t('detail.check_to_sign', { name: waiting.by, date: since }),
        ];
      case 'papers_missing':
        return [
          t('detail.papers_missing', { papers: listed(papers(row)) }),
          waiting.askOutcome === null ? undefined : outcomes(waiting.askOutcome),
        ];
      case 'customer_asked':
        return [
          t('detail.customer_asked', { date: since, papers: listed(papers(row)) }),
          waiting.askOutcome === null ? undefined : outcomes(waiting.askOutcome),
        ];
      case 'visit_to_confirm':
        return [
          waiting.visit === null ? undefined : visitWords('detail', waiting.visit),
          t('detail.visit_to_confirm'),
        ];
      case 'visit_booked':
        return [waiting.visit === null ? undefined : visitWords('detail', waiting.visit)];
      case 'with_authority':
        return [
          handedIn('detail', row),
          waiting.own
            ? t('detail.answer_own')
            : waiting.by === null
              ? undefined
              : t('detail.sentBy', { name: waiting.by }),
          waiting.action === null ? undefined : t('detail.answer'),
        ];
      case 'subsidy':
        return [waiting.action === null ? undefined : t('detail.subsidy')];
      default:
        return [t(`detail.${waiting.kind}`)];
    }
  }

  /** The band's second line: what it means, and how long it has waited. */
  function detail(row: Row): string {
    return [
      ...firstWords(row),
      // A hold's day is in its sentence, and nobody is waited for.
      row.waiting.kind === 'on_hold' || row.daysWaited === 0
        ? undefined
        : t('detail.waited', { count: row.daysWaited }),
      row.late ? t('detail.late', { count: row.daysLate }) : undefined,
    ]
      .filter((words) => words !== undefined)
      .join(' ');
  }

  /** Who can move it on, when it is ours to do and the reader may not. */
  function who(row: Row): string | undefined {
    const { waiting } = row;
    if (waiting.action !== null) return undefined;
    if (waiting.kind === 'check_to_sign') return waiting.own ? undefined : t('who.signer');
    if (waiting.kind === 'with_authority') return waiting.own ? undefined : t('who.answer');
    // Papers asked for today cannot be asked for again before tomorrow, by anybody.
    if (waiting.kind === 'papers_missing' && waiting.askOutcome !== null) return undefined;
    return waiting.turn === 'ours' ? t('who.manager') : undefined;
  }

  return { badge, line, title, detail, who, placeName, askWords };
}

/** The words of `useWaitingWords()`, for the parts it is handed to. */
export type WaitingWords = ReturnType<typeof useWaitingWords>;
