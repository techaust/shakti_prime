-- Throwing an import away (`imports.job.discard`), and the file that goes with it.
--
-- A request may not update `import_rows.raw_json` nor write `import_jobs.purged_at` (the import
-- purge's own columns), so the command clears the rows through the narrow function below, and the
-- purge's record of a deleted file counts a job thrown away among the jobs that have ended.

-- 1. Throws one import away: a job of a company of the request that nothing was added from yet
--    (`uploaded`, `mapped`, or `previewed` with no row added). It clears at once exactly what app.purge_import_rows()
--    clears later, what every row said and what it was read as, and the job becomes `discarded`,
--    marked purged. As there, each row's state, the reasons it was refused (codes only) and its
--    duplicate findings (ids only) stay, so the counts still add up. For a person holding
--    imports.write in the company; an opening stock file carries costs, whose rows its restrictive
--    policy hides, so it asks finance.cost.read too. The command checks the other rights of a kind.
--    Answers the rows cleared.
create function app.discard_import_job(p_entity smallint, p_job uuid)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_kind text;
  v_state text;
  v_added integer;
  v_rows integer;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('imports.write:entity') then
    raise exception 'a person with imports.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select j.kind, j.state, j.committed_rows into v_kind, v_state, v_added
    from public.import_jobs j
   where j.id = p_job and j.entity_id = p_entity
     for update;
  if v_state is null then
    raise exception 'no import of the company' using errcode = '42501';
  end if;
  if v_kind = 'opening_stock' and not app.has_perm('finance.cost.read:entity') then
    raise exception 'finance.cost.read is required' using errcode = '42501';
  end if;
  if v_state not in ('uploaded', 'mapped', 'previewed') then
    raise exception 'an import that is % is not thrown away', v_state using errcode = '55000';
  end if;
  if v_added > 0 then
    raise exception 'an import that added rows is not thrown away' using errcode = '55000';
  end if;

  update public.import_rows r
     set raw_json = '{}'::jsonb, normalised_json = null, updated_by = v_actor
   where r.job_id = p_job
     and (r.raw_json <> '{}'::jsonb or r.normalised_json is not null);
  get diagnostics v_rows = row_count;

  update public.import_jobs j
     set state = 'discarded', purged_at = coalesce(j.purged_at, pg_catalog.now()),
         updated_by = v_actor
   where j.id = p_job;
  return v_rows;
end
$$;
--> statement-breakpoint
revoke execute on function app.discard_import_job(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.discard_import_job(smallint, uuid) to app_user;
--> statement-breakpoint

-- 2. As the audit fixes wrote it, with a job thrown away among those whose file goes at once.
create or replace function app.record_import_files_deleted(p_entity smallint,
                                                           p_open_days integer,
                                                           p_files uuid[])
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_done uuid[];
begin
  if v_actor is null or not app.has_perm('imports.process:entity') then
    raise exception 'imports.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_open_days is null or p_open_days < 1 or p_open_days > 90 then
    raise exception 'an import file is kept between 1 and 90 days' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(coalesce(p_files, '{}'::uuid[])) > 500 then
    raise exception 'a call records at most 500 files' using errcode = '22023';
  end if;

  with done as (
    update public.files f
       set deleted_at = pg_catalog.now(), updated_by = v_actor
     where f.id = any (coalesce(p_files, '{}'::uuid[]))
       and f.entity_id = p_entity
       and f.purpose = 'import'
       and f.deleted_at is null
       and (f.created_at < pg_catalog.now() - pg_catalog.make_interval(days => p_open_days)
            or exists (select 1 from public.import_jobs j
                        where j.file_id = f.id
                          and j.state in ('committed', 'failed', 'rolled_back', 'discarded')))
    returning f.id
  )
  select coalesce(pg_catalog.array_agg(done.id order by done.id), '{}') into v_done from done;

  if pg_catalog.cardinality(v_done) > 0 then
    insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error)
    values (v_run, 'import-files-purge', v_started, pg_catalog.clock_timestamp(),
            pg_catalog.cardinality(v_done), null);
  end if;
  return v_done;
end
$$;
--> statement-breakpoint
revoke execute on function app.record_import_files_deleted(smallint, integer, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_import_files_deleted(smallint, integer, uuid[]) to app_user;
