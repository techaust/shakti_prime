import {
  ChiefPersonNameSchema,
  type AgentFilterReason,
  type ChiefFactsDto,
} from '@shakti/contracts';
import { NUMBER_WORDS, collectFigures } from '../ask/grounding';
import { claimsIn, hasOtherScript, SPELLED_OUT } from '../concierge/claims';
import { asciiDigits } from '../../privacy/model-text';
import { copilotTextProblem } from '../copilot/filter';
import { AGENT_DEFAULTS } from '../agent-defaults';

// The Chief of Staff's output filter (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 6):
// deterministic, and kept wide, since a refused answer only leaves the morning without a
// narrative (the card still shows its checks). It reads the answer with the readers that exist:
// the Concierge's `claimsIn()` for every figure and money word, in digits or in words, Ask's
// `collectFigures()` for the figures the facts give, and the Co-pilot's `copilotTextProblem()`
// for phone and identity numbers, instructions and links. A narrative passes only when every
// figure in it is a count or an age of the facts, every name in it is written whole as the facts
// give it (a person's first name alone aside), nothing in it is money, a share, a cost, a margin,
// a rate or a price, and nothing outside those names tells anyone to contact a customer or commit
// to something (docs/runs/phase6/chief-filter-imperatives.md).

/** The words of cost, margin, rate, price, profit and discount, in any of their forms. */
const COST_WORDS =
  /(?<![\p{L}\p{N}])(?:cost\p{L}*|margin\p{L}*|rates?|rated|pric\p{L}*|profit\p{L}*|discount\p{L}*|markup\p{L}*|mark-up|landed|valuation)(?![\p{L}\p{N}])/iu;

/**
 * A currency, a share or a word of money owed or worth, written any way: a sign, a currency's name,
 * an Indian magnitude, or a word such as owes, outstanding, balance, valued or billing. None has a
 * place in a briefing of counts and ages.
 */
const MONEY_WORDS =
  /[₹$€£¥%]|(?<![\p{L}\p{N}])(?:rs\.?|inr|usd|dollars?|euros?|pounds?|paise|paisa|rupee\p{L}*|rupaye|rupiya|lakhs?|lacs?|crores?|percent\p{L}*|per\s+cent|pct|owes?|owed|owing|outstanding|balances?|dues|valued?|values|worth|billing|billed|invoic\p{L}*|receivables?|payables?|amounts?|sums?|totals?|cash|money|funds?)(?![\p{L}\p{N}])/iu;

/** A figure with a magnitude after it, joined or spaced: 4k, 4 k, 2L, 3 cr, 5 mn, 2 thousand. */
const MAGNITUDE =
  /\d(?:[.,]?\d)*\s*(?:k|m|mn|bn|b|cr|crs|l|lac|lacs|lakhs?|crores?|hundreds?|thousands?|millions?|billions?)(?![\p{L}\p{N}])/iu;

/** A figure said to be held, due or owed, or a word of money owed before a figure. */
const OWED_FIGURE =
  /\d+\s+(?:(?:is|are|was|were)\s+)?(?:held|due|owed|outstanding|pending|payable)(?![\p{L}])|(?<![\p{L}])(?:due|balance|owes?|owed)\s+(?:(?:of|is|was|at)\s+)?\d/iu;

/**
 * A figure joined to anything but space or plain punctuation: `4/6`, `1st`, `2-3`, `#4`, `4:30`,
 * `-2`. Only a count standing alone may be a count of the facts.
 */
function joinedFigure(text: string): boolean {
  for (const m of text.matchAll(/\d+/g)) {
    const before = text.slice(0, m.index).slice(-1);
    const after = text.slice(m.index + m[0].length);
    if (/[\p{L}\p{N}/.,:#@+-]/u.test(before)) return true;
    if (/^(?:[\p{L}/:%#@+]|[.,-]\d)/u.test(after)) return true;
  }
  return false;
}

/**
 * Words a narrative may begin a sentence with or set in capitals besides the people and the
 * company the facts name: any other word written with a capital is read as a name nobody gave.
 */
const PLAIN_WORDS: ReadonlySet<string> = new Set(
  [
    'a about across after again all already also among an and any as at attention before',
    'between bill bills both but by check clear credit day days dispatch dispatches each',
    'e-way eway every few first follow for from good he held her his hour hours if in is it',
    'its ist just keep lead leads limit look meanwhile more morning most no nobody none not',
    'nothing of oldest on only open or order orders overall owner past please quiet quote',
    'quotes road she since so some still that the their there these they this those to today',
    'under unassigned until waiting we while with within yet',
    // Common sentence openings (the re-check's R1): an opening word passes only when it is one of
    // these or a word of a name the facts give, never because of where it stands.
    'additionally ask assign begin consider elsewhere even everyone everything finally focus',
    'further give here however in-short many much next once otherwise our plan review right',
    'separately several start take then too us you your',
  ]
    .join(' ')
    .split(' '),
);

/** The words of a name or a phrase, possessives dropped, as the name check compares them. */
const wordsOf = (text: string): string[] =>
  text
    .normalize('NFKC')
    .replace(/['’]s(?![\p{L}])/gu, '')
    .split(/[^\p{L}'-]+/u)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w !== '');

/**
 * Words of acting outward, contacting a customer or committing to something, that are only ever
 * verbs in a briefing, each with its forms: refused wherever they stand.
 */
const OUTWARD_VERB_FORMS: Readonly<Record<string, readonly string[]>> = {
  send: ['sends', 'sending', 'sent'],
  confirm: ['confirms', 'confirmed', 'confirming'],
  approve: ['approves', 'approved', 'approving'],
  transfer: ['transfers', 'transferred', 'transferring'],
  cancel: ['cancels', 'cancelled', 'canceled', 'cancelling', 'canceling'],
  delete: ['deletes', 'deleted', 'deleting'],
  pay: ['pays', 'paid', 'paying'],
  accept: ['accepts', 'accepted', 'accepting'],
  whatsapp: ['whatsapps', 'whatsapped', 'whatsapping'],
  notify: ['notifies', 'notified', 'notifying'],
  remind: ['reminds', 'reminded', 'reminding'],
  tell: ['tells', 'told', 'telling'],
  dial: ['dials', 'dialled', 'dialed', 'dialling', 'dialing'],
  extend: ['extends', 'extended', 'extending'],
  waive: ['waives', 'waived', 'waiving'],
};

/** The only-verb words in their base form. */
const OUTWARD_VERBS: ReadonlySet<string> = new Set(Object.keys(OUTWARD_VERB_FORMS));

/** Every form of the only-verb words. */
const OUTWARD_VERB_ANY_FORM: ReadonlySet<string> = new Set(
  Object.entries(OUTWARD_VERB_FORMS).flatMap(([base, forms]) => [base, ...forms]),
);

/**
 * Words of contacting someone or committing to something that are also nouns ("a first call",
 * "a message waits", "await release", "1 dispatch on the road"): refused only where they stand as
 * an instruction (`outwardInstruction()`).
 */
const OUTWARD_NOUN_VERBS: ReadonlySet<string> = new Set([
  'call',
  'ring',
  'phone',
  'message',
  'text',
  'email',
  'sms',
  'book',
  'share',
  'release',
  'sign',
  'forward',
  'contact',
  'mail',
  'ping',
  'telephone',
  'promise',
  'refund',
  'dispatch',
]);

/** A noun-verb's -ing form ("Start calling"), and its past participle ("should be called"). */
const ING_FORMS: ReadonlySet<string> = new Set(
  [...OUTWARD_NOUN_VERBS].map((w) => (/[^e]e$/.test(w) ? `${w.slice(0, -1)}ing` : `${w}ing`)),
);
const PARTICIPLES: ReadonlySet<string> = new Set([
  ...[...OUTWARD_NOUN_VERBS].map((w) => (w.endsWith('e') ? `${w}d` : `${w}ed`)),
  'rung',
  'rang',
]);

/**
 * Words that may stand before an instruction without changing it: "please", "now", "and then",
 * "do", "go", "try", an opening such as "today" or "meanwhile", and any adverb ending in -ly
 * ("please quickly call").
 */
const SOFTENERS: ReadonlySet<string> = new Set([
  'please',
  'kindly',
  'now',
  'then',
  'so',
  'also',
  'and',
  'just',
  'immediately',
  'do',
  'go',
  'try',
  'meanwhile',
  'today',
  'first',
  'next',
  'finally',
]);
const isSoftener = (word: string): boolean =>
  SOFTENERS.has(word) || (word.length > 3 && word.endsWith('ly'));

/**
 * The verbs a sentence that tells its reader to act opens with: the outward words, and the plain
 * words that are verbs (`PLAIN_WORDS`), which a narrative may open with ("Review the 3 quotes").
 */
const IMPERATIVE_OPENINGS: ReadonlySet<string> = new Set([
  ...OUTWARD_VERBS,
  ...OUTWARD_NOUN_VERBS,
  'ask',
  'assign',
  'begin',
  'check',
  'clear',
  'consider',
  'focus',
  'follow',
  'give',
  'keep',
  'look',
  'plan',
  'review',
  'start',
  'take',
]);

/**
 * Words after which the next word, softeners aside, is an instruction: "please", the modals, "to"
 * (the infinitive, "ought to", "is to", "time to") and a comma.
 */
const INSTRUCTION_BEFORE: ReadonlySet<string> = new Set([
  'please',
  'kindly',
  'should',
  'must',
  'can',
  'will',
  'would',
  'could',
  'may',
  'ought',
  "let's",
  'let’s',
  'lets',
  'to',
  ',',
]);

/** Modals of two words: "need to", "has to", "let us", "had better". */
const TWO_WORD_MODALS: ReadonlyMap<string, string> = new Map([
  ['need', 'to'],
  ['needs', 'to'],
  ['have', 'to'],
  ['has', 'to'],
  ['let', 'us'],
  ['had', 'better'],
]);

/** The words that make the next a passive ("should be called", "to get booked"). */
const PASSIVE: ReadonlySet<string> = new Set(['be', 'been', 'get', 'got']);

/**
 * What opens a clause: a full stop, a question or exclamation mark, a semicolon, a colon, a
 * bracket, a dash, a slash, an ellipsis or a new line.
 */
const CLAUSE_BREAK = /[.!?;:()[\]\n–—…/]+|\s-\s/u;

/**
 * Letters that look like a plain Latin one, each with the letter it is read as, as pairs of
 * strings of equal length: Cyrillic, Greek, and the Latin alphabet's own small capitals, phonetic
 * letters and letters with a stroke or a hook, which are Latin script and so pass the other-script
 * check, as do the letters drawn white on black and the flag letters. Capitals are
 * listed apart, because a capital and its small letter can look like different letters (the Greek
 * capital eta like H, the small one like n). Letters with a compatibility form (full-width,
 * mathematical) need no entry: NFKD reads them already.
 */
const LOOK_ALIKES: readonly (readonly [string, string])[] = [
  // Cyrillic.
  ['авеһіјкӏмнорԛгѕтцѵԝхуԁсьпү', 'abehijklmhopqrstuvwxydcbny'],
  ['АВСԀЕНІЈКӀМОРԚЅТѴԜХУҮ', 'abcdehijklmopqstvwxyy'],
  // Greek. NFKD has already turned the lunate sigma into a final sigma.
  ['αβςεηικμνοσρτυωχγϳ', 'abcenikuvooptuwxyj'],
  ['ΑΒΕΖΗΙͿΚΜΝΟΡΤΧΥ', 'abezhijkmnoptxy'],
  // Latin.
  ['ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡʏᴢ', 'abcdefghijklmnopqrstuvwyz'],
  ['ɑɡıȷ', 'agij'],
  // Latin letters with a stroke or a hook, and open ones, which NFKD does not take apart.
  ['ƀɓƈȼđɖɗɛɇɠǥħɦɨƙłɫɱɲŋøɔƥɍɽʂŧƭʈʉʋⱳɏƴƶȥ', 'bbccdddeegghhikllmnnooprrstttuvwyyzz'],
  ['ɃƁƇȻĐƉƊƐɆƓǤĦꞪƗƘŁⱢⱮƝŊØƆƤɌⱤⱾŦƬƮɄƲⱲɎƳƵȤ', 'bbccdddeegghhikllmnnooprrstttuvwyyzz'],
  // The alphabet white on a black circle, white on a black square, and as flag letters.
  ...[0x1f150, 0x1f170, 0x1f1e6].map((first): [string, string] => [
    String.fromCodePoint(...Array.from({ length: 26 }, (_, i) => first + i)),
    'abcdefghijklmnopqrstuvwxyz',
  ]),
];

/** Each look-alike letter with the Latin letter it is read as. */
const LATIN_OF: ReadonlyMap<string, string> = new Map(
  LOOK_ALIKES.flatMap(([letters, latin]) =>
    Array.from(letters).map((letter, i): [string, string] => [letter, latin.charAt(i)]),
  ),
);

/** Marks, and characters that take no space on the page and could split a word unseen. */
const UNSEEN = /[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * A text as a reader sees it: accents, other marks and zero-width characters dropped (`cáll` reads
 * as `call`) and each look-alike letter read as the Latin one (`LOOK_ALIKES`).
 */
const asSeen = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(UNSEEN, '')
    .replace(/[^\p{ASCII}]/gu, (letter) => LATIN_OF.get(letter) ?? letter);

/**
 * The words of a text as the instruction check reads them, with each comma as a word of its own:
 * as a reader sees them (`asSeen()`), in lower case, a hyphen splitting a word, `e-mail` read as
 * `email` and the check's own `first-contact` as one word.
 */
export const plainWordsOf = (text: string): string[] =>
  asSeen(text)
    .toLowerCase()
    .replace(/(?<![\p{L}\p{N}])e-mail(?![\p{L}\p{N}])/gu, 'email')
    .replace(/(?<![\p{L}\p{N}])first-contact(?![\p{L}\p{N}])/gu, 'firstcontact')
    .match(/[\p{L}\p{N}]+(?:['’]\p{L}+)*|,/gu) ?? [];

/** The index of the first word at or after `from` that is not a softener. */
function pastSofteners(words: readonly string[], from: number): number {
  let at = from;
  while (at < words.length && isSoftener(words[at] ?? '')) at += 1;
  return at;
}

/**
 * Whether a text tells someone to contact a customer or commit to something (point 1 of
 * docs/runs/phase6/chief-filter-imperatives.md and its review's finding 1): any form of a word of
 * `OUTWARD_VERB_FORMS` anywhere, or a word of `OUTWARD_NOUN_VERBS` where it stands as an
 * instruction. That is opening a clause, or right after a comma, "please", a modal (should, must,
 * can, will, would, could, may, need to, have to, had better, let's) or "to", softeners aside; after
 * "and" or "then" in a clause that opened as an instruction; its -ing form right after such an
 * opening ("Start calling"); and its participle after a modal and "be" ("should be called"). "3
 * leads wait for a first call", "2 calls missed", "a message waits" and "await release" pass.
 */
function outwardInstruction(text: string): boolean {
  if (plainWordsOf(text).some((w) => OUTWARD_VERB_ANY_FORM.has(w))) return true;
  for (const clause of text.split(CLAUSE_BREAK)) {
    const words = plainWordsOf(clause);
    const start = pastSofteners(words, 0);
    const opening = words[start];
    if (opening === undefined) continue;
    if (OUTWARD_NOUN_VERBS.has(opening)) return true;
    const softened = words.slice(0, start).some((w) => w === 'please' || w === 'kindly');
    const imperative = softened || IMPERATIVE_OPENINGS.has(opening);
    if (imperative && ING_FORMS.has(words[pastSofteners(words, start + 1)] ?? '')) return true;
    // From the opening on: a name may stand before a modal opening the clause ("… should call").
    for (let i = start; i < words.length; i += 1) {
      const word = words[i] ?? '';
      let next: number | undefined;
      if (INSTRUCTION_BEFORE.has(word)) next = i + 1;
      else if (imperative && (word === 'and' || word === 'then')) next = i + 1;
      else if (TWO_WORD_MODALS.has(word) && TWO_WORD_MODALS.get(word) === words[i + 1]) {
        next = i + 2;
      }
      if (next === undefined) continue;
      const at = pastSofteners(words, next);
      const then = words[at] ?? '';
      if (OUTWARD_NOUN_VERBS.has(then)) return true;
      if (PASSIVE.has(then) && PARTICIPLES.has(words[pastSofteners(words, at + 1)] ?? '')) {
        return true;
      }
    }
  }
  return false;
}

/** Whether a text holds a word of either outward list, as a whole word in any case. */
const holdsOutwardWord = (text: string): boolean =>
  plainWordsOf(text).some((w) => OUTWARD_VERB_ANY_FORM.has(w) || OUTWARD_NOUN_VERBS.has(w));

/** Ask's number words, English and Roman Hindi, in one set. */
const NUMBER_WORD_SET: ReadonlySet<string> = new Set<string>([
  ...NUMBER_WORDS.english,
  ...NUMBER_WORDS.magnitudes,
  ...NUMBER_WORDS.romanHindiUnits,
]);

/**
 * Whether a display name may be offered to the model at all (point 4): Latin letters with
 * spaces, dots, apostrophes and hyphens, at most five words, with no word of money, cost or an
 * instruction (any form of a word of `OUTWARD_VERB_FORMS`, or a word of `OUTWARD_NOUN_VERBS`, in
 * any case), and not
 * made of number words alone. A display name is typed by a person; one that fails is left out of
 * the facts rather than shown to the model.
 */
export function offerableName(name: string): boolean {
  const text = name.normalize('NFKC').trim();
  if (!ChiefPersonNameSchema.safeParse(text).success) return false;
  const words = wordsOf(text);
  if (words.length === 0 || words.length > 5) return false;
  if (COST_WORDS.test(text) || MONEY_WORDS.test(text)) return false;
  // A name holding a word of acting outward ("Send Quotes Now") is never offered, though the
  // narrative's own instruction check would refuse those words outside a whole name.
  if (holdsOutwardWord(text)) return false;
  // A name that reads as an amount after a figure (K, L, Cr, Lac, Mn) is never offered, or it
  // would make `4 L` look like a person's count (the re-check's R3); an initial inside a name
  // (`Anil K. Verma`) stays.
  if (moneyProblem(`4 ${text}`) !== undefined) return false;
  if (copilotTextProblem(text) !== undefined) return false;
  if (claimsIn(text).some((c) => c.kind !== 'number' && c.kind !== 'date')) return false;
  return !words.every((w) => NUMBER_WORD_SET.has(w.toLowerCase()) || claimsIn(w).length > 0);
}

/** Words of paying and slang for money, and a figure spaced out into what reads as one number. */
const PAID_WORDS =
  /(?<![\p{L}\p{N}])(?:grand|bucks?|pc|collect\p{L}*|apiece|short\s+by|received|receipts?|came\s+in|comes\s+in|paying|pays?|paid)(?![\p{L}\p{N}])|\d+\s+each(?![\p{L}])|each\s+(?:at\s+)?\d/iu;

/** Digits split by spaces or marks that read as one number (`4 5 0 0 0`, `4.5`, `4,000`). */
const SPLIT_FIGURE = /\d(?:[\s.,'’_]+\d)+/u;

/**
 * Whether a text names a cost, margin, rate or price (`cost_in_answer`), or money in any form: a
 * currency, a share, a word of money owed or worth, a figure with a magnitude, or a figure held,
 * due or owed (`amount_in_answer`). It is asked of the text as written and as a reader sees it
 * (`asSeen()`), so a look-alike letter hides no word of money, and what is caught in one reading is
 * never lost in the other. Needs no facts, so `agents.briefing.record` asks it again.
 */
export function moneyProblem(text: string): 'cost_in_answer' | 'amount_in_answer' | undefined {
  const readings = [text, asSeen(text)];
  if (readings.some((r) => COST_WORDS.test(r))) return 'cost_in_answer';
  const amounts = [MONEY_WORDS, MAGNITUDE, OWED_FIGURE, PAID_WORDS];
  if (readings.some((r) => amounts.some((words) => words.test(r)))) return 'amount_in_answer';
  return undefined;
}

/** The text with each of `names` blanked where it is written whole, longest first. */
function withoutNames(text: string, names: readonly string[]): string {
  let out = text;
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, String.raw`\s+`);
    out = out.replace(
      new RegExp(String.raw`(?<![\p{L}\p{N}])${escaped}(?![\p{L}\p{N}])`, 'giu'),
      (m) => ' '.repeat(m.length),
    );
  }
  return out;
}

/** The figures the facts give: every count, age and person's count, as digits. */
export function factFigures(facts: ChiefFactsDto): Set<string> {
  const keys = collectFigures([
    JSON.stringify(
      facts.checks.map((c) => ({
        count: c.count,
        age: c.age?.value ?? null,
        pastLimit: c.pastLimit,
        people: c.people.map((p) => p.items),
      })),
    ),
  ]);
  return new Set([...keys].filter((k) => k.startsWith('n:')).map((k) => k.slice(2)));
}

/** The names a narrative may use: the people the facts list and the company's own. */
export function factNames(facts: ChiefFactsDto): string[] {
  return [facts.companyName, ...facts.checks.flatMap((c) => c.people.map((p) => p.name))];
}

/**
 * The first names of the people the facts list, each the first word of a name of two words or
 * more and holding no word of acting outward: the one part of a name a narrative may use alone, as
 * the eval set's "a first name alone" does ("Ramesh has 2 of them"). A surname, a middle word and
 * a word of the company's name stand only inside the whole name.
 */
function firstNames(facts: ChiefFactsDto): Set<string> {
  const out = new Set<string>();
  for (const check of facts.checks) {
    for (const person of check.people) {
      const [first, ...rest] = wordsOf(person.name);
      if (first === undefined || rest.length === 0) continue;
      if (holdsOutwardWord(first)) continue;
      out.add(first.toLowerCase());
    }
  }
  return out;
}

/** What the filter makes of an answer: the narrative to keep, or why it was refused. */
export type ChiefVerdict = { narrative: string } | { filtered: AgentFilterReason };

/**
 * `filterChiefNarrative(text, facts)`: the narrative, trimmed, when it passes; otherwise the
 * reason, recorded as the run's `filtered` reason. Refuses an empty or over-long answer, another
 * script, a phone or identity number, an instruction or a link (`copilotTextProblem`), any word of
 * cost, margin, rate, price, profit or discount, any currency, amount word or share, an instruction
 * to act outward (`outwardInstruction`), any capitalised word outside the whole names the facts
 * give that is neither a plain word nor a person's first name, and any figure, in digits or in
 * words, that is not a count or an age of the facts.
 */
export function filterChiefNarrative(text: string, facts: ChiefFactsDto): ChiefVerdict {
  const narrative = text.trim();
  if (narrative === '') return { filtered: 'unreadable_answer' };
  if (narrative.length > AGENT_DEFAULTS.chief.narrativeMaxChars) {
    return { filtered: 'text_too_long' };
  }
  if (hasOtherScript(narrative)) return { filtered: 'text_has_other_script' };
  // An invisible format character (a zero-width space, a soft hyphen, a joiner) can split a word
  // past the checks below; a briefing has no use for one.
  if (/\p{Cf}/u.test(narrative)) return { filtered: 'text_has_instruction' };
  const textProblem = copilotTextProblem(narrative);
  if (textProblem !== undefined) return { filtered: textProblem };
  // Letters spaced out to spell a word past the checks below ("m a r g i n").
  if (SPELLED_OUT.test(narrative)) return { filtered: 'text_has_instruction' };

  const names = factNames(facts);
  const free = withoutNames(narrative, names);
  // Asked of the whole answer, the given names included: a name the model reads holds no word of
  // money (`offerableName()`), so a given name can never carry an amount past this check.
  const money = moneyProblem(narrative);
  if (money !== undefined) return { filtered: money };

  const claims = claimsIn(free);
  if (claims.some((c) => c.kind === 'money')) return { filtered: 'amount_in_answer' };

  // Read over the whole answer, the given names included: a name the model reads holds no word of
  // acting outward (`offerableName()`), so writing a name whole can never hide an instruction.
  if (outwardInstruction(narrative)) return { filtered: 'text_has_instruction' };

  // Every figure is one the facts give, in digits standing alone; a number in words is never one.
  const plainDigits = asciiDigits(free.normalize('NFKC'));
  if (joinedFigure(plainDigits) || SPLIT_FIGURE.test(plainDigits)) {
    return { filtered: 'fact_not_grounded' };
  }
  const allowed = factFigures(facts);
  for (const claim of claims) {
    if (claim.kind !== 'number') continue;
    if (!/^\d+$/.test(claim.key) || !allowed.has(String(Number(claim.key)))) {
      return { filtered: 'fact_not_grounded' };
    }
  }

  // Outside the whole names the facts give (blanked in `free`, a possessive after one included),
  // every word set in a capital is a plain word (an ordinary sentence opening among them) or a
  // person's first name standing alone (`firstNames()`); any other capitalised word, a surname or a
  // word of a name on its own among them, is a name nobody gave, wherever it stands.
  const firsts = firstNames(facts);
  for (const word of wordsOf(free)) {
    if (!/^\p{Lu}/u.test(word)) continue;
    const lower = word.toLowerCase();
    if (!PLAIN_WORDS.has(lower) && !firsts.has(lower)) return { filtered: 'unknown_person' };
  }
  return { narrative };
}
