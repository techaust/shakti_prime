import { describe, expect, it } from 'vitest';
import { platformRequestId as fromClientAddress } from './auth/client-address';
import { incomingRequestId, platformRequestId } from './request-id';

/** An id of the shape CloudFront gives a request: 56 characters of base64, ending `==`. */
const CLOUDFRONT_ID = 'SOX4xwn4XV6Q4rgb7XiVGOHms_BGlTAC4KyHmureZmBNrjGdRLiNIQ==';

describe('platformRequestId', () => {
  it("prefers the platform's id to one the caller chose", () => {
    expect(CLOUDFRONT_ID).toHaveLength(56);
    const headers = new Headers({ 'x-amz-cf-id': CLOUDFRONT_ID, 'x-request-id': 'mine' });
    expect(platformRequestId(headers)).toBe(CLOUDFRONT_ID);
  });

  it("never takes a caller's id over CloudFront's, whatever the caller sends", () => {
    for (const given of ['mine', CLOUDFRONT_ID.replace('S', 'T'), 'monitor-7.retry==']) {
      const headers = new Headers({ 'x-request-id': given, 'x-amz-cf-id': CLOUDFRONT_ID });
      expect(platformRequestId(headers)).toBe(CLOUDFRONT_ID);
      expect(incomingRequestId(headers)).toBe(CLOUDFRONT_ID);
    }
  });

  it('admits the = that CloudFront ids end with, and keeps the length limit', () => {
    expect(platformRequestId(new Headers({ 'x-amz-cf-id': 'a=' }))).toBe('a=');
    const longest = `${'A'.repeat(126)}==`;
    expect(platformRequestId(new Headers({ 'x-amz-cf-id': longest }))).toBe(longest);
    const tooLong = `${'A'.repeat(127)}==`;
    expect(platformRequestId(new Headers({ 'x-amz-cf-id': tooLong }))).toBeUndefined();
    // A plain reader, since `Headers` itself refuses a line break.
    for (const unsafe of ['a+b==', 'a/b==', 'a b==', '==\n{"level":"info"}']) {
      const reader = { get: (name: string) => (name === 'x-amz-cf-id' ? unsafe : 'mine') };
      expect(platformRequestId(reader)).toBeUndefined();
    }
  });

  it("takes a caller's id only where the platform set none, and only when it is safe", () => {
    expect(platformRequestId(new Headers({ 'x-request-id': 'monitor-7.retry' }))).toBe(
      'monitor-7.retry',
    );
    for (const unsafe of ['has spaces', 'quote"d', 'x'.repeat(129), '<script>']) {
      expect(platformRequestId(new Headers({ 'x-request-id': unsafe }))).toBeUndefined();
    }
  });

  it("never falls back to the caller's id when the platform's is unusable", () => {
    const headers = new Headers({ 'x-amz-cf-id': 'not safe', 'x-request-id': 'chosen-by-caller' });
    expect(platformRequestId(headers)).toBeUndefined();
  });

  it.each([
    ['BOS_HOSTING', { NODE_ENV: 'production', BOS_HOSTING: 'amplify' }],
    ['AWS_LAMBDA_FUNCTION_NAME', { NODE_ENV: 'production', AWS_LAMBDA_FUNCTION_NAME: 'ssr' }],
  ] as const)(
    "never takes a caller's id on a hosted platform (%s), even without CloudFront's",
    (_n, env) => {
      const callerOnly = new Headers({ 'x-request-id': 'chosen-by-caller' });
      expect(platformRequestId(callerOnly, env)).toBeUndefined();
      const fresh = incomingRequestId(callerOnly, env);
      expect(fresh).not.toBe('chosen-by-caller');
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      // CloudFront's id is still the one taken there.
      const both = new Headers({
        'x-amz-cf-id': CLOUDFRONT_ID,
        'x-request-id': 'chosen-by-caller',
      });
      expect(platformRequestId(both, env)).toBe(CLOUDFRONT_ID);
      expect(incomingRequestId(both, env)).toBe(CLOUDFRONT_ID);
    },
  );

  it("takes a caller's id where an empty marker marks no platform", () => {
    const env = { NODE_ENV: 'production' as const, BOS_HOSTING: '', AWS_LAMBDA_FUNCTION_NAME: '' };
    expect(platformRequestId(new Headers({ 'x-request-id': 'mine' }), env)).toBe('mine');
  });

  it('answers undefined with no headers at all', () => {
    expect(platformRequestId(undefined)).toBeUndefined();
    expect(platformRequestId(new Headers())).toBeUndefined();
  });

  it('is the same rule the auth module and the actions read', () => {
    expect(fromClientAddress).toBe(platformRequestId);
  });
});

describe('incomingRequestId', () => {
  it("keeps the caller's well-formed id where the platform set none", () => {
    const headers = new Headers({ 'x-request-id': 'qstash-msg_2x.retry-1' });
    expect(incomingRequestId(headers)).toBe('qstash-msg_2x.retry-1');
  });

  it("takes the platform's id over the caller's", () => {
    const headers = new Headers({ 'x-amz-cf-id': CLOUDFRONT_ID, 'x-request-id': 'mine' });
    expect(incomingRequestId(headers)).toBe(CLOUDFRONT_ID);
  });

  it('makes a new id when none is sent, or the one sent is not safe to echo', () => {
    const fresh = incomingRequestId(new Headers());
    expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
    expect(incomingRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
    for (const given of ['has space', 'a/b', 'x'.repeat(129), '<script>', '']) {
      const id = incomingRequestId(new Headers({ 'x-request-id': given }));
      expect(id).not.toBe(given);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    }
    const unusable = new Headers({ 'x-amz-cf-id': 'not safe', 'x-request-id': 'mine' });
    expect(incomingRequestId(unusable)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
