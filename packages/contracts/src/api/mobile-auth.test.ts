import { describe, expect, it } from 'vitest';
import { ErrorEnvelope } from './error';
import { API_FIXTURES, fixtureJwt, MOBILE_CLAIMS } from './fixtures';
import {
  MobileAccessClaims,
  MobileAuthReasonSchema,
  MobileCheckRequest,
  MobileCheckResponse,
  MobileRefreshRequest,
  MobileTokenRequest,
  MobileTokenResponse,
} from './mobile-auth';

const signIn = API_FIXTURES['auth.mobile.token'].request as Record<string, unknown>;

describe('field app sign-in', () => {
  it('lower-cases the email, as the account key is stored', () => {
    expect(MobileTokenRequest.parse(signIn).email).toBe('engineer.bikaner@shaktisupreme.in');
  });

  it('takes an authenticator code or a backup code, not both', () => {
    expect(MobileTokenRequest.safeParse({ ...signIn, totpCode: '123456' }).success).toBe(true);
    expect(
      MobileTokenRequest.safeParse({ ...signIn, totpCode: '123456', backupCode: 'abcd-efgh-12' })
        .success,
    ).toBe(false);
    expect(MobileTokenRequest.safeParse({ ...signIn, totpCode: '12345' }).success).toBe(false);
  });

  it('binds the pair to an Android device with a version', () => {
    const device = { ...(signIn.device as object), platform: 'ios' };
    expect(MobileTokenRequest.safeParse({ ...signIn, device }).success).toBe(false);
    expect(MobileTokenRequest.safeParse({ ...signIn, device: undefined }).success).toBe(false);
  });

  it('refuses a refresh token that is not 256 bits in base64url', () => {
    const body = API_FIXTURES['auth.mobile.refresh'].request as Record<string, unknown>;
    expect(MobileRefreshRequest.safeParse({ ...body, refreshToken: 'short' }).success).toBe(false);
  });

  it('answers with an ES256 access token only', () => {
    const pair = API_FIXTURES['auth.mobile.token'].response as Record<string, unknown>;
    const hs = fixtureJwt('HS256', MOBILE_CLAIMS);
    expect(MobileTokenResponse.safeParse({ ...pair, accessToken: hs }).success).toBe(false);
  });

  it('names why a refresh was refused with one of its own reasons', () => {
    const refused = ErrorEnvelope.parse({
      error: {
        code: 'unauthorized',
        message: 'Please sign in again.',
        details: { reason: 'refresh_reused' },
        requestId: 'req-0001',
      },
    });
    expect(MobileAuthReasonSchema.parse(refused.error.details?.reason)).toBe('refresh_reused');
    expect(MobileAuthReasonSchema.safeParse('session_expired').success).toBe(false);
  });
});

describe('the question of a phone with nobody signed in (fu-phone-empty)', () => {
  // An app below the oldest version is answered too, so once the app is released a phone that was
  // never updated must still be able to ask in its own words and read the answer.
  it('keeps its two shapes for good', () => {
    expect(Object.keys(MobileCheckRequest.shape)).toEqual([
      'refreshToken',
      'deviceId',
      'appVersion',
      'emptied',
    ]);
    expect(Object.keys(MobileCheckRequest.shape.emptied.unwrap().shape)).toEqual([
      'changes',
      'photos',
    ]);
    expect(Object.keys(MobileCheckResponse.shape)).toEqual(['ended', 'empty']);
    const said = MobileCheckRequest.parse(API_FIXTURES['auth.mobile.check'].request);
    expect(MobileCheckRequest.safeParse({ ...said, emptied: undefined }).success).toBe(true);
    expect(MobileCheckResponse.safeParse({ ended: true }).success).toBe(false);
  });
});

describe('the mobile access token claims', () => {
  it('accept the documented claims', () => {
    expect(MobileAccessClaims.parse(MOBILE_CLAIMS)).toEqual(MOBILE_CLAIMS);
  });

  it('live 15 minutes at most', () => {
    const long = { ...MOBILE_CLAIMS, exp: MOBILE_CLAIMS.iat + 15 * 60 + 1 };
    expect(MobileAccessClaims.safeParse(long).success).toBe(false);
  });

  it('carry the BOS role as bos_role, never in role (ADR 0003)', () => {
    expect(MobileAccessClaims.safeParse({ ...MOBILE_CLAIMS, role: 'field_engineer' }).success).toBe(
      false,
    );
  });

  it('are refused under another audience', () => {
    expect(MobileAccessClaims.safeParse({ ...MOBILE_CLAIMS, aud: 'shakti-realtime' }).success).toBe(
      false,
    );
  });
});
