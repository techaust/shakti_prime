'use client';

import type { ImplementedImportKind } from '@shakti/contracts';
import { Button, toast, Uploader, type UploadControls } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { roomForButtons } from '@shakti/ui/join';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { getImportReadyFile, startImport } from '../../actions/imports';
import { sizeParts } from '../../screens/files';
import { formatCount } from '../../screens/format';
import {
  IMPORT_CONTENT_TYPES,
  importContentType,
  jobHref,
  limitsInWords,
  type UploadLimits,
} from '../../screens/import-file';
import { useSayError } from '../../i18n/use-error-words';
import { useSendFile } from '../files/send-file';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { PageProps } from '../shell/page-layout';
import { ImportSteps, IMPORTS_PATH } from './import-steps';

const FORM = 'import-file-form';
const ROOM_FOR_ITS_BUTTONS =
  'max-md:[&_button]:h-auto max-md:[&_button]:min-h-control-phone max-md:[&_button]:max-w-full max-md:[&_button]:py-1.5 max-md:[&_button]:whitespace-normal';

/** The kind's own file, with the right columns in its top row, to fill in and bring back. */
export function ReadyFileButton({ kind }: { kind: ImplementedImportKind }) {
  const t = useTranslations('imports.upload');
  const { load, pending, failure } = useQuery<{ fileName: string; csv: string }>();
  return (
    <div className={`flex flex-col gap-2 ${roomForButtons}`}>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        pending={pending}
        onClick={() => {
          load(
            () => getImportReadyFile({ kind }),
            (file) => {
              saveFile(file.fileName, file.csv);
            },
          );
        }}
      >
        <DownloadIcon aria-hidden />
        {t('readyFile')}
      </Button>
      <FailureMessage failure={failure} />
    </div>
  );
}

/**
 * Step one of an import: the file of one kind, and the company when the kind belongs to one and
 * the person works in several. The file goes straight to the file store on a signed address
 * (docs/06-api.md §3.2) and passes its checks; then the server reads it and starts the import, and
 * the screen opens the job. A file whose checks take longer than the uploader waits is started with
 * the button once they are done.
 */
export function UploadForm({
  title,
  description,
  back,
  companies,
  asksCompany,
  kind,
  limits,
  children,
}: {
  title: string;
  description: string;
  back: NonNullable<PageProps['back']>;
  companies: { id: number; name: string }[];
  /** False for a kind that fills one list for every company. */
  asksCompany: boolean;
  kind: ImplementedImportKind;
  limits: UploadLimits;
  /** What the file must have, over the box. */
  children: ReactNode;
}) {
  const t = useTranslations('imports.upload');
  const files = useTranslations('files');
  const sendFile = useSendFile();
  // The two of the file itself stand on the page, which brings their sentences.
  const sayError = useSayError();
  const common = useTranslations('common');
  const router = useRouter();
  const start = useCommand(startImport);
  const chooses = asksCompany && companies.length > 1;
  const [entityId, setEntityId] = useState<number | undefined>(
    chooses ? undefined : companies[0]?.id,
  );
  // The uploaded file, once the server recorded it; and whether its checks are still running.
  const fileId = useRef<string | undefined>(undefined);
  const [uploaded, setUploaded] = useState<'none' | 'waiting' | 'ready'>('none');
  const [tried, setTried] = useState(false);
  const [opening, setOpening] = useState(false);
  const words = limitsInWords(limits);
  const size = sizeParts(limits.maxFileBytes);
  const guard = useLeaveGuard(uploaded !== 'none' && !opening);

  function begin(company: number) {
    const id = fileId.current;
    if (id === undefined || start.pending) return;
    start.run({ entityId: company, kind, fileId: id }, (job) => {
      setOpening(true);
      toast.success(
        t('done', { count: job.totalRows, shown: formatCount(job.totalRows), file: job.file.name }),
      );
      router.push(jobHref(job));
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    if (entityId === undefined || uploaded === 'none') return;
    begin(entityId);
  }

  return (
    <FormPage
      title={title}
      description={description}
      back={back}
      changes={0}
      failure={<FailureMessage failure={start.failure} />}
      save={
        <Button type="submit" form={FORM} pending={start.pending || opening}>
          {t('submit')}
        </Button>
      }
      cancel={
        <Button asChild variant="secondary">
          <Link href={IMPORTS_PATH}>{common('cancel')}</Link>
        </Button>
      }
    >
      <ImportSteps state={undefined} />
      {children}
      <form id={FORM} onSubmit={submit} className="flex flex-col gap-5" noValidate>
        {chooses ? (
          <RadioField
            legend={t('company')}
            name="entityId"
            look="chips"
            value={entityId === undefined ? undefined : String(entityId)}
            onValueChange={(value) => {
              setEntityId(Number(value));
              // Another company's store takes the file anew.
              fileId.current = undefined;
              setUploaded('none');
            }}
            options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
            error={tried && entityId === undefined ? t('companyMissing') : undefined}
          />
        ) : null}
        {entityId === undefined ? (
          <p className="text-text-muted">{t('chooseCompanyFirst')}</p>
        ) : (
          // On a phone with large text the box's button goes on in a second line.
          <div key={String(entityId)} className={ROOM_FOR_ITS_BUTTONS}>
            <Uploader
              id={`import-file-${String(entityId)}`}
              label={t('file')}
              hint={t('fileHelper', { megabytes: words.megabytes, rows: words.rows })}
              accept={IMPORT_CONTENT_TYPES}
              maxBytes={limits.maxFileBytes}
              typeOf={importContentType}
              text={{
                choose: files('uploader.choose'),
                drop: files('uploader.drop'),
                cancel: files('uploader.cancel'),
                retry: files('uploader.retry'),
                started: files('uploader.started'),
                halfway: files('uploader.halfway'),
                cancelled: files('uploader.cancelled'),
                failed: files('uploader.failed'),
                wrongType: sayError('import_file_type'),
                tooLarge: files('uploader.tooLarge', {
                  size: files(`size.${size.unit}`, { value: size.value }),
                }),
                empty: sayError('import_file_empty'),
              }}
              upload={(file: File, controls: UploadControls) =>
                sendFile(
                  file,
                  { entityId, purpose: 'import', contentType: importContentType(file) },
                  controls,
                  {
                    checking: files('uploader.checking'),
                    checkingLong: t('checkingLong'),
                    ready: t('ready'),
                    failed: files('uploader.failed'),
                    error: sayError,
                  },
                  (id) => {
                    fileId.current = id;
                    setUploaded('none');
                  },
                )
              }
              onUploaded={(result) => {
                if (result.status === 'done') {
                  setUploaded('ready');
                  begin(entityId);
                } else {
                  setUploaded('waiting');
                }
              }}
            />
          </div>
        )}
        {tried && entityId !== undefined && uploaded === 'none' ? (
          <p role="alert" className="text-danger">
            {t('fileMissing')}
          </p>
        ) : null}
      </form>
      {guard.question}
    </FormPage>
  );
}
