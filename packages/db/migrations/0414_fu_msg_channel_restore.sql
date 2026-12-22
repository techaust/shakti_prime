-- A company's number taken out of use may be brought back (org.channel.restore, docs/05-database.md
-- §6.1). The guard accepts exactly that change: the active mark set again on the row as it stands,
-- its reference, header and verification untouched, and only while no other company has the number in
-- use. It is a definer because the other companies' rows are outside the request; it answers nothing
-- of them but the refusal. Two companies bringing back one number at the same moment take turns on a
-- lock held to the end of the transaction, so the second sees the first. Everything else a request
-- may change on the row stays as the column grants and policies of entity_channels allow it.
create or replace function app.entity_channels_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if old.is_active or not new.is_active then
    return new;
  end if;
  if (new.id, new.entity_id, new.channel, new.number_e164, new.provider_ref, new.dlt_header,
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
