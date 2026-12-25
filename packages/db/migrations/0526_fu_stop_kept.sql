CREATE TABLE "whatsapp_stopped_phones" (
	"contact_phone_id" uuid PRIMARY KEY NOT NULL,
	"stopped_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_stops" (
	"key_id" text NOT NULL,
	"sign" text NOT NULL,
	"stopped_on" date NOT NULL,
	CONSTRAINT "whatsapp_stops_pkey" PRIMARY KEY("key_id","sign"),
	CONSTRAINT "whatsapp_stops_key_id_check" CHECK ("whatsapp_stops"."key_id" ~ '^[a-z0-9]{1,12}$'),
	CONSTRAINT "whatsapp_stops_sign_check" CHECK ("whatsapp_stops"."sign" ~ '^[A-Za-z0-9_-]{43}$')
);
--> statement-breakpoint
ALTER TABLE "whatsapp_stopped_phones" ADD CONSTRAINT "whatsapp_stopped_phones_contact_phone_id_contact_phones_id_fk" FOREIGN KEY ("contact_phone_id") REFERENCES "public"."contact_phones"("id") ON DELETE cascade ON UPDATE no action;