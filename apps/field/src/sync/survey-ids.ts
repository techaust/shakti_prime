import { Q, type Database } from '@nozbe/watermelondb';
import type { OutboxModel } from './models';
import { SYNC_TABLES } from './schema';

const SURVEY_COMMANDS = [
  'projects.survey.save',
  'projects.survey.submit',
  'projects.survey.photo.add',
  'projects.survey.photo.remove',
];

/** Stands for the job, unknown to the phone, whose survey the office has under an id. */
const NOT_ON_PHONE = '';

/**
 * An earlier version of the app could keep the first saves of two jobs' surveys under one id. The
 * office keeps the first survey it receives under an id and answers the second "not now" each time
 * it is sent, and nothing made after a "not now" is sent, so the phone's work would never leave it.
 * Before a push, an id stays with the job whose survey the office has under it, or else with the
 * job that used it first; the waiting commands of any other job move to an id of their own, each
 * with a new key, since the command is no longer the one an earlier try sent.
 *
 * The survey the office has under the id may be of a job that has left the person's work, which the
 * phone cannot see. So a job whose save the office has already refused for now, and of which the
 * phone has no survey after the pull before this, does not keep the id either: the office made
 * nothing of that job under it.
 */
export async function separateSurveyIds(
  database: Database,
  owner: string,
  make: {
    recordId: () => string;
    key: () => string;
    /** The caller's write of the store. */
    write: (work: () => Promise<void>) => Promise<void>;
  },
): Promise<void> {
  const rows = await database
    .get<OutboxModel>(SYNC_TABLES.outbox)
    .query(
      Q.where('owner', owner),
      Q.where('name', Q.oneOf(SURVEY_COMMANDS)),
      Q.where('status', Q.notEq('sent')),
      Q.sortBy('seq', Q.asc),
    )
    .fetch();
  if (rows.length === 0) return;
  const ids = [...new Set(rows.map((r) => String(r.input.surveyId)))];
  const jobs = [...new Set(rows.map((r) => String(r.input.projectId)))];
  const surveys = (
    await database
      .get(SYNC_TABLES.surveys)
      .query(Q.or(Q.where('id', Q.oneOf(ids)), Q.where('project_id', Q.oneOf(jobs))))
      .fetch()
  ).map((r) => ({ id: r.id, job: String(r._getRaw('project_id')) }));
  const jobOf = new Map(surveys.map(({ id, job }) => [id, job]));
  /** Whether the office may have, under a job the phone cannot see, the id this job's save names. */
  const refused = (id: string, job: string) =>
    !surveys.some((s) => s.job === job) &&
    rows.some(
      (r) =>
        r.name === 'projects.survey.save' &&
        r.input.surveyId === id &&
        r.input.projectId === job &&
        r.attempts > 0,
    );
  const moved = new Map<string, string>();
  const changes: { row: OutboxModel; from: string; to: string }[] = [];
  for (const row of rows) {
    const from = String(row.input.surveyId);
    const job = String(row.input.projectId);
    if (!jobOf.has(from)) jobOf.set(from, refused(from, job) ? NOT_ON_PHONE : job);
    if (jobOf.get(from) === job) continue;
    const to = moved.get(`${from}:${job}`) ?? make.recordId();
    moved.set(`${from}:${job}`, to);
    changes.push({ row, from, to });
  }
  if (changes.length === 0) return;
  await make.write(() =>
    database.batch(
      ...changes.map(({ row, from, to }) =>
        row.prepareUpdate((r) => {
          r._setRaw('input', JSON.stringify({ ...r.input, surveyId: to }));
          if (r.recordId === from) r._setRaw('record_id', to);
          if (r.parentId === from) r._setRaw('parent_id', to);
          r._setRaw('idempotency_key', make.key());
          r._setRaw('attempts', 0);
        }),
      ),
    ),
  );
}
