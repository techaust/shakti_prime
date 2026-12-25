'use client';

import type {
  LeadPersonDto,
  LeadStageDto,
  OpportunityDto,
  OpportunityState,
} from '@shakti/contracts';
import { Input, Select, type ReturnFocusTo } from '@shakti/ui';
import { Question, type QuestionField } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  assignOpportunity,
  createTask,
  loseOpportunity,
  moveOpportunityStage,
  nurtureOpportunity,
  reopenOpportunity,
  winOpportunity,
} from '../../actions/crm';
import { listLeadPeople } from '../../actions/leads-page';
import type { ActionResult } from '../../actions/result';
import { defaultCallbackLocal, inCallingHours } from '../../screens/call-details';
import {
  OPPORTUNITY_LOST_REASONS,
  OPPORTUNITY_NURTURE_REASONS,
} from '../../screens/contract-values';
import { dueFromLocal } from '../../screens/customers';
import { formatCount } from '../../screens/format-count';
import { NURTURE_CALL_DAYS, REOPEN_DAYS } from '../../screens/lead-page';
import { useFailureSentence } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';

// The questions a person is asked about a lead, on the lead's page, in Converting and on the leads
// board (docs/runs/phase7/vs-leads.md, point 8), each in the kit's `Question`. What each takes and
// answers stands here, so that every screen builds on one list.

/**
 * What is asked: another stage, another person, a time to call back, Follow up later, closing the
 * lead as lost or as won, and opening a lost one again.
 */
export type LeadQuestion = 'move' | 'give' | 'callBack' | 'later' | 'lose' | 'win' | 'reopen';

/** The lead a question is about: what a lead's page holds, and what a card of the board can give. */
export interface AskedLead {
  entityId: number;
  opportunityId: string;
  customerName: string;
  state: OpportunityState;
  stageId: string;
  /**
   * Who looks after it now, whom Give to someone else leaves out and whose calls a call back comes
   * up in; null for nobody.
   */
  owner: { id: string; name?: string | null; isReader?: boolean } | null;
}

/** What was answered, once the server has taken it, for the sentence that says so. */
export type LeadAnswer =
  | { question: 'give'; lead: OpportunityDto; ownerName: string }
  | { question: 'callBack'; dueAt: string }
  | { question: Exclude<LeadQuestion, 'give' | 'callBack'>; lead: OpportunityDto };

/** One question, shown while it is mounted; closing it in any way without an answer cancels it. */
export interface LeadQuestionDialogProps {
  question: LeadQuestion;
  lead: AskedLead;
  /** The stages of the lead's pipeline: Move to another stage offers the open ones. */
  stages: readonly Pick<LeadStageDto, 'id' | 'name' | 'kind'>[];
  /** It opens from a menu entry that is gone when it closes, so the page says where focus goes. */
  returnFocusTo: ReturnFocusTo;
  onAnswered: (answer: LeadAnswer) => void;
  onCancel: () => void;
}

type AskProps = Omit<LeadQuestionDialogProps, 'question'>;

/** The question about a lead that was asked for. */
export function LeadQuestionDialog({ question, ...props }: LeadQuestionDialogProps) {
  switch (question) {
    case 'move':
      return <MoveQuestion {...props} />;
    case 'give':
      return <GiveQuestion {...props} />;
    case 'callBack':
      return <CallBackQuestion {...props} />;
    case 'later':
    case 'lose':
      return <ReasonQuestion {...props} question={question} />;
    case 'win':
    case 'reopen':
      return <PlainQuestion {...props} question={question} />;
  }
}

const refOf = (lead: AskedLead) => ({
  entityId: lead.entityId,
  opportunityId: lead.opportunityId,
});

/** The words and the ways out every question shares, and the sentence for a refused answer. */
function useAsk({ returnFocusTo, onCancel }: AskProps, failure: CommandFailure | undefined) {
  const common = useTranslations('common');
  const sentence = useFailureSentence(failure);
  const app = useTranslations('app');
  return {
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open) onCancel();
    },
    returnFocusTo,
    failed: common('openFailed'),
    keepLabel: common('cancel'),
    error:
      failure === undefined || sentence === undefined
        ? undefined
        : `${sentence}${
            failure.reference === undefined
              ? ''
              : ` ${app('reference', { reference: failure.reference })}`
          }`,
  };
}

/**
 * One of a list, chosen in the question, with the sentence for none chosen. One that leaves the
 * list (the lead is there, or with them, by now) is not the choice any more.
 */
function useChoice(
  label: string,
  choose: string,
  missing: string,
  options: readonly { value: string; label: string }[],
  first = '',
): { value: string; field: QuestionField } {
  const [chosen, setValue] = useState(first);
  const value = options.some((option) => option.value === chosen) ? chosen : '';
  return {
    value,
    field: {
      label,
      control: (
        <Select
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        >
          {value === '' ? (
            <option value="" disabled>
              {choose}
            </option>
          ) : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      ),
      problem: value === '' ? missing : undefined,
    },
  };
}

/** Another open stage of the lead's pipeline (`crm.opportunity.stage.move`). */
function MoveQuestion(props: AskProps) {
  const { lead, stages, onAnswered } = props;
  const t = useTranslations('leadBoard.moveDialog');
  const board = useTranslations('leadBoard');
  const { run, pending, failure } = useCommand(moveOpportunityStage);
  // The stage as the question opened, held to when it is answered: a colleague may move the lead too.
  const [opened] = useState({ stageId: lead.stageId });
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    stageId: {
      label: t('stage'),
      show: (id) => stages.find((s) => s.id === id)?.name ?? t('otherStage'),
    },
  });
  const choices = stages.filter((s) => s.kind === 'open' && s.id !== seen.stageId);
  // It starts on the stage after the lead's own, which is what a person mostly means.
  const after = stages.slice(stages.findIndex((s) => s.id === opened.stageId) + 1);
  const next = after.find((s) => s.kind === 'open') ?? choices[0];
  const { value, field } = useChoice(
    t('stage'),
    board('choose'),
    t('chooseStage'),
    choices.map((s) => ({ value: s.id, label: s.name })),
    next?.id,
  );
  return (
    <Question
      {...useAsk(props, otherFailure)}
      changed={changed}
      title={t('title', { name: lead.customerName })}
      detail={choices.length === 0 ? t('noStage') : t('intro')}
      confirmLabel={t('submit')}
      pending={pending}
      {...(choices.length === 0 ? {} : { field })}
      onConfirm={() => {
        if (value === '') return;
        run({ ...refOf(lead), stageId: value, seen }, (moved) => {
          onAnswered({ question: 'move', lead: moved });
        });
      }}
    />
  );
}

/** To a person who works on leads in the lead's company, who may be away or full. */
function GiveQuestion(props: AskProps) {
  const { lead, onAnswered } = props;
  const t = useTranslations('leadBoard.assignDialog');
  const board = useTranslations('leadBoard');
  const { run, pending, failure } = useCommand(assignOpportunity);
  const people = useQuery<LeadPersonDto[]>();
  const loadPeople = people.load;
  const [all, setAll] = useState<LeadPersonDto[]>();
  useEffect(() => {
    loadPeople(() => listLeadPeople({ entityId: lead.entityId }), setAll);
  }, [loadPeople, lead.entityId]);
  // Whose the lead was as the question opened, held to when it is answered: someone may have given
  // it on meanwhile.
  const [opened] = useState({ ownerId: lead.owner?.id ?? null });
  const nameOf = (id: string) =>
    all?.find((person) => person.id === id)?.name ??
    (id === lead.owner?.id ? lead.owner.name : undefined) ??
    undefined;
  const ownerNow = failure?.asRead?.now.ownerId;
  // Someone the list does not name can only be read about on the page itself.
  const known = [opened.ownerId, ownerNow].every(
    (id) => typeof id !== 'string' || nameOf(id) !== undefined,
  );
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    ownerId: {
      label: t('holder'),
      ...(known ? { show: (id: string | null) => (id === null ? null : nameOf(id)) } : {}),
    },
  });
  const choices = all?.filter((person) => person.id !== seen.ownerId);
  const words = (person: LeadPersonDto) => {
    const count = person.openLeads;
    const shown = formatCount(count);
    const leads =
      person.maxOpen === null
        ? t('open', { count, shown })
        : t('openOf', { shown, max: formatCount(person.maxOpen) });
    return t(person.presence === 'away' ? 'personAway' : 'personLine', {
      name: person.name,
      leads,
    });
  };
  const { value, field } = useChoice(
    t('person'),
    choices === undefined ? t('loading') : board('choose'),
    t('needPerson'),
    (choices ?? []).map((person) => ({ value: person.id, label: words(person) })),
  );
  const none = choices?.length === 0;
  return (
    <Question
      {...useAsk(props, otherFailure ?? people.failure)}
      changed={changed}
      title={t('title', { name: lead.customerName })}
      detail={none ? t('none') : t('intro')}
      confirmLabel={t('submit')}
      pending={pending}
      {...(none ? {} : { field })}
      onConfirm={() => {
        const person = choices?.find((p) => p.id === value);
        if (person === undefined) return;
        run({ ...refOf(lead), ownerId: person.id, seen }, (given) => {
          onAnswered({ question: 'give', lead: given, ownerName: person.name });
        });
      }}
    />
  );
}

/**
 * A call back at a time (`crm.task.create`), in the calls of whoever looks after the lead: set by
 * a team lead for themselves it would come up in nobody's. A lead nobody has yet leaves it with the
 * person who sets it, as a task of theirs.
 */
function CallBackQuestion(props: AskProps) {
  const { lead, onAnswered } = props;
  const t = useTranslations('leadBoard.callBackDialog');
  const { run, pending, failure } = useCommand(createTask);
  const [at, setAt] = useState(() => defaultCallbackLocal(new Date()));
  const dueAt = dueFromLocal(at);
  return (
    <Question
      {...useAsk(props, failure)}
      title={t('title', { name: lead.customerName })}
      detail={
        lead.owner === null
          ? t('introTask')
          : lead.owner.isReader === true
            ? t('introYours')
            : t('intro', { person: lead.owner.name ?? t('theirPerson') })
      }
      confirmLabel={t('submit')}
      pending={pending}
      field={{
        label: t('at'),
        control: (
          <Input
            type="datetime-local"
            value={at}
            onChange={(event) => {
              setAt(event.target.value);
            }}
          />
        ),
        problem:
          dueAt === undefined ? t('needTime') : inCallingHours(at) ? undefined : t('outside'),
      }}
      onConfirm={() => {
        if (dueAt === undefined) return;
        const { owner } = lead;
        run(
          {
            ...refOf(lead),
            kind: 'callback',
            dueAt,
            ...(owner === null ? {} : { assigneeId: owner.id }),
          },
          (task) => {
            onAnswered({ question: 'callBack', dueAt: task.dueAt });
          },
        );
      }}
    />
  );
}

/** Follow up later (`crm.opportunity.nurture`) or closing as lost, each with its reason. */
function ReasonQuestion({ question, ...props }: AskProps & { question: 'later' | 'lose' }) {
  const { lead, onAnswered } = props;
  const later = question === 'later';
  const t = useTranslations(later ? 'leadBoard.nurtureDialog' : 'leadBoard.loseDialog');
  const board = useTranslations('leadBoard');
  const { run, pending, failure } = useCommand<OpportunityDto>(
    later ? nurtureOpportunity : loseOpportunity,
  );
  const { value, field } = useChoice(
    t('reason'),
    board('choose'),
    t('needReason'),
    later
      ? OPPORTUNITY_NURTURE_REASONS.map((r) => ({ value: r, label: board(`nurtureReason.${r}`) }))
      : OPPORTUNITY_LOST_REASONS.map((r) => ({ value: r, label: board(`lostReason.${r}`) })),
  );
  const [first, second, third] = NURTURE_CALL_DAYS;
  return (
    <Question
      {...useAsk(props, failure)}
      title={t('title', { name: lead.customerName })}
      detail={t('intro', { first, second, third, days: REOPEN_DAYS })}
      confirmLabel={t('submit')}
      serious={!later}
      pending={pending}
      field={field}
      onConfirm={() => {
        if (value === '') return;
        run({ ...refOf(lead), reasonCode: value }, (closed) => {
          onAnswered({ question, lead: closed });
        });
      }}
    />
  );
}

/** Mark as won, which the server refuses until something is sold, or open a lost lead again. */
function PlainQuestion({ question, ...props }: AskProps & { question: 'win' | 'reopen' }) {
  const { lead, onAnswered } = props;
  const reopen = question === 'reopen';
  const t = useTranslations(reopen ? 'leadBoard.reopenDialog' : 'leadBoard.winDialog');
  const action: (input: unknown, key?: unknown) => Promise<ActionResult<OpportunityDto>> = reopen
    ? reopenOpportunity
    : winOpportunity;
  const { run, pending, failure } = useCommand(action);
  return (
    <Question
      {...useAsk(props, failure)}
      title={t('title', { name: lead.customerName })}
      detail={t('intro')}
      confirmLabel={t('submit')}
      pending={pending}
      onConfirm={() => {
        run(refOf(lead), (changed) => {
          onAnswered({ question, lead: changed });
        });
      }}
    />
  );
}
