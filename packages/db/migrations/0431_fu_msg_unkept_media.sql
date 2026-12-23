ALTER TABLE "whatsapp_messages" DROP CONSTRAINT "whatsapp_messages_media_summary_check";--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_media_summary_check" CHECK ("media_summary" is null
          or (jsonb_typeof("media_summary") = 'object' and "kind" = 'media'
              and ("file_id" is not null) = ("media_summary" ->> 'verdict' is distinct from 'not_kept')
              and octet_length("media_summary"::text) <= 1000)) NOT VALID;
