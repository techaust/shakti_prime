'use client';

import type { ItemDto, StockCountScope } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { startStockCount } from '../../../actions/stock-counts';
import { STOCK_COUNT_SCOPES } from '../../../screens/contract-values';
import { countHref } from '../../../screens/stock-counts';
import { FailureMessage, useFieldFailure } from '../../screens/failure';
import { SaveFailure } from '../../screens/save-failure';
import { formText } from '../../screens/form-data';
import { useCommand } from '../../screens/use-command';
import { useHubBins } from '../use-hub-bins';
import { useBinKindText } from '../use-inventory-text';
import { ItemFinder } from './item-finder';

/** A company a person may start a count in. */
export interface StartCompany {
  id: number;
  name: string;
}

/** A hub in use that stock is kept in. */
export interface StartHub {
  id: string;
  name: string;
}

/** Start a count: the company, the hub, and the whole hub, chosen bins or chosen items. */
export function StartCountDialog({
  company,
  companies,
  hubs,
  returnFocusTo,
  onClose,
}: {
  /** The company chosen at first. */
  company: number;
  companies: readonly StartCompany[];
  hubs: readonly StartHub[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('inventory.counts.start');
  const finder = useTranslations('inventory.counts.findItem');
  const common = useTranslations('common');
  const router = useRouter();
  const binKind = useBinKindText();
  const { run, pending, failure } = useCommand(startStockCount);
  const { formFailure } = useFieldFailure(failure, []);
  const [hubId, setHubId] = useState(hubs[0]?.id ?? '');
  const [scope, setScope] = useState<StockCountScope>('hub');
  const [items, setItems] = useState<ItemDto[]>([]);
  const [problem, setProblem] = useState<'bins' | 'items' | undefined>();
  // The bins are read once a person wants to choose among them.
  const chosenHub = useHubBins(scope === 'bins' ? hubId : '');

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || hubId === '') return;
    const data = new FormData(e.currentTarget);
    const entityId = Number(formText(data, 'company') || company);
    const binIds = data.getAll('bins').filter((v): v is string => typeof v === 'string');
    if (scope === 'bins' && binIds.length === 0) {
      setProblem('bins');
      return;
    }
    if (scope === 'items' && items.length === 0) {
      setProblem('items');
      return;
    }
    setProblem(undefined);
    run(
      {
        entityId,
        hubId,
        scope,
        ...(scope === 'bins' ? { binIds } : {}),
        ...(scope === 'items' ? { itemIds: items.map((i) => i.id) } : {}),
      },
      (count) => {
        toast.success(t('started'));
        onClose();
        router.push(countHref(count.entityId, count.id));
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          {hubs.length === 0 ? (
            <p role="status">{t('noHubs')}</p>
          ) : (
            <>
              {companies.length > 1 ? (
                <Field id="count-start-company" label={t('company')}>
                  <Select name="company" defaultValue={String(company)}>
                    {companies.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Field id="count-start-hub" label={t('hub')}>
                <Select
                  value={hubId}
                  onChange={(e) => {
                    setHubId(e.currentTarget.value);
                  }}
                >
                  {hubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 font-medium">{t('scope')}</legend>
                {STOCK_COUNT_SCOPES.map((s) => (
                  <label key={s} className="flex min-h-control items-center gap-2">
                    <input
                      type="radio"
                      name="scope"
                      value={s}
                      checked={scope === s}
                      onChange={() => {
                        setScope(s);
                        setProblem(undefined);
                      }}
                    />
                    {s === 'hub' ? t('scopeHub') : s === 'bins' ? t('scopeBins') : t('scopeItems')}
                  </label>
                ))}
              </fieldset>
              {scope === 'bins' ? (
                <fieldset
                  key={hubId}
                  className="flex max-h-64 flex-col gap-1 overflow-y-auto"
                  aria-describedby={problem === 'bins' ? 'count-start-bins-error' : undefined}
                >
                  <legend className="mb-1 font-medium">{t('bins')}</legend>
                  {chosenHub.bins === undefined && chosenHub.failure === undefined ? (
                    <p role="status" className="text-text-muted">
                      {t('binsLoading')}
                    </p>
                  ) : null}
                  <FailureMessage failure={chosenHub.failure} />
                  {chosenHub.bins?.map((b) => (
                    <label key={b.id} className="flex min-h-control items-center gap-2">
                      <input type="checkbox" name="bins" value={b.id} />
                      {`${b.code} (${binKind(b.kind)})`}
                    </label>
                  ))}
                  {problem === 'bins' ? (
                    <p id="count-start-bins-error" className="text-danger">
                      {t('binsMissing')}
                    </p>
                  ) : null}
                </fieldset>
              ) : null}
              {scope === 'items' ? (
                <div className="flex flex-col gap-2">
                  <ItemFinder
                    id="count-start-find"
                    chooseLabel={(item) => finder('addItem', { name: item.name })}
                    onChoose={(item) => {
                      setItems((current) =>
                        current.some((i) => i.id === item.id) ? current : [...current, item],
                      );
                      setProblem(undefined);
                    }}
                  />
                  {items.length === 0 ? null : (
                    <ul aria-label={finder('chosen')} className="flex flex-col gap-1">
                      {items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3">
                          <span>{`${item.name} (${item.sku})`}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={finder('removeItem', { name: item.name })}
                            onClick={() => {
                              setItems((current) => current.filter((i) => i.id !== item.id));
                            }}
                          >
                            {finder('remove')}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {problem === 'items' ? (
                    <p className="text-danger" role="alert">
                      {t('itemsMissing')}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
          <SaveFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            {hubs.length === 0 ? null : (
              <Button type="submit" pending={pending}>
                {t('submit')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
