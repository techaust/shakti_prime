'use client';

import type { QuoteDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import { quoteSendOptions, sendQuote } from '../../actions/quotes';
import type { QuoteSendOptions } from '../../screens/quotes';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

/** Why WhatsApp cannot take the quote now, each with its sentence in `quotes.send.reasons`. */
const REASONS = [
  'whatsapp_quote_no_chat',
  'whatsapp_opted_out',
  'whatsapp_quote_no_consent',
  'whatsapp_quote_template_missing',
  'whatsapp_unavailable',
  'not_checked',
] as const;
type Reason = (typeof REASONS)[number];

type WhatsAppState = 'checking' | 'ready' | Reason;

function stateOf(answer: string): WhatsAppState {
  if (answer === 'ready') return 'ready';
  return (REASONS as readonly string[]).includes(answer) ? (answer as Reason) : 'not_checked';
}

/**
 * How a quote is sent (docs/03-roadmap-appendix/phase2.md §7.1): by the company's WhatsApp number,
 * with its document and an Accept button, or handed over by the person and recorded. WhatsApp is
 * offered only when the customer's chat, consent and the company's approved template allow it,
 * and otherwise shown off with the plain reason; recorded is always there.
 */
export function SendDialog({
  quote,
  closeLabel,
  onCancel,
  onDone,
}: {
  quote: QuoteDto;
  closeLabel: string;
  onCancel: () => void;
  onDone: (sent: QuoteDto, channel: 'recorded' | 'whatsapp') => void;
}) {
  const t = useTranslations('quotes.send');
  const common = useTranslations('common');
  const [channel, setChannel] = useState<'recorded' | 'whatsapp'>('recorded');
  const [whatsapp, setWhatsapp] = useState<WhatsAppState>('checking');
  const [chat, setChat] = useState<QuoteSendOptions>();
  const { run, pending, failure } = useCommand(sendQuote);
  const chatWords = (one: QuoteSendOptions['to']) =>
    one === null
      ? undefined
      : one.name === null
        ? t('chatEnding', { digits: one.last4 })
        : t('chatOf', { name: one.name, digits: one.last4 });
  const { seen, changed, otherFailure } = useAsRead({ to: chat?.to ?? null }, failure, {
    to: { label: t('goesToLabel'), show: chatWords },
  });

  useEffect(() => {
    let current = true;
    void settle(() => quoteSendOptions({ entityId: quote.entityId, quoteId: quote.id })).then(
      (result) => {
        if (!current) return;
        setWhatsapp(result.ok ? stateOf(result.data.whatsapp) : 'not_checked');
        setChat(result.ok ? result.data : undefined);
      },
    );
    return () => {
      current = false;
    };
  }, [quote.entityId, quote.id]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const how = channel === 'whatsapp' && whatsapp === 'ready' ? 'whatsapp' : 'recorded';
    const ref = { entityId: quote.entityId, quoteId: quote.id };
    run(how === 'whatsapp' ? { ...ref, channel: how, seen } : { ...ref, channel: how }, (sent) => {
      onDone(sent, how);
    });
  }

  // Whose chat it is, which need not be who asked, the customer's name being over both.
  const { to } = seen;
  const whose = chatWords(to);
  const whatsappNote =
    whatsapp === 'checking'
      ? t('checking')
      : whatsapp === 'ready'
        ? [
            whose === undefined ? undefined : t('goesTo', { whose }),
            typeof chat?.askedBy !== 'string' || chat.askedBy === to?.name
              ? undefined
              : typeof to?.name === 'string'
                ? t('asked', { name: chat.askedBy, other: to.name })
                : t('askedElsewhere', { name: chat.askedBy }),
            t('whatsappHelper'),
          ]
            .filter((words) => words !== undefined)
            .join(' ')
        : whose !== undefined &&
            (whatsapp === 'whatsapp_opted_out' || whatsapp === 'whatsapp_quote_no_consent')
          ? t(`theirReasons.${whatsapp}`, { whose })
          : t(`reasons.${whatsapp}`);

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <DialogContent closeLabel={closeLabel}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-medium">{t('how')}</legend>
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="channel"
                  value="whatsapp"
                  className="accent-accent size-4"
                  checked={channel === 'whatsapp'}
                  disabled={whatsapp !== 'ready'}
                  aria-describedby="send-whatsapp-note"
                  onChange={() => {
                    setChannel('whatsapp');
                  }}
                />
                {t('whatsapp')}
              </label>
              <p
                id="send-whatsapp-note"
                role={whatsapp === 'checking' ? 'status' : undefined}
                className="text-text-muted ps-6 text-sm"
              >
                {whatsappNote}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="channel"
                  value="recorded"
                  className="accent-accent size-4"
                  checked={channel === 'recorded'}
                  aria-describedby="send-recorded-note"
                  onChange={() => {
                    setChannel('recorded');
                  }}
                />
                {t('recorded')}
              </label>
              <p id="send-recorded-note" className="text-text-muted ps-6 text-sm">
                {t('recordedHelper')}
              </p>
            </div>
          </fieldset>
          {changed === undefined ? null : <ChangedFacts {...changed} />}
          <FailureMessage failure={otherFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onCancel}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {channel === 'whatsapp' ? t('submitWhatsApp') : t('submitRecord')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
