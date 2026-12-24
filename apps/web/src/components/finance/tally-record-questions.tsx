'use client';

import type { LinkVoucherInput, UnlinkVoucherInput } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { MoreMenu } from '@shakti/ui/more-menu';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { linkVoucher, unlinkVoucher } from '../../actions/reconciliation';
import { AskedQuestion } from './asked-question';
import { useAsking } from './use-asking';

/** The words of a question, which the page has written out for its record. */
export interface AskedWords {
  title: string;
  detail: string;
  confirm: string;
  done: string;
}

/**
 * Match a record from Tally to an order (`finance.recon.link`). It asks first, naming the record,
 * the order and what the match does there.
 */
export function MatchRecord({
  input,
  open,
  label,
  words,
  to,
}: {
  input: LinkVoucherInput;
  /** The button: "Match". */
  open: string;
  /** Its name among the others of the list: "Match Receipt RCT-0412 to order SO-1179". */
  label: string;
  words: AskedWords;
  /** Where the page goes once it is matched; without it the page is read again. */
  to?: Route;
}) {
  const common = useTranslations('common');
  const { ask, run, question } = useAsking(linkVoucher);
  return (
    <>
      <Button variant="secondary" size="sm" aria-label={label} onClick={ask}>
        {open}
      </Button>
      <AskedQuestion
        {...question}
        title={words.title}
        detail={words.detail}
        confirmLabel={words.confirm}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run(input, () => words.done, to);
        }}
      />
    </>
  );
}

/**
 * Undo a match, under its row's More (`finance.recon.unlink`): it names the payment and the order
 * it is taken off. A match a colleague changed since is not undone.
 */
export function UndoMatch({
  input,
  more,
  open,
  words,
}: {
  input: UnlinkVoucherInput;
  /** The menu's name: "More about Receipt RCT-0361". */
  more: string;
  open: string;
  words: AskedWords;
}) {
  const common = useTranslations('common');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  const { ask, run, question } = useAsking(unlinkVoucher, {
    reason: 'concurrent_change',
    key: 'reconciliation_link_changed',
  });
  return (
    <>
      <MoreMenu
        label={more}
        failed={shell('moreFailed')}
        buttonRef={button}
        items={[{ id: 'undo', label: open, serious: true, onSelect: ask }]}
      />
      <AskedQuestion
        {...question}
        serious
        title={words.title}
        detail={words.detail}
        confirmLabel={words.confirm}
        keepLabel={common('notNow')}
        returnFocusTo={() => [button.current]}
        onConfirm={() => {
          run(input, () => words.done);
        }}
      />
    </>
  );
}
