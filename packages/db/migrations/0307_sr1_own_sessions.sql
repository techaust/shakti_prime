-- SR1-L1 (docs/04-architecture-appendix/asvs-l2.md, ASVS 3.3.4): a person sees and ends their own
-- website sessions and phones from Settings › Profile ("Where you are signed in"), through
-- `profile.session.end` and `profile.phone.sign_out`. Both tables already let a person read their
-- own rows (sessions_read, mobile_devices_read); these policies let them end one of their own live
-- rows, and nothing else: app_user's update grant on either table covers only the revocation
-- columns, a row already ended is out of reach, and a phone records the person as the one who
-- signed it out. Permissive policies add to the administrators' ones; neither is widened.
create policy sessions_end_own on sessions for update to app_user
  using ((select app.has_perm('profile.write:own'))
         and user_id = (select app.user_id())
         and revoked_at is null)
  with check ((select app.has_perm('profile.write:own'))
              and user_id = (select app.user_id())
              and revoked_at is not null
              and revoked_reason = 'signed_out_by_user');
--> statement-breakpoint
create policy mobile_devices_sign_out_own on mobile_devices for update to app_user
  using ((select app.has_perm('profile.write:own'))
         and user_id = (select app.user_id())
         and revoked_at is null)
  with check ((select app.has_perm('profile.write:own'))
              and user_id = (select app.user_id())
              and revoked_at is not null
              and revoked_reason = 'revoked'
              and revoked_by = (select app.user_id()));
