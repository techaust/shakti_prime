'use client';

import type { CrewDto } from '@shakti/contracts';
import {
  Button,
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
  Textarea,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { saveCrew } from '../../actions/schedule';
import { seenAwayIn } from '../../screens/schedule';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { ConflictList } from './conflict-list';

/**
 * The company's crews (docs/03-roadmap-appendix/phase4.md §7.2, §14): each with its lead and
 * members; a scheduler makes one, changes its people, or archives it, which takes it off the
 * board.
 */
export function CrewsPanel({
  entityId,
  crews,
  people,
  onChanged,
}: {
  entityId: number;
  crews: readonly CrewDto[];
  people: readonly { id: string; name: string }[];
  onChanged: (message: string) => void;
}) {
  const t = useTranslations('schedule.crews');
  const [editing, setEditing] = useState<CrewDto | 'new' | undefined>();
  const names = new Map(people.map((p) => [p.id, p.name]));
  const nameOf = (id: string) => names.get(id) ?? t('someone');
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          {t('add')}
        </Button>
      </div>
      {crews.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="flex flex-col gap-2">
          {crews.map((crew) => (
            <li
              key={crew.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
            >
              <span className="flex flex-col">
                <span className="font-medium">{crew.name}</span>
                <span className="text-text-muted text-sm">
                  {t('lead', { person: nameOf(crew.leadId) })}
                </span>
                <span className="text-text-muted text-sm">
                  {crew.memberIds.map(nameOf).join(', ')}
                </span>
              </span>
              <Button
                variant="secondary"
                aria-label={t('editLabel', { crew: crew.name })}
                onClick={() => {
                  setEditing(crew);
                }}
              >
                {t('edit')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editing === undefined ? null : (
        <CrewDialog
          entityId={entityId}
          crew={editing === 'new' ? undefined : editing}
          people={people}
          nameOf={nameOf}
          onClose={() => {
            setEditing(undefined);
          }}
          onDone={() => {
            setEditing(undefined);
            onChanged(t('saved'));
          }}
        />
      )}
    </div>
  );
}

function CrewDialog({
  entityId,
  crew,
  people,
  nameOf,
  onClose,
  onDone,
}: {
  entityId: number;
  crew: CrewDto | undefined;
  people: readonly { id: string; name: string }[];
  nameOf: (personId: string) => string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('schedule.crews');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(saveCrew);
  const { fieldError, formFailure } = useFieldFailure(failure, ['name', 'leadId', 'memberIds']);
  const [members, setMembers] = useState<readonly string[]>(crew?.memberIds ?? []);
  const [missing, setMissing] = useState<'name' | 'lead' | undefined>();
  // Someone joining clashes with the crew's visits to come: the save names each and asks a reason.
  const clashes = failure?.conflicts;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const leadId = formText(data, 'lead');
    if (name === '') {
      setMissing('name');
      return;
    }
    if (leadId === '') {
      setMissing('lead');
      return;
    }
    setMissing(undefined);
    run(
      {
        entityId,
        crewId: crew?.id ?? null,
        name,
        leadId,
        memberIds: [...new Set([leadId, ...members])],
        archived: data.get('archived') === 'on',
        overrideReason: clashes === undefined ? null : formText(data, 'clashReason') || null,
        seenAway: seenAwayIn(clashes),
      },
      onDone,
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{crew === undefined ? t('addTitle') : t('editTitle')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <Field
            id="crew-name"
            label={t('name')}
            error={missing === 'name' ? t('nameMissing') : fieldError('name')}
          >
            <Input name="name" defaultValue={crew?.name ?? ''} maxLength={60} />
          </Field>
          <Field
            id="crew-lead"
            label={t('leadLabel')}
            helper={t('leadHelper')}
            error={missing === 'lead' ? t('leadMissing') : fieldError('leadId')}
          >
            <Select name="lead" defaultValue={crew?.leadId ?? ''}>
              <option value="">{t('leadChoose')}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">{t('members')}</legend>
            <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {people.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="accent-accent size-4"
                    checked={members.includes(p.id)}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      setMembers((now) => (on ? [...now, p.id] : now.filter((id) => id !== p.id)));
                    }}
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
          {crew === undefined ? null : (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="archived"
                className="accent-accent size-4"
                defaultChecked={crew.archivedAt !== null}
              />
              {t('archiveLabel')}
            </label>
          )}
          <ConflictList of="crew" conflicts={clashes ?? []} nameOf={nameOf} />
          <FailureMessage failure={formFailure} />
          {clashes !== undefined ? (
            <Field id="crew-clash-reason" label={t('clashReason')} helper={t('clashReasonHelper')}>
              <Textarea name="clashReason" rows={3} maxLength={300} />
            </Field>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
