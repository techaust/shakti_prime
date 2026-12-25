'use client';

import {
  Button,
  EmptyState,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { DoneIcon, NotificationsIcon, SettingsIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  listNotices,
  markAllNoticesRead,
  type NoticeView,
  type NoticeViewPage,
} from '../../actions/notifications';
import { AddMessages } from '../../i18n/add-messages';
import { NOTICES_SHOWN_MAX } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { ReadFailed } from '../screens/read-failed';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { useBackCloses } from '../shell/back-closes';
import type { CompanyOption } from '../shell/menu-triggers';
import { NoticeRow } from './notice-row';

const PAGE_SIZE = 20;

/**
 * The notification centre (docs/03-roadmap-appendix/phase1.md §8.1), a panel from the right: the caller's
 * notices in the companies being viewed, the new ones and then the earlier ones, newest first, a
 * page at a time. Opening a notice takes the person to the screen they act on and marks it read;
 * each new one can be marked read where it is, and all of them at once. An empty centre says what
 * will come to this person. Loaded when the bell is first pressed; the list is read afresh each
 * time it opens, and a read that failed says so and offers to read it again.
 */
export function NotificationPanel({
  open,
  onOpenChange,
  onUnreadChange,
  companies,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tells the bell how its count changed. */
  onUnreadChange: (change: (count: number) => number) => void;
  /** The person's companies, whose names a notice says. */
  companies: readonly CompanyOption[];
  /** The bell: the panel has no trigger of its own to give the focus back to. */
  returnFocusTo: ReturnFocusTo;
}) {
  const t = useTranslations('notifications');
  const [page, setPage] = useState<NoticeViewPage | undefined>();
  const list = useRef<HTMLDivElement>(null);
  const [focusOn, setFocusOn] = useState<string | undefined>();
  const first = useQuery<NoticeViewPage>();
  const more = useQuery<NoticeViewPage>();
  const readAll = useCommand(markAllNoticesRead);
  const { load } = first;

  const read = useCallback(() => {
    load(() => listNotices({ limit: PAGE_SIZE }), setPage);
  }, [load]);
  useEffect(() => {
    if (open) read();
  }, [open, read]);

  const items = page?.items ?? [];
  const fresh = items.filter(isNew);
  const close = () => {
    onOpenChange(false);
  };
  useBackCloses(open, close);

  /** Changes notices of the page as the server has them now. */
  function change(ids: readonly string[], to: (notice: NoticeView) => NoticeView) {
    setPage(
      (current) =>
        current && {
          ...current,
          items: current.items.map((n) => (ids.includes(n.id) ? to(n) : n)),
        },
    );
  }

  /** Marks notices read here. The button that did it is gone, so the next notice takes the focus. */
  function markedRead(ids: readonly string[]) {
    const now = new Date().toISOString();
    if (list.current?.contains(document.activeElement) === true) {
      const at = fresh.findIndex((n) => ids.includes(n.id));
      setFocusOn((fresh[at + 1] ?? fresh[at - 1] ?? fresh[at])?.id);
    }
    change(ids, (n) => (n.readAt === null ? { ...n, readAt: now } : n));
  }
  useEffect(() => {
    if (focusOn === undefined) return;
    const row = list.current?.querySelector(`[data-notice="${focusOn}"]`);
    // Its Mark as read button, or its link once it is read too.
    (row?.querySelector<HTMLElement>(':scope > button') ?? row?.querySelector('a'))?.focus();
  }, [focusOn]);

  function loadMore(cursor: string) {
    more.load(
      () => listNotices({ limit: PAGE_SIZE, cursor }),
      (next) => {
        setPage((current) => ({
          ...next,
          words: current?.words ?? null,
          items: [
            ...(current?.items ?? []),
            ...next.items.filter((n) => !current?.items.some((c) => c.id === n.id)),
          ],
        }));
      },
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        closeLabel={t('close')}
        returnFocusTo={returnFocusTo}
        className="flex w-full max-w-105 flex-col gap-3 px-5 py-3.5 max-md:max-w-none max-md:border-0 max-md:px-4 md:rounded-l-xl"
      >
        <div className="flex min-h-8 flex-wrap items-center gap-x-2 pr-9 max-md:min-h-11 max-md:pr-11">
          <SheetTitle className="mr-auto">{t('panelTitle')}</SheetTitle>
          {fresh.length === 0 ? null : (
            <Button
              size="sm"
              variant="ghost"
              // Its words stand under the title's where they have a line of their own.
              className="-ml-3"
              pending={readAll.pending}
              onClick={() => {
                // Those shown here and the older ones that follow; one that came since stays new.
                const shown = items.slice(0, NOTICES_SHOWN_MAX).map((n) => n.id);
                const more = page?.nextCursor != null || items.length > shown.length;
                readAll.run({ ids: shown, more }, ({ read: marked }) => {
                  markedRead(items.map((n) => n.id));
                  onUnreadChange((count) => Math.max(0, count - marked));
                  toast.success(t('allRead'));
                });
              }}
            >
              {t('markAllRead')}
            </Button>
          )}
        </div>
        <SheetDescription className="sr-only">{t('panelIntro')}</SheetDescription>
        <FailureMessage failure={readAll.failure} />
        {first.failure !== undefined ? (
          <ReadFailed
            title={t('readFailed')}
            failure={first.failure}
            again={{ pending: first.pending, read }}
          />
        ) : page === undefined ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('loading')}>
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : null}
        {page === undefined ? null : (
          // The words from here on came with the notices: until then the panel has those of its frame.
          <AddMessages messages={page.words ?? {}}>
            {first.failure === undefined ? (
              <Notices
                page={page}
                list={list}
                more={more}
                onMore={loadMore}
                onClose={close}
                row={(notice) => (
                  <NoticeRow
                    key={notice.id}
                    notice={notice}
                    company={companies.find((c) => c.entityId === notice.entityId)?.label}
                    onOpen={close}
                    onRead={() => {
                      markedRead([notice.id]);
                      onUnreadChange((count) => Math.max(0, count - 1));
                    }}
                    onAnswered={() => {
                      change([notice.id], (n) => ({ ...n, alertOpen: false }));
                    }}
                  />
                )}
              />
            ) : null}
            {items.length > 0 || page.empty?.choices === true ? (
              <SettingsLink onClose={close} />
            ) : null}
          </AddMessages>
        )}
      </SheetContent>
    </Sheet>
  );
}

const isNew = (notice: NoticeView) => notice.readAt === null;

/** What the read brought: the new notices and the earlier ones, or what will come to this person. */
function Notices({
  page,
  list,
  more,
  onMore,
  onClose,
  row,
}: {
  page: NoticeViewPage;
  /** Where the notices stand, for the focus. */
  list: RefObject<HTMLDivElement | null>;
  /** The read of the next page. */
  more: { pending: boolean; failure: CommandFailure | undefined };
  onMore: (cursor: string) => void;
  /** A link leads elsewhere; the centre closes. */
  onClose: () => void;
  row: (notice: NoticeView) => ReactNode;
}) {
  const t = useTranslations('notifications');
  const shell = useTranslations('shell');
  const { items, nextCursor, empty } = page;
  const [fresh, earlier] = [items.filter(isNew), items.filter((n) => !isNew(n))];
  return items.length === 0 ? (
    <EmptyState
      icon={<NotificationsIcon />}
      title={t('emptyTitle')}
      message={empty?.text}
      action={
        <Button asChild variant="secondary">
          <Link href="/home" onClick={onClose}>
            {t('goHome')}
          </Link>
        </Button>
      }
    />
  ) : (
    <div ref={list} tabIndex={-1} className="flex flex-col focus:outline-none">
      {fresh.length === 0 ? (
        <p className="text-text-muted flex items-center gap-2 pb-2">
          <DoneIcon aria-hidden className="size-4 shrink-0" />
          {t('allReadLine')}
        </p>
      ) : (
        <Group title={t('new')}>{fresh.map(row)}</Group>
      )}
      {earlier.length === 0 ? null : <Group title={t('earlier')}>{earlier.map(row)}</Group>}
      <FailureMessage failure={more.failure} />
      {nextCursor === null ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 self-start"
          pending={more.pending}
          onClick={() => {
            onMore(nextCursor);
          }}
        >
          {more.failure === undefined ? t('loadMore') : shell('partRetry')}
        </Button>
      )}
    </div>
  );
}

function SettingsLink({ onClose }: { onClose: () => void }) {
  const t = useTranslations('notifications');
  return (
    <Link
      href="/settings/notifications"
      className="text-accent-text inline-flex min-h-8 items-center gap-2 self-start underline-offset-4 hover:underline max-md:min-h-11"
      onClick={onClose}
    >
      <SettingsIcon aria-hidden className="size-4 shrink-0" />
      {t('openSettings')}
    </Link>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="pb-4">
      <h3 className="text-text-muted text-caption font-medium">{title}</h3>
      <ul className="@container">{children}</ul>
    </section>
  );
}
