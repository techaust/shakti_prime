'use client';

import type { LenderDto } from '@shakti/contracts';
import { Button, Field, Select, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { listLenders, updateLender } from '../../actions/loans';
import { asked } from '../screens/asked';
import { FailureMessage } from '../screens/failure';
import { ListWait } from '../screens/list-wait';
import { useCommand } from '../screens/use-command';
import { useScopedList } from '../screens/use-scoped-list';

/** The add and rename dialog loads on first use. */
const LenderDialog = asked(() => import('./lender-dialog').then((m) => m.LenderDialog));

interface Company {
  id: number;
  name: string;
}

/**
 * Settings › Lenders (docs/03-roadmap-appendix/phase4.md §6.2): one company's lenders at a time,
 * by name. The Executive adds a lender, renames one, or switches one off (it is then no longer
 * offered for new loans, and the loans that name it keep it) or on again. While a company has no
 * lender in use, people type the lender's name when they record a loan. While a company's list is
 * read, and when it does not load, nothing is shown or changed.
 */
export function LendersScreen({
  companies,
  initialCompany,
  initial,
}: {
  companies: readonly Company[];
  initialCompany: number;
  initial: readonly LenderDto[];
}) {
  const t = useTranslations('loans.lenders');
  const list = useScopedList<number, readonly LenderDto[]>(initialCompany, initial, (entityId) =>
    listLenders({ entityId }),
  );
  const { scope: company, data: lenders } = list;
  const [editing, setEditing] = useState<LenderDto | 'new' | undefined>();
  const toggle = useCommand(updateLender, String(company));

  /** Shows a lender as it was saved, in its place by name, in the company it was saved for. */
  function show(saved: LenderDto) {
    list.update(saved.entityId, (all) =>
      [...all.filter((l) => l.id !== saved.id), saved].sort((a, b) =>
        a.name.localeCompare(b.name, 'en'),
      ),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {companies.length > 1 ? (
          <div className="w-full max-w-xs">
            <Field id="lenders-company" label={t('company')}>
              <Select
                value={String(company)}
                onChange={(e) => {
                  list.choose(Number(e.target.value));
                }}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}
        <Button
          className="self-start"
          disabled={lenders === undefined}
          onClick={() => {
            setEditing('new');
          }}
        >
          {t('add')}
        </Button>
      </div>
      <FailureMessage failure={toggle.failure} />
      {lenders === undefined ? (
        <ListWait
          failure={list.failure}
          boxId="lenders-company"
          onRetry={() => {
            list.choose(company);
          }}
        />
      ) : lenders.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <ul aria-label={t('caption')} className="border-border flex flex-col rounded-lg border">
          {lenders.map((lender) => (
            <li
              key={lender.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 border-t p-3 first:border-t-0"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium break-words">{lender.name}</span>
                <StatusBadge tone={lender.isActive ? 'success' : 'neutral'}>
                  {lender.isActive ? t('active') : t('inactive')}
                </StatusBadge>
              </span>
              <span className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('renameAria', { name: lender.name })}
                  onClick={() => {
                    setEditing(lender);
                  }}
                >
                  {t('renameLender')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  pending={toggle.pending}
                  aria-label={
                    lender.isActive
                      ? t('switchOffAria', { name: lender.name })
                      : t('switchOnAria', { name: lender.name })
                  }
                  onClick={() => {
                    toggle.run(
                      { entityId: company, lenderId: lender.id, isActive: !lender.isActive },
                      (saved) => {
                        toast.success(saved.isActive ? t('switchedOn') : t('switchedOff'));
                        show(saved);
                      },
                    );
                  }}
                >
                  {lender.isActive ? t('switchOff') : t('switchOn')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing === undefined ? null : (
        <LenderDialog
          entityId={company}
          lender={editing === 'new' ? undefined : editing}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={(saved, notice) => {
            setEditing(undefined);
            toast.success(notice);
            show(saved);
          }}
        />
      )}
    </div>
  );
}
