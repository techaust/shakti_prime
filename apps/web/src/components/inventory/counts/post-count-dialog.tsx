'use client';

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
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { postStockCount } from '../../../actions/stock-counts';
import { useFieldFailure } from '../../screens/failure';
import { SaveFailure } from '../../screens/save-failure';
import { formText } from '../../screens/form-data';
import { useCommand } from '../../screens/use-command';

/** A serial number the records have and the count did not find. */
export interface MissingSerial {
  lineId: string;
  serialNo: string;
}

const NOTE = { least: 3, most: 300 };
const outside = (text: string) => text.length < NOTE.least || text.length > NOTE.most;

/**
 * The question before a count is posted: how many items change and that it does not come back, with
 * the note kept with every movement and why each missing serial is missing. The number of lines that
 * change stock is sent with the post: a count that would change another by then is refused, and the
 * page behind is read again.
 */
export function PostCountDialog({
  entityId,
  countId,
  changes,
  itemsDiffer,
  missing,
  returnFocusTo,
  onClose,
}: {
  entityId: number;
  countId: string;
  changes: number;
  itemsDiffer: number;
  missing: readonly MissingSerial[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('inventory.counts.review.post');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(async (input: unknown, key?: unknown) => {
    const answer = await postStockCount(input, key);
    // The count has changed: the question is asked again with what the page now reads.
    if (!answer.ok && answer.error === 'concurrent_change') router.refresh();
    return answer;
  });
  const { fieldError, formFailure } = useFieldFailure(failure, ['note']);
  const [problem, setProblem] = useState<string | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const note = formText(data, 'note');
    if (outside(note)) {
      setProblem('note');
      return;
    }
    const serialNotes = missing.flatMap(({ lineId }) => {
      const text = formText(data, `serial-${lineId}`);
      return text === '' ? [] : [{ lineId, note: text }];
    });
    const wrong = serialNotes.find((each) => outside(each.note));
    if (wrong !== undefined) {
      setProblem(wrong.lineId);
      return;
    }
    setProblem(undefined);
    run({ entityId, countId, seenChanges: changes, note, serialNotes }, () => {
      toast.success(t('posted'));
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro', { count: itemsDiffer })}</DialogDescription>
          </DialogHeader>
          <Field
            id="count-post-note"
            label={t('note')}
            helper={t('noteHelper')}
            error={problem === 'note' ? t('noteInvalid') : fieldError('note')}
          >
            <Textarea name="note" rows={3} maxLength={NOTE.most} />
          </Field>
          {missing.map(({ lineId, serialNo }) => (
            <Field
              key={lineId}
              id={`count-post-serial-${lineId}`}
              label={t('serialNote', { serial: serialNo })}
              error={problem === lineId ? t('serialNoteInvalid') : undefined}
            >
              <Input name={`serial-${lineId}`} maxLength={NOTE.most} autoComplete="off" />
            </Field>
          ))}
          <SaveFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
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
