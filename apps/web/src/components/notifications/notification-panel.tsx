'use client';

import {
  Button,
  EmptyState,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  listNotices,
  markAllNoticesRead,
  markNoticesRead,
  type NoticeView,
} from '../../actions/notifications';

/** A page of notices as the centre reads it. */
interface NoticePage {
  items: NoticeView[];
  nextCursor: string | null;
}
import type { SlaDismissReason } from '@shakti/contracts';
import { dismissLateStep } from '../../actions/projects';
import { noticeTitle } from '../../screens/notice-words';
import { noticeHref } from '../../screens/notices';
import { DateTime } from '../date-time';
import { PushToggle } from './push-toggle';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

const PAGE_SIZE = 20;
/** AG2: why a late step's notice is not needed. */
const NOT_LATE: SlaDismissReason = 'not_late';
const IN_HAND: SlaDismissReason = 'in_hand';

/**
 * The notification centre (docs/03-roadmap-appendix/phase1.md §8.1), a panel from the right: the caller's
 * notices in the companies being viewed, newest first, a page at a time. Opening a notice takes
 * the person to the screen they act on and marks it read; each unread notice can be marked read
 * where it is, and all of them at once. One whose matter was dealt with, by whoever it was, stays
 * and says Done; the bell no longer counts it. Loaded when the bell is first pressed; the list is read
 * afresh each time it opens.
 */
export function NotificationPanel({
  open,
  onOpenChange,
  onUnreadChange,
  pushKey,
}: {
  /** The app's public key for alerts; null when alerts are not set up. */
  pushKey: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tells the bell how its count changed. */
  onUnreadChange: (change: (count: number) => number) => void;
}) {
  const t = useTranslations('notifications');
  const [page, setPage] = useState<NoticePage | undefined>();
  const first = useQuery<NoticePage>();
  const more = useQuery<NoticePage>();
  const readAll = useCommand(markAllNoticesRead);
  const { load } = first;

  useEffect(() => {
    if (!open) return;
    load(
      () => listNotices({ limit: PAGE_SIZE }),
      (data) => {
        setPage(data);
      },
    );
  }, [open, load]);

  const items = page?.items ?? [];
  const unread = items.filter(waits).length;

  function markedRead(ids: readonly string[]) {
    const now = new Date().toISOString();
    setPage((current) =>
      current === undefined
        ? current
        : {
            ...current,
            items: current.items.map((n) =>
              ids.includes(n.id) && waits(n) ? { ...n, readAt: now } : n,
            ),
          },
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        closeLabel={t('close')}
        className="flex w-full max-w-md flex-col gap-4 p-4"
      >
        <SheetHeader>
          <SheetTitle>{t('panelTitle')}</SheetTitle>
          <SheetDescription>{t('panelIntro')}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="secondary"
            disabled={unread === 0}
            pending={readAll.pending}
            onClick={() => {
              readAll.run(undefined, () => {
                markedRead(items.map((n) => n.id));
                onUnreadChange(() => 0);
                toast.success(t('allRead'));
              });
            }}
          >
            {t('markAllRead')}
          </Button>
          <Link
            href="/settings/notifications"
            className="text-accent-text text-sm underline-offset-4 hover:underline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t('openSettings')}
          </Link>
        </div>
        <FailureMessage failure={first.failure ?? readAll.failure ?? more.failure} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {page === undefined ? (
            first.pending ? (
              <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('loading')}>
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            ) : null
          ) : items.length === 0 ? (
            <EmptyState message={t('empty')} />
          ) : (
            <ul aria-label={t('panelTitle')} className="flex flex-col gap-2">
              {items.map((notice) => (
                <NoticeRow
                  key={notice.id}
                  notice={notice}
                  onOpen={() => {
                    onOpenChange(false);
                  }}
                  onRead={() => {
                    markedRead([notice.id]);
                    onUnreadChange((count) => Math.max(0, count - 1));
                  }}
                />
              ))}
            </ul>
          )}
          {page?.nextCursor == null ? null : (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              pending={more.pending}
              onClick={() => {
                const cursor = page.nextCursor ?? undefined;
                more.load(
                  () => listNotices({ limit: PAGE_SIZE, cursor }),
                  (next) => {
                    setPage((current) => ({
                      items: [
                        ...(current?.items ?? []),
                        ...next.items.filter((n) => !current?.items.some((c) => c.id === n.id)),
                      ],
                      nextCursor: next.nextCursor,
                    }));
                  },
                );
              }}
            >
              {t('loadMore')}
            </Button>
          )}
        </div>
        <section className="border-border flex flex-col gap-2 border-t pt-3">
          <h3 className="text-sm font-medium">{t('settings.browserHeading')}</h3>
          <PushToggle publicKey={pushKey} />
        </section>
      </SheetContent>
    </Sheet>
  );
}

/** Neither read nor done: what the bell counts. */
function waits(notice: Pick<NoticeView, 'readAt' | 'endedAt'>): boolean {
  return notice.readAt === null && notice.endedAt === null;
}

/** Who left, when, and whether their sign-in is still open as the panel is read. */
function leftLine(
  left: NoticeView['left'],
  t: ReturnType<typeof useTranslations<'notifications'>>,
): string | null {
  if (left === null) return null;
  const { name, leftOn, takenOff, canSignIn } = left;
  const who = takenOff
    ? t('leftTakenOff', { name })
    : leftOn === null
      ? t('leftNoDay', { name })
      : t('leftLine', { name, date: formatDate(leftOn) });
  return `${who} ${t(canSignIn ? 'leftOpen' : 'leftClosed')}`;
}

/** One notice: its sentence, the customer or quote it is about, when, and whether it was read. */
function NoticeRow({
  notice,
  onOpen,
  onRead,
}: {
  notice: NoticeView;
  onOpen: () => void;
  onRead: () => void;
}) {
  const t = useTranslations('notifications');
  const mark = useCommand(markNoticesRead);
  // AG2: a late step's notice is marked Not needed where it is, with why.
  const dismiss = useCommand(dismissLateStep);
  const [alertOpen, setAlertOpen] = useState(notice.alertOpen === true);
  const unread = waits(notice);
  const words = noticeTitle(notice);
  const title = t(words.key, { count: words.count });
  const href = noticeHref(notice);
  // HP1: who sent the feedback, about which screen.
  const feedbackScreen = notice.feedback?.screenName ?? '';
  const feedbackLine =
    notice.feedback?.from == null
      ? t('feedbackAbout', { screen: feedbackScreen })
      : t('feedbackFrom', { name: notice.feedback.from, screen: feedbackScreen });
  const detail =
    notice.agentLine ??
    leftLine(notice.left, t) ??
    (notice.projectNo !== null
      ? t('projectLine', { projectNo: notice.projectNo })
      : notice.orderNo !== null
        ? t('orderLine', { orderNo: notice.orderNo })
        : notice.quoteNo !== null
          ? t('quoteLine', { quoteNo: notice.quoteNo })
          : notice.count !== null && notice.companyName !== null
            ? t('companyLine', { company: notice.companyName })
            : notice.customerName);

  function read() {
    if (!unread || mark.pending) return;
    mark.run({ ids: [notice.id] }, onRead);
  }

  function notNeeded(why: SlaDismissReason) {
    if (dismiss.pending) return;
    dismiss.run({ entityId: notice.entityId, alertId: notice.subjectId, reason: why }, () => {
      setAlertOpen(false);
      toast.success(t('notNeededDone'));
      read();
    });
  }

  return (
    <li
      className={
        unread
          ? 'border-accent bg-surface flex flex-col gap-1 rounded-md border p-3'
          : 'border-border bg-surface flex flex-col gap-1 rounded-md border p-3'
      }
    >
      <Link
        href={href}
        className="text-text font-medium underline-offset-4 hover:underline"
        onClick={() => {
          read();
          onOpen();
        }}
      >
        {title}
      </Link>
      {detail === null ? null : <p className="text-text text-sm">{detail}</p>}
      {notice.feedback === null ? null : (
        // HP1: what the person wrote, and who wrote it about which screen.
        <>
          <p className="text-text text-sm whitespace-pre-line">{notice.feedback.text}</p>
          <p className="text-text-muted text-xs">{feedbackLine}</p>
        </>
      )}
      <p className="text-text-muted flex flex-wrap items-center gap-x-2 text-xs">
        <DateTime value={notice.createdAt} />
        {unread ? <span>{t('unread')}</span> : null}
        {notice.endedAt === null ? null : (
          <span className="text-success font-medium">{t('done')}</span>
        )}
      </p>
      {unread ? (
        <Button
          size="sm"
          variant="ghost"
          className="self-start"
          aria-label={t('markReadLabel', { notice: title })}
          pending={mark.pending}
          onClick={read}
        >
          {t('markRead')}
        </Button>
      ) : null}
      {notice.type === 'project_step_late' && notice.endedAt === null && alertOpen ? (
        <div
          role="group"
          aria-label={t('notNeededLabel')}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-text-muted text-xs">{t('notNeededLabel')}</span>
          <Button
            size="sm"
            variant="secondary"
            pending={dismiss.pending}
            onClick={() => {
              notNeeded(NOT_LATE);
            }}
          >
            {t('notLate')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={dismiss.pending}
            onClick={() => {
              notNeeded(IN_HAND);
            }}
          >
            {t('inHand')}
          </Button>
        </div>
      ) : null}
      <FailureMessage failure={mark.failure ?? dismiss.failure} />
    </li>
  );
}
