-- F3 (docs/runs/phase4/f3-field-jobs.md): the three guards of 0342 refuse a request that names a
-- caller who is not a person (an agent, the platform or a voice session), as J6's
-- app.qc_inspections_guard() does; a statement with no caller at all is the table owner's own (a
-- migration, the suites' fixtures), which every policy already refuses to a request role, since
-- each asks for the caller as the row's author.
create or replace function app.surveys_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a survey' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE'
     and (old.state <> 'open'
          or (new.project_id, new.entity_id, new.kind, new.engineer_id, new.created_by)
             is distinct from (old.project_id, old.entity_id, old.kind, old.engineer_id, old.created_by)) then
    raise exception 'a submitted survey is final, and a survey keeps its project'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create or replace function app.survey_photos_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a survey photo' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE'
     and (old.removed_at is not null
          or (new.survey_id, new.project_id, new.entity_id, new.file_id, new.requirement_code,
              new.added_by, new.added_at)
             is distinct from (old.survey_id, old.project_id, old.entity_id, old.file_id,
                               old.requirement_code, old.added_by, old.added_at)) then
    raise exception 'a survey photo is only removed, once' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create or replace function app.project_signatures_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a signature' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
