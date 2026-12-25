import { IdSchema, type DeliveredEvent, type Principal } from '@shakti/contracts';
import {
  buildPrivacyExport,
  dropFileBytes,
  executeCommand,
  executeQuery,
  getStoredFile,
  markMayStillGo,
  PRIVACY_EXPORT_CONTENT_TYPE,
  privacyExportKey,
  privacyExportRecords,
  recordPrivacyExport,
  reserveFile,
  sha256Hex,
  storeRowFirst,
  type FileStore,
  type Logger,
  type PrivacyExportCopy,
} from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { logger as appLogger } from '../../log';
import { formatDate } from '../../print/format';

/** The archive's words, from the message catalogue (`privacyExport`); English, as every file. */
export function privacyExportCopy(madeOn: Date): PrivacyExportCopy & {
  archiveName: string;
  mediaFile: (n: number, at: Date, ext: string) => string;
} {
  const t = createTranslator({ locale: 'en', messages: en, namespace: 'privacyExport' });
  const date = formatDate(madeOn);
  const files = (section: Parameters<PrivacyExportCopy['fileName']>[0]) => t(`files.${section}`);
  return {
    archiveName: t('archiveName', { date }),
    mediaFile: (n, at, ext) => t('mediaFile', { n, date: formatDate(at).replaceAll('-', ''), ext }),
    fileName: files,
    header: (section, column) => t(`headers.${section}.${column}` as Parameters<typeof t>[0]),
    yes: t('yes'),
    no: t('no'),
    noteName: t('noteName'),
    note: (counts, leftOut) => {
      const parts = Object.entries(counts).map(([section, rows]) =>
        t('note.part', { file: files(section as keyof typeof counts), rows }),
      );
      return [
        t('note.title'),
        '',
        t('note.intro', { date }),
        '',
        ...(parts.length === 0 && !leftOut ? [t('note.none')] : parts),
        '',
        ...(leftOut ? [t('note.leftOut')] : []),
        t('note.masked'),
        t('note.questions'),
        '',
      ].join('\r\n');
    },
  };
}

export interface PrivacyExportDeps {
  /** `system:workers` for the event's company, holding `privacy.export.build`. */
  principal: Principal;
  requestId: string;
  store: FileStore;
  hosted: boolean;
  now?: () => Date;
  logger?: Logger;
}

export type PrivacyExportOutcome =
  | { outcome: 'built'; fileId: string; rows: number; bytes: number; attached: boolean }
  | { outcome: 'already'; fileId: string }
  | { outcome: 'not_wanted'; fileId: string };

/**
 * The export of a person's records for their access request (DP1, point 2), on
 * `privacy.export.requested`, as the worker principal of the request's company: it reads the
 * person's records through `app.privacy_export_records()` (only for the file the request last
 * asked for), writes them masked as the screens mask them (`buildPrivacyExport`), stores the ZIP
 * under the file's own key, its row first (`storeRowFirst`), and records it on the request with the rows of each part
 * (`privacy.export.record`, audited). A file already recorded means a delivery ran before, and
 * nothing is built again; a request that no longer wants the file (answered, refused, or asked
 * again since) builds nothing. The log line carries ids and counts only.
 */
export async function buildPrivacyExportJob(
  event: DeliveredEvent,
  deps: PrivacyExportDeps,
): Promise<PrivacyExportOutcome> {
  const log = deps.logger ?? appLogger;
  // What `privacy.export.requested` carries: the file the export is stored as.
  const fileId = IdSchema.parse(event.payload.fileId);
  const requestId = event.aggregateId;
  const entityId = event.entityId;
  const scope = { entityIds: [entityId], requestId: deps.requestId };
  const existing = await executeQuery(deps.principal, scope, (ctx) => getStoredFile(ctx, fileId), {
    name: 'privacy.export.recorded',
  });
  if (existing?.status === 'ready' || (existing !== undefined && existing.deletedAt !== null)) {
    return { outcome: 'already', fileId };
  }
  const records = await executeQuery(
    deps.principal,
    scope,
    (ctx) => privacyExportRecords(ctx, entityId, requestId, fileId),
    { name: 'privacy.export.records' },
  );
  if (records === undefined) {
    log.log('info', 'privacy.export.not_wanted', { requestId: deps.requestId, fileId });
    return { outcome: 'not_wanted', fileId };
  }
  const now = (deps.now ?? (() => new Date()))();
  const copy = privacyExportCopy(now);
  // The files the person sent on WhatsApp go into the archive's folder; their keys never do.
  const attachments: { name: string; data: Uint8Array }[] = [];
  const media: Record<string, unknown>[] = [];
  for (const row of records.media ?? []) {
    const key = typeof row.key === 'string' ? row.key : '';
    const bytes = key === '' ? undefined : await deps.store.get(key);
    if (bytes === undefined) continue;
    const at = new Date(typeof row.at === 'string' ? row.at : now.toISOString());
    const ext = /\.([a-z0-9]{2,4})$/.exec(key)?.[1] ?? 'bin';
    const name = copy.mediaFile(media.length + 1, at, ext);
    attachments.push({ name, data: bytes });
    media.push({ at: row.at, file: name });
  }
  const archive = buildPrivacyExport({ ...records, media }, copy, attachments);
  const key = privacyExportKey(entityId, fileId);
  const options = { hosted: deps.hosted, fileStore: deps.store };
  const file = { entityId, fileId, bucket: deps.store.bucket, key, name: copy.archiveName };
  const result = await storeRowFirst({
    store: deps.store,
    key,
    bytes: archive.bytes,
    contentType: PRIVACY_EXPORT_CONTENT_TYPE,
    reserve: async () => {
      const reserved = await executeCommand(
        deps.principal,
        scope,
        reserveFile,
        {
          ...file,
          purpose: 'privacy_export',
          contentType: PRIVACY_EXPORT_CONTENT_TYPE,
          size: archive.bytes.length,
          sha256: sha256Hex(archive.bytes),
        },
        options,
      );
      return reserved.reservation;
    },
    record: (stored) =>
      executeCommand(
        deps.principal,
        scope,
        recordPrivacyExport,
        {
          ...file,
          requestId,
          size: stored.length,
          sha256: sha256Hex(stored),
          counts: archive.counts,
        },
        options,
      ),
    drop: () => executeCommand(deps.principal, scope, dropFileBytes, { entityId, fileId }, options),
    dropFailed: async (error) => {
      // Its `pending` row stands, by which the hourly files sweep finds it a day later.
      log.log('warn', 'privacy.export.not_dropped', { requestId: deps.requestId, fileId, error });
      await markMayStillGo(deps.principal, scope, { entityId, fileId }, log);
    },
  });
  if (result.outcome !== 'stored') return { outcome: 'already', fileId };
  const { recorded, bytes: stored } = result;
  log.log('info', 'privacy.export.built', {
    requestId: deps.requestId,
    fileId,
    rows: archive.rows,
    bytes: stored.length,
    attached: recorded.attached,
  });
  return {
    outcome: 'built',
    fileId,
    rows: archive.rows,
    bytes: stored.length,
    attached: recorded.attached,
  };
}
