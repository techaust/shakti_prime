'use client';

import type { PhonePeoplePageDto, PhonePersonDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Input,
  StatusBadge,
  useFocusTargets,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { listPhonePeople } from '../../actions/field';
import { formatDateTime } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

const PersonPhonesSheet = dynamic(() =>
  import('./person-phones-sheet').then((m) => m.PersonPhonesSheet),
);

const PAGE_SIZE = 50;

/**
 * People › Phones (fu-phone-empty): the people who have signed in to Shakti Field, by name, searched
 * on the server; a search that failed shows no list, only that it failed. A name opens the person's
 * phones, where one is signed out, or emptied when it is lost.
 */
export function PhonesScreen({
  initialPage,
  companyNames,
  showCompanies,
}: {
  initialPage: PhonePeoplePageDto;
  companyNames: Record<number, string>;
  showCompanies: boolean;
}) {
  const t = useTranslations('hr.phones');
  const common = useTranslations('common');
  const [rows, setRows] = useState(initialPage.items);
  const [nextCursor, setNextCursor] = useState(initialPage.nextCursor);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<PhonePersonDto | undefined>();
  // The sheet loads when a name is first opened, and then stays, so that it can close by itself.
  const [opened, setOpened] = useState(false);
  const { load, pending, failure } = useQuery<PhonePeoplePageDto>();
  const [loadingMore, setLoadingMore] = useState(false);
  // Whether the rows held answer the search asked last: the rows of another are not shown.
  const [answered, setAnswered] = useState(true);
  const wanted = useRef('');
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(typing.current);
    },
    [],
  );
  const places = useFocusTargets<string>();
  const opener = useRef('');

  /** `again` reads what is shown once more, which stays on the page meanwhile. */
  function readFirstPage(search: string, again = false) {
    wanted.current = search;
    setLoadingMore(false);
    if (!again) setAnswered(false);
    const limit = again ? Math.min(100, Math.max(PAGE_SIZE, rows.length)) : PAGE_SIZE;
    load(
      () => listPhonePeople({ limit, ...(search === '' ? {} : { q: search }) }),
      (page) => {
        if (wanted.current !== search) return;
        setAnswered(true);
        setRows(page.items);
        setNextCursor(page.nextCursor);
      },
    );
  }

  function loadMore() {
    if (nextCursor === null) return;
    const search = wanted.current;
    setLoadingMore(true);
    load(
      () =>
        listPhonePeople({
          limit: PAGE_SIZE,
          cursor: nextCursor,
          ...(search === '' ? {} : { q: search }),
        }),
      (page) => {
        if (wanted.current !== search) return;
        setRows((all) => [...all, ...page.items]);
        setNextCursor(page.nextCursor);
        setLoadingMore(false);
      },
    );
  }

  const columns: DataGridColumn<PhonePersonDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      primary: true,
      cell: (r) => (
        <Button
          ref={places.ref(r.userId)}
          variant="link"
          aria-label={t('openLabel', { name: r.name })}
          onClick={() => {
            opener.current = r.userId;
            setOpen(r);
            setOpened(true);
          }}
        >
          {r.name}
        </Button>
      ),
    },
    ...(showCompanies
      ? [
          {
            id: 'company',
            header: t('columns.company'),
            cell: (r: PhonePersonDto) =>
              r.entityIds.map((id) => companyNames[id] ?? String(id)).join(', '),
          },
        ]
      : []),
    {
      id: 'phones',
      header: t('columns.phones'),
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          {t('count', { signedIn: r.signedIn, phones: r.phones })}
          {r.emptying === 0 ? null : (
            <StatusBadge tone="warning">{t('emptying', { count: r.emptying })}</StatusBadge>
          )}
        </span>
      ),
    },
    {
      id: 'lastUsed',
      header: t('columns.lastUsed'),
      cell: (r) => (r.lastSeenAt === null ? t('neverUsed') : formatDateTime(r.lastSeenAt)),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="md:w-72">
        <Field id="phones-search" label={t('search')}>
          <Input
            type="search"
            autoComplete="off"
            maxLength={80}
            value={q}
            onChange={(e) => {
              const next = e.currentTarget.value;
              setQ(next);
              clearTimeout(typing.current);
              typing.current = setTimeout(() => {
                readFirstPage(next.trim());
              }, 300);
            }}
          />
        </Field>
      </div>
      <FailureMessage failure={failure} />
      {answered || pending ? (
        <DataGrid
          caption={t('caption')}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.userId}
          loading={pending && !answered}
          empty={<EmptyState message={q.trim() === '' ? t('empty') : t('noMatch')} />}
          loadMore={
            nextCursor === null
              ? undefined
              : { label: common('loadMore'), onLoadMore: loadMore, pending: loadingMore && pending }
          }
        />
      ) : (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              readFirstPage(q.trim());
            }}
          >
            {t('tryAgain')}
          </Button>
        </div>
      )}
      {opened ? (
        <PersonPhonesSheet
          person={open}
          onClose={() => {
            setOpen(undefined);
            // The list says what was done in the sheet.
            if (answered) readFirstPage(wanted.current, true);
          }}
          returnFocusTo={() => [places.get(opener.current)]}
        />
      ) : null}
    </div>
  );
}
