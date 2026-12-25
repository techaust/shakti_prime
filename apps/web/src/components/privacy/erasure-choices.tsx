'use client';

import type { PrivacyItemChoice, PrivacyItemDto, PrivacySeen } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { choosePrivacyItem } from '../../actions/privacy';
import { formatCount, formatDate } from '../../screens/format';
import { privacyItemGroups, privacyItemKey } from '../../screens/privacy';
import { PlayRecording } from '../calling/play-recording';
import { useOpenDocument } from '../documents/use-open-document';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { ItemAbout, ItemAnswers, ItemEnquiry, ItemWords } from './item-parts';
import { useItemText } from './use-item-text';

/** The records of one kind shown at first; "Show more" adds as many again. */
const SHOWN_ROWS = 20;
/** The most one press keeps: `PRIVACY_ITEMS_AT_ONCE`, equal to it by a test. */
export const AT_ONCE = 500;

/** What the caller of the page chose, by kind, for the last question before the erasure. */
export type Chosen = Record<
  PrivacyItemChoice,
  {
    kind: PrivacyItemDto['kind'];
    count: number;
    /** Of those to keep, the enquiries that are archived with the customer. */
    archived?: number;
  }[]
>;

const rowId = (key: string) => `choose-${key.replace(':', '-')}`;

/** Whether the viewer may choose about it: anyone who may not leaves it to a colleague who may. */
const mayChoose = (item: PrivacyItemDto) => item.closed !== 'elsewhere';

/** What stands in place of the words of a record the viewer may not open. */
function Closed({
  item,
  entityId,
  company,
}: {
  item: PrivacyItemDto;
  entityId: number;
  company: string | undefined;
}) {
  const t = useTranslations('privacy.choices');
  if (item.closed === 'uploader') {
    return item.uploadedBy === null
      ? t('onlyUploader')
      : t('onlyUploaderNamed', { name: item.uploadedBy });
  }
  if (item.closed === 'joined') return t('joinedAway');
  return item.entityId === null || item.entityId === entityId || company === undefined
    ? t('hidden')
    : t('hiddenIn', { company });
}

/** One record: what it is and says, a way to read it in full, and the choice about it. */
function Row({
  item,
  choice,
  entityId,
  companies,
  others,
  first,
  failure,
  onChoose,
}: {
  item: PrivacyItemDto;
  choice: PrivacyItemChoice | null;
  entityId: number;
  companies: Readonly<Record<number, string>>;
  others: boolean;
  /** Counts the times the erasure was asked for with this the first record without a choice. */
  first: number;
  /** Why the last choice about it was not saved. */
  failure: CommandFailure | undefined;
  onChoose: (choice: PrivacyItemChoice) => void;
}) {
  const t = useTranslations('privacy.choices');
  const words = useItemText();
  const paper = useOpenDocument();
  const key = privacyItemKey(item);
  const company = item.entityId === null ? undefined : companies[item.entityId];
  const detail = words.itemDetail(item.kind, item.detail);
  const day = formatDate(item.at);
  // What a screen reader hears before Keep and Erase: enough to tell this record from the next.
  const what = [t(`one.${item.kind}`), detail, day, item.text?.slice(0, 80)]
    .filter((x) => x !== undefined && x !== '')
    .join(', ');
  return (
    <li
      id={rowId(key)}
      tabIndex={-1}
      className="border-border flex flex-wrap items-start gap-x-4 gap-y-2 border-b py-3 outline-none last:border-b-0"
    >
      <div className="flex min-w-0 grow basis-72 flex-col gap-1">
        <ItemAbout item={item} entityId={entityId} companies={companies} />
        {item.closed === null ? (
          <>
            <ItemWords item={item} />
            <ItemAnswers item={item} />
            <ItemEnquiry item={item} />
          </>
        ) : (
          <p className="text-sm">
            <Closed item={item} entityId={entityId} company={company} />
          </p>
        )}
        {item.closed === null && item.kind === 'document' && item.entityId !== null ? (
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            pending={paper.opening}
            onClick={() => {
              if (item.entityId !== null) paper.open(item.entityId, item.recordId);
            }}
          >
            {t('openPaper')}
          </Button>
        ) : null}
        {item.closed === null && item.kind === 'call' && item.entityId !== null ? (
          <PlayRecording entityId={item.entityId} providerCallId={item.recordId} />
        ) : null}
        {item.order === null ? null : (
          <p className="text-sm">{t('waitsFor', { order: item.order.no })}</p>
        )}
        {item.archives ? <p className="text-sm">{t('archives')}</p> : null}
        {/* Of their own accord the others never see it before the erasure: their copy leaves it out. */}
        {item.namesAsker && others && item.kind !== 'customer' ? (
          <p className="text-sm">{t('keepNamed')}</p>
        ) : null}
        <FailureMessage failure={paper.failure} />
      </div>
      {mayChoose(item) ? (
        <RadioField<PrivacyItemChoice>
          legend={t('choose', { what })}
          legendHidden
          name={rowId(key)}
          look="chips"
          value={choice ?? undefined}
          onValueChange={onChoose}
          options={[
            { value: 'keep', label: words.choice('keep') },
            { value: 'erase', label: words.choice('erase') },
          ]}
        />
      ) : choice === null ? null : (
        <StatusBadge tone="neutral">{words.choice(choice)}</StatusBadge>
      )}
      {first > 0 && choice === null ? (
        <p key={first} role="alert" className="text-danger basis-full text-sm">
          {mayChoose(item) ? t('firstChoose') : t('firstOthers')}
        </p>
      ) : null}
      {failure === undefined ? null : (
        <div className="basis-full">
          <FailureMessage failure={failure} />
        </div>
      )}
    </li>
  );
}

/**
 * The records of a customer several people share that nothing shows to be the asker's or another
 * person's (docs/runs/phase7/fu-erase-own.md, point 4): one line each, by kind, with Keep or Erase.
 * A choice is saved as it is made and can change until the erasure, which waits for them all; the
 * page says that every record has one only once the last is saved, so nobody leaves too soon.
 * Another person may choose on the same case: an answer that counts other than this page, or a
 * record gone since, reads the list again.
 */
export function ErasureChoices({
  requestId,
  entityId,
  items,
  companies,
  others,
  left: again,
  onErase,
}: {
  requestId: string;
  entityId: number;
  items: readonly PrivacyItemDto[];
  companies: Readonly<Record<number, string>>;
  /** Somebody else is on the customer, whose own copy a record that is kept may enter. */
  others: boolean;
  /** Of what was written while an order was waited for, after the rest was erased. */
  left: boolean;
  onErase: (
    chosen: Chosen,
    choices: PrivacySeen['choices'],
    button: HTMLButtonElement | null,
  ) => void;
}) {
  const t = useTranslations('privacy');
  const router = useRouter();
  const { run, pending, failure } = useCommand(choosePrivacyItem);
  const [seen, setSeen] = useState(items);
  // What was pressed since the list was read, before the list says so itself.
  const [pressed, setPressed] = useState<Record<string, PrivacyItemChoice>>({});
  // Of those, what was saved: a later press that fails goes back to it.
  const stored = useRef<Record<string, PrivacyItemChoice>>({});
  const [shown, setShown] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState('');
  const [unready, setUnready] = useState({ key: '', times: 0 });
  const button = useRef<HTMLButtonElement>(null);
  if (seen !== items) {
    setSeen(items);
    setPressed({});
  }
  const choiceOf = (item: PrivacyItemDto) => pressed[privacyItemKey(item)] ?? item.choice;
  const open = items.filter((i) => choiceOf(i) === null);
  const left = open.length;
  const leftNow = useRef(left);
  const waiting = useRef(0);
  useEffect(() => {
    leftNow.current = left;
  }, [left]);
  useEffect(() => {
    stored.current = {};
  }, [items]);
  const groups = privacyItemGroups(items);

  /** Saves one choice about these records of one kind; `key` is where a failure is told. */
  function choose(of: readonly PrivacyItemDto[], choice: PrivacyItemChoice, key: string) {
    const kind = of[0]?.kind;
    const recordIds = of.map((i) => i.recordId);
    if (kind === undefined) return;
    const keys = of.map(privacyItemKey);
    setPressed((p) => ({ ...p, ...Object.fromEntries(keys.map((k) => [k, choice])) }));
    waiting.current += 1;
    run(
      { entityId, requestId, kind, recordIds, choice },
      (saved) => {
        waiting.current -= 1;
        for (const k of keys) stored.current[k] = choice;
        if (waiting.current === 0 && saved.left !== leftNow.current) router.refresh();
      },
      {
        subject: key,
        onFailed: ({ error }) => {
          waiting.current -= 1;
          setFailed(key);
          setPressed((p) => {
            const back = Object.entries(p).filter(([k]) => !keys.includes(k));
            const was = Object.entries(stored.current).filter(([k]) => keys.includes(k));
            return Object.fromEntries([...back, ...was]);
          });
          // Only a record the case no longer asks about makes this list wrong. Reading the page
          // again with no signal would lose it.
          if (error === 'privacy_item_missing') router.refresh();
        },
      },
    );
  }

  /**
   * The first record still to choose about, brought into the list and given the focus; what is
   * asked is said beside it, since a long list puts the button far below.
   */
  function showFirst() {
    const first = open.find(mayChoose) ?? open[0];
    if (first === undefined) return;
    const at = items.filter((i) => i.kind === first.kind).indexOf(first);
    flushSync(() => {
      setUnready((u) => ({ key: privacyItemKey(first), times: u.times + 1 }));
      setShown((s) => ({
        ...s,
        [first.kind]: Math.max(s[first.kind] ?? SHOWN_ROWS, at + 1),
      }));
    });
    const row = document.getElementById(rowId(privacyItemKey(first)));
    (row?.querySelector('input') ?? row)?.focus({ preventScroll: true });
    // The whole of the record, clear of the bar at the top.
    row?.scrollIntoView({ block: 'center' });
  }

  function erase() {
    if (left > 0) {
      showFirst();
      return;
    }
    const count = (choice: PrivacyItemChoice) =>
      groups.flatMap((g) => {
        const of = g.items.filter((i) => choiceOf(i) === choice);
        const archived = choice === 'keep' ? of.filter((i) => i.archives).length : 0;
        return of.length === 0
          ? []
          : [{ kind: g.kind, count: of.length, ...(archived === 0 ? {} : { archived }) }];
      });
    const choices = items.flatMap((i) => {
      const choice = choiceOf(i);
      return choice === null ? [] : [{ kind: i.kind, recordId: i.recordId, choice }];
    });
    onErase({ erase: count('erase'), keep: count('keep') }, choices, button.current);
  }

  return (
    <>
      {items.length === 0 ? null : (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{t('choices.title')}</h3>
          <p className="text-sm">{t(again ? 'choices.introLeft' : 'choices.intro')}</p>
          <p className="text-sm">{t('choices.keepSays')}</p>
          {groups.map((g) => {
            const upTo = shown[g.kind] ?? SHOWN_ROWS;
            const more = Math.min(SHOWN_ROWS, g.items.length - upTo);
            const rest = g.items.filter((i) => mayChoose(i) && choiceOf(i) === null);
            return (
              <section key={g.kind} aria-labelledby={`choose-${g.kind}`} className="min-w-0">
                <h4 id={`choose-${g.kind}`} className="font-medium">
                  {t(`choices.kinds.${g.kind}`)}{' '}
                  <span className="text-text-muted text-sm tabular-nums">
                    {formatCount(g.items.length)}
                  </span>
                </h4>
                <p className="text-text-muted text-sm">{t(`choices.takes.${g.kind}`)}</p>
                <ul aria-labelledby={`choose-${g.kind}`} className="flex flex-col">
                  {g.items.slice(0, upTo).map((item) => (
                    <Row
                      key={privacyItemKey(item)}
                      item={item}
                      choice={choiceOf(item)}
                      entityId={entityId}
                      companies={companies}
                      others={others}
                      first={privacyItemKey(item) === unready.key ? unready.times : 0}
                      failure={privacyItemKey(item) === failed ? failure : undefined}
                      onChoose={(choice) => {
                        if (choiceOf(item) !== choice) choose([item], choice, privacyItemKey(item));
                      }}
                    />
                  ))}
                </ul>
                {more > 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const next = g.items[upTo];
                      flushSync(() => {
                        setShown((s) => ({ ...s, [g.kind]: upTo + SHOWN_ROWS }));
                      });
                      // The button moves or goes, so the first record it brought has the focus.
                      if (next !== undefined) {
                        document.getElementById(rowId(privacyItemKey(next)))?.focus();
                      }
                    }}
                  >
                    {t('choices.showMore', { count: more })}
                  </Button>
                ) : null}
                {/* Keep alone: what nobody has read is never erased at one press. */}
                {rest.length > 1 && g.items.some((i) => choiceOf(i) !== null) ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      choose(rest.slice(0, AT_ONCE), 'keep', g.kind);
                    }}
                  >
                    {t('choices.keepOthers', { count: rest.length })}
                  </Button>
                ) : null}
              </section>
            );
          })}
          <p role="status" className="text-sm font-medium">
            {left === 0 && pending
              ? t('choices.saving')
              : t('choices.left', { left, shown: formatCount(items.length) })}
          </p>
          {/* The case may no longer ask about it: then what went wrong is told here. */}
          <FailureMessage
            failure={items.some((i) => privacyItemKey(i) === failed) ? undefined : failure}
          />
        </div>
      )}
      <Button
        ref={button}
        variant={again && items.length === 0 ? 'secondary' : 'danger'}
        className="self-start"
        // The last question names what was chosen, so it waits until each choice is saved.
        pending={left === 0 && pending}
        onClick={erase}
      >
        {t(again ? 'erasure.eraseLeft' : 'erasure.eraseRecords')}
      </Button>
    </>
  );
}
