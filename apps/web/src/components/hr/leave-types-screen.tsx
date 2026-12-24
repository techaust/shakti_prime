'use client';

import type { LeaveTypeDto, LeaveTypeListDto } from '@shakti/contracts';
import { Button, EmptyState, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { listLeaveTypes, setLeaveType } from '../../actions/hr';
import { FailureMessage } from '../screens/failure';
import { Page } from '../shell/page';
import { companyName, type CompanyOption } from './hr-text';
import { useBackToPlace, useFormAddress, useSettingRows } from './setting-lists';
import {
  FormComing,
  NotFresh,
  NotInUseFilter,
  RowActions,
  SettingName,
  SharedRowsNote,
  useFetchedForm,
} from './setting-parts';
import { useChangeOfUse } from './setting-use';

const LEAVE_TYPES = '/hr/leave-types';

const idOf = (type: LeaveTypeDto) => type.id;

/**
 * HR › Kinds of leave (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02): what people can ask for
 * in each company and in all of them, its days a year and whether it is paid. All of it is HR's to
 * enter (HR-2); nothing is filled in, and the product gives nobody any days by itself.
 */
export function LeaveTypesScreen({
  initial,
  companies,
  coversGroup,
  canChooseAll,
}: {
  /** Every kind the person may read, those not in use too. */
  initial: LeaveTypeListDto;
  companies: readonly CompanyOption[];
  coversGroup: boolean;
  /** Whether All companies is there to choose at the top. */
  canChooseAll: boolean;
}) {
  const t = useTranslations('hr.leaveTypes');
  const hr = useTranslations('hr');
  const setting = useTranslations('hr.settings');
  const common = useTranslations('common');
  const list = useSettingRows(
    initial.leaveTypes,
    () => listLeaveTypes({ includeArchived: true }),
    (answer: LeaveTypeListDto) => answer.leaveTypes,
    idOf,
  );
  const address = useFormAddress(LEAVE_TYPES);
  const changed = list.rows.find((type) => type.id === address.changing);
  const formOpen = address.adding || changed !== undefined;
  const form = useFetchedForm(
    () => import('./leave-type-form').then((m) => m.LeaveTypeForm),
    formOpen,
  );
  const [onlyNotInUse, setOnlyNotInUse] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  const places = useFocusTargets<string>();
  const backTo = useBackToPlace(!formOpen, places, main);
  const use = useChangeOfUse({
    action: setLeaveType,
    idOf,
    inUse: (type: LeaveTypeDto) => !type.archived,
    whole: (type, archived) => ({ ...type, archived }),
    onSaved: (saved) => {
      list.keep(saved);
      list.reload();
    },
    onAsk: list.reload,
    places,
    main,
    backTo,
  });

  const back = { href: LEAVE_TYPES, label: t('title') } as const;
  if (formOpen) {
    if (form.Form === undefined) {
      return (
        <FormComing
          title={
            changed === undefined
              ? t('form.addTitle')
              : t('form.changeTitle', { name: changed.name })
          }
          back={back}
          failed={form.failed}
          onRetry={form.retry}
        />
      );
    }
    return (
      <form.Form
        key={changed?.id ?? 'add'}
        type={changed}
        companies={companies}
        back={back}
        onClose={() => {
          if (changed === undefined) backTo();
          else backTo(changed.id);
          address.close();
        }}
        onSaved={(saved) => {
          list.keep(saved);
          backTo(saved.id);
          address.close();
          toast.success(t('form.saved'));
          list.reload();
        }}
      />
    );
  }

  const mayChange = (type: LeaveTypeDto) => type.entityId !== null || coversGroup;
  const notInUse = list.rows.filter((type) => type.archived);
  const showing = onlyNotInUse && notInUse.length > 0;
  const rows = showing ? notInUse : list.rows.filter((type) => !type.archived);
  return (
    <Page
      title={t('title')}
      description={
        <>
          {t('intro')}{' '}
          <Link
            href="/hr/people"
            className="text-accent-text whitespace-nowrap underline underline-offset-4"
          >
            {setting('openStaff')}
          </Link>
        </>
      }
      width="detail"
      primary={
        <Button ref={main} onClick={address.add}>
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <NotFresh failure={list.failure} pending={list.reading} onRetry={list.reload} />
        <FailureMessage failure={use.failure} />
        <NotInUseFilter count={notInUse.length} on={showing} onChange={setOnlyNotInUse} />
        {rows.length === 0 ? (
          <EmptyState
            title={t(notInUse.length === 0 ? 'emptyTitle' : 'noneInUseTitle')}
            message={t(notInUse.length === 0 ? 'empty' : 'noneInUse')}
            action={
              <Button variant="secondary" onClick={address.add}>
                {t('add')}
              </Button>
            }
          />
        ) : (
          <PlainTable
            caption={t(showing ? 'captionNotInUse' : 'caption')}
            rows={rows}
            rowKey={idOf}
            columns={[
              {
                id: 'name',
                header: t('columns.name'),
                primary: true,
                cell: (type) => (
                  <SettingName
                    name={type.name}
                    detail={
                      type.entityId === null
                        ? hr('wholeGroup')
                        : companyName(companies, type.entityId)
                    }
                    notInUse={type.archived}
                  />
                ),
              },
              {
                id: 'days',
                header: t('columns.days'),
                cell: (type) => (
                  <span className="flex flex-col gap-0.5">
                    <span className="tabular-nums">{hr('days', { count: type.daysPerYear })}</span>
                    <span className="text-text-muted text-body-dense">
                      {t(type.carriesForward ? 'carries' : 'carriesNot')}
                    </span>
                  </span>
                ),
              },
              {
                id: 'paid',
                header: t('columns.paid'),
                cell: (type) => t(type.paid ? 'paid' : 'unpaid'),
              },
            ]}
            actions={{
              label: common('rowActions', { name: t('title') }),
              cell: (type) =>
                mayChange(type) ? (
                  <RowActions
                    name={type.name}
                    label={setting('change')}
                    spoken={setting('changeLabel', { name: type.name })}
                    place={type.id}
                    places={places}
                    onPress={() => {
                      address.change(type.id);
                    }}
                    items={[use.item(type, rows)]}
                  />
                ) : null,
            }}
          />
        )}
        {rows.some((type) => !mayChange(type)) ? (
          <SharedRowsNote canChooseAll={canChooseAll} />
        ) : null}
      </div>
      {use.question(list.rows, rows, () => t('takeOutDetail'))}
    </Page>
  );
}
