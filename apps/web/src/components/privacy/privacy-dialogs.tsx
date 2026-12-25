'use client';

import type {
  IncidentPhoneDto,
  PrivacyContactDto,
  PrivacyErasure,
  PrivacyIncidentParty,
  PrivacyItemsDto,
  PrivacyJoinedCustomers,
  PrivacyRequestDto,
  PrivacyRequestKind,
  PrivacySubjectKind,
  PrivacySubjectMatchDto,
} from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useFormatter, useTranslations } from 'next-intl';
import { useState, type ChangeEvent, type ReactNode, type SyntheticEvent } from 'react';
import {
  answerPrivacyRequest,
  closePrivacyIncident,
  erasePrivacyRequest,
  findPrivacySubjects,
  logPrivacyRequest,
  notePrivacyIncident,
  notifyPrivacyIncident,
  recordPrivacyIncident,
  refusePrivacyRequest,
  setPrivacyContact,
} from '../../actions/privacy';
import { PRIVACY_REQUEST_KINDS, PRIVACY_SUBJECT_KINDS } from '../../screens/contract-values';
import { localFromIso } from '../../screens/customers';
import { instantFromLocal } from '../../screens/privacy';
import { formatDateTime, formatPhone } from '../../screens/format';
import { istToday } from '../../screens/ist';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import type { Chosen } from './erasure-choices';
import type { EraseQuestion } from './erasure-section';
import { useAnswerDraft } from './use-answer-draft';
import { usePrivacyText } from './use-privacy-text';
import { useSubjectText } from './use-subject-text';

/** A dialog of Admin › Privacy, opened from a button and closed back to it. */
function Frame({
  returnFocusTo,
  onClose,
  children,
}: {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Footer({
  pending,
  submit,
  onClose,
  danger = false,
}: {
  pending: boolean;
  submit: string;
  onClose: () => void;
  danger?: boolean;
}) {
  const common = useTranslations('common');
  return (
    <DialogFooter>
      <Button variant="secondary" onClick={onClose}>
        {common('cancel')}
      </Button>
      <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
        {submit}
      </Button>
    </DialogFooter>
  );
}

interface DialogProps {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Log a case as it reached the company: what the person asks for, who they are (found among the
 * company's leads, its customers' people or its staff), the day it arrived and what they asked.
 */
export function LogCaseDialog({
  entityId,
  returnFocusTo,
  onClose,
  onLogged,
}: Omit<DialogProps, 'onSaved'> & { entityId: number; onLogged: (id: string) => void }) {
  const t = useTranslations('privacy.dialogs');
  const text = usePrivacyText();
  const { run, pending, failure } = useCommand(logPrivacyRequest);
  const finder = useQuery<{ items: PrivacySubjectMatchDto[] }>();
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'kind',
    'subject',
    'receivedOn',
    'details',
  ]);
  const [subjectKind, setSubjectKind] = useState<PrivacySubjectKind>('contact');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<PrivacySubjectMatchDto[] | undefined>();
  const [chosen, setChosen] = useState('');
  const [problem, setProblem] = useState<'subject' | 'details' | 'day' | undefined>();

  function find() {
    if (query.trim().length < 2) return;
    finder.load(
      () => findPrivacySubjects({ entityId, kind: subjectKind, q: query.trim() }),
      (found) => {
        setMatches(found.items);
        setChosen(found.items.length === 1 ? (found.items[0]?.id ?? '') : '');
      },
    );
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const details = formText(data, 'details');
    const receivedOn = formText(data, 'receivedOn');
    if (chosen === '') {
      setProblem('subject');
      return;
    }
    if (receivedOn === '') {
      setProblem('day');
      return;
    }
    if (details.length < 3 || details.length > 2000) {
      setProblem('details');
      return;
    }
    setProblem(undefined);
    run(
      {
        entityId,
        kind: formText(data, 'kind') as PrivacyRequestKind,
        subject: { kind: subjectKind, id: chosen },
        receivedOn,
        details,
      },
      (made) => {
        toast.success(t('logged'));
        onLogged(made.id);
      },
    );
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('logTitle')}</DialogTitle>
          <DialogDescription>{t('logIntro')}</DialogDescription>
        </DialogHeader>
        <Field id="case-kind" label={t('kind')} error={fieldError('kind')}>
          <Select name="kind" defaultValue="access">
            {PRIVACY_REQUEST_KINDS.map((k) => (
              <option key={k} value={k}>
                {text.kind(k)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="case-subject-kind" label={t('subjectKind')}>
          <Select
            value={subjectKind}
            onChange={(e) => {
              setSubjectKind(e.currentTarget.value as PrivacySubjectKind);
              setMatches(undefined);
              setChosen('');
            }}
          >
            {PRIVACY_SUBJECT_KINDS.map((k) => (
              <option key={k} value={k}>
                {text.subject(k)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="case-find"
          label={t('find')}
          helper={t(`findHelper.${subjectKind}`)}
          error={problem === 'subject' ? t('subjectMissing') : fieldError('subject')}
          actions={
            <Button type="button" variant="secondary" pending={finder.pending} onClick={find}>
              {t('findButton')}
            </Button>
          }
        >
          <Input
            value={query}
            autoComplete="off"
            maxLength={80}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                find();
              }
            }}
          />
        </Field>
        <FailureMessage failure={finder.failure} />
        {matches === undefined ? null : matches.length === 0 ? (
          <p className="text-text-muted text-sm">{t('noMatches')}</p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">{t('matches')}</legend>
            <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
              {matches.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="subjectId"
                    className="accent-accent size-4"
                    checked={chosen === m.id}
                    onChange={() => {
                      setChosen(m.id);
                    }}
                  />
                  <span>
                    {m.name}
                    {m.customer === null ? null : (
                      <span className="text-text-muted"> · {m.customer}</span>
                    )}
                    {m.phoneLast4 === null ? null : (
                      <span className="text-text-muted">
                        {' · '}
                        {t('phoneEnding', { digits: m.phoneLast4 })}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field
          id="case-received"
          label={t('receivedOn')}
          helper={t('receivedOnHelper')}
          error={problem === 'day' ? t('receivedOnMissing') : fieldError('receivedOn')}
        >
          <DateInput name="receivedOn" defaultValue={istToday(new Date())} />
        </Field>
        <Field
          id="case-details"
          label={t('details')}
          helper={t('detailsHelper')}
          error={problem === 'details' ? t('detailsInvalid') : fieldError('details')}
        >
          <Textarea name="details" rows={4} maxLength={2000} />
        </Field>
        <FailureMessage failure={formFailure} />
        <Footer pending={pending} submit={t('logSubmit')} onClose={onClose} />
      </form>
    </Frame>
  );
}

const ANSWER_MAX = 2000;

/** A text the person is told: the answer to a case, or why it is refused. */
function TextDialog({
  mode,
  entityId,
  requestId,
  returnFocusTo,
  onClose,
  onSaved,
  start,
  note,
}: DialogProps & {
  mode: 'answer' | 'refuse';
  entityId: number;
  requestId: string;
  /** What the box holds at first. */
  start?: string | undefined;
  note?: string | undefined;
}) {
  const t = useTranslations('privacy.dialogs');
  const answer = useCommand(answerPrivacyRequest);
  const refuse = useCommand(refusePrivacyRequest);
  const command = mode === 'answer' ? answer : refuse;
  const field = mode === 'answer' ? 'answer' : 'refusedReason';
  const max = mode === 'answer' ? ANSWER_MAX : 500;
  const words =
    mode === 'answer'
      ? {
          title: t('answerTitle'),
          intro: t('answerIntro'),
          label: t('answerLabel'),
          invalid: t('answerInvalid'),
          submit: t('answerSubmit'),
        }
      : {
          title: t('refuseTitle'),
          intro: t('refuseIntro'),
          label: t('refuseLabel'),
          invalid: t('refuseInvalid'),
          submit: t('refuseSubmit'),
        };
  const { fieldError, formFailure } = useFieldFailure(command.failure, [field]);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending) return;
    const value = formText(new FormData(e.currentTarget), field);
    if (value.length < 3 || value.length > max) {
      setProblem(true);
      return;
    }
    setProblem(false);
    const done = () => {
      toast.success(mode === 'answer' ? t('answered') : t('refused'));
      onSaved();
    };
    if (mode === 'answer') answer.run({ entityId, requestId, answer: value }, done);
    else refuse.run({ entityId, requestId, refusedReason: value }, done);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          <DialogDescription>{words.intro}</DialogDescription>
        </DialogHeader>
        <Field
          id={`case-${mode}`}
          label={words.label}
          helper={note}
          error={problem ? words.invalid : fieldError(field)}
        >
          <Textarea
            name={field}
            rows={start === undefined ? 5 : 12}
            maxLength={max}
            defaultValue={start}
          />
        </Field>
        <FailureMessage failure={formFailure} />
        <Footer pending={command.pending} submit={words.submit} onClose={onClose} />
      </form>
    </Frame>
  );
}

/**
 * What the person is told. After an erasure the box starts with what was erased and what is kept
 * by kind, with why, as said to them; the person who answers changes it as they need.
 */
export function AnswerDialog({
  erasure,
  askDays,
  ...props
}: DialogProps & {
  entityId: number;
  requestId: string;
  erasure: PrivacyErasure | null;
  askDays: number;
}) {
  const t = useTranslations('privacy.dialogs');
  const draft = useAnswerDraft();
  return (
    <TextDialog
      mode="answer"
      {...props}
      start={erasure === null ? undefined : draft(erasure, ANSWER_MAX, askDays)}
      note={erasure === null ? undefined : t('answerKept')}
    />
  );
}

export function RefuseDialog(props: DialogProps & { entityId: number; requestId: string }) {
  return <TextDialog mode="refuse" {...props} />;
}

/**
 * What an erasure does, before it is confirmed. `joined`: the customers merged into the person's,
 * how many of them are erased too and how many merges it reaches.
 */
export function ErasePoints({
  joined,
  chosen,
  page,
  staff = false,
  left = false,
}: {
  joined: PrivacyJoinedCustomers | null;
  chosen?: Chosen | undefined;
  /** What the case told: what goes unasked, how often they were typed in, their open orders. */
  page: Pick<PrivacyItemsDto, 'own' | 'people' | 'orders'>;
  /** Someone on the staff, whose records are all kept. */
  staff?: boolean;
  /** What waited for an order and came since: the person is erased already. */
  left?: boolean;
}) {
  const t = useTranslations('privacy.dialogs');
  const items = useTranslations('privacy.items');
  const format = useFormatter();
  const list = (counts: Chosen['erase']) =>
    format.list(counts.map((c) => items(c.kind, { count: c.count })));
  const { own, people, orders } = page;
  const chats = [...own, ...(chosen?.erase ?? [])].some((c) => c.kind === 'chat');
  if (staff) return <p className="text-sm">{t('eraseStaff')}</p>;
  if (left) {
    return (
      <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
        {own.length === 0 ? null : <li>{t('eraseOwnSince', { list: list(own) })}</li>}
        <Choices chosen={chosen} list={list} />
        {chats ? <li>{t('eraseChats')}</li> : null}
        <li>{t('eraseFinal')}</li>
      </ul>
    );
  }
  return (
    <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
      <li>{t('eraseRemoves')}</li>
      {people > 1 ? <li>{t('eraseTypedTwice', { count: people })}</li> : null}
      {own.length === 0 ? null : <li>{t('eraseOwn', { list: list(own) })}</li>}
      {joined !== null && joined.erased > 0 ? (
        <li>{t('eraseJoined', { count: joined.erased })}</li>
      ) : null}
      {joined !== null && joined.reached > 0 ? <li>{t('eraseJoinedFirst')}</li> : null}
      <Choices chosen={chosen} list={list} />
      {chats ? <li>{t('eraseChats')}</li> : null}
      {orders.length === 0 ? null : (
        <li>
          {t('eraseOrders', { count: orders.length, orders: format.list(orders.map((o) => o.no)) })}
        </li>
      )}
      <li>{t('eraseKeeps')}</li>
      <li>{t('eraseWriteFirst')}</li>
      <li>{t('eraseFinal')}</li>
    </ul>
  );
}

/** What was chosen to go and to stay, by kind. */
function Choices({
  chosen,
  list,
}: {
  chosen: Chosen | undefined;
  list: (counts: Chosen['erase']) => string;
}) {
  const t = useTranslations('privacy.dialogs');
  if (chosen === undefined) return null;
  return (
    <>
      {chosen.erase.length === 0 ? null : <li>{t('eraseChosen', { list: list(chosen.erase) })}</li>}
      {chosen.keep.length === 0 ? null : (
        <li>{t('eraseChosenKept', { list: list(chosen.keep) })}</li>
      )}
    </>
  );
}

/** The refusals of an erasure whose case has changed since its question was read. */
const ERASE_CHANGED = ['privacy_erasure_changed', 'privacy_erasure_choices_missing'];

/**
 * The erasure's confirmation: what is erased, how many customers merged into the person's go with
 * it, what was chosen to go and to stay by kind, what a law keeps, and that it cannot be undone,
 * nor a merge it reached; the Executive ticks that they understand before the button erases.
 */
export function EraseDialog({
  request,
  question: { chosen, page, seen, left },
  returnFocusTo,
  onClose,
  onSaved,
  onChanged,
}: DialogProps & {
  request: Pick<
    PrivacyRequestDto,
    'id' | 'entityId' | 'subject' | 'subjectCustomer' | 'subjectPhoneLast4' | 'joinedCustomers'
  >;
  /** What the page showed when it was asked: it stays as it was while this is open. */
  question: EraseQuestion;
  /** The case is no longer as the question shows it, so the page behind is read again. */
  onChanged: () => void;
}) {
  const t = useTranslations('privacy.dialogs');
  const { person, known } = useSubjectText(request, true);
  const { run, pending, failure } = useCommand(erasePrivacyRequest);
  const [understood, setUnderstood] = useState(false);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (!understood) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run(
      { entityId: request.entityId, requestId: request.id, confirm: true, seen },
      ({ erasure }) => {
        // Nothing may go at all: somebody on the staff, or a person whose every record the law keeps.
        const nothing = Object.values(erasure.erased).every((n) => n === 0);
        toast.success(
          t(erasure.waiting.length > 0 ? 'erasedWaiting' : nothing ? 'erasedNothing' : 'erased'),
        );
        onSaved();
      },
      {
        onFailed: ({ error }) => {
          if (ERASE_CHANGED.includes(error)) onChanged();
        },
      },
    );
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{left ? t('eraseLeftTitle') : t('eraseTitle')}</DialogTitle>
          <DialogDescription>
            {left
              ? t('eraseLeftIntro')
              : known === ''
                ? t('eraseIntro', { person })
                : t('eraseIntroKnown', { person, known })}
          </DialogDescription>
        </DialogHeader>
        <ErasePoints
          joined={request.joinedCustomers}
          chosen={chosen}
          page={page}
          staff={request.subject.kind === 'employee'}
          left={left}
        />
        <Field
          id="erase-understood"
          label={t('eraseConfirmLabel')}
          error={problem ? t('eraseConfirmMissing') : undefined}
        >
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-accent size-4"
              checked={understood}
              onChange={(e) => {
                setUnderstood(e.currentTarget.checked);
              }}
            />
            {t('eraseConfirm')}
          </label>
        </Field>
        <FailureMessage failure={failure} />
        <Footer pending={pending} submit={t('eraseSubmit')} onClose={onClose} danger />
      </form>
    </Frame>
  );
}

/** The company's grievance officer, as the client names them. */
export function ContactDialog({
  entityId,
  company,
  contact,
  returnFocusTo,
  onClose,
  onSaved,
}: DialogProps & { entityId: number; company: string; contact: PrivacyContactDto | null }) {
  const t = useTranslations('privacy.dialogs');
  const { run, pending, failure } = useCommand(setPrivacyContact);
  // As it was when the form was opened: the page behind may be read again meanwhile.
  const [opened] = useState(() => ({
    name: contact?.name ?? null,
    email: contact?.email ?? null,
    phone: contact?.phone ?? null,
  }));
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    name: { label: t('contactName'), show: (name) => name },
    email: { label: t('contactEmail'), show: (email) => email },
    phone: { label: t('contactPhone'), show: (phone) => formatPhone(phone ?? '') },
  });
  const { fieldError, formFailure } = useFieldFailure(otherFailure, ['name', 'email', 'phone']);
  const [problem, setProblem] = useState<'name' | 'email' | 'phone' | undefined>();
  // A box nobody typed in shows what was read last, so a colleague's change is not put back.
  const [typed, setTyped] = useState<Partial<Record<'name' | 'email' | 'phone', string>>>({});
  const box = (field: 'name' | 'email' | 'phone') => ({
    name: field,
    value: typed[field] ?? seen[field] ?? '',
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const { value } = event.currentTarget;
      setTyped((all) => ({ ...all, [field]: value }));
    },
  });

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const email = formText(data, 'email');
    const phone = formText(data, 'phone');
    if (name.length < 2 || name.length > 120) {
      setProblem('name');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setProblem('email');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setProblem('phone');
      return;
    }
    setProblem(undefined);
    run({ entityId, name, email, phone, seen }, () => {
      toast.success(t('contactSaved'));
      onSaved();
    });
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('contactTitle')}</DialogTitle>
          <DialogDescription>{t('contactIntro', { company })}</DialogDescription>
        </DialogHeader>
        <Field
          id="contact-name"
          label={t('contactName')}
          error={problem === 'name' ? t('contactNameInvalid') : fieldError('name')}
        >
          <Input {...box('name')} maxLength={120} autoComplete="off" />
        </Field>
        <Field
          id="contact-email"
          label={t('contactEmail')}
          error={problem === 'email' ? t('contactEmailInvalid') : fieldError('email')}
        >
          <Input {...box('email')} type="email" maxLength={254} autoComplete="off" />
        </Field>
        <Field
          id="contact-phone"
          label={t('contactPhone')}
          error={problem === 'phone' ? t('contactPhoneInvalid') : fieldError('phone')}
        >
          <Input {...box('phone')} type="tel" maxLength={20} autoComplete="off" />
        </Field>
        {changed === undefined ? null : <ChangedFacts {...changed} />}
        <FailureMessage failure={formFailure} />
        <Footer pending={pending} submit={t('contactSubmit')} onClose={onClose} />
      </form>
    </Frame>
  );
}

/** A lost phone the entry is about, and the companies it may be entered for. */
export interface LostPhone {
  phone: IncidentPhoneDto;
  companies: { id: number; name: string }[];
}

/** What the office knows of a lost phone, as the first words of its entry, for a person to change. */
function useLostPhoneWords() {
  const t = useTranslations('privacy.dialogs.lostPhone');
  return (phone: IncidentPhoneDto) =>
    [
      phone.name === null
        ? t('lost', { person: phone.person })
        : t('lostNamed', { phone: phone.name, person: phone.person }),
      phone.lastSeenAt === null
        ? undefined
        : t('lastUsed', { time: formatDateTime(phone.lastSeenAt) }),
      phone.waiting === null
        ? t('noReport')
        : t('waiting', {
            time: formatDateTime(phone.waiting.reportedAt),
            changes: phone.waiting.changes,
            photos: phone.waiting.photos,
          }),
      t('asked', { time: formatDateTime(phone.emptyAskedAt) }),
    ]
      .filter((line) => line !== undefined)
      .join(' ');
}

/** A breach of personal data, as it was found; for a lost phone, with what is known filled in. */
export function RecordIncidentDialog({
  entityId,
  lost,
  returnFocusTo,
  onClose,
  onRecorded,
}: Omit<DialogProps, 'onSaved'> & {
  entityId: number;
  lost?: LostPhone | undefined;
  onRecorded: (id: string, entityId: number) => void;
}) {
  const t = useTranslations('privacy.dialogs');
  const lostWords = useLostPhoneWords();
  const { run, pending, failure } = useCommand(recordPrivacyIncident);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'detectedAt',
    'nature',
    'recordsAffected',
  ]);
  const [problem, setProblem] = useState<'at' | 'nature' | 'records' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const detectedAt = instantFromLocal(formText(data, 'detectedAt'));
    const nature = formText(data, 'nature');
    const records = Number(formText(data, 'recordsAffected'));
    if (detectedAt === undefined) {
      setProblem('at');
      return;
    }
    if (nature.length < 3 || nature.length > 2000) {
      setProblem('nature');
      return;
    }
    if (!Number.isInteger(records) || records < 0 || records > 1_000_000) {
      setProblem('records');
      return;
    }
    setProblem(undefined);
    const chosen = lost === undefined ? undefined : Number(formText(data, 'company'));
    run(
      {
        entityId: chosen === undefined || chosen === 0 ? entityId : chosen,
        detectedAt,
        nature,
        recordsAffected: records,
        ...(lost === undefined ? {} : { phoneId: lost.phone.id }),
      },
      (made) => {
        toast.success(t('incidentRecorded'));
        onRecorded(made.id, made.entityId);
      },
    );
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('incidentTitle')}</DialogTitle>
          <DialogDescription>
            {t(lost === undefined ? 'incidentIntro' : 'lostPhone.intro')}
          </DialogDescription>
        </DialogHeader>
        {lost === undefined || lost.companies.length < 2 ? null : (
          <Field
            id="incident-company"
            label={t('lostPhone.company')}
            helper={t('lostPhone.companyHelper')}
          >
            <Select name="company" defaultValue={String(entityId)}>
              {lost.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field
          id="incident-detected"
          label={t('detectedAt')}
          error={problem === 'at' ? t('detectedAtInvalid') : fieldError('detectedAt')}
        >
          <Input
            name="detectedAt"
            type="datetime-local"
            defaultValue={lost === undefined ? undefined : localFromIso(lost.phone.emptyAskedAt)}
            required
          />
        </Field>
        <Field
          id="incident-nature"
          label={t('nature')}
          helper={t('natureHelper')}
          error={problem === 'nature' ? t('natureInvalid') : fieldError('nature')}
        >
          <Textarea
            name="nature"
            rows={lost === undefined ? 4 : 7}
            defaultValue={lost === undefined ? undefined : lostWords(lost.phone)}
            maxLength={2000}
          />
        </Field>
        <Field
          id="incident-records"
          label={t('recordsAffected')}
          error={problem === 'records' ? t('recordsInvalid') : fieldError('recordsAffected')}
        >
          <Input name="recordsAffected" inputMode="numeric" defaultValue="0" maxLength={7} />
        </Field>
        <FailureMessage failure={formFailure} />
        <Footer pending={pending} submit={t('incidentSubmit')} onClose={onClose} />
      </form>
    </Frame>
  );
}

/** When the Board, or the people affected, were told. */
export function NotifyDialog({
  entityId,
  incidentId,
  party,
  returnFocusTo,
  onClose,
  onSaved,
}: DialogProps & { entityId: number; incidentId: string; party: PrivacyIncidentParty }) {
  const t = useTranslations('privacy.dialogs');
  const { run, pending, failure } = useCommand(notifyPrivacyIncident);
  const { fieldError, formFailure } = useFieldFailure(failure, ['notifiedAt']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const notifiedAt = instantFromLocal(formText(new FormData(e.currentTarget), 'notifiedAt'));
    if (notifiedAt === undefined) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run({ entityId, incidentId, party, notifiedAt }, () => {
      toast.success(t('toldSaved'));
      onSaved();
    });
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t(`told.${party}`)}</DialogTitle>
          <DialogDescription>{t('toldIntro')}</DialogDescription>
        </DialogHeader>
        <Field
          id="incident-told"
          label={t('toldAt')}
          error={problem ? t('toldAtInvalid') : fieldError('notifiedAt')}
        >
          <Input name="notifiedAt" type="datetime-local" required />
        </Field>
        <FailureMessage failure={formFailure} />
        <Footer pending={pending} submit={t('toldSubmit')} onClose={onClose} />
      </form>
    </Frame>
  );
}

/** A step of the response, or the last one that closes the incident. */
export function StepDialog({
  mode,
  entityId,
  incidentId,
  returnFocusTo,
  onClose,
  onSaved,
}: DialogProps & { mode: 'note' | 'close'; entityId: number; incidentId: string }) {
  const t = useTranslations('privacy.dialogs');
  const note = useCommand(notePrivacyIncident);
  const close = useCommand(closePrivacyIncident);
  const command = mode === 'note' ? note : close;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['note']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending) return;
    const value = formText(new FormData(e.currentTarget), 'note');
    if (value.length < 3 || value.length > 1000) {
      setProblem(true);
      return;
    }
    setProblem(false);
    const done = () => {
      toast.success(t(mode === 'note' ? 'stepSaved' : 'closed'));
      onSaved();
    };
    if (mode === 'note') note.run({ entityId, incidentId, note: value }, done);
    else close.run({ entityId, incidentId, note: value }, done);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t(mode === 'note' ? 'stepTitle' : 'closeTitle')}</DialogTitle>
          <DialogDescription>{t(mode === 'note' ? 'stepIntro' : 'closeIntro')}</DialogDescription>
        </DialogHeader>
        <Field
          id="incident-step"
          label={t('step')}
          error={problem ? t('stepInvalid') : fieldError('note')}
        >
          <Textarea name="note" rows={4} maxLength={1000} />
        </Field>
        <FailureMessage failure={formFailure} />
        <Footer
          pending={command.pending}
          submit={t(mode === 'note' ? 'stepSubmit' : 'closeSubmit')}
          onClose={onClose}
        />
      </form>
    </Frame>
  );
}
