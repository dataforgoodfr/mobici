import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import { s3Storage } from '@payloadcms/storage-s3'
import type { Payload, Plugin } from 'payload'

/**
 * Where uploads live. With `S3_BUCKET` set they go to that bucket, otherwise to
 * `media/` on local disk — the dev default, and enough for a single-instance
 * install with a persistent volume. A container without either loses its
 * uploads on every redeploy.
 *
 * Any S3-compatible store: `ENDPOINT` and `REGION` say which, `ACCESS_KEY_ID`
 * and `ACCESS_SECRET_KEY` authenticate. Omit `ENDPOINT` for AWS itself.
 */
const bucket = process.env.S3_BUCKET

function clientConfig(): S3ClientConfig {
  return {
    endpoint: process.env.ENDPOINT || undefined,
    region: process.env.REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.ACCESS_KEY_ID || '',
      secretAccessKey: process.env.ACCESS_SECRET_KEY || '',
    },
  }
}

export function storagePlugin(): Plugin {
  return s3Storage({
    enabled: Boolean(bucket),
    // Without a `prefix` option the plugin adds no field to `media`, enabled
    // or not, so the schema — and the migrations, generated with it disabled —
    // is the same either way. Not `alwaysInsertFields`: in 3.85 it inserts
    // `prefix` only while disabled, which splits the two schemas instead.
    bucket: bucket || '',
    collections: { media: true },
    config: clientConfig(),
  })
}

/**
 * Creates the bucket if it is missing, so a first deploy needs nothing done by
 * hand. A bucket that exists but can't be reached (wrong key, wrong region)
 * still fails here, at startup, rather than at the first upload.
 */
export async function ensureBucket(payload: Payload): Promise<void> {
  if (!bucket) return
  const client = new S3Client(clientConfig())
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }))
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    if (status !== 404) throw error
    await client.send(new CreateBucketCommand({ Bucket: bucket }))
    payload.logger.info(`Created S3 bucket ${bucket}`)
  } finally {
    client.destroy()
  }
}
