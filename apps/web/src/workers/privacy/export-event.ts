import { IdSchema, type DeliveredEvent, type Principal } from '@shakti/contracts';
import {
  buildPrivacyExport,
  executeCommand,
  executeQuery,
  getStoredFile,
  PRIVACY_EXPORT_CONTENT_TYPE,
  privacyExportKey,
  privacyExportRecords,
  recordPrivacyExport,
  sha256Hex,
  type FileStore,
  type Logger,
  type PrivacyExportCopy,
} from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { logger as appLogger } from '../../log';
import { formatDate } from '../../print/format';


/** The archive's words, from the message catalogue (`privacyExport`); English, as every file. */
export function privacyExportCopy(madeOn: Date): PrivacyExportCopy & { archiveName: string } {
  const t = createTranslator({ locale: 'en', messages: en, namespace: 'privacyExport' });
  const date = formatDate(madeOn);
  const files = (section: Parameters<PrivacyExportCopy['fileName']>[0]) => t(`files.${section}`);
  return {
    archiveName: t('archiveName', { date }),
    fileName: files,
    header: (section, column) =>
      t(`headers.${section}.${column}` as Parameters<typeof t>[0]),
    yes: t('yes'),
    no: t('no'),
    noteName: t('noteName'),
    note: (counts) => {
      const parts = Object.entries(counts).map(([section, rows]) =>
        t('note.part', { file: files(section as keyof typeof counts), rows }),
      );
      return [
        t('note.title'),
        '',
        t('note.intro', { date }),
        '',
        ...(parts.length === 0 ? [t('note.none')] : parts),
        '',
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
 * under the file's own key and records it on the request with the rows of each part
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
  const fileId = IdSchema.parse(event.payload['fileId']);
  const requestId = event.aggregateId;
  const entityId = event.entityId;
  const scope = { entityIds: [entityId], requestId: deps.requestId };
  const existing = await executeQuery(
    deps.principal,
    scope,
    (ctx) => getStoredFile(ctx, fileId),
    { name: 'privacy.export.recorded' },
  );
  if (existing !== undefined) return { outcome: 'already', fileId };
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
  const archive = buildPrivacyExport(records, copy);
  const key = privacyExportKey(entityId, fileId);
  await deps.store.put(key, archive.bytes, PRIVACY_EXPORT_CONTENT_TYPE);
  // The store keeps the first bytes put under a key; a delivery that ran again records those.
  const stored = (await deps.store.get(key)) ?? archive.bytes;
  const recorded = await executeCommand(
    deps.principal,
    scope,
    recordPrivacyExport,
    {
      entityId,
      requestId,
      fileId,
      bucket: deps.store.bucket,
      key,
      name: copy.archiveName,
      size: stored.length,
      sha256: sha256Hex(stored),
      counts: archive.counts,
    },
    { hosted: deps.hosted },
  );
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
