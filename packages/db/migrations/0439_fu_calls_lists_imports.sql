-- fu-calls-lists: the names an import compares, in any script; the records an undo kept; and the
-- index the undo of a vendor list needs.
--
-- 1. app.match_key(): a name or a village as an import compares it, the same as matchKey() in
--    packages/domain/src/imports/leads.ts (a test compares the two on every character this database
--    knows). It is made first, for the two stored columns.
--    - One Unicode form, so a letter and its mark typed apart or joined are one: taken apart (NFD),
--      put in small letters, and joined again (NFC) once the rest has dropped out.
--    - It keeps the letters, the marks (vowel signs, the halant, accents) and the digits of every
--      script; spaces, punctuation, symbols and the characters nobody sees (the joiners a keyboard
--      adds among them) drop out.
--    - The collation is named, so neither the server's locale nor its operating system changes what
--      a letter is. [:alpha:] is Unicode's Alphabetic there: the letters and most vowel signs. The
--      ranges after it are the marks and digits Alphabetic leaves out, for Unicode 15.1, as this
--      version of Postgres has it; the ranges before it are the unseen characters it would keep.
create or replace function app.match_key(p_value text) returns text
  language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.normalize(
           pg_catalog.regexp_replace(
             pg_catalog.lower(pg_catalog.normalize(p_value, 'NFD') collate pg_catalog.pg_c_utf8),
             '([\u034f\u115f-\u1160\u17b4-\u17b5\u180b-\u180f\u3164\ufe00-\ufe0f\uffa0\U000e0100-\U000e01ef]'
             || '|[^[:alpha:]\u0030-\u0039\u0300-\u034e\u0350-\u036f\u0483-\u0489\u0591-\u05af\u0658-\u0669\u06df-\u06e0'
             || '\u06ea-\u06f9\u0740-\u074a\u07c0-\u07f3\u07fd\u0818-\u082d\u0859-\u085b\u0898-\u08e1'
             || '\u08ea-\u0954\u0966-\u096f\u09bc\u09cd\u09e6-\u09ef\u09fe\u0a3c\u0a4d\u0a66-\u0a6f\u0abc'
             || '\u0acd\u0ae6-\u0aef\u0afd-\u0aff\u0b3c\u0b4d\u0b55\u0b66-\u0b6f\u0bcd\u0be6-\u0bef\u0c3c'
             || '\u0c4d\u0c66-\u0c6f\u0cbc\u0ccd\u0ce6-\u0cef\u0d3b-\u0d3c\u0d4d\u0d66-\u0d6f\u0dca'
             || '\u0de6-\u0def\u0e47-\u0e4e\u0e50-\u0e59\u0eba\u0ec8-\u0ece\u0ed0-\u0ed9\u0f18-\u0f19'
             || '\u0f20-\u0f29\u0f35\u0f37\u0f39\u0f3e-\u0f3f\u0f84\u0f86-\u0f87\u0fc6\u1037-\u1049'
             || '\u1090-\u1099\u135d-\u135f\u1714-\u1715\u1734\u17c9-\u17d3\u17dd\u17e0-\u17e9\u1810-\u1819'
             || '\u1939-\u193b\u1946-\u194f\u19d0-\u19d9\u1a60-\u1a7c\u1a7f-\u1a89\u1a90-\u1a99\u1ab0-\u1acb'
             || '\u1b34-\u1b44\u1b50-\u1b59\u1b6b-\u1b73\u1baa-\u1bf3\u1c37\u1c40-\u1c49\u1c50-\u1c59'
             || '\u1cd0-\u1cd2\u1cd4-\u1cf9\u1dc0-\u1dff\u20d0-\u20f0\u2cef-\u2cf1\u2d7f\u302a-\u302f'
             || '\u3099-\u309a\ua620-\ua629\ua66f-\ua672\ua67c-\ua67d\ua6f0-\ua6f1\ua806\ua82c\ua8c4'
             || '\ua8d0-\ua8d9\ua8e0-\ua8f1\ua900-\ua92d\ua953\ua9b3-\ua9c0\ua9d0-\ua9d9\ua9f0-\ua9f9'
             || '\uaa50-\uaa59\uaabf-\uaac1\uaaf6\uabec-\uabed\uabf0-\uabf9\ufe20-\ufe2f\uff10-\uff19'
             || '\U000101fd\U000102e0\U000104a0-\U000104a9\U00010a38-\U00010a3a\U00010a3f'
             || '\U00010ae5-\U00010ae6\U00010d30-\U00010d39\U00010efd-\U00010eff\U00010f46-\U00010f50'
             || '\U00010f82-\U00010f85\U00011046\U00011066-\U00011070\U0001107f-\U000110ba'
             || '\U000110f0-\U000110f9\U00011133-\U00011134\U00011136-\U0001113f\U00011173\U000111c0'
             || '\U000111c9-\U000111cc\U000111d0-\U000111d9\U00011235-\U00011236\U000112e9-\U000112ea'
             || '\U000112f0-\U000112f9\U0001133b-\U0001133c\U0001134d\U00011366-\U0001136c'
             || '\U00011370-\U00011374\U00011442-\U00011446\U00011450-\U00011459\U0001145e'
             || '\U000114c2-\U000114c3\U000114d0-\U000114d9\U000115bf-\U000115c0\U0001163f'
             || '\U00011650-\U00011659\U000116b6-\U000116b7\U000116c0-\U000116c9\U0001172b'
             || '\U00011730-\U00011739\U00011839-\U0001183a\U000118e0-\U000118e9\U0001193d-\U00011943'
             || '\U00011950-\U00011959\U000119e0\U00011a33-\U00011a34\U00011a47\U00011a98-\U00011a99'
             || '\U00011c3f\U00011c50-\U00011c59\U00011d42-\U00011d45\U00011d50-\U00011d59\U00011d97'
             || '\U00011da0-\U00011da9\U00011f41-\U00011f42\U00011f50-\U00011f59\U00013440-\U00013455'
             || '\U00016a60-\U00016a69\U00016ac0-\U00016ac9\U00016af0-\U00016af4\U00016b30-\U00016b36'
             || '\U00016b50-\U00016b59\U00016fe4\U0001bc9d\U0001cf00-\U0001cf2d\U0001cf30-\U0001cf46'
             || '\U0001d165-\U0001d169\U0001d16d-\U0001d172\U0001d17b-\U0001d182\U0001d185-\U0001d18b'
             || '\U0001d1aa-\U0001d1ad\U0001d242-\U0001d244\U0001d7ce-\U0001d7ff\U0001da00-\U0001da36'
             || '\U0001da3b-\U0001da6c\U0001da75\U0001da84\U0001da9b-\U0001da9f\U0001daa1-\U0001daaf'
             || '\U0001e130-\U0001e136\U0001e140-\U0001e149\U0001e2ae\U0001e2ec-\U0001e2f9'
             || '\U0001e4ec-\U0001e4f9\U0001e8d0-\U0001e8d6\U0001e944-\U0001e94a\U0001e950-\U0001e959'
             || '\U0001fbf0-\U0001fbf9])+',
             '', 'g'),
           'NFC')
$$;
--> statement-breakpoint
-- 2. The stored keys take the new rule. Each statement writes its table again, with its indexes,
--    under a lock nobody reads through: 6 s
--    for 200,000 contacts and as many sites.
ALTER TABLE "contacts" ALTER COLUMN "name_key" SET EXPRESSION AS (app.match_key(name));--> statement-breakpoint
ALTER TABLE "customer_sites" ALTER COLUMN "village_key" SET EXPRESSION AS (app.match_key(village));--> statement-breakpoint
-- 3. The mark an undo leaves on the row of a record it kept.
ALTER TABLE "import_rows" ADD COLUMN "kept_in_use" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "serials_vendor_idx" ON "serials" USING btree ("vendor_id") WHERE "serials"."vendor_id" is not null;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_kept_in_use_check" CHECK (not "import_rows"."kept_in_use" or ("import_rows"."state" = 'rolled_back' and "import_rows"."created_id" is not null));