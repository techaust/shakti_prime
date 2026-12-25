import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { TwoFactorState } from '../../actions/auth';
import { CodeForm } from './code-form';
import { EnrolForm } from './enrol-form';
import { ForgotPasswordForm, SendAgainForm } from './forgot-password-form';
import { codePagePath } from './return-to';
import { SetPasswordForm } from './set-password-form';
import { SignInForm } from './sign-in-form';
import { appearanceOf, ROBOT_CHECK_LOOK } from './turnstile-widget';

// The first screen of each public form and of each state an action's answer puts it in, as the
// server draws it; the journeys (`e2e/public.spec.ts`) press the buttons.

const answered = vi.hoisted((): { state: object } => ({ state: {} }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useActionState: () => [answered.state, () => undefined, false],
}));
vi.mock('../../actions/auth', () => ({
  beginTwoFactor: undefined,
  requestNewPassword: undefined,
  setPassword: undefined,
  signIn: undefined,
  signOut: undefined,
  verifyBackupCode: undefined,
  verifyTwoFactor: undefined,
}));

function shown(element: ReactElement, state: object = {}) {
  answered.state = state;
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {element}
    </NextIntlClientProvider>,
  );
  const headings = [...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
  return { html, headings };
}
const sent = { email: 'asha@shakti.test', onDifferent: () => undefined };
const check = { turnstileSiteKey: 'key', nonce: 'nonce' };

beforeEach(() => {
  answered.state = {};
});

describe('sign-in', () => {
  it('says a refusal once, in the band, and marks no box: which one is wrong is not told', () => {
    const { html } = shown(<SignInForm {...check} />, { error: 'sign_in_failed' });
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).not.toContain('aria-invalid="true"');
  });

  it('says why the person is here, quietly when they were only signed out', () => {
    const ended = shown(<SignInForm {...check} reason="session_ended" />).html;
    expect(ended).not.toContain('role="alert"');
    expect(ended).toContain('You were signed out');
    expect(shown(<SignInForm {...check} reason="no_access" />).html).toContain('role="alert"');
  });

  it('shows the reference of an unexpected failure', () => {
    const { html } = shown(<SignInForm {...check} />, { error: 'internal', reference: 'AB12' });
    expect(html).toContain('AB12');
  });

  it('never shows the name of an answer the catalogue does not know', () => {
    const { html } = shown(<SignInForm {...check} />, { error: 'some_new_reason' });
    expect(html).not.toContain('some_new_reason');
    expect(html).toContain('role="alert"');
  });
});

describe('the other pages, one heading for each state', () => {
  const forgot = (
    <ForgotPasswordForm {...check} resetSubject="Reset" invitationSubject="Invitation" />
  );
  it.each([
    ['the link asked for', forgot, {}, en.auth.forgotPassword.title],
    ['a password chosen', <SetPasswordForm key="1" token="t" />, {}, en.auth.setPassword.title],
    [
      'a password saved',
      <SetPasswordForm key="2" token="t" />,
      { done: true },
      en.auth.setPassword.savedTitle,
    ],
    [
      'a link that is dead',
      <SetPasswordForm key="3" token={undefined} />,
      {},
      en.auth.setPassword.expiredTitle,
    ],
    [
      'a link that dies while the form is open',
      <SetPasswordForm key="4" token="t" />,
      { error: 'link_expired' },
      en.auth.setPassword.expiredTitle,
    ],
    ['the code', <CodeForm key="5" use="app" />, {}, en.auth.twoFactor.verifyTitle],
    ['a backup code', <CodeForm key="6" use="backup" />, {}, en.auth.twoFactor.backupTitle],
    ['the set-up', <EnrolForm key="7" person="asha" />, {}, en.auth.twoFactor.enrolTitle],
  ])('%s', (_state, element, state, heading) => {
    expect(shown(element, state).headings).toEqual([heading.replaceAll("'", '&#x27;')]);
  });

  it('keeps the screen to come back to through the code page', () => {
    expect(codePagePath('app', undefined)).toBe('/two-factor');
    expect(codePagePath('backup', '/leads?q=a&b')).toBe(
      '/two-factor?use=backup&returnTo=%2Fleads%3Fq%3Da%26b',
    );
    const { html } = shown(<CodeForm use="app" returnTo="/leads" />);
    expect(html).toContain('href="/two-factor?use=backup&amp;returnTo=%2Fleads"');
    expect(html).toContain('name="returnTo" value="/leads"');
  });
});

describe('the set-up', () => {
  const begun: TwoFactorState = {
    qrDataUrl: 'data:image/png;base64,AAAA',
    appLink: 'otpauth://totp/Shakti%20Prime:a?secret=ABCDEFGH',
    manualKey: 'ABCDEFGH',
    backupCodes: ['aaaaa-22222', 'bbbbb-33333'],
  };

  it('hands the app its link on a phone, and asks for no code before the codes are kept', () => {
    const { html, headings } = shown(<EnrolForm person="asha" />, begun);
    expect(headings).toEqual([en.auth.twoFactor.connectTitle]);
    expect(html).toContain('href="otpauth://totp/');
    expect(html).toContain('ABCD EFGH');
    expect(html).not.toContain('name="code"');
    expect(html).not.toContain('aaaaa-22222');
  });
});

describe('the forgotten password, sent', () => {
  it('is a place of its own that is on the page before it speaks', () => {
    const again = (state: object) => shown(<SendAgainForm {...check} {...sent} />, state).html;
    // The first region is the answer's, the second the robot check's.
    expect(again({})).toMatch(/<p role="status"[^>]*><\/p>/);
    const words = en.auth.forgotPassword.sentAgain.replace('{email}', sent.email);
    const said = /<p role="status"[^>]*><span>([^<]*)<\/span><\/p>/.exec(again({ done: true }));
    expect(said?.[1]?.replaceAll('&#x27;', "'")).toBe(words);
  });
});

describe('the look of the robot check', () => {
  it('is drawn only when the vendor needs the person, or always, by one setting', () => {
    expect(ROBOT_CHECK_LOOK).toBe('when-needed');
    expect(appearanceOf('when-needed')).toEqual({ appearance: 'interaction-only' });
    expect(appearanceOf('always')).toEqual({});
  });
});
