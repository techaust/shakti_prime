-- HR2 Attendance review (docs/03-roadmap-appendix/phase5.md §7.4, DATABASE §6.8): the guard of
-- regularisations again, as before, with one more rule: a decision's time (decided_at, by which
-- the newest approved request of a day counts) is never ahead of the database clock, beyond the
-- two minutes FN5's expense guard allows the app's clock. Every other rule is unchanged.
create or replace function app.regularisations_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_allowance constant interval := interval '2 minutes';
begin
  if new.state is not distinct from old.state then
    if new.decided_by is distinct from old.decided_by
       or new.decided_at is distinct from old.decided_at
       or new.decision_note is distinct from old.decision_note then
      raise exception 'a decision on a regularisation changes its state' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.state <> 'requested' then
    raise exception 'the regularisation is already decided' using errcode = '42501';
  end if;
  if v_user is null or new.decided_by is distinct from v_user or new.decided_at is null then
    raise exception 'a decision on a regularisation is recorded as its maker'
      using errcode = '42501';
  end if;
  -- HR2: the newest approved request of a day counts, by decided_at, so a decision is stamped no
  -- later than the database clock (with FN5's two minutes for the app's clock), never ahead.
  if new.decided_at > now() + v_allowance then
    raise exception 'a decision on a regularisation is not stamped ahead of the clock'
      using errcode = '42501';
  end if;
  if new.state in ('approved', 'rejected') then
    if exists (select 1 from public.employees e
                where e.id = new.employee_id and e.entity_id = new.entity_id
                  and e.user_id = v_user) then
      raise exception 'nobody decides their own day' using errcode = '42501';
    end if;
    if old.requested_by = v_user then
      raise exception 'nobody decides a request they asked for' using errcode = '42501';
    end if;
    if not (app.has_perm('hr.attendance.manage:all')
            or app.attendance_manages(new.employee_id)) then
      raise exception 'the regularisation is outside the decider''s scope' using errcode = '42501';
    end if;
  elsif new.state = 'cancelled' then
    if old.requested_by is distinct from v_user then
      raise exception 'only the person who asked cancels the regularisation'
        using errcode = '42501';
    end if;
  else
    raise exception 'the regularisation cannot go back' using errcode = '42501';
  end if;
  return new;
end
$$;
