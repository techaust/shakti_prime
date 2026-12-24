import type { RefusedFilesDto } from '@shakti/contracts';
import { executeQuery, refusedFiles, type FileStore, type KeyValue } from '@shakti/domain';
import { defaultAuthDeps } from '../../auth/deps';
import { logger as appLogger } from '../../log';
import { sentryAlertSink, type AlertSink } from '../../observability/alerts';
import { systemWorkersPrincipal } from '../events/system-principal';

/** How long the store keeps what was told, renewed by every hour's run while it lasts. */
const TOLD_SECONDS = 7 * 24 * 60 * 60;

const TOLD_KEY = 'files:refused:told';

/** A company and kind of file, as the notice and what was told name it. */
const subjectOf = ({ company, kind }: Pick<RefusedFilesDto, 'company' | 'kind'>) =>
  `${company}:${kind}`;

export interface RefusedNoticeDeps {
  store: FileStore | undefined;
  requestId: string;
  keyValue?: KeyValue;
  alerts?: AlertSink;
}

/**
 * Tells whoever looks after the system of the files the store has refused to delete for two days
 * (`app.files_refused()`), on the notice of the hourly files sweep (`job.failing`, `files-sweep`):
 * once for each company and kind of file with how many, never a file, a key or a name, and again
 * only when that company's files of that kind have all gone in between. What was told is one entry
 * in the key-value store, written again each hour while anything is refused, so it does not run out
 * under a refusal that lasts; where the store cannot say what was told, telling twice beats not
 * telling. Answers how many files are refused.
 */
export async function tellRefusedFiles(deps: RefusedNoticeDeps): Promise<number> {
  const { store, requestId } = deps;
  if (store === undefined) return 0;
  const keyValue = deps.keyValue ?? defaultAuthDeps().keyValue;
  const alerts = deps.alerts ?? sentryAlertSink;
  // From the database itself (`app_user`): a copy that lags would tell of files that have gone.
  const refused = await executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId },
    (ctx) => refusedFiles(ctx, store.bucket),
    { name: 'files.refused', pool: 'app_user' },
  );
  let told = new Set<string>();
  try {
    told = new Set((await keyValue.get(TOLD_KEY))?.split(' ') ?? []);
  } catch (error) {
    appLogger.log('warn', 'files.refused_not_read', { requestId, error });
  }
  for (const entry of refused) {
    const subject = subjectOf(entry);
    if (told.has(subject)) continue;
    await alerts.report('job.failing', {
      job: 'files-sweep',
      subject,
      company: entry.company,
      kind: entry.kind,
      files: entry.files,
    });
  }
  try {
    if (refused.length > 0) {
      await keyValue.set(TOLD_KEY, refused.map(subjectOf).join(' '), TOLD_SECONDS);
    } else if (told.size > 0) {
      await keyValue.del(TOLD_KEY);
    }
  } catch (error) {
    appLogger.log('warn', 'files.refused_not_kept', { requestId, error });
  }
  return refused.reduce((sum, entry) => sum + entry.files, 0);
}
