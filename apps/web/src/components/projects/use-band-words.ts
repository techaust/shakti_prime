import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { listed, useWaitingWords, type WaitingRow } from './use-waiting-words';

/** Somebody's own words, ended, so that they do not run into the sentence after them. */
const ended = (words: string) => {
  const said = words.trim();
  return /[.!?…]$/.test(said) ? said : `${said}.`;
};

/**
 * What a project waits for in sentences, for the band of its page: what it is, what it means, and
 * who can move it on. The server draws them, so no page downloads them.
 */
export function useBandWords() {
  const t = useTranslations('projects.waiting');
  const gates = useTranslations('subsidy.gates');
  const outcomes = useTranslations('documents.ask.outcome');
  const { placeName, papers, visitWords, authority, handedIn } = useWaitingWords();

  /** The band's sentence. */
  function title(row: WaitingRow): string {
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

  function firstWords(row: WaitingRow): (string | undefined)[] {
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
  function detail(row: WaitingRow): string {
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
  function who(row: WaitingRow): string | undefined {
    const { waiting } = row;
    if (waiting.action !== null) return undefined;
    if (waiting.kind === 'check_to_sign') return waiting.own ? undefined : t('who.signer');
    if (waiting.kind === 'with_authority') return waiting.own ? undefined : t('who.answer');
    // Papers asked for today cannot be asked for again before tomorrow, by anybody.
    if (waiting.kind === 'papers_missing' && waiting.askOutcome !== null) return undefined;
    return waiting.turn === 'ours' ? t('who.manager') : undefined;
  }

  return { title, detail, who };
}
