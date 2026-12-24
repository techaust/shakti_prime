import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import type { Mailer } from '@shakti/domain';

export interface SesMailerConfig {
  /** The verified sender, `SES_FROM`: an address alone, on the client's domain. */
  from: string;
  region: string;
  /** For tests: a client with fixed credentials; otherwise the standard AWS variables are read. */
  client?: SESv2Client;
}

/** The bytes of a name in one encoded word: with its frame it stays within RFC 2047's 75 letters. */
const WORD_BYTES = 45;

/** A name in letters outside ASCII, as RFC 2047 has a header say it, no letter cut in two. */
function encodedWords(name: string): string {
  const parts: string[] = [];
  let part = '';
  for (const letter of name) {
    if (Buffer.byteLength(part + letter) > WORD_BYTES) {
      parts.push(part);
      part = '';
    }
    part += letter;
  }
  parts.push(part);
  return parts.map((p) => `=?UTF-8?B?${Buffer.from(p).toString('base64')}?=`).join(' ');
}

/**
 * The sender as a mail's header names it: who writes, then the one verified address. A company's
 * name is typed by a person, so whatever could end the name or the line (quotes, backslashes, line
 * breaks and other control letters) is taken out, and a name that a mail program would read as
 * anything but its own letters is encoded.
 */
export function senderOf(name: string, address: string): string {
  const said = name
    .replace(/["\\]/g, '')
    .replace(/[\s\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\p{Cs}/gu, '')
    .trim();
  if (said === '') return address;
  const plain = /^[ -~]*$/.test(said) && !said.includes('=?');
  return `${plain ? `"${said}"` : encodedWords(said)} <${address}>`;
}

/**
 * Mail through Amazon SES in Mumbai (ADR 0003, docs/04-architecture.md §7), from the one verified
 * sender, under the name the message gives: each message in plain text and, when it has one, as a letter (`letter.ts`), with a
 * reply-to address and files attached when the message has them (a purchase order's PDF). The wording comes from the message catalogue; nothing here adds to it.
 */
export function sesMailer(config: SesMailerConfig): Mailer {
  const client = config.client ?? new SESv2Client({ region: config.region });
  return {
    async send(message) {
      await client.send(
        new SendEmailCommand({
          FromEmailAddress: senderOf(message.fromName, config.from),
          Destination: { ToAddresses: [message.to] },
          ...(message.replyTo === undefined ? {} : { ReplyToAddresses: [message.replyTo] }),
          Content: {
            Simple: {
              Subject: { Data: message.subject, Charset: 'UTF-8' },
              Body: {
                Text: { Data: message.text, Charset: 'UTF-8' },
                ...(message.html === undefined
                  ? {}
                  : { Html: { Data: message.html, Charset: 'UTF-8' } }),
              },
              ...(message.attachments === undefined || message.attachments.length === 0
                ? {}
                : {
                    Attachments: message.attachments.map((a) => ({
                      RawContent: a.content,
                      FileName: a.fileName,
                      ContentType: a.contentType,
                      ContentDisposition: 'ATTACHMENT' as const,
                      ContentTransferEncoding: 'BASE64' as const,
                    })),
                  }),
            },
          },
        }),
      );
    },
  };
}
