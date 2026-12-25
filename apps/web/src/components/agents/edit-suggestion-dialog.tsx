'use client';

import type { InboxDecisionDto, InboxFieldDto, InboxItemDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Textarea,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { editSuggestion } from '../../actions/agents';
import { agentFieldName } from '../../screens/agents';
import { dueFromLocal, localFromIso } from '../../screens/customers';
import { DateTime } from '../date-time';
import { WroteAgain } from './wrote-again';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** A field's value as the form first shows it: a time in India, to the minute. */
function startingValue(field: InboxFieldDto): string {
  if (field.value === null) return '';
  return field.kind === 'date_time' ? localFromIso(field.value) : field.value;
}

/**
 * Agent Inbox › Edit: the fields of a suggestion a person may change, then approve with the
 * changes. Loaded on demand by the inbox screen and shown while it is mounted.
 */
export function EditSuggestionDialog({
  item,
  closeLabel,
  returnFocusTo,
  onDecided,
  onClose,
}: {
  item: InboxItemDto;
  closeLabel: string;
  returnFocusTo: ReturnFocusTo;
  onDecided: (decision: InboxDecisionDto) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <EditSuggestionForm item={item} onDecided={onDecided} onCancel={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function EditSuggestionForm({
  item,
  onDecided,
  onCancel,
}: {
  item: InboxItemDto;
  onDecided: (decision: InboxDecisionDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('agents');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(editSuggestion);
  const names = item.fields.map((f) => `changes.${f.name}`);
  const { fieldError, formFailure } = useFieldFailure(failure, names);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    // Only the fields the person changed are sent: one left as it was is not an edit.
    const changes: Record<string, string> = {};
    for (const field of item.fields) {
      // A form sends a text box's line breaks as CR LF; the suggestion keeps them as LF.
      const typed = formText(data, field.name).replaceAll('\r\n', '\n');
      if (typed === startingValue(field).trim()) continue;
      // A time the browser could not read stays as typed; the command refuses it in words.
      changes[field.name] = field.kind === 'date_time' ? (dueFromLocal(typed) ?? typed) : typed;
    }
    run({ entityId: item.entityId, itemId: item.id, changes }, onDecided);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('inbox.editTitle')}</DialogTitle>
        <DialogDescription>{t('inbox.editIntro')}</DialogDescription>
      </DialogHeader>
      {item.answers === null ? null : (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-text-muted">{t('inbox.answers')}</p>
          <p className="break-words whitespace-pre-line">
            {item.answers.body ?? t('inbox.answersFile')}
          </p>
          <p className="text-text-muted">
            <DateTime value={item.answers.sentAt} />
          </p>
        </div>
      )}
      <WroteAgain item={item} live newTab />
      {item.fields.map((field) => {
        const name = agentFieldName(field.name);
        const label = name === undefined ? field.name : t(`fields.${name}`);
        const error = fieldError(`changes.${field.name}`);
        return field.kind === 'date_time' ? (
          <Field
            key={field.name}
            id={`suggestion-${field.name}`}
            label={label}
            helper={t('inbox.dueHelper')}
            error={error}
          >
            <Input
              name={field.name}
              type="datetime-local"
              defaultValue={startingValue(field)}
              required
            />
          </Field>
        ) : field.name === 'body' ? (
          <Field
            key={field.name}
            id={`suggestion-${field.name}`}
            label={label}
            helper={t('inbox.bodyHelper', { max: field.maxLength ?? 600 })}
            error={error}
          >
            <Textarea
              name={field.name}
              defaultValue={startingValue(field)}
              maxLength={field.maxLength ?? 600}
              rows={8}
              required
            />
          </Field>
        ) : (
          <Field
            key={field.name}
            id={`suggestion-${field.name}`}
            label={label}
            helper={t('inbox.titleHelper', { max: field.maxLength ?? 200 })}
            error={error}
          >
            <Input
              name={field.name}
              defaultValue={startingValue(field)}
              maxLength={field.maxLength ?? 200}
              autoComplete="off"
            />
          </Field>
        );
      })}
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('inbox.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
