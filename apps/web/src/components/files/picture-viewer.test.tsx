import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { PictureView } from './picture';
import { PictureFrame, PictureSteps } from './picture-frame';
import { Picture, PictureViewer } from './picture-viewer';

const openFile = vi.hoisted(() => vi.fn());
vi.mock('../../actions/files', () => ({ openFile }));

const words = en.pictureViewer;
const ADDRESS = 'https://bucket.s3.ap-south-1.amazonaws.com/a.jpg?X-Amz-Signature=abc';

function html(children: ReactNode) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {children}
    </NextIntlClientProvider>,
  );
}

function frame(view: PictureView, more: Partial<ComponentProps<typeof PictureFrame>> = {}) {
  return html(
    <PictureFrame
      id="one"
      alt="The roof from the south"
      view={view}
      events={{ drawn: vi.fn(), broken: vi.fn(), again: vi.fn() }}
      sign={openFile}
      {...more}
    />,
  );
}

/** The opening tag of the button with this label. */
function button(markup: string, label: string): string {
  const before = markup.slice(0, markup.indexOf(label));
  return before.slice(before.lastIndexOf('<button'));
}

describe('a picture’s frame', () => {
  it('holds its loading shape and says so while the file is signed', () => {
    const out = frame({ step: 'signing' });
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain(words.opening);
    expect(out).not.toContain('<img');
  });

  it('draws the picture with its text, uncut, telling the file store nothing of this page', () => {
    const out = frame({ step: 'picture', url: ADDRESS, drawn: true });
    const img = /<img[^>]*>/.exec(out)?.[0] ?? '';
    expect(img).toContain('alt="The roof from the south"');
    expect(img).toContain(`src="${ADDRESS}"`);
    expect(img).toMatch(/referrerpolicy="no-referrer"/i);
    expect(img).toContain('loading="lazy"');
    expect(img).toContain('object-contain');
    expect(img).not.toMatch(/crossorigin/i);
    // The browser reads the attributes in order: lazy has to stand before the address.
    expect(img.indexOf('loading=')).toBeLessThan(img.indexOf('src='));
    expect(out).not.toContain('aria-busy');
    expect(out).not.toContain(words.opening);
  });

  it('keeps the loading shape until the browser has the picture', () => {
    const out = frame({ step: 'picture', url: ADDRESS, drawn: false });
    expect(out).toContain('<img');
    expect(out).toContain('aria-busy="true"');
  });

  it('has no address in its markup once the picture has gone', () => {
    for (const view of [
      { step: 'signing' },
      { step: 'document' },
      { step: 'failed', mayBeDocument: true },
    ] satisfies PictureView[]) {
      expect(frame(view)).not.toContain('https://');
    }
  });

  it('offers a PDF as a file to open, with its text', () => {
    const out = frame({ step: 'document' });
    expect(out).toContain('The roof from the south');
    expect(out).toContain(words.isDocument);
    expect(out).toContain(words.open);
    expect(out).not.toContain(words.tryAgain);
    expect(out).not.toContain('<img');
  });

  it('says that a picture did not open, with Try again', () => {
    const out = frame({ step: 'failed', mayBeDocument: false });
    expect(out).toContain(`role="alert">${words.notDrawn}`);
    expect(out).toContain(words.tryAgain);
    expect(out).not.toContain(words.open);
  });

  it('offers both ways when nobody named the file’s kind', () => {
    const out = frame({ step: 'failed', mayBeDocument: true });
    expect(out).toContain(`role="alert">${words.mayBeDocument}`);
    expect(out).toContain(words.tryAgain);
    expect(out).toContain(words.open);
  });

  it('shows the sentence of a refusal, with its reference', () => {
    const out = frame({
      step: 'failed',
      failure: { error: 'internal', reference: '8F3K2Q', attempt: 1 },
      mayBeDocument: false,
    });
    expect(out).toContain(en.errors.internal);
    expect(out).toContain('8F3K2Q');
    expect(out).toContain(words.tryAgain);
    expect(out).not.toContain(words.notDrawn);
  });

  it('has buttons of 44 px on every screen', () => {
    const out = frame({ step: 'failed', mayBeDocument: true });
    for (const label of [words.tryAgain, words.open]) {
      expect(button(out, label)).toMatch(/class="[^"]*(?<![\w:-])h-control-phone(?![\w-])/);
      expect(button(out, label)).not.toMatch(/(?<![\w:-])h-control(?![\w-])/);
    }
  });
});

describe('Previous and Next', () => {
  const steps = (shown: number, total: number) =>
    html(<PictureSteps shown={shown} total={total} onShow={vi.fn()} />);

  it('say which picture is shown', () => {
    expect(steps(1, 6)).toContain('>Picture 2 of 6<');
    expect(steps(1, 6)).toContain('role="status"');
  });

  it('are off at the ends, and keep the focus', () => {
    const off = (out: string) =>
      [words.previousPicture, words.nextPicture].map((label) =>
        button(out, label).includes('aria-disabled="true"'),
      );
    expect(off(steps(0, 3))).toEqual([true, false]);
    expect(off(steps(1, 3))).toEqual([false, false]);
    expect(off(steps(2, 3))).toEqual([false, true]);
    expect(steps(0, 3)).not.toContain(' disabled=""');
  });

  it('are not there for one picture', () => {
    expect(steps(0, 1)).toBe('');
  });
});

describe('Picture and PictureViewer', () => {
  const files = [
    { id: 'one', alt: 'The roof' },
    { id: 'two', alt: 'The meter' },
  ];

  it('start with the loading shape, and sign nothing while they are drawn', () => {
    expect(html(<Picture file={{ id: 'one', alt: 'The roof' }} />)).toContain(words.opening);
    const out = html(<PictureViewer files={files} shown={1} onShow={vi.fn()} />);
    expect(out).toContain('>Picture 2 of 2<');
    expect(out).toContain(words.seeLarger);
    expect(out).not.toContain('role="dialog"');
    expect(openFile).not.toHaveBeenCalled();
  });

  it('draw nothing for a place with no file', () => {
    expect(html(<PictureViewer files={[]} shown={0} onShow={vi.fn()} />)).toBe('');
  });
});
