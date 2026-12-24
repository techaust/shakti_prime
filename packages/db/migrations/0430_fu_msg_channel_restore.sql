-- A company's number taken out of use may be brought back (org.channel.restore, docs/05-database.md
-- §6.1). The guard accepts exactly that change: the active mark set again on the row as it stands,
-- its reference, header and verification untouched. A number put in use, brought back or new
-- (org.channel.set), must not be in use in another company. The guard is a definer because the other
-- companies' rows are outside the request; it answers nothing of them but the refusal. Two companies
-- putting one number in use at the same moment take turns on a lock held to the end of the
-- transaction, so the second sees the first. Everything else a request may change on the row stays
-- as the column grants and policies of entity_channels allow it.
create or replace function app.entity_channels_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_active or (tg_op = 'UPDATE' and old.is_active) then
    return new;
  end if;
  if tg_op = 'UPDATE' and
     (new.id, new.entity_id, new.channel, new.number_e164, new.provider_ref, new.dlt_header,
      new.verified_at)
     is distinct from
     (old.id, old.entity_id, old.channel, old.number_e164, old.provider_ref, old.dlt_header,
      old.verified_at) then
    raise exception 'a number is brought back as it was' using errcode = 'check_violation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended('entity_channels:' || new.number_e164, 0));
  if exists (select 1 from public.entity_channels ec
              where ec.number_e164 = new.number_e164 and ec.is_active
                and ec.entity_id <> new.entity_id) then
    raise exception 'the number is in use in another company'
      using errcode = 'unique_violation', constraint = 'entity_channels_number_elsewhere';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.entity_channels_guard() from public, readonly_reporter;
--> statement-breakpoint
drop trigger entity_channels_guard on entity_channels;
--> statement-breakpoint
create trigger entity_channels_guard before insert or update on entity_channels
  for each row execute function app.entity_channels_guard();
