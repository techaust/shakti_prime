'use client';

import type { ShiftDto, ShiftListDto, ShiftPeopleDto } from '@shakti/contracts';
import { Button, cn, EmptyState, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { countShiftPeople, listShifts, setShift } from '../../actions/hr';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';
import { companyName, useWeekdayText, type CompanyOption } from './hr-text';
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
import { SettingTable } from './setting-table';
import { useChangeOfUse } from './setting-use';

const SHIFTS = '/hr/shifts';

/** The working day a new shift starts from: HR-1's answer (`WORKSHOP_DEFAULTS.hr`). */
export interface ShiftStart {
  startTime: string;
  endTime: string;
  lunchMinutes: number;
  graceMinutes: number;
}

const idOf = (shift: ShiftDto) => shift.id;

/**
 * HR › Shifts (docs/03-roadmap-appendix/phase5.md §5, PRD HR-01): the working patterns of each
 * company and of the whole group, with how many people work each, since a change touches all of
 * them at once. HR adds and changes them, and takes one out of use once asked.
 */
export function ShiftsScreen({
  initial,
  people: firstPeople,
  companies,
  coversGroup,
  canChooseAll,
  start,
}: {
  /** Every shift the person may read, those not in use too. */
  initial: ShiftListDto;
  /** How many people work each; undefined when it could not be counted. */
  people: ShiftPeopleDto | undefined;
  /** Where a new shift may belong: every company (`id` null) first when the request covers it. */
  companies: readonly CompanyOption[];
  coversGroup: boolean;
  /** Whether All companies is there to choose at the top. */
  canChooseAll: boolean;
  start: ShiftStart;
}) {
  const t = useTranslations('hr.shifts');
  const hr = useTranslations('hr');
  const setting = useTranslations('hr.settings');
  const weekdays = useWeekdayText();
  const list = useSettingRows(
    initial.shifts,
    () => listShifts({ includeArchived: true }),
    (answer: ShiftListDto) => answer.shifts,
    idOf,
  );
  const [people, setPeople] = useState(firstPeople);
  const count = useQuery<ShiftPeopleDto>();
  const address = useFormAddress(SHIFTS);
  const mayChange = (shift: ShiftDto) => shift.entityId !== null || coversGroup;
  // An address kept from before may name a row that is not to be changed here: it opens no form.
  const changed = list.rows.find((shift) => shift.id === address.changing && mayChange(shift));
  const formOpen = address.adding || changed !== undefined;
  const form = useFetchedForm(() => import('./shift-form').then((m) => m.ShiftForm), formOpen);
  const [onlyNotInUse, setOnlyNotInUse] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  const places = useFocusTargets<string>();
  const backTo = useBackToPlace(formOpen ? (changed?.id ?? null) : undefined, places, main);

  function reload() {
    list.reload();
    count.load(countShiftPeople, setPeople);
  }

  const use = useChangeOfUse({
    action: setShift,
    idOf,
    inUse: (shift: ShiftDto) => !shift.archived,
    whole: ({ updatedAt, ...shift }, archived) => ({
      ...shift,
      archived,
      expectedUpdatedAt: updatedAt,
    }),
    list,
    onSaved: (saved) => {
      list.keep(saved);
      reload();
    },
    onAsk: () => {
      count.load(countShiftPeople, setPeople);
    },
    places,
    main,
    backTo,
  });

  const workedBy = (shift: ShiftDto) =>
    people?.shifts.find((counted) => counted.shiftId === shift.id)?.people;

  const back = { href: SHIFTS, label: t('title') } as const;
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
        shift={changed}
        people={changed === undefined ? undefined : workedBy(changed)}
        companies={companies}
        start={start}
        back={back}
        onClose={() => {
          address.close();
        }}
        onChangedMeanwhile={reload}
        onSaved={(saved) => {
          list.keep(saved);
          backTo(saved.id);
          address.close(reload);
          toast.success(t('form.saved'));
        }}
      />
    );
  }

  const notInUse = list.rows.filter((shift) => shift.archived);
  const showing = onlyNotInUse && notInUse.length > 0;
  const rows = showing ? notInUse : list.rows.filter((shift) => !shift.archived);
  const only = companies.length === 1 ? companies[0]?.name : undefined;

  /** How many people work a shift, never a nought for a count that is not there. */
  function peopleText(shift: ShiftDto): string {
    const counted = workedBy(shift);
    if (counted === undefined) return t('people.notCounted');
    if (counted === 0) return t('people.nobody');
    return shift.entityId === null && !coversGroup && only !== undefined
      ? t('people.of', { count: counted, company: only })
      : t('people.count', { count: counted });
  }

  const without = people?.withoutShift ?? 0;
  return (
    <PageLayout
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        <Button ref={main} onClick={address.add}>
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <NotFresh failure={list.failure} pending={list.reading || count.pending} onRetry={reload} />
        <FailureMessage failure={use.failure} />
        <NotInUseFilter count={notInUse.length} on={showing} onChange={setOnlyNotInUse} />
        {rows.length === 0 ? (
          <EmptyState
            title={t(notInUse.length === 0 ? 'emptyTitle' : 'noneInUseTitle')}
            message={t(notInUse.length === 0 ? 'empty' : 'noneInUse', {
              start: start.startTime,
              end: start.endTime,
            })}
            action={
              <Button variant="secondary" onClick={address.add}>
                {t('add')}
              </Button>
            }
          />
        ) : (
          <SettingTable
            caption={t(showing ? 'captionNotInUse' : 'caption')}
            rows={rows}
            idOf={idOf}
            columns={[
              {
                id: 'name',
                header: t('columns.name'),
                primary: true,
                cell: (shift) => (
                  <SettingName
                    name={shift.name}
                    detail={
                      shift.entityId === null
                        ? hr('wholeGroup')
                        : companyName(companies, shift.entityId)
                    }
                    notInUse={shift.archived}
                  />
                ),
              },
              {
                id: 'hours',
                header: t('columns.hours'),
                phonePlace: 'own',
                phoneLabel: null,
                cell: (shift) => (
                  <span className="flex flex-col gap-0.5">
                    <span className="tabular-nums">
                      {t('hours', { start: shift.startTime, end: shift.endTime })}
                    </span>
                    <span className="text-text-muted text-body-dense">
                      {t('hoursMore', { lunch: shift.lunchMinutes, grace: shift.graceMinutes })}
                    </span>
                  </span>
                ),
              },
              {
                id: 'off',
                header: t('columns.daysOff'),
                cell: (shift) => weekdays(shift.weeklyOffDays),
              },
              {
                id: 'people',
                header: t('columns.people'),
                // The figure a person looks for: how many a change to this shift touches.
                phonePlace: 'end',
                phoneLabel: null,
                cell: (shift) => (
                  <span
                    className={cn(
                      workedBy(shift) === undefined && 'text-text-muted',
                      // With one company it can say whose people they are, which may wrap.
                      only === undefined && 'whitespace-nowrap',
                    )}
                  >
                    {peopleText(shift)}
                  </span>
                ),
              },
            ]}
            title={t('title')}
            buttons={(shift) =>
              mayChange(shift) ? (
                <RowActions
                  name={shift.name}
                  label={setting('change')}
                  spoken={setting('changeLabel', { name: shift.name })}
                  place={shift.id}
                  places={places}
                  onPress={() => {
                    address.change(shift.id);
                  }}
                  items={[use.item(shift, rows)]}
                />
              ) : null
            }
          />
        )}
        {rows.some((shift) => !mayChange(shift)) ? (
          <SharedRowsNote canChooseAll={canChooseAll} />
        ) : null}
        {without === 0 ? null : (
          <p className="text-text-muted max-w-form">
            {t('withoutShift', { count: without, start: start.startTime, end: start.endTime })}{' '}
            <Link href="/hr/people" className="text-accent-text underline underline-offset-4">
              {setting('openStaff')}
            </Link>
          </p>
        )}
      </div>
      {use.question(list.rows, rows, (shift) => {
        const counted = workedBy(shift);
        return counted === undefined
          ? t('takeOut.notCounted')
          : t('takeOut.detail', { count: counted });
      })}
    </PageLayout>
  );
}
