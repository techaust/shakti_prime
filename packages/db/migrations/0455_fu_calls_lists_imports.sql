-- fu-calls-lists: the names an import compares, in any script; the records an undo kept; and the
-- index the undo of a vendor list needs.
--
-- 1. app.match_key(): a name or a village as an import compares it, the same as matchKey() in
--    packages/domain/src/imports/leads.ts (a test compares the two on every character this database
--    knows). It is made first, for the two stored columns.
--    - One Unicode form, so a letter and its mark typed apart or joined are one: taken apart (NFD),
--      put in small letters, and joined again (NFC) once the rest has dropped out.
--    - It keeps the letters, the marks (vowel signs, the halant, accents) and the digits of every
--      script, each digit as 0 to 9; spaces, punctuation, symbols and the characters nobody sees
--      (the joiners a keyboard adds among them) drop out. The digits are turned in this function
--      itself: another function called from it is set up again for every name, eight times the cost.
--    - The collation is named, so neither the server's locale nor its operating system changes what
--      a letter is. [:alpha:] is Unicode's Alphabetic there: the letters and most vowel signs. The
--      ranges after it are the marks and digits Alphabetic leaves out, for Unicode 15.1, as this
--      version of Postgres has it; the ranges before it are the unseen characters it would keep.
create or replace function app.match_key(p_value text) returns text
  language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.normalize(
           pg_catalog.regexp_replace(
             pg_catalog.lower(
               pg_catalog.normalize(
                 -- Most names are typed in Roman letters alone, and pass without the look at each digit.
                 case when p_value !~ '[^\u0001-\u007f]' then p_value
                      else pg_catalog.translate(p_value,
                      E'\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'
                   || E'\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9'
                   || E'\u07c0\u07c1\u07c2\u07c3\u07c4\u07c5\u07c6\u07c7\u07c8\u07c9'
                   || E'\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f'
                   || E'\u09e6\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec\u09ed\u09ee\u09ef'
                   || E'\u0a66\u0a67\u0a68\u0a69\u0a6a\u0a6b\u0a6c\u0a6d\u0a6e\u0a6f'
                   || E'\u0ae6\u0ae7\u0ae8\u0ae9\u0aea\u0aeb\u0aec\u0aed\u0aee\u0aef'
                   || E'\u0b66\u0b67\u0b68\u0b69\u0b6a\u0b6b\u0b6c\u0b6d\u0b6e\u0b6f'
                   || E'\u0be6\u0be7\u0be8\u0be9\u0bea\u0beb\u0bec\u0bed\u0bee\u0bef'
                   || E'\u0c66\u0c67\u0c68\u0c69\u0c6a\u0c6b\u0c6c\u0c6d\u0c6e\u0c6f'
                   || E'\u0ce6\u0ce7\u0ce8\u0ce9\u0cea\u0ceb\u0cec\u0ced\u0cee\u0cef'
                   || E'\u0d66\u0d67\u0d68\u0d69\u0d6a\u0d6b\u0d6c\u0d6d\u0d6e\u0d6f'
                   || E'\u0de6\u0de7\u0de8\u0de9\u0dea\u0deb\u0dec\u0ded\u0dee\u0def'
                   || E'\u0e50\u0e51\u0e52\u0e53\u0e54\u0e55\u0e56\u0e57\u0e58\u0e59'
                   || E'\u0ed0\u0ed1\u0ed2\u0ed3\u0ed4\u0ed5\u0ed6\u0ed7\u0ed8\u0ed9'
                   || E'\u0f20\u0f21\u0f22\u0f23\u0f24\u0f25\u0f26\u0f27\u0f28\u0f29'
                   || E'\u1040\u1041\u1042\u1043\u1044\u1045\u1046\u1047\u1048\u1049'
                   || E'\u1090\u1091\u1092\u1093\u1094\u1095\u1096\u1097\u1098\u1099'
                   || E'\u17e0\u17e1\u17e2\u17e3\u17e4\u17e5\u17e6\u17e7\u17e8\u17e9'
                   || E'\u1810\u1811\u1812\u1813\u1814\u1815\u1816\u1817\u1818\u1819'
                   || E'\u1946\u1947\u1948\u1949\u194a\u194b\u194c\u194d\u194e\u194f'
                   || E'\u19d0\u19d1\u19d2\u19d3\u19d4\u19d5\u19d6\u19d7\u19d8\u19d9'
                   || E'\u1a80\u1a81\u1a82\u1a83\u1a84\u1a85\u1a86\u1a87\u1a88\u1a89'
                   || E'\u1a90\u1a91\u1a92\u1a93\u1a94\u1a95\u1a96\u1a97\u1a98\u1a99'
                   || E'\u1b50\u1b51\u1b52\u1b53\u1b54\u1b55\u1b56\u1b57\u1b58\u1b59'
                   || E'\u1bb0\u1bb1\u1bb2\u1bb3\u1bb4\u1bb5\u1bb6\u1bb7\u1bb8\u1bb9'
                   || E'\u1c40\u1c41\u1c42\u1c43\u1c44\u1c45\u1c46\u1c47\u1c48\u1c49'
                   || E'\u1c50\u1c51\u1c52\u1c53\u1c54\u1c55\u1c56\u1c57\u1c58\u1c59'
                   || E'\ua620\ua621\ua622\ua623\ua624\ua625\ua626\ua627\ua628\ua629'
                   || E'\ua8d0\ua8d1\ua8d2\ua8d3\ua8d4\ua8d5\ua8d6\ua8d7\ua8d8\ua8d9'
                   || E'\ua900\ua901\ua902\ua903\ua904\ua905\ua906\ua907\ua908\ua909'
                   || E'\ua9d0\ua9d1\ua9d2\ua9d3\ua9d4\ua9d5\ua9d6\ua9d7\ua9d8\ua9d9'
                   || E'\ua9f0\ua9f1\ua9f2\ua9f3\ua9f4\ua9f5\ua9f6\ua9f7\ua9f8\ua9f9'
                   || E'\uaa50\uaa51\uaa52\uaa53\uaa54\uaa55\uaa56\uaa57\uaa58\uaa59'
                   || E'\uabf0\uabf1\uabf2\uabf3\uabf4\uabf5\uabf6\uabf7\uabf8\uabf9'
                   || E'\uff10\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18\uff19'
                   || E'\U000104a0\U000104a1\U000104a2\U000104a3\U000104a4\U000104a5\U000104a6\U000104a7\U000104a8\U000104a9'
                   || E'\U00010d30\U00010d31\U00010d32\U00010d33\U00010d34\U00010d35\U00010d36\U00010d37\U00010d38\U00010d39'
                   || E'\U00011066\U00011067\U00011068\U00011069\U0001106a\U0001106b\U0001106c\U0001106d\U0001106e\U0001106f'
                   || E'\U000110f0\U000110f1\U000110f2\U000110f3\U000110f4\U000110f5\U000110f6\U000110f7\U000110f8\U000110f9'
                   || E'\U00011136\U00011137\U00011138\U00011139\U0001113a\U0001113b\U0001113c\U0001113d\U0001113e\U0001113f'
                   || E'\U000111d0\U000111d1\U000111d2\U000111d3\U000111d4\U000111d5\U000111d6\U000111d7\U000111d8\U000111d9'
                   || E'\U000112f0\U000112f1\U000112f2\U000112f3\U000112f4\U000112f5\U000112f6\U000112f7\U000112f8\U000112f9'
                   || E'\U00011450\U00011451\U00011452\U00011453\U00011454\U00011455\U00011456\U00011457\U00011458\U00011459'
                   || E'\U000114d0\U000114d1\U000114d2\U000114d3\U000114d4\U000114d5\U000114d6\U000114d7\U000114d8\U000114d9'
                   || E'\U00011650\U00011651\U00011652\U00011653\U00011654\U00011655\U00011656\U00011657\U00011658\U00011659'
                   || E'\U000116c0\U000116c1\U000116c2\U000116c3\U000116c4\U000116c5\U000116c6\U000116c7\U000116c8\U000116c9'
                   || E'\U00011730\U00011731\U00011732\U00011733\U00011734\U00011735\U00011736\U00011737\U00011738\U00011739'
                   || E'\U000118e0\U000118e1\U000118e2\U000118e3\U000118e4\U000118e5\U000118e6\U000118e7\U000118e8\U000118e9'
                   || E'\U00011950\U00011951\U00011952\U00011953\U00011954\U00011955\U00011956\U00011957\U00011958\U00011959'
                   || E'\U00011c50\U00011c51\U00011c52\U00011c53\U00011c54\U00011c55\U00011c56\U00011c57\U00011c58\U00011c59'
                   || E'\U00011d50\U00011d51\U00011d52\U00011d53\U00011d54\U00011d55\U00011d56\U00011d57\U00011d58\U00011d59'
                   || E'\U00011da0\U00011da1\U00011da2\U00011da3\U00011da4\U00011da5\U00011da6\U00011da7\U00011da8\U00011da9'
                   || E'\U00011f50\U00011f51\U00011f52\U00011f53\U00011f54\U00011f55\U00011f56\U00011f57\U00011f58\U00011f59'
                   || E'\U00016a60\U00016a61\U00016a62\U00016a63\U00016a64\U00016a65\U00016a66\U00016a67\U00016a68\U00016a69'
                   || E'\U00016ac0\U00016ac1\U00016ac2\U00016ac3\U00016ac4\U00016ac5\U00016ac6\U00016ac7\U00016ac8\U00016ac9'
                   || E'\U00016b50\U00016b51\U00016b52\U00016b53\U00016b54\U00016b55\U00016b56\U00016b57\U00016b58\U00016b59'
                   || E'\U0001d7ce\U0001d7cf\U0001d7d0\U0001d7d1\U0001d7d2\U0001d7d3\U0001d7d4\U0001d7d5\U0001d7d6\U0001d7d7'
                   || E'\U0001d7d8\U0001d7d9\U0001d7da\U0001d7db\U0001d7dc\U0001d7dd\U0001d7de\U0001d7df\U0001d7e0\U0001d7e1'
                   || E'\U0001d7e2\U0001d7e3\U0001d7e4\U0001d7e5\U0001d7e6\U0001d7e7\U0001d7e8\U0001d7e9\U0001d7ea\U0001d7eb'
                   || E'\U0001d7ec\U0001d7ed\U0001d7ee\U0001d7ef\U0001d7f0\U0001d7f1\U0001d7f2\U0001d7f3\U0001d7f4\U0001d7f5'
                   || E'\U0001d7f6\U0001d7f7\U0001d7f8\U0001d7f9\U0001d7fa\U0001d7fb\U0001d7fc\U0001d7fd\U0001d7fe\U0001d7ff'
                   || E'\U0001e140\U0001e141\U0001e142\U0001e143\U0001e144\U0001e145\U0001e146\U0001e147\U0001e148\U0001e149'
                   || E'\U0001e2f0\U0001e2f1\U0001e2f2\U0001e2f3\U0001e2f4\U0001e2f5\U0001e2f6\U0001e2f7\U0001e2f8\U0001e2f9'
                   || E'\U0001e4f0\U0001e4f1\U0001e4f2\U0001e4f3\U0001e4f4\U0001e4f5\U0001e4f6\U0001e4f7\U0001e4f8\U0001e4f9'
                   || E'\U0001e950\U0001e951\U0001e952\U0001e953\U0001e954\U0001e955\U0001e956\U0001e957\U0001e958\U0001e959'
                   || E'\U0001fbf0\U0001fbf1\U0001fbf2\U0001fbf3\U0001fbf4\U0001fbf5\U0001fbf6\U0001fbf7\U0001fbf8\U0001fbf9',
                   pg_catalog.repeat('0123456789', 67)) end, 'NFD') collate pg_catalog.pg_c_utf8),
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