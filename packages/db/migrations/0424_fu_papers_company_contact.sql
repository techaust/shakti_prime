ALTER TABLE "entities" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_phone_check" CHECK ("entities"."phone" is null or "entities"."phone" ~ '^\+[1-9]\d{6,14}$');--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_email_check" CHECK ("entities"."email" is null or (length("entities"."email") <= 254 and "entities"."email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_website_check" CHECK ("entities"."website" is null or (length("entities"."website") <= 120 and "entities"."website" ~ '^([a-z0-9-]+\.)+[a-z]{2,24}(/[^\s]*)?$'));