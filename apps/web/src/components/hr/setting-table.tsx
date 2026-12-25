'use client';

import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** A setting's rows as a plain table, each with its own buttons at its end. */
export function SettingTable<Row>({
  title,
  caption,
  rows,
  idOf,
  columns,
  buttons,
}: {
  /** The page's name, which the column of buttons is read out with. */
  title: string;
  caption: string;
  rows: readonly Row[];
  idOf: (row: Row) => string;
  columns: readonly PlainTableColumn<Row>[];
  /** Nothing for a row the viewer cannot change. */
  buttons: (row: Row) => ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <PlainTable
      caption={caption}
      rows={rows}
      rowKey={idOf}
      columns={columns}
      actions={{ label: common('rowActions', { name: title }), cell: buttons }}
    />
  );
}
