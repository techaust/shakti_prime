// The sentence of one notice in the centre (docs/runs/phase7/fu-next-person.md, cut 1): what is true of
// it now, and for its reader. Browser code: types only from the contracts.
import type { NoticeDto, NoticeType } from '@shakti/contracts';

/** What a notice's sentence is chosen by. */
export type NoticeTitleFacts = Pick<
  NoticeDto,
  'type' | 'count' | 'orderWaits' | 'enquiry' | 'endedAt'
>;

/** The sentence's key under `notifications` of the catalogue, and the number it takes, if any. */
export interface NoticeTitle {
  key:
    | `types.${NoticeType}`
    | 'now.leadsGiven'
    | 'now.firstCallsLate'
    | 'now.firstCallsDone'
    | 'now.orderNeedsYou'
    | 'now.orderToConfirm'
    | 'now.enquiryUncalled'
    | 'now.enquiryQualified';
  count: number;
}

/**
 * One notice for many leads says how many, and an accepted quote says that its order still waits
 * for Confirm; whoever gives leads out reads how a new enquiry stands. Everything else, and what is
 * over, keeps the sentence of its kind.
 */
export function noticeTitle(notice: NoticeTitleFacts): NoticeTitle {
  const count = notice.count ?? 0;
  const title = (key: NoticeTitle['key']): NoticeTitle => ({ key, count });
  const kind = title(`types.${notice.type}`);
  switch (notice.type) {
    case 'lead_assigned':
      return notice.count === null ? kind : title('now.leadsGiven');
    case 'first_call_late':
      if (notice.count === null) return kind;
      return title(notice.endedAt === null ? 'now.firstCallsLate' : 'now.firstCallsDone');
    case 'quote_accepted':
      if (notice.orderWaits === 'confirm') return title('now.orderNeedsYou');
      if (notice.orderWaits === 'others') return title('now.orderToConfirm');
      return kind;
    case 'enquiry_routed':
      if (notice.enquiry === 'uncalled') return title('now.enquiryUncalled');
      if (notice.enquiry === 'qualified') return title('now.enquiryQualified');
      return kind;
    default:
      return kind;
  }
}
