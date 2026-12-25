'use client';

import type { CompareCellDto, CompareQuotesDto, ItemCategory } from '@shakti/contracts';
import { Button, CardList, EmptyState, Field, Select, StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { compareQuotes } from '../../actions/procurement';
import { ITEM_CATEGORIES } from '../../screens/contract-values';
import { vendorHref } from '../../screens/buying-links';
import { formatRate } from '../../screens/procurement';
import { quantityWords } from '../../screens/quantity-words';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { dayValues } from './day';

/**
 * A phone's order of an item's quotes: the lowest rate first, then those that have ended, and last
 * those for a pack the item is no longer bought in.
 */
export const quotesFirst = (cells: readonly CompareCellDto[]): CompareCellDto[] =>
  cells.toSorted(
    (a, b) =>
      Number(b.packInUse) - Number(a.packInUse) ||
      Number(a.status === 'expired') - Number(b.status === 'expired') ||
      Number(a.rate) - Number(b.rate),
  );

/**
 * Procurement › Compare (INV-04): for one company, the items of a category down and the vendors
 * with a quote across. Each cell shows the valid rate, the minimum order and the delivery time,
 * with the quote document a click away; the lowest valid rate of each row is marked as the query
 * marked it, and an expired quote is shown as expired and never marked. Only a holder of
 * `procurement.rate.read` reaches this screen.
 */
export function CompareScreen({
  initial,
  companies,
}: {
  initial: CompareQuotesDto;
  companies: readonly { id: number; name: string }[];
}) {
  const t = useTranslations('procurement.compare');
  const p = useTranslations('procurement');
  const [result, setResult] = useState(initial);
  const [entityId, setEntityId] = useState(initial.entityId);
  const [category, setCategory] = useState<ItemCategory | ''>(initial.category ?? '');
  const { load, pending, failure } = useQuery<CompareQuotesDto>();
  const [loadingMore, setLoadingMore] = useState(false);
  const doc = useOpenFile();
  // The company and category whose answer is wanted: an answer for an earlier choice is dropped,
  // so the table never shows one company's rates under another's name (review M3).
  const wanted = useRef<{ entityId: number; category: ItemCategory | '' }>({
    entityId: initial.entityId,
    category: initial.category ?? '',
  });

  function query(asked: { entityId: number; category: ItemCategory | '' }, cursor?: string) {
    return compareQuotes({
      entityId: asked.entityId,
      ...(asked.category === '' ? {} : { category: asked.category }),
      ...(cursor === undefined ? {} : { cursor }),
    });
  }

  function read(nextEntity: number, nextCategory: ItemCategory | '') {
    const asked = { entityId: nextEntity, category: nextCategory };
    wanted.current = asked;
    setEntityId(nextEntity);
    setCategory(nextCategory);
    setLoadingMore(false);
    load(
      () => query(asked),
      (answer) => {
        if (wanted.current !== asked) return;
        setResult(answer);
      },
    );
  }

  /** The next page of items, its vendors added to the columns. */
  function loadMore() {
    if (result.nextCursor === null) return;
    const asked = wanted.current;
    setLoadingMore(true);
    load(
      () => query(asked, result.nextCursor ?? undefined),
      (answer) => {
        if (wanted.current !== asked) return;
        setLoadingMore(false);
        setResult((shown) => {
          const vendors = new Map(shown.vendors.map((v) => [v.id, v]));
          for (const v of answer.vendors) vendors.set(v.id, v);
          return {
            ...answer,
            vendors: [...vendors.values()].sort(
              (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
            ),
            rows: [...shown.rows, ...answer.rows],
          };
        });
      },
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
        {companies.length === 1 ? null : (
          <Field id="compare-company" label={t('company')} className="md:w-64">
            <Select
              value={String(entityId)}
              onChange={(e) => {
                read(Number(e.currentTarget.value), category);
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field id="compare-category" label={t('category')} className="md:w-56">
          <Select
            value={category}
            onChange={(e) => {
              read(entityId, e.currentTarget.value as ItemCategory | '');
            }}
          >
            <option value="">{t('allCategories')}</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {p(`categories.${c}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <p className="text-text-muted">{t.rich('asOf', dayValues(result.asOf))}</p>
      <FailureMessage failure={failure} />
      <FailureMessage failure={doc.failure} />
      {result.rows.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <>
          {/* A card per item on a phone (docs/08-design-system.md §5); the table on wider screens. */}
          <CardList
            label={t('caption')}
            items={result.rows.map((row) => ({
              key: row.itemId,
              title: (
                <>
                  {row.itemName}
                  <span className="text-text-muted text-caption block font-normal">
                    {`${row.sku}, ${t('perUnit', { unit: p(`perUnit.${row.unit}`) })}`}
                  </span>
                </>
              ),
              fields: [
                ...quotesFirst(row.cells).map((cell) => {
                  const vendor = result.vendors.find((v) => v.id === cell.vendorId)?.name ?? '';
                  return {
                    id: cell.vendorId,
                    label: vendor,
                    place: 'own' as const,
                    value: (
                      <Cell
                        cell={cell}
                        opening={doc.opening}
                        onOpen={(fileId) => {
                          doc.open(fileId);
                        }}
                        itemName={row.itemName}
                        vendorName={vendor}
                      />
                    ),
                  };
                }),
                ...(row.cells.length === result.vendors.length
                  ? []
                  : [
                      {
                        id: 'none',
                        label: t('noQuote'),
                        place: 'own' as const,
                        value: t('noQuoteOf', { count: result.vendors.length - row.cells.length }),
                      },
                    ]),
              ],
            }))}
          />
          <div
            className="border-border hidden overflow-x-auto rounded-md border md:block"
            role="region"
            aria-label={t('caption')}
            tabIndex={0}
            aria-busy={pending}
          >
            <table className="w-full min-w-max text-left">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="bg-surface-2 text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('item')}
                  </th>
                  {result.vendors.map((v) => (
                    <th key={v.id} scope="col" className="px-3 py-2 font-medium">
                      <Link href={vendorHref(v.id)} className="hover:underline">
                        {v.name}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.itemId} className="border-border border-t align-top">
                    <th scope="row" className="px-3 py-2 font-medium">
                      {row.itemName}
                      <span className="text-text-muted block font-normal">
                        {`${row.sku}, ${t('perUnit', { unit: p(`perUnit.${row.unit}`) })}`}
                      </span>
                    </th>
                    {result.vendors.map((v) => {
                      const cell = row.cells.find((c) => c.vendorId === v.id);
                      return (
                        <td key={v.id} className="px-3 py-2">
                          {cell === undefined ? (
                            <span className="text-text-muted">{t('noQuote')}</span>
                          ) : (
                            <Cell
                              cell={cell}
                              opening={doc.opening}
                              onOpen={(fileId) => {
                                doc.open(fileId);
                              }}
                              itemName={row.itemName}
                              vendorName={v.name}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {result.nextCursor === null ? null : (
        <Button variant="secondary" className="self-start" pending={loadingMore} onClick={loadMore}>
          {t('loadMore')}
        </Button>
      )}
    </div>
  );
}

function Cell({
  cell,
  opening,
  onOpen,
  itemName,
  vendorName,
}: {
  cell: CompareCellDto;
  opening: boolean;
  onOpen: (fileId: string) => void;
  itemName: string;
  vendorName: string;
}) {
  const t = useTranslations('procurement.compare');
  const words = quantityWords(useTranslations('procurement.qty'));
  const each = useTranslations('procurement.perUnit');
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium tabular-nums">
        {formatRate(cell.rate)}{' '}
        {cell.isLowest ? <StatusBadge tone="success">{t('lowest')}</StatusBadge> : null}
        {cell.status === 'expired' ? (
          <StatusBadge tone="neutral">{t('expired')}</StatusBadge>
        ) : null}
      </p>
      {cell.packInUse ? null : (
        <p className="text-text-muted">{t('otherPack', { unit: each(cell.unit) })}</p>
      )}
      <p className="text-text-muted">
        {cell.moq === null ? t('noMoq') : t('moq', { qty: words(cell.moq, cell.unit) })}
      </p>
      <p className="text-text-muted">
        {cell.leadTimeDays === null ? t('noLeadTime') : t('days', { count: cell.leadTimeDays })}
      </p>
      <p className="text-text-muted">
        {cell.status === 'expired'
          ? t.rich('endedOn', dayValues(cell.validUntil))
          : t.rich('validUntil', dayValues(cell.validUntil))}
        {', '}
        {cell.entityId === null ? t('forGroup') : t('forCompany')}
      </p>
      {cell.fileId === null ? null : (
        <Button
          variant="link"
          size="sm"
          className="self-start"
          pending={opening}
          aria-label={t('openDocumentFor', { item: itemName, vendor: vendorName })}
          onClick={() => {
            if (cell.fileId !== null) onOpen(cell.fileId);
          }}
        >
          {t('openDocument')}
        </Button>
      )}
    </div>
  );
}
