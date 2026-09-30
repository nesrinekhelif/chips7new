import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  type GetObjectCommandInput,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "stream";

const endpoint = process.env.MINIO_ENDPOINT || process.env.S3_ENDPOINT_URL || "";
const publicEndpoint = process.env.MINIO_PUBLIC_ENDPOINT || endpoint;
const bucket = process.env.MINIO_BUCKET || process.env.S3_BUCKET || "";
const accessKey = process.env.MINIO_ACCESS_KEY || process.env.S3_ACCESS_KEY_ID || "";
const secretKey = process.env.MINIO_SECRET_KEY || process.env.S3_SECRET_ACCESS_KEY || "";
const region = process.env.S3_REGION || "us-east-1";

// Un client par endpoint : interne (conteneur → minio:9000) et public (URLs signées pour le navigateur)
const clients: { internal?: S3Client; public?: S3Client } = {};

function getClient(publicUrl = false): S3Client {
  const kind = publicUrl ? "public" : "internal";
  if (!clients[kind]) {
    const url = publicUrl ? publicEndpoint : endpoint;
    clients[kind] = new S3Client({
      endpoint: url || undefined,
      region,
      credentials: accessKey
        ? { accessKeyId: accessKey, secretAccessKey: secretKey }
        : undefined,
      forcePathStyle: true,
    });
  }
  return clients[kind]!;
}

export function isConfigured(): boolean {
  return !!bucket;
}

// Crée le bucket au premier dépôt s'il n'existe pas encore (MinIO neuf)
let bucketReady: Promise<void> | null = null;

function ensureBucket(): Promise<void> {
  if (!bucketReady) {
    const s3 = getClient();
    bucketReady = s3
      .send(new HeadBucketCommand({ Bucket: bucket }))
      .then(() => undefined)
      .catch(async () => {
        await s3.send(new CreateBucketCommand({ Bucket: bucket }));
      })
      .catch((e) => {
        bucketReady = null;
        throw e;
      });
  }
  return bucketReady;
}

export async function uploadFile(
  stream: Readable | Buffer,
  key: string,
  contentType?: string,
  contentLength?: number
): Promise<string> {
  if (!isConfigured()) throw new Error("STORAGE_NOT_CONFIGURED");
  await ensureBucket();
  const s3 = getClient();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: stream,
      ContentType: contentType,
      ContentLength: contentLength,
    })
  );
  return key;
}

export async function getDownloadUrl(
  key: string,
  filename?: string,
  expiresIn = 300
): Promise<string> {
  if (!isConfigured()) throw new Error("STORAGE_NOT_CONFIGURED");
  const s3 = getClient(true);
  const params: GetObjectCommandInput = { Bucket: bucket, Key: key };
  if (filename) {
    params.ResponseContentDisposition = `attachment; filename="${filename}"`;
  }
  return getSignedUrl(s3, new GetObjectCommand(params), { expiresIn });
}

export async function getFile(key: string): Promise<{
  Body: Readable;
  ContentLength: number;
  ContentType: string;
}> {
  if (!isConfigured()) throw new Error("STORAGE_NOT_CONFIGURED");
  const s3 = getClient();
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return {
    Body: res.Body as Readable,
    ContentLength: res.ContentLength ?? 0,
    ContentType: res.ContentType ?? "application/octet-stream",
  };
}

/** Copie un objet dans le même bucket (côté serveur MinIO, sans transit par l'application). */
export async function copyFile(sourceKey: string, destKey: string): Promise<string> {
  if (!isConfigured()) throw new Error("STORAGE_NOT_CONFIGURED");
  await ensureBucket();
  const s3 = getClient();
  // CopySource « bucket/clé » encodé segment par segment (noms avec espaces, accents…)
  const source = [bucket, ...sourceKey.split("/")].map(encodeURIComponent).join("/");
  await s3.send(new CopyObjectCommand({ Bucket: bucket, Key: destKey, CopySource: source }));
  return destKey;
}

export async function deleteFile(key: string): Promise<void> {
  if (!isConfigured()) return;
  try {
    const s3 = getClient();
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (e) {
    console.warn("Failed to delete object:", key, e);
  }
}

export async function checkBucket(): Promise<boolean> {
  if (!isConfigured()) return false;
  try {
    const s3 = getClient();
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch {
    return false;
  }
}
