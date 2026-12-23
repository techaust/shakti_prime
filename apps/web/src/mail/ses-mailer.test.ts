import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { senderOf, sesMailer } from './ses-mailer';

const client = new SESv2Client({
  region: 'ap-south-1',
  credentials: { accessKeyId: 'test-access-key', secretAccessKey: 'test secret phrase' },
});
const ses = mockClient(client);

beforeEach(() => {
  ses.reset();
});

describe('the SES mailer', () => {
  it('sends a plain-text message from the verified sender', async () => {
    ses.on(SendEmailCommand).resolves({ MessageId: 'm-1' });
    const mailer = sesMailer({ from: 'no-reply@shakti.example.in', region: 'ap-south-1', client });
    await mailer.send({
      to: 'staff@shakti.example.in',
      fromName: 'Shakti Prime',
      subject: 'Set your password',
      text: 'Open this link to set your password.',
    });
    const [call] = ses.commandCalls(SendEmailCommand);
    expect(call?.args[0].input).toEqual({
      FromEmailAddress: '"Shakti Prime" <no-reply@shakti.example.in>',
      Destination: { ToAddresses: ['staff@shakti.example.in'] },
      Content: {
        Simple: {
          Subject: { Data: 'Set your password', Charset: 'UTF-8' },
          Body: { Text: { Data: 'Open this link to set your password.', Charset: 'UTF-8' } },
        },
      },
    });
  });

  it('sends a message’s two forms together, the text and the letter', async () => {
    ses.on(SendEmailCommand).resolves({ MessageId: 'm-3' });
    const mailer = sesMailer({ from: 'no-reply@shakti.example.in', region: 'ap-south-1', client });
    await mailer.send({
      to: 'staff@shakti.example.in',
      fromName: 'Shakti Prime',
      subject: 'Set your password',
      text: 'Set your password.',
      html: '<p>Set your password.</p>',
    });
    const [call] = ses.commandCalls(SendEmailCommand);
    expect(call?.args[0].input.Content?.Simple?.Body).toEqual({
      Text: { Data: 'Set your password.', Charset: 'UTF-8' },
      Html: { Data: '<p>Set your password.</p>', Charset: 'UTF-8' },
    });
  });

  it('sends a reply-to address and a PDF attached (a purchase order to its vendor)', async () => {
    ses.on(SendEmailCommand).resolves({ MessageId: 'm-2' });
    const mailer = sesMailer({ from: 'no-reply@shakti.example.in', region: 'ap-south-1', client });
    const content = new Uint8Array([37, 80, 68, 70]);
    await mailer.send({
      to: 'sales@vendor.example.in',
      fromName: 'Shakti Supreme Private Limited',
      subject: 'Purchase order',
      text: 'Our purchase order is attached.',
      replyTo: 'buyer@shakti.example.in',
      attachments: [{ fileName: 'Purchase order 7.pdf', contentType: 'application/pdf', content }],
    });
    const [call] = ses.commandCalls(SendEmailCommand);
    expect(call?.args[0].input).toMatchObject({
      FromEmailAddress: '"Shakti Supreme Private Limited" <no-reply@shakti.example.in>',
      ReplyToAddresses: ['buyer@shakti.example.in'],
      Content: {
        Simple: {
          Attachments: [
            {
              RawContent: content,
              FileName: 'Purchase order 7.pdf',
              ContentType: 'application/pdf',
              ContentDisposition: 'ATTACHMENT',
              ContentTransferEncoding: 'BASE64',
            },
          ],
        },
      },
    });
  });

  it('passes a refusal on, so the caller can log it', async () => {
    ses.on(SendEmailCommand).rejects(new Error('MessageRejected'));
    const mailer = sesMailer({ from: 'no-reply@shakti.example.in', region: 'ap-south-1', client });
    await expect(
      mailer.send({ to: 'a@b.in', fromName: 'Shakti Prime', subject: 's', text: 't' }),
    ).rejects.toThrow('MessageRejected');
  });
});

describe('the sender’s name before the one address', () => {
  const address = 'no-reply@shakti.example.in';
  /** The name as a mail program reads it: the encoded words joined, or the quoted one. */
  const nameIn = (sender: string) => {
    const name = sender.slice(0, sender.lastIndexOf(' <'));
    const words = name.match(/=\?UTF-8\?B\?[A-Za-z0-9+/=]*\?=/g);
    if (words === null) return name.replace(/^"|"$/g, '');
    return words.map((w) => Buffer.from(w.slice(10, -2), 'base64').toString('utf8')).join('');
  };

  it.each([
    ['Shakti Prime', '"Shakti Prime" <no-reply@shakti.example.in>'],
    ['Shakti Pumps & Co., Jaipur', '"Shakti Pumps & Co., Jaipur" <no-reply@shakti.example.in>'],
    // What would end the quoted name, or the line, is taken out.
    ['"Shakti" \\Prime\\', '"Shakti Prime" <no-reply@shakti.example.in>'],
    ['  Shakti \t Prime ', '"Shakti Prime" <no-reply@shakti.example.in>'],
    // Nothing left to say: the address alone, as a mail with no name.
    ['"\r\n"', address],
  ])('%j', (name, sender) => {
    expect(senderOf(name, address)).toBe(sender);
  });

  it.each([
    'Shakti\r\nBcc: other@elsewhere.example',
    'Shakti\nBcc: other@elsewhere.example',
    'Shakti\u2028Bcc: other@elsewhere.example',
    'Shakti\u0085\u0000Bcc: other@elsewhere.example',
    'Shakti" <other@elsewhere.example>, "x',
    'Shakti\\" <other@elsewhere.example>',
    'शक्ति\r\nBcc: other@elsewhere.example',
    '=?UTF-8?Q?Shakti=0D=0ABcc:_other@elsewhere.example?=',
  ])('lets no name write a line or an address of its own: %j', (name) => {
    const sender = senderOf(name, address);
    // One line of ASCII: a quoted name or encoded words, and then our address, once.
    expect(sender).toMatch(
      /^("[^"\\]*"|=\?UTF-8\?B\?[\w+/=]+\?=( =\?UTF-8\?B\?[\w+/=]+\?=)*) <no-reply@shakti\.example\.in>$/,
    );
    expect(sender).not.toMatch(/[^\x20-\x7e]/);
    // A name that is itself written as an encoded word is not one a mail program decodes.
    if (sender.startsWith('"')) expect(sender).not.toContain('=?');
  });

  it('encodes letters outside ASCII in words of at most 75 letters, none cut in two', () => {
    for (const name of [
      'शक्ति मोटर पम्प्स',
      'Énergie Solaire',
      'शक्ति '.repeat(20).trim(),
      'x😀'.repeat(40),
    ]) {
      const sender = senderOf(name, address);
      const words = sender.slice(0, sender.lastIndexOf(' <')).split(' ');
      for (const word of words) {
        expect(word.length).toBeLessThanOrEqual(75);
        expect(word).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/]+=*\?=$/);
        // Whole letters in every word, as RFC 2047 asks.
        expect(Buffer.from(word.slice(10, -2), 'base64').toString('utf8')).not.toContain('\ufffd');
      }
      expect(nameIn(sender)).toBe(name);
    }
  });
});
