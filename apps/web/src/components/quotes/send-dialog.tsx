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
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import { quoteSendOptions, sendQuote } from '../../actions/quotes';
import { formatRupees } from '../../screens/format';
import { dayValues } from '../sales-lists/day';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useRecordCommand } from '../screens/record-watch';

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
  const { run, pending, failure } = useRecordCommand(sendQuote, { onUnsure: onCancel });

  useEffect(() => {
    let current = true;
    void settle(() => quoteSendOptions({ entityId: quote.entityId, quoteId: quote.id })).then(
      (result) => {
        if (current) setWhatsapp(result.ok ? stateOf(result.data.whatsapp) : 'not_checked');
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
    run({ entityId: quote.entityId, quoteId: quote.id, channel: how }, (sent) => {
      onDone(sent, how);
    });
  }

  const whatsappNote =
    whatsapp === 'checking'
      ? t('checking')
      : whatsapp === 'ready'
        ? t('whatsappHelper')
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
            <DialogTitle>
              {t('title', { number: quote.quoteNo, name: quote.customerName })}
            </DialogTitle>
            <DialogDescription>
              {t.rich('intro', {
                total: formatRupees(quote.totals.grandTotal),
                ...dayValues(quote.validUntil),
              })}
            </DialogDescription>
          </DialogHeader>
          {/* The answer arrives a moment after the question opens, and is read out then. */}
          <div aria-live="polite">
            <RadioField
              legend={t('how')}
              name="channel"
              value={channel}
              onValueChange={setChannel}
              options={[
                {
                  value: 'whatsapp',
                  label: t('whatsapp'),
                  detail: whatsappNote,
                  disabled: whatsapp !== 'ready',
                },
                { value: 'recorded', label: t('recorded'), detail: t('recordedHelper') },
              ]}
            />
          </div>
          <FailureMessage failure={failure} />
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
