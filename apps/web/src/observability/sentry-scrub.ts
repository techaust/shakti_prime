// What leaves the app for Sentry (docs/07-security.md §5, docs/03-roadmap-appendix/phase1.md §5.2). Every event,
// transaction and breadcrumb passes through here in `beforeSend`, `beforeSendTransaction` and
// `beforeBreadcrumb`, on the server and in the browser: the same redaction as the log lines
// (`redact` and `redactText` of the logger), no cookies, headers, query strings or bodies, and no
// person but the principal's id. Pure functions over the event's plain shape, so they can be
// tested without the SDK; the browser loads this module only with the SDK, after the page is
// interactive.

import { redact, redactText } from '@shakti/domain/redaction';

/** The only tags an event keeps: who acted (an id) and which request it was. */
export const KEPT_TAGS: readonly string[] = ['principalId', 'requestId'];

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Exotel's inbound applet signs nothing, so its address carries `EXOTEL_INCOMING_SECRET` as a path
 * segment (docs/03-roadmap-appendix/phase2.md §5.1); the segment is replaced wherever a path is.
 */
const SECRET_SEGMENT = /(\/webhooks\/exotel\/incoming\/)[^/?#\s"']+/g;

/**
 * A URL without its query string or fragment, which may carry a reset link or a search, and with
 * any secret path segment replaced by `[secret]`.
 */
export function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);
  const path = cut === -1 ? url : url.slice(0, cut);
  return path.replace(SECRET_SEGMENT, '$1[secret]');
}

/** Text as the logs keep it, a URL without its query string. */
function scrubText(value: unknown): unknown {
  return typeof value === 'string' ? redactText(withoutQuery(value)) : value;
}

/** The request part: its method and path only. */
function scrubRequest(request: unknown): Loose | undefined {
  if (!isObject(request)) return undefined;
  const out: Loose = {};
  if (typeof request.method === 'string') out.method = request.method;
  if (typeof request.url === 'string') out.url = redactText(withoutQuery(request.url));
  return out;
}

/**
 * Tags cut to `KEPT_TAGS`, each an id-like value or dropped: the request id's own rule
 * (`src/request-id.ts`), with the `=` CloudFront's ids end with.
 */
function scrubTags(tags: unknown): Loose | undefined {
  if (!isObject(tags)) return undefined;
  const out: Loose = {};
  for (const key of KEPT_TAGS) {
    const value = tags[key];
    if (typeof value === 'string' && /^[\w.:=-]{1,128}$/.test(value)) out[key] = value;
  }
  return out;
}

/** A stack frame without its local variables, which may hold anything the code was handling. */
/**
 * A stack frame without its local variables, and with its file, function and module text scrubbed
 * as any other text is: a parser makes a frame of any stack line containing `at `, so a message
 * line that slipped into a stack could otherwise arrive as a frame's name (audit 2026-10 review,
 * M1).
 */
function scrubFrame(frame: unknown): unknown {
  if (!isObject(frame)) return frame;
  const rest = Object.fromEntries(Object.entries(frame).filter(([key]) => key !== 'vars'));
  const scrubbed: Loose = { ...rest };
  for (const key of ['abs_path', 'filename', 'function', 'module'] as const) {
    if (typeof rest[key] === 'string') scrubbed[key] = scrubText(rest[key]);
  }
  return scrubbed;
}

function scrubException(exception: unknown): unknown {
  if (!isObject(exception) || !Array.isArray(exception.values)) return exception;
  return {
    ...exception,
    values: exception.values.map((value: unknown) => {
      if (!isObject(value)) return value;
      const stack = value.stacktrace;
      return {
        ...value,
        value: scrubText(value.value),
        ...(isObject(stack) && Array.isArray(stack.frames)
          ? { stacktrace: { ...stack, frames: stack.frames.map(scrubFrame) } }
          : {}),
      };
    }),
  };
}

/** Fields that hold only a query string (the SDK's span and request attributes): dropped. */
const QUERY_FIELDS: ReadonlySet<string> = new Set(['http.query', 'url.query', 'query_string']);

/** Fields whose value is an address or a path (`url`, `http.target`, `url.path`, `from`, `to`). */
const ADDRESS_KEY = /path|url|uri|target|query|href|^from$|^to$/i;

/**
 * A copy of attributes or context fields with every query string taken out: a field that holds
 * only one is dropped, and an address or path loses its query and fragment, at any depth.
 */
export function withoutQueries(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[deep]';
  if (Array.isArray(value)) return value.map((v) => withoutQueries(v, depth + 1));
  if (!isObject(value)) return value;
  const out: Loose = {};
  for (const [key, field] of Object.entries(value)) {
    if (QUERY_FIELDS.has(key.toLowerCase())) continue;
    out[key] =
      typeof field === 'string' && ADDRESS_KEY.test(key)
        ? withoutQuery(field)
        : withoutQueries(field, depth + 1);
  }
  return out;
}

/** Fields as the logs keep them, after every query string is taken out. */
const scrubFields = (fields: Loose): unknown => redact(withoutQueries(fields));

/** A breadcrumb with its message scrubbed as text and its data as a log line's fields. */
export function scrubBreadcrumb<B extends object>(breadcrumb: B): B {
  const crumb = breadcrumb as Loose;
  const out: Loose = { ...crumb };
  if ('message' in crumb) out.message = scrubText(crumb.message);
  if (isObject(crumb.data)) out.data = scrubFields(crumb.data);
  return out as B;
}

/**
 * An error or transaction event as Sentry may receive it: the request cut to its method and path,
 * the person to their principal id, the tags to `KEPT_TAGS`, and every message, exception value,
 * breadcrumb, span and extra or context field redacted as the logs are; stack frames lose their
 * local variables.
 */
export function scrubEvent<E extends object>(event: E): E {
  const source = event as Loose;
  const out: Loose = { ...source };
  const request = scrubRequest(source.request);
  if (request === undefined) delete out.request;
  else out.request = request;
  const user = source.user;
  if (isObject(user) && typeof user.id === 'string') out.user = { id: user.id };
  else delete out.user;
  const tags = scrubTags(source.tags);
  if (tags === undefined) delete out.tags;
  else out.tags = tags;
  delete out.server_name;
  delete out.modules;
  if ('message' in source) out.message = scrubText(source.message);
  if (isObject(source.logentry)) {
    out.logentry = { message: scrubText(source.logentry.message) };
  }
  if ('transaction' in source) out.transaction = scrubText(source.transaction);
  if ('exception' in source) out.exception = scrubException(source.exception);
  if (isObject(source.extra)) out.extra = scrubFields(source.extra);
  if (isObject(source.contexts)) out.contexts = scrubFields(source.contexts);
  if (Array.isArray(source.breadcrumbs)) {
    out.breadcrumbs = source.breadcrumbs.map((b: unknown) =>
      isObject(b) ? scrubBreadcrumb(b) : b,
    );
  }
  if (Array.isArray(source.spans)) {
    out.spans = source.spans.map((span: unknown) => {
      if (!isObject(span)) return span;
      return {
        ...span,
        ...('description' in span ? { description: scrubText(span.description) } : {}),
        ...(isObject(span.data) ? { data: scrubFields(span.data) } : {}),
      };
    });
  }
  return out as E;
}
