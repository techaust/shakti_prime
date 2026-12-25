'use client';

import type { CallerProfilePersonDto, ReassignAllDto, UserDto } from '@shakti/contracts';
import {
  Button,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import { listCallerProfiles, reassignAllLeads } from '../../actions/handover';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

// Apart from the other dialogs of a person (`user-dialogs.tsx`), since Teams and the converters
// move leads too and would otherwise carry all of them.

export type Companies = readonly { id: number; name: string }[];

/** The buttons under a dialog's form: cancel, and the one action. */
export function Footer({
  onCancel,
  pending,
  danger = false,
  children,
}: {
  onCancel: () => void;
  pending: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <DialogFooter>
      <Button variant="secondary" onClick={onCancel}>
        {common('cancel')}
      </Button>
      <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
        {children}
      </Button>
    </DialogFooter>
  );
}

/**
 * Move all leads (`crm.lead.reassign_all`): every open lead and every lead set aside of a leaving
 * person, in one company, to one named person or in turn to the Lead Converters who are present.
 * The people to choose from load when the dialog opens and again when the company changes.
 */
export function MoveLeadsForm({
  user,
  offered,
  onDone,
  onCancel,
}: {
  /** The leaving person. */
  user: { id: string; displayName: string };
  /** The companies to choose between, the likeliest first. */
  offered: Companies;
  onDone: (result: ReassignAllDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.moveLeadsDialog');
  const [entityId, setEntityId] = useState(offered[0]?.id ?? 0);
  const [target, setTarget] = useState('');
  const [people, setPeople] = useState<CallerProfilePersonDto[] | undefined>(undefined);
  const { run, pending, failure } = useCommand(reassignAllLeads);
  const { load, pending: loading, failure: loadFailure } = useQuery<CallerProfilePersonDto[]>();
  const { formFailure } = useFieldFailure(failure, []);

  const fetchPeople = (id: number) => {
    setPeople(undefined);
    setTarget('');
    load(
      () => listCallerProfiles({ entityId: id }),
      (list) => {
        setPeople(list.filter((p) => p.userId !== user.id));
      },
    );
  };
  // Loaded once when the dialog opens.
  useEffect(() => {
    load(
      () => listCallerProfiles({ entityId }),
      (list) => {
        setPeople(list.filter((p) => p.userId !== user.id));
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load only; a change of company loads in its own handler
  }, []);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || target === '') return;
    run({ entityId, fromUserId: user.id, toUserId: target === TURN ? null : target }, (result) => {
      onDone(result);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: user.displayName })}</DialogTitle>
        <DialogDescription>{target === TURN ? t('introInTurn') : t('intro')}</DialogDescription>
      </DialogHeader>
      {offered.length > 1 ? (
        <Field id="move-leads-company" label={t('company')}>
          <Select
            value={String(entityId)}
            onChange={(e) => {
              const id = Number(e.currentTarget.value);
              setEntityId(id);
              fetchPeople(id);
            }}
          >
            {offered.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {people === undefined && loadFailure === undefined ? (
        <p className="text-text-muted text-sm" role="status">
          {t('loading')}
        </p>
      ) : people?.length === 0 ? (
        <p className="text-text-muted text-sm">{t('nobody')}</p>
      ) : (
        <Field id="move-leads-target" label={t('target')}>
          <Select
            value={target}
            disabled={loading}
            onChange={(e) => {
              setTarget(e.currentTarget.value);
            }}
          >
            <option value="">{t('choose')}</option>
            <option value={TURN}>{t('inTurn')}</option>
            {(people ?? []).map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FailureMessage failure={loadFailure ?? formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

/** What to tell a manager once the leads have moved: how many, and what is left behind. */
export function useMoveLeadsNotice(): (result: ReassignAllDto, name: string) => string {
  const t = useTranslations('users.moveLeadsDialog');
  return (result, name) => {
    // Whoever sees a part of the leads only is never told that there were none, nor whose the rest are.
    if (result.teamOnly && result.moved === 0) return t('noneSeen', { name });
    const done = t('done', { count: result.moved, remaining: result.remaining, name });
    return result.teamOnly ? `${done} ${t('doneSeenOnly', { name })}` : done;
  };
}

/**
 * The companies to move a person's leads in: the ones they work in first, then the others being
 * viewed, where they can still own leads from before they lost their role there.
 */
export function moveLeadsCompanies(user: UserDto, companies: Companies): Companies {
  const worksIn = (c: { id: number }) => user.entityRoles.some((r) => r.entityId === c.id);
  return [...companies.filter(worksIn), ...companies.filter((c) => !worksIn(c))];
}

/** The choice that shares the leads between the present converters instead of naming a person. */
const TURN = 'in-turn';
