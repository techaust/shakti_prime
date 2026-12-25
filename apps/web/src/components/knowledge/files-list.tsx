'use client';

import type { KnowledgeFileDto, KnowledgeFilePageDto } from '@shakti/contracts';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { fileHref, type FilesLook } from '../../screens/knowledge';

// Each only for a list that needs it: a file that is not simply ready, more than one page of files.
const FileBadge = dynamic(() => import('./file-standing').then((m) => m.FileBadge));
const FilesMore = dynamic(() => import('./files-more').then((m) => m.FilesMore));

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
  const [read, setRead] = useState(initial);
  const [files, setFiles] = useState(initial.files);
  const [cursor, setCursor] = useState(initial.nextCursor);
  // The page was read again by the server: another filter, or a file just added.
  if (read !== initial) {
    setRead(initial);
    setFiles(initial.files);
    setCursor(initial.nextCursor);
  }
  const waiting = files.some((f) => f.state === 'waiting');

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
            className="font-medium break-words underline-offset-4 hover:underline"
          >
            {file.title}
          </Link>
          <span className="text-text-muted text-body-dense flex flex-wrap items-center gap-2 font-normal">
            {t(`source.${file.sourceType}`)}
            {file.state === 'indexed' ? null : <FileBadge state={file.state} />}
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
      {cursor === null && !waiting ? null : (
        <FilesMore
          look={look}
          waiting={waiting}
          cursor={cursor}
          onFirst={(page) => {
            setFiles((all) => withFirstPage(all, page.files));
          }}
          onNext={(page) => {
            setFiles((all) => [...all, ...page.files]);
            setCursor(page.nextCursor);
          }}
        />
      )}
    </div>
  );
}
