import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { R2Jurisdiction } from "../env-schema";
import { UPLOAD_URL_TTL_S } from "./local";
import { assertPrefix, assertValidKey, joinPublicUrl, keyFromPublicUrl, type Storage } from "./types";

export interface R2StorageConfig {
  driver: "r2";
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Set when the bucket was created in a jurisdiction (e.g. EU); it changes the S3 endpoint. */
  jurisdiction?: R2Jurisdiction;
  /** Public bucket URL (r2.dev subdomain or custom domain). */
  publicUrl: string;
}

/** S3 endpoint of the account; jurisdiction buckets (EU, FedRAMP) only answer on their own host. */
export function r2Endpoint(accountId: string, jurisdiction?: R2Jurisdiction): string {
  return jurisdiction
    ? `https://${accountId}.${jurisdiction}.r2.cloudflarestorage.com`
    : `https://${accountId}.r2.cloudflarestorage.com`;
}

export function createR2Client(config: R2StorageConfig): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: r2Endpoint(config.accountId, config.jurisdiction),
    // Path-style URLs: uploads go to one host (`<account>[.<jurisdiction>].r2.cloudflarestorage.com`), easy to allow-list.
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // Newer SDKs add CRC32 checksum params by default; a browser PUT can't send them, so only when required.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

function isNotFound(err: unknown): boolean {
  return err instanceof S3ServiceException && (err.$metadata.httpStatusCode === 404 || err.name === "NotFound" || err.name === "NoSuchKey");
}

/** Cloudflare R2 over the S3 API. Browser uploads use presigned PUT URLs; reads are public. */
export function createR2Storage(config: R2StorageConfig, client: S3Client = createR2Client(config)): Storage {
  const Bucket = config.bucket;
  return {
    driver: "r2",
    publicUrl: (key) => {
      assertValidKey(key);
      return joinPublicUrl(config.publicUrl, key);
    },
    keyFromUrl: (url) => keyFromPublicUrl(config.publicUrl, url),
    async presignPut({ key, contentType, size, overwrite }) {
      assertValidKey(key);
      const command = new PutObjectCommand({
        Bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
        ...(overwrite ? {} : { IfNoneMatch: "*" }),
      });
      const headers: Record<string, string> = { "content-type": contentType };
      if (!overwrite) headers["if-none-match"] = "*";
      const url = await getSignedUrl(client, command, {
        expiresIn: UPLOAD_URL_TTL_S,
        // Signed as headers (not query params), so R2 rejects any other type or size.
        signableHeaders: new Set(["content-type", "content-length", ...(overwrite ? [] : ["if-none-match"])]),
        unhoistableHeaders: new Set(["content-type", "content-length", ...(overwrite ? [] : ["if-none-match"])]),
      });
      return { url, headers };
    },
    async put(key, body, contentType) {
      assertValidKey(key);
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async head(key) {
      assertValidKey(key);
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { size: res.ContentLength ?? 0 };
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },
    async copy(from, to) {
      assertValidKey(from);
      assertValidKey(to);
      try {
        // Server-side: R2 copies the bytes (and content type) itself; nothing passes through us.
        await client.send(
          new CopyObjectCommand({ Bucket, Key: to, CopySource: `${Bucket}/${from.split("/").map(encodeURIComponent).join("/")}`, MetadataDirective: "COPY" }),
        );
        return true;
      } catch (err) {
        if (isNotFound(err)) return false;
        throw err;
      }
    },
    async deletePrefix(prefix) {
      assertPrefix(prefix);
      let deleted = 0;
      let token: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token, MaxKeys: 1000 }));
        const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length > 0) {
          const res = await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys, Quiet: true } }));
          if (res.Errors && res.Errors.length > 0) throw new Error(`R2 could not delete ${res.Errors.length} file(s) under ${prefix}`);
          deleted += keys.length;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return deleted;
    },
    async check() {
      // A one-key list: works with an "Object Read & Write" token (HeadBucket may need more).
      await client.send(new ListObjectsV2Command({ Bucket, MaxKeys: 1 }));
    },
  };
}
