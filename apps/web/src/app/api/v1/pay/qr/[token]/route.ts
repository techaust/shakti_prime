import { toBuffer } from 'qrcode';
import { upiLinkOf } from '../../../../../../finance/upi-qr';
import { whatsappButtonSecret } from '../../../../../../workers/messaging/button-secret';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ token: string }>;
}

/**
 * A payment reminder's QR code (docs/03-roadmap-appendix/phase5.md §7.2, docs/06-api.md §3.7):
 * the PNG of the UPI link the address was signed for (`upiQrUrl()`), which Meta fetches as the
 * template's header picture. No session and no database: an address not signed with the WhatsApp
 * button secret, altered or past its week answers 404, so the route draws nothing else.
 */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  const secret = whatsappButtonSecret();
  const { token } = await params;
  const link = secret === undefined ? null : upiLinkOf(secret, token, new Date());
  if (link === null) {
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  const png = await toBuffer(link, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
  });
  return new Response(new Uint8Array(png), {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'private, max-age=86400',
      'x-content-type-options': 'nosniff',
    },
  });
}
