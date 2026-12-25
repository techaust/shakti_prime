'use client';

import type { StoredRoundStoppedDto } from '@shakti/contracts';
import { Button, Field, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { releaseStoredFiles } from '../../actions/files';
import { formText } from '../screens/form-data';
import { formatDate } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Admin › Integration health: why the files with no record are not deleted any more, and an
 * Executive's word that it may go on (`files.round.release`), once the files are counted. Shown
 * only while a stop stands.
 */
export function StoredFilesStop({ stop }: { stop: StoredRoundStoppedDto }) {
  const t = useTranslations('integrations.storedFiles');
  const [answered, setAnswered] = useState(false);
  const { run, pending, failure } = useCommand(releaseStoredFiles);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  if (answered) return null;
  const { files, recorded } = stop;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || files === null) return;
    const reason = formText(new FormData(e.currentTarget), 'reason').trim();
    run({ stopId: stop.id, files, reason }, () => {
      setAnswered(true);
      toast.success(t('done'));
    });
  }

  return (
    <section aria-labelledby="stored-files-stop" className="flex flex-col gap-3">
      <h2 id="stored-files-stop" className="text-h3">
        {t('heading')}
      </h2>
      <p>
        {t(stop.cause === 'too_many' ? 'tooMany' : 'restored', {
          date: formatDate(stop.stoppedAt),
        })}
      </p>
      {files === null || recorded === null ? (
        <p>{t('counting')}</p>
      ) : (
        <>
          <p className="font-semibold">{t('counted', { files, recorded })}</p>
          <p>{t('before')}</p>
          <form onSubmit={submit} className="flex max-w-xl flex-col items-start gap-4" noValidate>
            <Field
              id="stored-files-stop-reason"
              label={t('reason')}
              error={fieldError('reason')}
              className="w-full"
            >
              <Textarea name="reason" maxLength={500} rows={3} required />
            </Field>
            <FailureMessage failure={formFailure} />
            <Button type="submit" variant="danger" pending={pending}>
              {t('submit')}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}
