'use client';

import type { SlaDismissReason } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import {
  AskIcon,
  CallingIcon,
  CustomersIcon,
  DispatchIcon,
  InboxIcon,
  ItemIcon,
  LeadsIcon,
  MessagesIcon,
  MoneyIcon,
  OrdersIcon,
  PapersIcon,
  PeopleIcon,
  PlaybookIcon,
  ProjectsIcon,
  PurchasingIcon,
  QuotesIcon,
  VisitScheduleIcon,
  WaitsIcon,
  WarrantyIcon,
} from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, type ComponentType } from 'react';
import { markNoticesRead, type NoticeView } from '../../actions/notifications';
import { dismissLateStep } from '../../actions/projects';
import { formatDate } from '../../screens/format';
import { noticeHref } from '../../screens/notices';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** The drawing of the thing each kind of notice is about. */
const ICONS: Readonly<Record<NoticeView['type'], ComponentType<{ className?: string }>>> = {
  lead_assigned: LeadsIcon,
  duplicate_found: CustomersIcon,
  call_due: CallingIcon,
  quote_expiring: QuotesIcon,
  first_call_late: CallingIcon,
  enquiry_routed: LeadsIcon,
  order_credit_held: OrdersIcon,
  whatsapp_reply_waiting: MessagesIcon,
  quote_accepted: QuotesIcon,
  whatsapp_quote_expired: QuotesIcon,
  whatsapp_quote_not_sent: QuotesIcon,
  missed_call: CallingIcon,
  enquiry_attached: LeadsIcon,
  reorder_drafted: PurchasingIcon,
  po_mail_not_sent: PurchasingIcon,
  reservation_expiring: ItemIcon,
  project_order_cancelled: ProjectsIcon,
  project_site_missing: ProjectsIcon,
  payments_not_planned: MoneyIcon,
  loan_rejected: MoneyIcon,
  feedback_received: AskIcon,
  agent_acted: InboxIcon,
  agent_demoted: InboxIcon,
  eway_bill_lapsing: DispatchIcon,
  eway_bill_lapsed: DispatchIcon,
  chief_briefing: PlaybookIcon,
  project_step_late: WaitsIcon,
  cmc_year_due: WarrantyIcon,
  cmc_ending: WarrantyIcon,
  visit_assigned: VisitScheduleIcon,
  visit_cancelled: VisitScheduleIcon,
  visit_cancel_not_told: CallingIcon,
  visit_time_not_told: CallingIcon,
  visit_person_away: VisitScheduleIcon,
  qc_rejected: PapersIcon,
  material_dispatched: DispatchIcon,
  erasure_ready: CustomersIcon,
  left_can_sign_in: PeopleIcon,
};

/**
 * One notice: what happened, whose it is and its number, when and in which company, with one small
 * button that marks it read. A late step asks whether it is right that it is late.
 */
export function NoticeRow({
  notice,
  company,
  onOpen,
  onRead,
  onAnswered,
}: {
  notice: NoticeView;
  /** The name of the notice's company. */
  company: string | undefined;
  /** The notice's screen is opened; the centre closes. */
  onOpen: () => void;
  onRead: () => void;
  /** The late step is answered. The centre keeps it: the row is made anew as it becomes read. */
  onAnswered: () => void;
}) {
  const t = useTranslations('notifications');
  const mark = useCommand(markNoticesRead);
  const answer = useCommand(dismissLateStep);
  const unread = notice.readAt === null;
  const link = useRef<HTMLAnchorElement>(null);
  const Icon = ICONS[notice.type];
  const { who, number } = useAbout(notice);
  const title = t(`types.${notice.type}`);

  function read() {
    if (!unread || mark.pending) return;
    mark.run({ ids: [notice.id] }, onRead);
  }

  /** The question goes with its buttons; the keyboard's place is then the notice itself. */
  function answered() {
    link.current?.focus();
    onAnswered();
  }

  function late(reason: SlaDismissReason) {
    if (answer.pending) return;
    answer.run(
      { entityId: notice.entityId, alertId: notice.subjectId, reason },
      () => {
        answered();
        toast.success(t(reason === 'in_hand' ? 'lateInHandDone' : 'lateNotLateDone'));
        read();
      },
      {
        // Somebody else was first: the row says so, and asks no more.
        onFailed: ({ error }) => {
          if (error === 'sla_alert_dismissed') answered();
        },
      },
    );
  }

  return (
    <li data-notice={notice.id} className="border-border flex gap-3 border-b py-3 last:border-b-0">
      {/* With large text on a small phone the words have the whole line. */}
      <span
        aria-hidden
        className={
          unread
            ? 'bg-accent-soft text-accent-text grid size-8 shrink-0 place-items-center rounded-md @max-[12rem]:hidden'
            : 'bg-surface-3 text-text-muted grid size-8 shrink-0 place-items-center rounded-md @max-[12rem]:hidden'
        }
      >
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          ref={link}
          href={noticeHref(notice)}
          className={
            unread
              ? 'text-accent-text font-semibold break-words underline-offset-4 hover:underline'
              : 'text-accent-text break-words underline-offset-4 hover:underline'
          }
          onClick={() => {
            read();
            onOpen();
          }}
        >
          {title}
        </Link>
        {who === null && number === null ? null : (
          <p className="break-words">
            {who}
            {who === null || number === null ? null : ', '}
            {/* A number is read whole: its hyphens and strokes are no place to break it. */}
            {number === null ? null : <span className="inline-block">{number}</span>}
          </p>
        )}
        {notice.othersTold === null ? null : (
          // More people of the customer than one may wait, so whoever calls asks for each of them.
          <p className="break-words">
            {t(notice.type === 'visit_time_not_told' ? 'othersToldTime' : 'othersTold', {
              count: notice.othersTold,
            })}
          </p>
        )}
        {notice.feedback === null ? null : (
          // HP1: what the person wrote, and who wrote it about which screen.
          <>
            <p className="break-words whitespace-pre-line">{notice.feedback.text}</p>
            <p className="text-text-muted text-body-dense">
              {notice.feedback.from === null
                ? t('feedbackAbout', { screen: notice.feedback.screenName })
                : t('feedbackFrom', {
                    name: notice.feedback.from,
                    screen: notice.feedback.screenName,
                  })}
            </p>
          </>
        )}
        <p className="text-text-muted text-body-dense">
          <DateTime value={notice.createdAt} />
          {company === undefined ? null : `, ${company}`}
        </p>
        {notice.type === 'project_step_late' && notice.alertOpen === true ? (
          <div role="group" aria-label={t('lateQuestion')} className="flex flex-col gap-2 pt-1">
            <p>{t('lateQuestion')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                pending={answer.pending}
                onClick={() => {
                  late('in_hand');
                }}
              >
                {t('lateInHand')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={answer.pending}
                onClick={() => {
                  late('not_late');
                }}
              >
                {t('lateNotLate')}
              </Button>
            </div>
          </div>
        ) : null}
        <FailureMessage failure={mark.failure ?? answer.failure} />
      </div>
      {unread ? (
        <Button
          size="icon"
          variant="ghost"
          className="-my-1 -mr-2"
          aria-label={t('markReadLabel', {
            notice: title,
            about: [who, number].filter((part) => part !== null).join(', ') || 'none',
          })}
          title={t('markRead')}
          pending={mark.pending}
          onClick={read}
        >
          <span aria-hidden className="bg-accent size-2.5 rounded-full" />
        </Button>
      ) : null}
    </li>
  );
}

/** Who left, when, and whether their sign-in is still open as the panel is read. */
function leftLine(
  left: NonNullable<NoticeView['left']>,
  t: ReturnType<typeof useTranslations<'notifications'>>,
): string {
  const { name, leftOn, takenOff, canSignIn } = left;
  const who = takenOff
    ? t('leftTakenOff', { name })
    : leftOn === null
      ? t('leftNoDay', { name })
      : t('leftLine', { name, date: formatDate(leftOn) });
  return `${who} ${t(canSignIn ? 'leftOpen' : 'leftClosed')}`;
}

/** Whose the notice is and its number: "Shree Traders" and "Order SS/SO/2026-27/0042". */
function useAbout(notice: NoticeView): { who: string | null; number: string | null } {
  const t = useTranslations('notifications');
  const number =
    notice.agentLine ??
    (notice.projectNo !== null
      ? t('projectLine', { projectNo: notice.projectNo })
      : notice.dispatchNo !== null
        ? t('dispatchLine', { dispatchNo: String(notice.dispatchNo) })
        : notice.poNo !== null
          ? t('poLine', { poNo: notice.poNo })
          : notice.orderNo !== null
            ? t('orderLine', { orderNo: notice.orderNo })
            : notice.quoteNo !== null
              ? t('quoteLine', { quoteNo: notice.quoteNo })
              : null);
  const who =
    notice.left === null ? (notice.customerName ?? notice.vendorName) : leftLine(notice.left, t);
  return { who, number };
}
