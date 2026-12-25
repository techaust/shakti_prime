import {
  DeleteObjectsCommand,
  GetObjectCommand,
  GetObjectTaggingCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  assertFileKey,
  assertListPrefix,
  contentDisposition,
  LIST_PAGE_MAX,
  PRESIGN_SECONDS,
  sha256Hex,
  type FileStore,
  type StoredKey,
} from '@shakti/domain';

export interface S3StoreConfig {
  bucket: string;
  /** The environment's KMS key (id, ARN or alias) every object is encrypted with. */
  kmsKeyId: string;
  region: string;
  /** For tests: a client with fixed credentials; otherwise the standard AWS variables are read. */
  client?: S3Client;
  now?: () => Date;
  /** For tests: shorter than `STORE_LIMITS`. */
  limits?: StoreLimits;
}

/** How long the store has to answer, by what it is asked. */
export interface StoreLimits {
  /** Whether an object is there, its tags, a page of keys. */
  askMs: number;
  /** A deletion, both its calls together. */
  deleteMs: number;
  /** An upload or a download has this long to begin, and then its size's time beside it. */
  startMs: number;
  bytesPerSecond: number;
}

/**
 * An answer that has not come by then is a refusal: the call is ended and throws, and whoever made
 * it goes on (the sweeps mark the file and try again the next hour). A question and a deletion end
 * before Postgres would refuse the next one waiting for a row held meanwhile (`lock_timeout`, 10
 * seconds). An upload and a download are given the time their bytes take on a slow line (25 MB in
 * about 43 seconds), still inside the minute a worker's delivery lasts.
 */
export const STORE_LIMITS: StoreLimits = {
  askMs: 8_000,
  deleteMs: 8_000,
  startMs: 10_000,
  bytesPerSecond: 800_000,
};

/** The whole time an upload or a download of this many bytes may take. */
export function transferLimitMs(bytes: number, limits: StoreLimits = STORE_LIMITS): number {
  return limits.startMs + Math.ceil((bytes / limits.bytesPerSecond) * 1_000);
}

/** The store did not answer within the time it is given; whether it did the work is not known. */
export class StoreTimeout extends Error {
  constructor(what: string, ms: number) {
    super(`the store did not answer a ${what} within ${String(ms)} ms`);
    this.name = 'StoreTimeout';
  }
}

/**
 * Runs one call with a limit. The signal ends the request itself, its retries included; the race
 * ends the call even where the connection does not notice (a body that stopped half way).
 * `extend` sets a new limit counted from the start, once the size of a download is known.
 */
async function within<T>(
  what: string,
  ms: number,
  work: (signal: AbortSignal, extend: (ms: number) => void) => Promise<T>,
): Promise<T> {
  const ending = new AbortController();
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      const limit = (total: number) => {
        clearTimeout(timer);
        timer = setTimeout(
          () => {
            const error = new StoreTimeout(what, total);
            reject(error);
            ending.abort(error);
          },
          Math.max(total - (Date.now() - started), 0),
        );
      };
      limit(ms);
      work(ending.signal, limit).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The headers a signed upload binds besides the type and length: checksum and encryption. */
export const BOUND_AMZ_HEADERS = [
  'x-amz-checksum-sha256',
  'x-amz-server-side-encryption',
  'x-amz-server-side-encryption-aws-kms-key-id',
];

const hexToBase64 = (hex: string): string => Buffer.from(hex, 'hex').toString('base64');
const base64ToHex = (b64: string): string => Buffer.from(b64, 'base64').toString('hex');

function isMissing(error: unknown): boolean {
  return (
    error instanceof S3ServiceException &&
    (error.name === 'NotFound' ||
      error.name === 'NoSuchKey' ||
      error.$metadata.httpStatusCode === 404)
  );
}

function alreadyThere(error: unknown): boolean {
  return (
    error instanceof S3ServiceException &&
    (error.name === 'PreconditionFailed' || error.$metadata.httpStatusCode === 412)
  );
}

/**
 * The hosted file store (docs/04-architecture.md §9): one S3 bucket per environment in Mumbai,
 * versioned, with SSE-KMS under the environment's key and GuardDuty Malware Protection tagging
 * each new object with its verdict. Uploads and downloads use signed addresses that work for
 * `PRESIGN_SECONDS`; an upload's type, length, SHA-256 and encryption are part of its signature,
 * so S3 refuses any other bytes.
 */
export function s3FileStore(config: S3StoreConfig): FileStore {
  const client =
    config.client ??
    new S3Client({
      region: config.region,
      // Checksums only where S3 requires one: a signed upload names its own SHA-256, and a
      // checksum the SDK added of its own would be signed for an empty body.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  const now = config.now ?? (() => new Date());
  const limits = config.limits ?? STORE_LIMITS;
  const Bucket = config.bucket;
  /** The versions of exactly this key, the deletion marks among them. */
  const versionsOf = async (key: string, abortSignal: AbortSignal) => {
    const versions: { Key: string; VersionId: string | undefined }[] = [];
    // The store may cut its list anywhere; the key's own versions come before any longer key's.
    for (let after: { KeyMarker?: string; VersionIdMarker?: string } = {}; ;) {
      const listed = await client.send(
        new ListObjectVersionsCommand({ Bucket, Prefix: key, ...after }),
        { abortSignal },
      );
      for (const v of [...(listed.Versions ?? []), ...(listed.DeleteMarkers ?? [])]) {
        if (v.Key === key && v.VersionId !== undefined) {
          versions.push({ Key: key, VersionId: v.VersionId });
        }
      }
      const { IsTruncated, NextKeyMarker, NextVersionIdMarker } = listed;
      if (IsTruncated !== true || NextKeyMarker !== key) return versions;
      after = {
        KeyMarker: NextKeyMarker,
        ...(NextVersionIdMarker === undefined ? {} : { VersionIdMarker: NextVersionIdMarker }),
      };
    }
  };
  /**
   * Whether an error says that nothing is under the key. The app may list versions and not objects
   * (`s3:ListBucket`), and to whoever may not, S3 answers a missing key as forbidden; so a refusal
   * is taken for a missing key only when the key has no version at all.
   */
  const missing = async (error: unknown, key: string, signal: AbortSignal): Promise<boolean> => {
    if (isMissing(error)) return true;
    if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 403) {
      return false;
    }
    return (await versionsOf(key, signal)).length === 0;
  };
  const encryption = {
    ServerSideEncryption: 'aws:kms' as const,
    SSEKMSKeyId: config.kmsKeyId,
  };

  return {
    bucket: Bucket,
    scanned: true,
    async put(key, bytes, contentType) {
      assertFileKey(key);
      const command = new PutObjectCommand({
        Bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        ChecksumSHA256: hexToBase64(sha256Hex(bytes)),
        // Once per key: bytes already under it are kept (S3 answers 412).
        IfNoneMatch: '*',
        ...encryption,
      });
      try {
        // S3 keeps an object only once all its bytes came and match the checksum, so an upload that
        // breaks leaves nothing under the key.
        await within('upload', transferLimitMs(bytes.length, limits), (abortSignal) =>
          client.send(command, { abortSignal }),
        );
      } catch (error) {
        if (!alreadyThere(error)) throw error;
      }
    },
    async get(key) {
      assertFileKey(key);
      return within('download', limits.startMs, async (abortSignal, extend) => {
        try {
          const out = await client.send(new GetObjectCommand({ Bucket, Key: key }), {
            abortSignal,
          });
          extend(transferLimitMs(out.ContentLength ?? 0, limits));
          return out.Body === undefined ? undefined : await out.Body.transformToByteArray();
        } catch (error) {
          if (await missing(error, key, abortSignal)) return undefined;
          throw error;
        }
      });
    },
    async presignPut(request) {
      assertFileKey(request.key);
      const checksum = hexToBase64(request.sha256);
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket,
          Key: request.key,
          ContentType: request.contentType,
          ContentLength: request.size,
          ChecksumSHA256: checksum,
          ...encryption,
        }),
        {
          expiresIn: PRESIGN_SECONDS,
          signableHeaders: new Set(['content-type', 'content-length']),
          unhoistableHeaders: new Set(BOUND_AMZ_HEADERS),
        },
      );
      return {
        url,
        method: 'PUT',
        headers: {
          'content-type': request.contentType,
          'x-amz-checksum-sha256': checksum,
          'x-amz-server-side-encryption': 'aws:kms',
          'x-amz-server-side-encryption-aws-kms-key-id': config.kmsKeyId,
        },
        expiresAt: new Date(now().getTime() + PRESIGN_SECONDS * 1000),
      };
    },
    async presignGet(key, options) {
      assertFileKey(key);
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: contentDisposition(options),
        }),
        { expiresIn: PRESIGN_SECONDS },
      );
      return { url, expiresAt: new Date(now().getTime() + PRESIGN_SECONDS * 1000) };
    },
    async head(key) {
      assertFileKey(key);
      return within('question', limits.askMs, async (abortSignal) => {
        try {
          const out = await client.send(
            new HeadObjectCommand({ Bucket, Key: key, ChecksumMode: 'ENABLED' }),
            { abortSignal },
          );
          return {
            size: out.ContentLength ?? 0,
            contentType: out.ContentType,
            sha256: out.ChecksumSHA256 === undefined ? undefined : base64ToHex(out.ChecksumSHA256),
          };
        } catch (error) {
          if (await missing(error, key, abortSignal)) return undefined;
          throw error;
        }
      });
    },
    async tags(key) {
      assertFileKey(key);
      const out = await within('question', limits.askMs, (abortSignal) =>
        client.send(new GetObjectTaggingCommand({ Bucket, Key: key }), { abortSignal }),
      );
      const tags: Record<string, string> = {};
      for (const tag of out.TagSet ?? []) {
        if (tag.Key !== undefined && tag.Value !== undefined) tags[tag.Key] = tag.Value;
      }
      return tags;
    },
    async delete(key) {
      assertFileKey(key);
      // The bucket keeps versions, so removing the current object alone would leave the bytes in
      // an older version: every version and delete marker of the key goes.
      await within('deletion', limits.deleteMs, async (abortSignal) => {
        const versions = await versionsOf(key, abortSignal);
        if (versions.length === 0) return;
        // One call takes at most 1,000.
        for (let from = 0; from < versions.length; from += LIST_PAGE_MAX) {
          const Objects = versions.slice(from, from + LIST_PAGE_MAX);
          const out = await client.send(
            new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }),
            { abortSignal },
          );
          if ((out.Errors ?? []).length > 0) {
            throw new Error(`the store kept ${String(out.Errors?.length)} versions of the object`);
          }
        }
      });
    },
    async list(prefix, options) {
      assertListPrefix(prefix);
      // Versions, not objects: the app's IAM user may list versions (`s3:ListBucketVersions`,
      // which `delete` needs too) and not objects, and a key whose current object was removed
      // while an older version stayed still holds bytes. S3 answers a key's versions newest
      // first, so a key's newest version is on the page that first names it; the next page
      // starts after the last key named.
      const limit = Math.min(
        Math.max(Math.trunc(options?.limit ?? LIST_PAGE_MAX), 1),
        LIST_PAGE_MAX,
      );
      const page = new ListObjectVersionsCommand({
        Bucket,
        Prefix: prefix,
        MaxKeys: limit,
        ...(options?.after === undefined ? {} : { KeyMarker: options.after }),
      });
      const out = await within('listing', limits.askMs, (abortSignal) =>
        client.send(page, { abortSignal }),
      );
      const newest = new Map<string, Date>();
      for (const v of [...(out.Versions ?? []), ...(out.DeleteMarkers ?? [])]) {
        if (v.Key === undefined || v.LastModified === undefined) continue;
        if (options?.after !== undefined && v.Key <= options.after) continue;
        const seen = newest.get(v.Key);
        if (seen === undefined || v.LastModified > seen) newest.set(v.Key, v.LastModified);
      }
      const keys: StoredKey[] = [...newest]
        .map(([key, storedAt]) => ({ key, storedAt }))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const last = keys.at(-1)?.key ?? out.NextKeyMarker;
      return out.IsTruncated === true && last !== undefined ? { keys, next: last } : { keys };
    },
  };
}
