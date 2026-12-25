import type { MailMessage, PurchaseOrderMailTo } from '@shakti/domain';
import { mailTranslator } from '../auth/mail-copy';
import { letterForms, oneLine } from './letter';

/**
 * The letter an order goes to the vendor with: sent and written in the company's name, not Shakti
 * Prime's, and signed by the person who sent it. It says no total and no rate, which stand in the order alone, and offers
 * a reply only when one reaches the sender.
 */
export function purchaseOrderLetter(
  mail: Omit<PurchaseOrderMailTo, 'to'> & { to: { name: string } },
): Pick<MailMessage, 'fromName' | 'subject' | 'text' | 'html'> {
  const t = mailTranslator();
  const { poNo: number, replyTo } = mail;
  const company = oneLine(mail.companyName);
  const subject = t('purchaseOrder.subject', { number, company });
  const letter = {
    from: company,
    heading: t('purchaseOrder.heading', { number }),
    message: [
      t('purchaseOrder.greeting', { name: oneLine(mail.to.name) }),
      t('purchaseOrder.attached', { number }),
      ...(replyTo === null ? [] : [t('purchaseOrder.reply')]),
    ],
    signed: [oneLine(mail.senderName ?? ''), company].filter((line) => line !== ''),
  };
  return { fromName: company, subject, ...letterForms(letter, subject) };
}
