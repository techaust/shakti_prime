'use client';

import type { KnowledgeFileDto, KnowledgeFilePageDto } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { listKnowledgeFiles, recheckKnowledgeFiles } from '../../actions/knowledge';
import { formatDate } from '../../screens/format';
import { fileHref, filesOf, type FilesLook } from '../../screens/knowledge';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/** How often the list is read again while a file is being read for search. */
const REFRESH_MS = 4_000;

/** How each state of a file stands out; a file that is ready says nothing about it. */
export const FILE_TONE: Readonly<Record<KnowledgeFileDto['state'], StatusTone>> = {
  waiting: 'info',
  indexed: 'success',
  failed: 'danger',
  unavailable: 'warning',
  archived: 'neutral',
};

/** The rows on screen with the first page read again: changed rows updated, new ones first. */
export function withFirstPage(
  all: readonly KnowledgeFileDto[],
  first: readonly KnowledgeFileDto[],
): KnowledgeFileDto[] {
  const fresh = new Map(first.map((f) => [f.id, f]));
  const shown = new Set(all.map((f) => f.id));
  return [...first.filter((f) => !shown.has(f.id)), ...all.map((f) => fresh.get(f.id) ?? f)];
}

/**
 * The files the reader may see, newest first, as the address narrows them: each opens its own
 * page. Who can find one is said only to those who may change it. The list is read again while a
 * file of its first page is being read.
 */
export function FilesList({
  initial,
  look,
  companyNames,
  tellsWho,
  empty,
}: {
  initial: KnowledgeFilePageDto;
  look: FilesLook;
  companyNames: Readonly<Record<number, string>>;
  tellsWho: boolean;
  /** What stands here when there is no file. */
  empty: ReactNode;
}) {
  const t = useTranslations('knowledge');
  const common = useTranslations('common');
  const [read, setRead] = useState(initial);
  const [files, setFiles] = useState(initial.files);
  const [cursor, setCursor] = useState(initial.nextCursor);
  // The page was read again by the server: another filter, or a file just added.
  if (read !== initial) {
    setRead(initial);
    setFiles(initial.files);
    setCursor(initial.nextCursor);
  }
  const more = useQuery<KnowledgeFilePageDto>();
  const { load: recheck } = useQuery<KnowledgeFilePageDto>();
  const waiting = files.some((f) => f.state === 'waiting');
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      recheck(
        () => recheckKnowledgeFiles(filesOf(look)),
        (page) => {
          setFiles((all) => withFirstPage(all, page.files));
        },
      );
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, recheck, look]);

  if (files.length === 0) return empty;

  const columns: PlainTableColumn<KnowledgeFileDto>[] = [
    {
      id: 'file',
      header: t('list.file'),
      primary: true,
      cell: (file) => (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <Link
            href={fileHref(file.id)}
            className="max-md:min-h-control-phone inline-flex items-center font-medium break-words underline-offset-4 hover:underline"
          >
            {file.title}
          </Link>
          <span className="text-text-muted text-body-dense flex flex-wrap items-center gap-2 font-normal">
            {t(`source.${file.sourceType}`)}
            {file.state === 'indexed' ? null : (
              <StatusBadge tone={FILE_TONE[file.state]}>{t(`state.${file.state}`)}</StatusBadge>
            )}
          </span>
        </span>
      ),
    },
    {
      id: 'for',
      header: t('list.for'),
      phoneLabel: null,
      cell: (file) =>
        file.entityId === null
          ? t('list.everyCompany')
          : (companyNames[file.entityId] ?? t('list.everyCompany')),
    },
    ...(tellsWho
      ? [
          {
            id: 'who',
            header: t('list.whoFinds'),
            hideOnPhone: true,
            cell: (file: KnowledgeFileDto) => t(`sensitivity.${file.sensitivity}`),
          },
        ]
      : []),
    {
      id: 'added',
      header: t('list.added'),
      align: 'end',
      numeric: true,
      cell: (file) => <time dateTime={file.createdAt}>{formatDate(file.createdAt)}</time>,
    },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PlainTable
        caption={t('list.caption')}
        columns={columns}
        rows={files}
        rowKey={(file) => file.id}
      />
      <FailureMessage failure={more.failure} />
      {cursor === null ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={() => {
            more.load(
              () => listKnowledgeFiles({ ...filesOf(look), cursor }),
              (page) => {
                setFiles((all) => [...all, ...page.files]);
                setCursor(page.nextCursor);
              },
            );
          }}
        >
          {common('loadMore')}
        </Button>
      )}
    </div>
  );
}
