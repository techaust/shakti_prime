'use client';

import type { ImportJobDto, ImportRowDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listImportRows } from '../../actions/imports';
import type { ActionResult } from '../../actions/result';
import { CORRECTIONS_PAGE, correctionsCsv } from '../../screens/import-corrections';
import { screenKind } from '../../screens/import-wizard';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { settle } from '../screens/settle';
import { useQuery } from '../screens/use-command';
import { useRowSentences } from './row-sentences';

/** Every row of the job that needs correcting, page by page in the file's order. */
async function rowsToCorrect(job: ImportJobDto): Promise<ActionResult<ImportRowDto[]>> {
  const rows: ImportRowDto[] = [];
  let after: number | undefined;
  for (;;) {
    const page = await settle(() =>
      listImportRows({
        entityId: job.entityId,
        jobId: job.id,
        state: 'invalid',
        limit: CORRECTIONS_PAGE,
        ...(after === undefined ? {} : { after }),
      }),
    );
    if (!page.ok) return page;
    rows.push(...page.data.rows);
    if (page.data.nextAfter === null) return { ok: true, data: rows };
    after = page.data.nextAfter;
  }
}

/** Whether a job has rows to correct whose details are still kept. */
export function hasCorrections(job: Pick<ImportJobDto, 'invalidRows' | 'purgedAt'>): boolean {
  return job.invalidRows > 0 && job.purgedAt === null;
}

/**
 * Saves the rows that need correcting as a CSV file: the file's own columns and what to correct in
 * each row (visual audit P27).
 */
export function useCorrectionsDownload(job: ImportJobDto) {
  const t = useTranslations('imports.check');
  const { problem } = useRowSentences(screenKind(job.kind));
  const { load, pending, failure } = useQuery<ImportRowDto[]>();
  return {
    failure: <FailureMessage failure={failure} />,
    button: hasCorrections(job) ? (
      <Button
        variant="secondary"
        pending={pending}
        onClick={() => {
          load(
            () => rowsToCorrect(job),
            (rows) => {
              saveFile(
                t('correctFileName', { file: job.file.name.replace(/\.[^.]+$/, '') }),
                correctionsCsv(job.columns, rows, { heading: t('correctColumn'), problem }),
              );
            },
          );
        }}
      >
        {t('correctRows')}
      </Button>
    ) : null,
  };
}
