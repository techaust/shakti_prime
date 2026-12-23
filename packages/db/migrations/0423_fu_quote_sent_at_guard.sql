-- When a quote was sent (docs/05-database.md §6.4): `quotes.sent_at` is written once, in the change
-- that moves a draft to `sent`, and never moved, cleared or filled in afterwards, so sending again
-- or a later change of state keeps it, and a quote sent before the column existed stays empty
-- rather than take a guessed date. The person's send writes it (the column grant below, beside the
-- quote's other changeable columns, under quotes_update); any other way a draft becomes `sent` that
-- leaves it out is stamped with the transaction's time.
create or replace function app.guard_quote_sent_at() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.state = 'draft' and new.sent_at is not null then
      raise exception 'a draft quote has no sent time' using errcode = 'check_violation';
    end if;
  elsif old.state = 'draft' and new.state = 'sent' then
    new.sent_at := coalesce(new.sent_at, pg_catalog.now());
  elsif new.sent_at is distinct from old.sent_at then
    raise exception 'a quote''s sent time is set once, as it is sent' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.guard_quote_sent_at() from public, readonly_reporter;
--> statement-breakpoint
create trigger quotes_sent_at_guard before insert or update of state, sent_at on quotes
  for each row execute function app.guard_quote_sent_at();
--> statement-breakpoint
grant update (sent_at) on quotes to app_user;
