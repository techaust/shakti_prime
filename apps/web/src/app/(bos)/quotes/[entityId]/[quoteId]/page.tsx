import { UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listAccountThreads } from '../../../../../actions/messaging';
import { getQuote } from '../../../../../actions/quotes';
import { getLineAvailability } from '../../../../../actions/reservations';
import { QuoteScreen } from '../../../../../components/quotes/quote-screen';
import { ListFailed } from '../../../../../components/sales-lists/list-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Params {
  entityId: string;
  quoteId: string;
}

/** The limits of a signed copy, for the uploader to check before it sends a byte. */
function signedCopyLimit() {
  const found = UPLOAD_LIMITS.signed_quote;
  if (found === undefined) throw new Error('no upload limits for signed_quote');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('quotes'), (await getTranslations('quotes'))('list.title'));
}

/**
 * One quote (docs/03-roadmap-appendix/phase1.md §7.3): its lines and totals, its document, and sending,
 * re-quoting or withdrawing it. A quote the caller may not read, or an address that names none,
 * shows the not-found screen.
 */
export default async function QuotePage({ params }: { params: Promise<Params> }) {
  const { access, can } = await screenAccess(navRequires('quotes'));
  const { entityId: rawEntityId, quoteId } = await params;
  const entityId = Number(rawEntityId);
  if (!Number.isInteger(entityId) || entityId < 1 || entityId > 32_767 || !UUID.test(quoteId)) {
    notFound();
  }
  const [quote, availability] = await Promise.all([
    getQuote({ entityId, quoteId }),
    // H2: each line's availability; a reader with neither stock nor quotes simply sees none.
    getLineAvailability({ entityId, kind: 'quote', id: quoteId }),
  ]);
  if (!quote.ok && ['quote_missing', 'forbidden'].includes(quote.error)) notFound();
  const t = await getTranslations('quotes');
  if (!quote.ok) {
    return (
      <Page
        title={t('list.title')}
        width="detail"
        back={{ href: '/quotes', label: t('list.title') }}
      >
        <ListFailed
          title={t('page.failedTitle')}
          detail={t('page.failedDetail')}
          failure={firstFailure(quote)}
        />
      </Page>
    );
  }
  const { accountId, placeOfSupplyState } = quote.data;
  // The customer's newest chat, for someone who may answer it; without one there is no button.
  const chats = can('messaging.send', 'own')
    ? await listAccountThreads({ entityId, accountId })
    : undefined;
  const chat = chats?.ok === true ? chats.data[0]?.id : undefined;
  const print = await getTranslations('print');
  const stateKey = `states.${placeOfSupplyState}` as 'states.08';
  return (
    <DrawnFor>
      <QuoteScreen
        // A fresh screen for each quote, so a re-quote opens with its own state.
        key={quote.data.id}
        initial={quote.data}
        availability={availability.ok ? availability.data : undefined}
        company={companyNames(access)[entityId] ?? ''}
        // For a caller who may record an acceptance once the quote is sent, whatever it is now.
        {...(can('sales.quote.send', 'own') && can('sales.order.create', 'own')
          ? { acceptLimit: signedCopyLimit() }
          : {})}
        placeOfSupply={
          print.has(stateKey)
            ? print('quote.placeOfSupplyState', {
                state: print(stateKey),
                code: placeOfSupplyState,
              })
            : placeOfSupplyState
        }
        chatHref={
          chat === undefined
            ? undefined
            : (`/messages?company=${String(entityId)}&thread=${chat}` as Route)
        }
      />
    </DrawnFor>
  );
}
