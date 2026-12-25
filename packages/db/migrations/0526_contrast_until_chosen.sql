ALTER TABLE "users" ALTER COLUMN "contrast" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "contrast" DROP NOT NULL;--> statement-breakpoint
-- A person who has never chosen a contrast keeps none, so that their screens follow each device's own
-- setting (prefers-contrast) until they choose. 'standard' was the default as well as a choice, and
-- the audit trail tells the two apart: profile.contrast.set is the one way to choose.
update public.users u
   set contrast = null
 where u.contrast = 'standard'
   and not exists (
     select 1 from public.audit_logs a
      where a.actor_principal_id = u.id
        and a.command = 'profile.contrast.set'
        and a.outcome = 'ok');
