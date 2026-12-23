'use client';

import type { HolidayDto, HolidayListDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  toast,
  useFocusTargets,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRef, useState, type SyntheticEvent } from 'react';
import { listHolidays, setHoliday } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { companyName, useDayName, type CompanyOption } from './hr-text';
import { daysOffLeft } from './holiday-days';
import { isoDayOf } from './iso-day';

// The question before a holiday is removed loads when it is first asked.
const ConfirmDialog = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmDialog),
  { loading: () => null },
);

const GROUP = 'group';

const keyOf = (h: HolidayDto) => h.id ?? `${String(h.entityId)}-${h.date}`;

/** The holiday listed after `gone`, else the one before it: where the keyboard goes next. */
const beside = (all: readonly HolidayDto[], gone: HolidayDto) => {
  const at = all.findIndex((h) => keyOf(h) === keyOf(gone));
  return at === -1 ? undefined : (all[at + 1] ?? all[at - 1]);
};

/**
 * HR › Holidays (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02): one year's holidays of each
 * company and of the whole group, the days a leave request leaves out. HR names a holiday,
 * renames it or, once asked, takes the day off the list. None is filled in until HR-2.
 */
export function HolidaysScreen({
  initial,
  year,
  years,
  companies,
}: {
  initial: HolidayListDto;
  year: number;
  years: readonly number[];
  companies: readonly CompanyOption[];
}) {
  const t = useTranslations('hr.holidays');
  const common = useTranslations('common');
  const hr = useTranslations('hr');
  const dayName = useDayName();
  const [shown, setShown] = useState(year);
  const [holidays, setHolidays] = useState(initial.holidays);
  const [editing, setEditing] = useState<{ holiday: HolidayDto | undefined } | undefined>();
  const { load, pending: loading, failure } = useQuery<HolidayListDto>();
  // Whether the holidays held are the shown year's: a list that could not be read is not shown.
  const [answered, setAnswered] = useState(true);
  const [removing, setRemoving] = useState<HolidayDto | undefined>();
  const removed = useRef(false);
  const remove = useCommand(setHoliday, removing === undefined ? undefined : keyOf(removing));
  const addButton = useRef<HTMLButtonElement>(null);
  const rowButtons = useFocusTargets<string>();
  const removeButtons = useFocusTargets<string>();

  function reload(y = shown) {
    setAnswered(false);
    load(
      () => listHolidays({ year: y }),
      (list) => {
        setHolidays(list.holidays);
        setAnswered(true);
      },
    );
  }

  const where = (h: HolidayDto) =>
    h.entityId === null ? hr('wholeGroup') : companyName(companies, h.entityId);

  /** Whose day off stays when `h` goes, because another holiday is on the same day. */
  function stays(h: HolidayDto): string {
    const left = daysOffLeft(holidays, h);
    if (left.group) return t('removeDialog.groupStays');
    if (left.companyIds.length === 0) return t('removeDialog.effect');
    return `${t('removeDialog.effect')} ${t('removeDialog.companiesStay', {
      companies: new Intl.ListFormat('en-IN').format(
        left.companyIds.map((id) => companyName(companies, id)),
      ),
    })}`;
  }

  const columns: DataGridColumn<HolidayDto>[] = [
    {
      id: 'date',
      header: t('columns.date'),
      primary: true,
      cell: (h) => t('dateLine', { date: formatDate(h.date), day: dayName(isoDayOf(h.date)) }),
    },
    { id: 'name', header: t('columns.name'), cell: (h) => h.name ?? '' },
    { id: 'company', header: t('columns.company'), cell: where },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (h) => (
        <span className="flex justify-end gap-2">
          <Button
            ref={rowButtons.ref(keyOf(h))}
            variant="secondary"
            size="sm"
            aria-label={t('renameLabel', { date: formatDate(h.date) })}
            onClick={() => {
              setEditing({ holiday: h });
            }}
          >
            {t('rename')}
          </Button>
          <Button
            ref={removeButtons.ref(keyOf(h))}
            variant="ghost"
            size="sm"
            aria-label={t('removeLabel', { date: formatDate(h.date) })}
            onClick={() => {
              removed.current = false;
              setRemoving(h);
            }}
          >
            {t('remove')}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <Field id="holidays-year" label={t('year')} className="md:w-48">
          <Select
            value={String(shown)}
            onChange={(e) => {
              const next = Number(e.currentTarget.value);
              setShown(next);
              reload(next);
            }}
          >
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {String(y)}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          ref={addButton}
          onClick={() => {
            setEditing({ holiday: undefined });
          }}
        >
          {t('add')}
        </Button>
      </div>
      <FailureMessage failure={failure} />
      {answered || loading ? null : (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              reload();
            }}
          >
            {t('tryAgain')}
          </Button>
        </div>
      )}
      {answered || loading ? (
        <DataGrid
          caption={t('caption', { year: String(shown) })}
          columns={columns}
          rows={holidays}
          rowKey={keyOf}
          empty={<EmptyState message={t('empty')} />}
        />
      ) : null}
      {removing === undefined ? null : (
        <ConfirmDialog
          title={t('removeDialog.title')}
          submitLabel={t('removeDialog.submit')}
          cancelLabel={common('cancel')}
          closeLabel={common('close')}
          danger
          pending={remove.pending}
          failure={remove.failure}
          returnFocusTo={() => {
            const next = beside(holidays, removing);
            return removed.current
              ? [next === undefined ? undefined : rowButtons.get(keyOf(next)), addButton.current]
              : [removeButtons.get(keyOf(removing)), addButton.current];
          }}
          onConfirm={() => {
            remove.run({ entityId: removing.entityId, date: removing.date, name: null }, () => {
              removed.current = true;
              setRemoving(undefined);
              toast.success(t('removed'));
              reload();
            });
          }}
          onClose={() => {
            setRemoving(undefined);
          }}
        >
          {t('removeDialog.intro', {
            name: removing.name ?? '',
            date: formatDate(removing.date),
            who: removing.entityId === null ? 'group' : 'company',
            company: where(removing),
          })}{' '}
          {stays(removing)}
        </ConfirmDialog>
      )}
      {editing === undefined ? null : (
        <HolidayForm
          holiday={editing.holiday}
          companies={companies}
          returnFocusTo={() => [
            editing.holiday === undefined
              ? addButton.current
              : rowButtons.get(keyOf(editing.holiday)),
            addButton.current,
          ]}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={(saved) => {
            setEditing(undefined);
            const savedYear = Number(saved.date.slice(0, 4));
            setShown(savedYear);
            reload(savedYear);
          }}
        />
      )}
    </div>
  );
}

function HolidayForm({
  holiday,
  companies,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  holiday: HolidayDto | undefined;
  companies: readonly CompanyOption[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (holiday: HolidayDto) => void;
}) {
  const t = useTranslations('hr.holidays.form');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setHoliday);
  const { fieldError, formFailure } = useFieldFailure(failure, ['date', 'name']);
  const [problem, setProblem] = useState<'company' | 'date' | 'name' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const date = holiday?.date ?? formText(data, 'date');
    const name = formText(data, 'name');
    const company = holiday === undefined ? formText(data, 'company') : undefined;
    if (company === '') {
      setProblem('company');
      return;
    }
    if (date === '') {
      setProblem('date');
      return;
    }
    if (name.length === 0) {
      setProblem('name');
      return;
    }
    setProblem(undefined);
    const entityId =
      holiday !== undefined ? holiday.entityId : company === GROUP ? null : Number(company);
    run({ entityId, date, name }, (saved) => {
      toast.success(t('saved'));
      onSaved(saved);
    });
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
            <DialogTitle>
              {holiday === undefined
                ? t('addTitle')
                : t('renameTitle', { date: formatDate(holiday.date) })}
            </DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          {holiday === undefined ? (
            <>
              <Field
                id="holiday-company"
                label={t('company')}
                error={problem === 'company' ? t('companyMissing') : undefined}
              >
                <Select name="company" defaultValue="">
                  <option value="" disabled>
                    {t('companyChoose')}
                  </option>
                  {companies.map((c) => (
                    <option key={c.id ?? GROUP} value={c.id === null ? GROUP : String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id="holiday-date"
                label={t('date')}
                helper={t('dateHelper')}
                error={problem === 'date' ? t('dateMissing') : fieldError('date')}
              >
                <DateInput name="date" />
              </Field>
            </>
          ) : null}
          <Field
            id="holiday-name"
            label={t('name')}
            error={problem === 'name' ? t('nameMissing') : fieldError('name')}
          >
            <Input name="name" maxLength={120} defaultValue={holiday?.name ?? ''} />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
