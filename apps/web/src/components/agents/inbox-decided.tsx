import type { InboxDecidedItemDto, InboxDecidedPageDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { customerHref } from '../../screens/customers';
import { inboxHref, kindOf } from '../../screens/inbox';
import { projectHref } from '../../screens/projects';
import { DateTime } from '../date-time';

const link = 'text-accent-text underline-offset-4 hover:underline';

/** The page of what a decision was about, for a viewer who reads it. */
const recordOf = (item: InboxDecidedItemDto) =>
  item.subjectType === 'project'
    ? item.projectNo === null
      ? undefined
      : projectHref(item.entityId, item.subjectId)
    : item.accountId === null
      ? undefined
      : customerHref(item.accountId, item.entityId);

/**
 * What was decided in the last 30 days, as far as the viewer's rights reach
 * (docs/03-roadmap-appendix/phase1.md §7.1): what it was and whom it was about, what was done, by
 * whom and when. It is for reading: nothing is taken back here, and the words that were sent stand
 * in the chat or on the record, which a row opens.
 */
export function InboxDecided({
  page,
  viewerId,
  companies,
  after,
}: {
  page: InboxDecidedPageDto;
  viewerId: string;
  companies: Record<number, string>;
  /** The place in the list this page starts after; none on the latest. */
  after: string | undefined;
}) {
  const t = useTranslations('agentInbox');
  const subject = (item: InboxDecidedItemDto) => {
    const name =
      item.subjectType === 'project'
        ? (item.subjectName ??
          (item.projectNo === null
            ? t('decided.project')
            : t('decided.projectName', { project: item.projectNo })))
        : (item.subjectName ?? t('decided.customer'));
    return t(`kinds.${kindOf(item.group)}.past`, { name });
  };
  const outcome = (item: InboxDecidedItemDto): ReactNode => {
    const kind = kindOf(item.group);
    if (item.outcome === 'approved') {
      return (
        <StatusBadge tone="success">
          {t(`kinds.${kind}.${item.edited ? 'changed' : 'yes'}`)}
        </StatusBadge>
      );
    }
    if (item.outcome === 'completed') {
      return <StatusBadge tone="success">{t(`kinds.${kind}.yes`)}</StatusBadge>;
    }
    return (
      <StatusBadge tone="neutral">
        {item.outcome === 'dismissed' ? t('decided.notNeeded') : t(`kinds.${kind}.no`)}
      </StatusBadge>
    );
  };
  const columns: PlainTableColumn<InboxDecidedItemDto>[] = [
    {
      id: 'what',
      header: t('decided.what'),
      primary: true,
      cell: (item) => {
        const href = recordOf(item);
        return href === undefined ? (
          subject(item)
        ) : (
          <Link href={href} className={link}>
            {subject(item)}
          </Link>
        );
      },
    },
    {
      id: 'done',
      header: t('decided.done'),
      phonePlace: 'end',
      phoneLabel: null,
      cell: outcome,
    },
    ...(Object.keys(companies).length > 1
      ? [
          {
            id: 'company',
            header: t('decided.company'),
            phoneLabel: null,
            cell: (item: InboxDecidedItemDto) => companies[item.entityId] ?? '',
          },
        ]
      : []),
    {
      id: 'by',
      header: t('decided.by'),
      cell: (item) =>
        item.decidedBy === viewerId
          ? t('decided.you')
          : (item.decidedByName ?? t('decided.someone')),
    },
    {
      id: 'when',
      header: t('decided.when'),
      align: 'end',
      phoneLabel: null,
      cell: (item) => <DateTime value={item.decidedAt} />,
    },
  ];
  if (page.items.length === 0 && after === undefined) {
    return <EmptyState title={t('decided.emptyTitle')} message={t('decided.empty')} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <PlainTable
        caption={t('decided.caption')}
        columns={columns}
        rows={page.items}
        rowKey={(item) => item.id}
      />
      <p className="flex flex-wrap gap-x-5 gap-y-2">
        {after === undefined ? null : (
          <Link href={inboxHref({ view: 'decided' })} className={link}>
            {t('decided.latest')}
          </Link>
        )}
        {page.nextCursor === null ? null : (
          <Link href={inboxHref({ view: 'decided', after: page.nextCursor })} className={link}>
            {t('decided.earlier')}
          </Link>
        )}
      </p>
    </div>
  );
}
