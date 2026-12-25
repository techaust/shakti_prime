'use client';

import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { issueSalarySheet, makeSalarySheetFile } from '../../actions/salary-sheets';
import { monthName } from '../../screens/calendar-days';
import { SALARY_SHEET_REASON_MAX, SALARY_SHEET_REASON_MIN } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { useAsking } from '../finance/use-asking';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

/**
 * Make a month's sheet for the CA (HR4, `hr.salary_sheet.issue`): it asks first, saying the sheet
 * is never changed afterwards, whom and what it takes and what is still open; a version after the
 * first asks what changed, which the CA reads. `seenVersion` is the version the page showed, so one
 * somebody made meanwhile refuses this one, as days or money changed since (`figures`) do.
 */
export function MakeSheet({
  entityId,
  month,
  seenVersion,
  figures,
  takes,
  main,
}: {
  entityId: number;
  month: string;
  seenVersion: number;
  /** The page's own word for every row of the month, too many to send back. */
  figures: string;
  /** What the sheet would take now, over the whole month, and what is still open. */
  takes: { people: number; incentives: string; claims: string; open: number };
  /** The page's main action; a sheet that still holds good is made again from a quiet button. */
  main: boolean;
}) {
  const t = useTranslations('hr.salarySheets');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(issueSalarySheet);
  const { seen, changed } = useAsRead({ figures }, failure, {
    figures: { label: t('figures') },
  });
  const [short, setShort] = useState(false);
  const later = seenVersion > 0;
  const version = seenVersion + 1;
  const name = monthName(month);
  const sums = {
    people: takes.people,
    incentives: formatRupees(takes.incentives),
    claims: formatRupees(takes.claims),
    open: takes.open,
  };
  return (
    <>
      <Button
        variant={main ? 'primary' : 'secondary'}
        onClick={() => {
          setShort(false);
          ask();
        }}
      >
        {later ? t('makeVersion', { version }) : t('make')}
      </Button>
      <Question
        {...question}
        title={
          later ? t('questionVersion', { version, month: name }) : t('question', { month: name })
        }
        detail={later ? t('detailVersion', { ...sums, previous: seenVersion }) : t('detail', sums)}
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        error={short ? t('reasonInvalid') : changed === undefined ? question.error : undefined}
        changed={changed}
        {...(later
          ? {
              reason: {
                label: t('reason'),
                helper: t('reasonHelper'),
                required: true,
                maxLength: SALARY_SHEET_REASON_MAX,
                missingText: t('reasonInvalid'),
              },
            }
          : {})}
        onConfirm={(reason) => {
          const tooShort = later && reason.length < SALARY_SHEET_REASON_MIN;
          setShort(tooShort);
          if (tooShort) return;
          run({ entityId, month, seenVersion, seen, ...(later ? { reason } : {}) }, (made) =>
            t(made.fileStored ? 'made' : 'madeNoFile', { version: made.sheet.version }),
          );
        }}
      />
    </>
  );
}

/** The workbook of a version whose file was not stored the first time, from its own lines. */
export function MakeFileAgain({
  entityId,
  sheetId,
  version,
}: {
  entityId: number;
  sheetId: string;
  version: number;
}) {
  const t = useTranslations('hr.salarySheets');
  const router = useRouter();
  const { run, pending, failure } = useCommand(makeSalarySheetFile);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        size="sm"
        pending={pending}
        aria-label={t('makeFileLabel', { version })}
        onClick={() => {
          run({ entityId, sheetId }, () => {
            toast.success(t('fileMade', { version }));
            router.refresh();
          });
        }}
      >
        {t('makeFile')}
      </Button>
      <FailureMessage failure={failure} />
    </div>
  );
}
