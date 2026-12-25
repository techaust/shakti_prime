import { createHash } from 'node:crypto';

/**
 * A digest of an id a provider gave a message: WhatsApp writes the customer's number into its ids,
 * so one kept past the message itself (an audit row, a message whose person was erased) is kept as
 * this. As `app.provider_id_digest()` makes it, so either is found by the other.
 */
export function providerIdDigest(id: string): string {
  return id.startsWith('sha256:') ? id : `sha256:${createHash('sha256').update(id).digest('hex')}`;
}
