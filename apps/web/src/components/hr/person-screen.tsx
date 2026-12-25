'use client';

import type {
  EmployeeSheetDto,
  LeaveBalanceDto,
  LeaveMovementRowDto,
  LeaveRequestRowDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  toast,
  useDeferredPart,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { formatDate, formatDateTime, formatPhone } from '../../screens/format';
import { leaveNotBack, PERSON_HEADING } from '../../screens/leaving';
import type { LeavingFacts } from '../leaving/left-question';
import { LeavesOn } from '../leaving/leaves-on';
import { useDialogPart } from '../screens/use-dialog-part';
import {
  companyName,
  LEAVE_STATE_TONE,
  useLeaveNote,
  useLeaveRequestStateText,
  useWeekdayText,
  type CompanyOption,
} from './hr-text';

// Its page's budget is small, so the form and each question load when they are first asked for. One
// that cannot be fetched says so, and the next press tries again.
const loadForm = () => import('./employee-form').then((m) => m.EmployeeFormDialog);
const loadAsk = () => import('./leave-request-form').then((m) => m.AskLeaveForPersonDialog);
const loadBalance = () => import('./balance-dialog').then((m) => m.BalanceDialog);
const loadLeft = () => import('../leaving/left-question').then((m) => m.LeftQuestion);
const loadReinstate = () =>
  import('../leaving/reinstate-question').then((m) => m.ReinstateQuestion);
const loadTakeBack = () => import('./take-back-dialog').then((m) => m.TakeBackDialog);
const loadCancelLeave = () => import('./cancel-leave-dialog').then((m) => m.CancelLeaveDialog);

type Open = 'edit' | 'ask' | 'left' | 'balance' | 'back';

/**
 * A person's page (docs/03-roadmap-appendix/phase5.md §5, PRD HR-01 and HR-02): their details,
 * shift and manager, each leave balance, and their newest requests and balance changes. HR edits
 * the record, records the day the person left or puts them back on the staff list, grants or
 * corrects leave and asks for leave for the person, who may have no sign-in of their own. A waiting request is taken back, and approved leave
 * cancelled whole or in part, by whoever the read says may.
 */
export function PersonScreen({
  sheet,
  companies,
  canEdit,
  leaving,
}: {
  sheet: EmployeeSheetDto;
  companies: readonly CompanyOption[];
  canEdit: boolean;
  /** What HR's question before *Mark as left* says; given to whoever keeps the staff list. */
  leaving?: LeavingFacts | undefined;
}) {
  const t = useTranslations('hr.person');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const router = useRouter();
  const weekdays = useWeekdayText();
  const stateText = useLeaveRequestStateText();
  const noteOf = useLeaveNote();
  const [open, setOpen] = useState<Open | undefined>();
  const [leave, setLeave] = useState<LeaveRequestRowDto | undefined>();
  const [asked, setAsked] = useState<string | undefined>();
  const form = useDialogPart(loadForm);
  const askFor = useDialogPart(loadAsk);
  const balance = useDialogPart(loadBalance);
  const left = useDialogPart(loadLeft);
  const reinstate = useDialogPart(loadReinstate);
  const takeBack = useDeferredPart(loadTakeBack);
  const cancelLeave = useDeferredPart(loadCancelLeave);
  const [TakeBackDialog, setTakeBackDialog] =
    useState<ComponentType<ComponentProps<Awaited<ReturnType<typeof loadTakeBack>>>>>();
  const [CancelLeaveDialog, setCancelLeaveDialog] =
    useState<ComponentType<ComponentProps<Awaited<ReturnType<typeof loadCancelLeave>>>>>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const putBack = useRef<HTMLButtonElement | null>(null);
  const requestsHeading = useRef<HTMLHeadingElement | null>(null);
  /** The leave's own button goes with the leave, once the page has read itself again. */
  const actionGone = useRef(false);
  /** The button pressed goes once the page has read itself again, as another day may have passed. */
  const leavingChanged = useRef(false);
  const { employee, shift } = sheet;
  useEffect(() => {
    if (!leavingChanged.current) return;
    leavingChanged.current = false;
    const held = document.activeElement;
    if (held !== null && held !== document.body) return;
    (putBack.current ?? document.getElementById(PERSON_HEADING))?.focus();
  }, [employee.active, employee.leftOn]);
  const editable = canEdit && employee.active;
  const companyNames = Object.fromEntries(
    companies.flatMap((c) => (c.id === null ? [] : [[c.id, c.name]])),
  ) as Record<number, string>;

  const ask = (what: Open, button: HTMLButtonElement) => {
    opener.current = button;
    setOpen(what);
  };
  const close = () => {
    setOpen(undefined);
  };
  const saved = () => {
    setOpen(undefined);
    router.refresh();
  };
  const leavingSaved = () => {
    leavingChanged.current = true;
    saved();
  };
  const closeLeave = () => {
    setLeave(undefined);
  };
  const leaveSaved = (whole: boolean) => {
    actionGone.current = whole;
    setLeave(undefined);
    router.refresh();
  };
  const askLeave = (request: LeaveRequestRowDto, button: HTMLButtonElement) => {
    opener.current = button;
    actionGone.current = false;
    setAsked(request.id);
    const failed = () => {
      toast.error(common('openFailed'));
    };
    if (request.canTakeBack) {
      takeBack.request(
        [button],
        (part) => {
          setTakeBackDialog(() => part);
          setLeave(request);
        },
        failed,
      );
      return;
    }
    cancelLeave.request(
      [button],
      (part) => {
        setCancelLeaveDialog(() => part);
        setLeave(request);
      },
      failed,
    );
  };
  const returnFocusTo: ReturnFocusTo = () => [
    opener.current,
    putBack.current,
    requestsHeading.current,
  ];
  const returnLeaveFocusTo: ReturnFocusTo = () =>
    actionGone.current ? [requestsHeading.current] : [opener.current, requestsHeading.current];

  const details: [string, ReactNode][] = [
    // The phone is HR's alone: the page shows it only when the read carries it (review finding 2).
    ...(sheet.phoneShown
      ? [
          [t('phone'), employee.phone === null ? hr('none') : formatPhone(employee.phone)] as [
            string,
            ReactNode,
          ],
        ]
      : []),
    [t('company'), companyName(companies, employee.entityId)],
    [
      t('status'),
      <StatusBadge
        key="status"
        tone={!employee.active ? 'neutral' : employee.leftOn === null ? 'success' : 'warning'}
      >
        {employee.active
          ? employee.leftOn === null
            ? hr('onStaff')
            : hr('leavesOn', { date: formatDate(employee.leftOn) })
          : t('leftOn', { date: formatDate(employee.leftOn ?? employee.joinedOn) })}
      </StatusBadge>,
    ],
    [t('manager'), sheet.managerName ?? hr('none')],
    [
      t('shift'),
      shift === null
        ? hr('none')
        : t('shiftLine', {
            name: shift.name,
            start: shift.startTime,
            end: shift.endTime,
            daysOff: weekdays(shift.weeklyOffDays),
          }),
    ],
    [t('office'), employee.office ?? hr('none')],
    [t('joinedOn'), formatDate(employee.joinedOn)],
    [t('signsIn'), employee.userId === null ? hr('no') : hr('yes')],
  ];

  const balanceColumns: DataGridColumn<LeaveBalanceDto>[] = [
    { id: 'type', header: t('columns.leaveType'), primary: true, cell: (b) => b.leaveTypeName },
    {
      id: 'days',
      header: t('columns.days'),
      numeric: true,
      cell: (b) => hr('days', { count: b.days }),
    },
  ];
  const leaveAction = (r: LeaveRequestRowDto) =>
    r.canTakeBack || r.canCancel ? (
      <Button
        variant="ghost"
        size="sm"
        aria-label={t(r.canTakeBack ? 'takeBackLabel' : 'cancelLeaveLabel', {
          from: formatDate(r.fromDate),
        })}
        pending={asked === r.id && (takeBack.pending || cancelLeave.pending)}
        onClick={(e) => {
          askLeave(r, e.currentTarget);
        }}
      >
        {r.canTakeBack ? t('takeBack') : t('cancelLeave')}
      </Button>
    ) : null;
  const requestColumns: DataGridColumn<LeaveRequestRowDto>[] = [
    {
      id: 'dates',
      header: t('columns.dates'),
      primary: true,
      cell: (r) => (
        <span className="whitespace-nowrap">
          {hr('span', { from: formatDate(r.fromDate), to: formatDate(r.toDate) })}
        </span>
      ),
    },
    { id: 'type', header: t('columns.leaveType'), cell: (r) => r.leaveTypeName },
    {
      id: 'days',
      header: t('columns.days'),
      numeric: true,
      cell: (r) => <span className="whitespace-nowrap">{hr('days', { count: r.days })}</span>,
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) => <StatusBadge tone={LEAVE_STATE_TONE[r.state]}>{stateText(r)}</StatusBadge>,
    },
    { id: 'note', header: t('columns.note'), cell: noteOf },
    ...(sheet.requests.some((r) => r.canTakeBack || r.canCancel)
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('columns.actions')}</span>,
            align: 'end' as const,
            cell: leaveAction,
          },
        ]
      : []),
  ];
  const movementColumns: DataGridColumn<LeaveMovementRowDto>[] = [
    {
      id: 'when',
      header: t('columns.when'),
      primary: true,
      cell: (m) => formatDateTime(m.createdAt),
    },
    { id: 'type', header: t('columns.leaveType'), cell: (m) => m.leaveTypeName },
    { id: 'kind', header: t('columns.change'), cell: (m) => hr(`movement.${m.kind}`) },
    {
      id: 'days',
      header: t('columns.days'),
      numeric: true,
      cell: (m) => hr('signedDays', { count: m.days }),
    },
    { id: 'reason', header: t('columns.reason'), cell: (m) => m.reason ?? '' },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {editable && employee.leftOn !== null ? (
        <LeavesOn
          employeeId={employee.id}
          name={employee.name}
          leftOn={employee.leftOn}
          onDone={leavingSaved}
        />
      ) : null}
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            pending={form.pending}
            onClick={({ currentTarget: button }) => {
              form.ask(button, () => {
                ask('edit', button);
              });
            }}
          >
            {t('edit')}
          </Button>
          <Button
            variant="secondary"
            pending={askFor.pending}
            onClick={({ currentTarget: button }) => {
              askFor.ask(button, () => {
                ask('ask', button);
              });
            }}
          >
            {t('askLeave')}
          </Button>
          <Button
            variant="secondary"
            pending={balance.pending}
            onClick={({ currentTarget: button }) => {
              balance.ask(button, () => {
                ask('balance', button);
              });
            }}
          >
            {t('changeBalance')}
          </Button>
          <Button
            variant="ghost"
            pending={left.pending}
            onClick={({ currentTarget: button }) => {
              left.ask(button, () => {
                ask('left', button);
              });
            }}
          >
            {t(employee.leftOn === null ? 'markLeft' : 'changeLastDay')}
          </Button>
        </div>
      ) : canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button
            ref={putBack}
            variant="secondary"
            pending={reinstate.pending}
            onClick={({ currentTarget: button }) => {
              reinstate.ask(button, () => {
                ask('back', button);
              });
            }}
          >
            {t('putBack')}
          </Button>
        </div>
      ) : null}
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section className="flex flex-col gap-2" aria-labelledby="person-balances">
        <h2 id="person-balances" className="text-lg font-semibold">
          {t('balances')}
        </h2>
        <DataGrid
          caption={t('balancesCaption')}
          columns={balanceColumns}
          rows={sheet.balances}
          rowKey={(b) => b.leaveTypeId}
          empty={<EmptyState message={t('noLeaveTypes')} />}
        />
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="person-requests">
        <h2
          ref={requestsHeading}
          id="person-requests"
          tabIndex={-1}
          className="text-lg font-semibold"
        >
          {t('requests')}
        </h2>
        <DataGrid
          caption={t('requestsCaption')}
          columns={requestColumns}
          rows={sheet.requests}
          rowKey={(r) => r.id}
          empty={<EmptyState message={t('noRequests')} />}
        />
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="person-movements">
        <h2 id="person-movements" className="text-lg font-semibold">
          {t('movements')}
        </h2>
        <DataGrid
          caption={t('movementsCaption')}
          columns={movementColumns}
          rows={sheet.movements}
          rowKey={(m) => m.id}
          empty={<EmptyState message={t('noMovements')} />}
        />
      </section>
      {leave?.canTakeBack === true && TakeBackDialog !== undefined ? (
        <TakeBackDialog
          request={leave}
          returnFocusTo={returnLeaveFocusTo}
          onClose={closeLeave}
          onSaved={() => {
            leaveSaved(true);
          }}
        />
      ) : null}
      {leave?.canTakeBack === false && CancelLeaveDialog !== undefined ? (
        <CancelLeaveDialog
          request={leave}
          readers={{ person: employee.userId !== null, manager: employee.managerId !== null }}
          returnFocusTo={returnLeaveFocusTo}
          onClose={closeLeave}
          onSaved={leaveSaved}
        />
      ) : null}
      {open === 'edit' && form.Part !== undefined ? (
        <form.Part
          employee={employee}
          saved={{ shiftName: shift?.name ?? null, managerName: sheet.managerName }}
          companies={companies}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : open === 'ask' && askFor.Part !== undefined ? (
        <askFor.Part
          employeeId={employee.id}
          name={employee.name}
          types={sheet.leaveTypes}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : open === 'left' && left.Part !== undefined ? (
        <left.Part
          employeeId={employee.id}
          name={employee.name}
          leftOn={employee.leftOn}
          facts={leaving ?? { leaving: undefined, closesItself: false, standing: undefined }}
          companies={companyNames}
          returnFocusTo={returnFocusTo}
          linking={form.pending}
          onLinkSignIn={(button) => {
            form.ask(button, () => {
              setOpen('edit');
            });
          }}
          onClose={close}
          onDone={leavingSaved}
        />
      ) : open === 'back' && reinstate.Part !== undefined ? (
        <reinstate.Part
          employeeId={employee.id}
          name={employee.name}
          leftOn={employee.leftOn}
          leaveNotBack={
            employee.leftOn === null ? [] : leaveNotBack(sheet.requests, employee.leftOn)
          }
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={leavingSaved}
        />
      ) : open === 'balance' && balance.Part !== undefined ? (
        <balance.Part
          employeeId={employee.id}
          name={employee.name}
          balances={sheet.balances}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}
