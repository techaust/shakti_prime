'use client';

import type { KnowledgeSensitivity } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Uploader,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { addKnowledgeFile } from '../../actions/knowledge';
import { sizeParts } from '../../screens/files';
import { nameOfFile } from '../../screens/knowledge';
import { apart } from '../assistants/apart';
import { useSayError } from '../../i18n/use-error-words';
import { useSendFile } from '../files/send-file';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import type { KnowledgeWriter } from './add-file-button';

/** The vault's Office and WAV types by their name's ending, for a browser that does not say the type. */
const BY_ENDING: Readonly<Record<string, string>> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  wav: 'audio/wav',
};

/** The names browsers give a WAV, each taken as the one type the vault knows. */
const WAV_NAMES = new Set(['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave']);

function vaultTypeOf(file: File): string {
  if (WAV_NAMES.has(file.type)) return 'audio/wav';
  if (file.type !== '') return file.type;
  const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(BY_ENDING, ending) ? (BY_ENDING[ending] ?? '') : '';
}

/** Who a new file is for: one company, or every company (`group`). */
type ForChoice = number | 'group';

/** An upload whose bytes have landed: the file, its id and the company it is stored in. */
interface Landed {
  file: File;
  fileId: string;
  entityId: number;
}

/** Progress nobody watches: a file sent again for another company, under the button's own wait. */
const unwatched = (): UploadControls => ({
  onProgress: () => undefined,
  onWaiting: () => undefined,
  signal: new AbortController().signal,
});

/**
 * Add a file to the Knowledge Vault (docs/03-roadmap-appendix/phase1.md §8.4), loaded when it is
 * opened. The file comes first and gives its name; then whom it is for and who may find it; then
 * Add the file, which records it (`knowledge.file.add`). A file for every company is stored with
 * the first company viewed and offered only while All companies is chosen. An upload belongs to
 * the company it was stored in, so a file whose company is changed after it is sent again.
 */
export function AddFileDialog({
  writer,
  onClose,
  onAdded,
}: {
  writer: KnowledgeWriter;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useTranslations('knowledge');
  const files = useTranslations('files');
  const sendFile = useSendFile();
  const sayError = useSayError();
  const common = useTranslations('common');
  const { companies, allCompanies, limit, sensitivities } = writer;
  const add = useCommand(addKnowledgeFile);
  const firstCompany = companies[0]?.id ?? 0;
  // The name the last file gave, so the next one's takes its place unless a person has written one.
  const [given, setGiven] = useState('');
  const [name, setName] = useState('');
  const [forChoice, setForChoice] = useState<ForChoice>(allCompanies ? 'group' : firstCompany);
  const [sensitivity, setSensitivity] = useState<KnowledgeSensitivity>(
    sensitivities[0] ?? 'staff_ai_ok',
  );
  const [landed, setLanded] = useState<Landed>();
  const [problem, setProblem] = useState<'nameMissing' | 'uploadFirst'>();
  const [sending, setSending] = useState(false);
  const [notSent, setNotSent] = useState('');
  const recorded = useRef<Landed | undefined>(undefined);

  const storedIn = forChoice === 'group' ? firstCompany : forChoice;
  const sizeText = (bytes: number) => {
    const { unit, value } = sizeParts(bytes);
    return files(`size.${unit}`, { value });
  };
  const tooLarge = t('add.tooLarge', {
    size: sizeText(limit.maxBytes),
    recordingSize: sizeText(limit.recordingMaxBytes),
  });

  const send = async (
    file: File,
    entityId: number,
    controls: UploadControls,
  ): Promise<{ result: UploadResult; landed: Landed | undefined }> => {
    let fileId: string | undefined;
    const result = await sendFile(
      file,
      { entityId, purpose: 'knowledge', contentType: vaultTypeOf(file) },
      controls,
      {
        checking: files('uploader.checking'),
        checkingLong: files('uploader.checkingLong'),
        ready: t('add.uploaded'),
        failed: files('uploader.failed'),
        error: sayError,
      },
      (id) => {
        fileId = id;
      },
    );
    // Checked or still being checked: either way the file may be added now.
    return {
      result,
      landed:
        fileId === undefined || result.status === 'failed' ? undefined : { file, fileId, entityId },
    };
  };

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (landed === undefined) {
      setProblem('uploadFirst');
      return;
    }
    if (name.trim() === '') {
      setProblem('nameMissing');
      return;
    }
    setProblem(undefined);
    setNotSent('');
    let stored = landed;
    if (stored.entityId !== storedIn) {
      setSending(true);
      const again = await send(stored.file, storedIn, unwatched());
      setSending(false);
      if (again.landed === undefined) {
        setNotSent(again.result.message);
        return;
      }
      stored = again.landed;
      setLanded(stored);
    }
    add.run(
      {
        entityId: stored.entityId,
        fileId: stored.fileId,
        title: name.trim(),
        sensitivity,
        wholeGroup: forChoice === 'group',
      },
      onAdded,
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* The form scrolls inside itself, so its buttons stay in sight on a phone. */}
      <DialogContent
        closeLabel={common('close')}
        aria-describedby={undefined}
        className="overflow-hidden"
      >
        <form
          onSubmit={(event) => void submit(event)}
          className="flex min-h-0 flex-col gap-4"
          noValidate
        >
          <DialogHeader>
            <DialogTitle>{t('add.title')}</DialogTitle>
          </DialogHeader>
          <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-1">
            <div className="flex flex-col gap-2">
              <Uploader
                id="knowledge-file"
                label={t('add.file')}
                hint={t('add.kinds')}
                accept={limit.contentTypes}
                maxBytes={Math.max(limit.maxBytes, limit.recordingMaxBytes)}
                typeOf={vaultTypeOf}
                text={{
                  choose: files('uploader.choose'),
                  drop: files('uploader.drop'),
                  cancel: files('uploader.cancel'),
                  retry: files('uploader.retry'),
                  started: files('uploader.started'),
                  halfway: files('uploader.halfway'),
                  cancelled: files('uploader.cancelled'),
                  failed: files('uploader.failed'),
                  wrongType: t('add.wrongType'),
                  tooLarge,
                  empty: files('uploader.empty'),
                }}
                upload={async (file, controls) => {
                  setLanded(undefined);
                  setProblem(undefined);
                  // The uploader holds every file to a recording's size; any other is smaller.
                  if (vaultTypeOf(file) !== 'audio/wav' && file.size > limit.maxBytes) {
                    return { status: 'failed', message: tooLarge, canRetry: false };
                  }
                  const suggested = nameOfFile(file.name);
                  setGiven(suggested);
                  setName((typed) => (typed.trim() === '' || typed === given ? suggested : typed));
                  const sent = await send(file, storedIn, controls);
                  recorded.current = sent.landed;
                  return sent.result;
                }}
                onUploaded={() => {
                  setLanded(recorded.current);
                }}
              />
              {/* A file refused after this one leaves this one to be added: say which it is. */}
              {landed === undefined ? null : (
                <p className="text-text-muted break-words">
                  {t.rich('add.chosen', { file: landed.file.name, ...apart })}
                </p>
              )}
              {problem === 'uploadFirst' ? (
                <p role="alert" className="text-danger">
                  {t('add.uploadFirst')}
                </p>
              ) : null}
            </div>
            <Field
              id="knowledge-name"
              label={t('add.name')}
              helper={t('add.nameHint')}
              error={problem === 'nameMissing' ? t('add.nameMissing') : undefined}
            >
              <Input
                value={name}
                maxLength={200}
                autoComplete="off"
                onChange={(e) => {
                  setName(e.target.value);
                }}
              />
            </Field>
            <Field
              id="knowledge-for"
              label={t('add.for')}
              {...(allCompanies ? {} : { helper: t('add.forHint') })}
            >
              <Select
                value={String(forChoice)}
                disabled={sending}
                onChange={(e) => {
                  setForChoice(e.target.value === 'group' ? 'group' : Number(e.target.value));
                }}
              >
                {allCompanies ? <option value="group">{t('list.everyCompany')}</option> : null}
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <RadioField
              legend={t('add.whoFinds')}
              name="knowledge-who"
              value={sensitivity}
              onValueChange={setSensitivity}
              options={sensitivities.map((s) => ({
                value: s,
                label: t(`sensitivity.${s}`),
                detail: t(`sensitivityHelp.${s}`),
              }))}
            />
            {notSent === '' ? null : (
              <p role="alert" className="text-danger">
                {notSent}
              </p>
            )}
            <FailureMessage failure={add.failure} />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={add.pending || sending}>
              {t('add.addButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
