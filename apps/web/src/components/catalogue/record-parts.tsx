import { Button, StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { ChangeIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { editHref, type CatalogueKind, type ItemsBase } from '../../screens/prices';

/** The badge of what is no longer sold; what is sold needs none. */
export function StoppedBadge({ sold }: { sold: boolean }) {
  const t = useTranslations('catalogue');
  return sold ? null : <StatusBadge tone="neutral">{t('status.archived')}</StatusBadge>;
}

/** What it means that an item or a kit is no longer sold. */
export function StoppedNote({ kind, sold }: { kind: 'item' | 'kit'; sold: boolean }) {
  const t = useTranslations('catalogue');
  return sold ? null : <NoticeBand tone="plain" title={t(`${kind}.archivedNote`)} />;
}

/** The way to the form of an item's or a kit's details. */
export function EditButton({
  base,
  kind,
  id,
  main,
}: {
  base: ItemsBase;
  kind: CatalogueKind;
  id: string;
  /** It is the page's main button, where no price can be set beside it. */
  main: boolean;
}) {
  const t = useTranslations('catalogue');
  return (
    <Button asChild variant={main ? 'primary' : 'secondary'}>
      <Link href={editHref(base, kind, id)}>
        <ChangeIcon aria-hidden />
        {t(kind === 'items' ? 'item.edit' : 'kit.edit')}
      </Link>
    </Button>
  );
}

/** A record with its facts at the side, under it on a phone. */
export function RecordColumns({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div className="flex min-w-0 flex-col gap-8">{children}</div>
      <div className="flex min-w-0 flex-col gap-6">{side}</div>
    </div>
  );
}
