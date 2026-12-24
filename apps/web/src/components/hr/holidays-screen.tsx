'use client';

import type { HolidayDto, HolidayListDto } from '@shakti/contracts';
import { Button, EmptyState, toast, useFocusTargets } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { listHolidays, setHoliday } from '../../actions/hr';
import { useErrorWords } from '../../i18n/use-error-words';
import { dayWithName } from '../../screens/calendar-days';
import { holidayOrder } from '../../screens/holidays';
import { istToday } from '../../screens/ist';
import { useCommand } from '../screens/use-command';
import { ListFilters } from '../shell/list-filters';
import { Page } from '../shell/page';
import { daysOffLeft } from './holiday-days';
import { companyName, type CompanyOption } from './hr-text';
import {
  besideRow,
  useBackToPlace,
  useFormAddress,
  useRowQuestion,
  useSettingRows,
} from './setting-lists';
import { FormComing, NotFresh, RowActions, SharedRowsNote, useFetchedForm } from './setting-parts';
import { SettingTable } from './setting-table';

const HOLIDAYS = '/hr/holidays';

const idOf = (h: HolidayDto) => h.id ?? `${String(h.entityId)}-${h.date}`;

/** Several names in one sentence: "Holi, Diwali and Eid". */
const all = new Intl.ListFormat('en-IN');

/** The weekday and the date in one line; on a card at twice the text, the date under the weekday. */
function DayOff({ day }: { day: string }) {
  const [weekday, date] = dayWithName(day).split(' ');
  return (
    <span className="@md:whitespace-nowrap">
      {weekday} <span className="inline-block">{date}</span>
    </span>
  );
}

/** The year whose holidays the page shows, in the address: this year is the page's own. */
export function HolidayYears({ year, thisYear }: { year: number; thisYear: number }) {
  const t = useTranslations('hr.holidays');
  const others = new Set([thisYear - 1, thisYear + 1, year]);
  others.delete(thisYear);
  return (
    <ListFilters
      label={t('find')}
      filters={[
        {
          param: 'year',
          label: t('year'),
          all: t('thisYear', { year: String(thisYear) }),
          options: [...others]
            .sort((a, b) => a - b)
            .map((y) => ({ value: String(y), label: String(y) })),
        },
      ]}
    />
  );
}

/**
 * HR › Holidays (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02): a year's holidays of each
 * company and of the whole group, the next one first. HR adds the year's list, renames a day or,
 * once asked, takes it off the list. None is filled in until HR-2.
 */
export function HolidaysScreen({
  initial,
  year,
  now,
  companies,
  coversGroup,
  canChooseAll,
}: {
  initial: HolidayListDto;
  year: number;
  /** The moment the page was read, by which a day is past. */
  now: string;
  companies: readonly CompanyOption[];
  coversGroup: boolean;
  /** Whether All companies is there to choose at the top. */
  canChooseAll: boolean;
}) {
  const t = useTranslations('hr.holidays');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const router = useRouter();
  const at = new Date(now);
  const today = istToday(at);
  const thisYear = Number(today.slice(0, 4));
  const hrefOf = (y: number): Route =>
    y === thisYear ? HOLIDAYS : (`${HOLIDAYS}?year=${String(y)}` as Route);
  const list = useSettingRows(
    initial.holidays,
    () => listHolidays({ year }),
    (answer: HolidayListDto) => answer.holidays,
    idOf,
  );
  const address = useFormAddress(hrefOf(year));
  const mayChange = (h: HolidayDto) => h.entityId !== null || coversGroup;
  // An address kept from before may name a holiday that is not to be changed here: it opens no form.
  const inList = list.rows.find((h) => idOf(h) === address.changing && mayChange(h));
  // One another removed while its form is open keeps the form, which says that nothing was saved.
  const [opened, setOpened] = useState<HolidayDto>();
  const changed =
    inList ?? (opened !== undefined && idOf(opened) === address.changing ? opened : undefined);
  const formOpen = address.adding || changed !== undefined;
  const form = useFetchedForm(() => import('./holiday-form').then((m) => m.HolidayForm), formOpen);
  const main = useRef<HTMLButtonElement>(null);
  const places = useFocusTargets<string>();
  const backTo = useBackToPlace(
    !formOpen ? undefined : changed === undefined ? null : idOf(changed),
    places,
    main,
  );
  // A holiday saved in another year is found on that year's page.
  useEffect(() => {
    const saved = window.location.hash.slice(1);
    if (saved !== '') places.get(saved)[0]?.focus();
  }, [places]);

  // The question keeps the holiday it was asked about: another person may have removed it.
  const question = useRowQuestion(places, main);
  const [askedOf, setAskedOf] = useState<HolidayDto>();
  const remove = useCommand(setHoliday, question.opening);
  const words = useErrorWords(remove.failure?.error);

  const whoText = (h: Pick<HolidayDto, 'entityId'>) =>
    h.entityId === null ? hr('wholeGroup') : companyName(companies, h.entityId);

  const back = { href: hrefOf(year), label: t('title') };
  if (formOpen) {
    if (form.Form === undefined) {
      return (
        <FormComing
          title={
            changed === undefined
              ? t('form.addTitle')
              : t('form.renameTitle', { name: changed.name ?? '' })
          }
          back={back}
          failed={form.failed}
          onRetry={form.retry}
        />
      );
    }
    return (
      <form.Form
        key={changed === undefined ? 'add' : idOf(changed)}
        holiday={changed}
        year={year}
        today={today}
        holidays={list.rows}
        companies={companies}
        back={back}
        onClose={() => {
          address.close();
        }}
        onChangedMeanwhile={() => {
          setOpened(changed);
          list.reload();
        }}
        onSaved={(saved, another) => {
          toast.success(t('form.saved'));
          const savedYear = Number(saved.date.slice(0, 4));
          if (savedYear === year) list.keep(saved);
          if (another) return;
          if (savedYear !== year) {
            router.replace(`${hrefOf(savedYear)}#${idOf(saved)}` as Route);
            return;
          }
          backTo(idOf(saved));
          address.close(list.reload);
        }}
      />
    );
  }

  const order = holidayOrder(list.rows, year, at);
  const shown = [...order.toCome, ...order.earlier];
  const asked = shown.find((h) => idOf(h) === question.id) ?? askedOf;

  /** Whose day off stays when a holiday goes, because another one is on the same day. */
  function stays(h: HolidayDto): string {
    const left = daysOffLeft(list.rows, h);
    if (left.group) return t('removeDialog.groupStays');
    if (left.companyIds.length === 0) return t('removeDialog.effect');
    return `${t('removeDialog.effect')} ${t('removeDialog.companiesStay', {
      companies: all.format(left.companyIds.map((id) => companyName(companies, id))),
    })}`;
  }

  /** The names of the next day off; a company's says whose it is, where there are several. */
  const nextNames = all.format(
    order.next.map((h) =>
      h.entityId === null || companies.length === 1
        ? (h.name ?? '')
        : t('nameFor', { name: h.name ?? '', who: whoText(h) }),
    ),
  );
  const next = order.next[0];

  const table = (rows: readonly HolidayDto[], caption: string) => (
    <SettingTable
      caption={caption}
      rows={rows}
      idOf={idOf}
      columns={[
        {
          id: 'day',
          header: t('columns.day'),
          numeric: true,
          cell: (h) => <DayOff day={h.date} />,
        },
        {
          id: 'name',
          header: t('columns.name'),
          primary: true,
          cell: (h) => <span className="font-semibold">{h.name}</span>,
        },
        { id: 'who', header: t('columns.who'), cell: whoText },
      ]}
      title={t('title')}
      buttons={(h) =>
        mayChange(h) ? (
          <RowActions
            name={h.name ?? ''}
            label={t('rename')}
            spoken={t('renameLabel', { name: h.name ?? '' })}
            place={idOf(h)}
            places={places}
            onPress={() => {
              address.change(idOf(h));
            }}
            items={[
              {
                id: 'remove',
                label: t('remove'),
                serious: true,
                onSelect: () => {
                  setAskedOf(h);
                  question.ask(idOf(h));
                  list.reload();
                },
              },
            ]}
          />
        ) : null
      }
    />
  );

  return (
    <Page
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
        <HolidayYears year={year} thisYear={thisYear} />
        <NotFresh failure={list.failure} pending={list.reading} onRetry={list.reload} />
        {next === undefined ? null : (
          <p className="text-h3">
            {next.date === today
              ? t('today', { names: nextNames })
              : t.rich('next', {
                  names: nextNames,
                  day: dayWithName(next.date, 'long'),
                  date: (day) => <span className="whitespace-nowrap">{day}</span>,
                })}
          </p>
        )}
        {shown.length === 0 ? (
          <EmptyState
            title={t('emptyTitle', { year: String(year) })}
            message={t('empty')}
            action={
              <Button variant="secondary" onClick={address.add}>
                {t('add')}
              </Button>
            }
          />
        ) : order.toCome.length === 0 ? (
          <p className="text-text-muted">{t('noneLeft')}</p>
        ) : (
          table(
            order.toCome,
            t(year === thisYear ? 'captionToCome' : 'caption', { year: String(year) }),
          )
        )}
        {order.earlier.length === 0 ? null : (
          <Fold title={t('earlier')} count={order.earlier.length}>
            {table(order.earlier, t('captionEarlier', { year: String(year) }))}
          </Fold>
        )}
        {shown.some((h) => !mayChange(h)) ? <SharedRowsNote canChooseAll={canChooseAll} /> : null}
      </div>
      <Question
        open={question.id !== undefined && asked !== undefined}
        onOpenChange={(open) => {
          if (!open) question.close();
        }}
        serious
        title={t('removeDialog.title', { name: asked?.name ?? '' })}
        detail={
          asked === undefined
            ? null
            : `${t('removeDialog.intro', {
                name: asked.name ?? '',
                date: dayWithName(asked.date, 'long'),
                who: asked.entityId === null ? 'group' : 'company',
                company: whoText(asked),
              })} ${stays(asked)}`
        }
        confirmLabel={t('removeDialog.submit')}
        keepLabel={t('removeDialog.keep')}
        pending={remove.pending}
        error={
          remove.failure === undefined
            ? undefined
            : words(remove.failure.error, { reference: remove.failure.reference })
        }
        onConfirm={() => {
          if (asked === undefined) return;
          const beside = besideRow(shown, idOf(asked), idOf);
          remove.run(
            {
              entityId: asked.entityId,
              date: asked.date,
              name: null,
              expectedUpdatedAt: asked.updatedAt,
            },
            () => {
              question.done(beside);
              toast.success(t('removed'));
              list.drop(idOf(asked));
              list.reload();
            },
            // Somebody changed it meanwhile: the question says so, over the list as it is now.
            { onFailed: list.reload },
          );
        }}
        returnFocusTo={question.returnFocusTo}
        failed={common('openFailed')}
      />
    </Page>
  );
}
