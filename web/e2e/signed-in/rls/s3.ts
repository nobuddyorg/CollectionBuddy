import { createHash, createHmac } from 'node:crypto';

// What the local stack calls its one project; on the hosted one it is the project's reference. Storage takes it as the key and as the secret beside a user's token.
const PROJECT = 'stub';
const REGION = 'local';
const UNSIGNED = 'UNSIGNED-PAYLOAD';

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');
const hmac = (key: string | Buffer, text: string) =>
  createHmac('sha256', key).update(text).digest();

/** Starts a multipart upload at Storage's S3 endpoint as `token`'s user, signed as AWS Signature Version 4 asks. */
export function startMultipartUpload(token: string, path: string) {
  const url = new URL(
    `${process.env.E2E_SUPABASE_URL!}/storage/v1/s3/item-images/${path}?uploads=`,
  );
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const day = now.slice(0, 8);
  const headers = {
    'x-amz-content-sha256': UNSIGNED,
    'x-amz-date': now,
    'x-amz-security-token': token,
  };
  const signed = { host: url.host, ...headers };
  const signedNames = Object.keys(signed).join(';');
  const request = [
    'POST',
    url.pathname,
    'uploads=',
    ...Object.entries(signed).map(([name, value]) => `${name}:${value}`),
    '',
    signedNames,
    UNSIGNED,
  ].join('\n');
  const scope = `${day}/${REGION}/s3/aws4_request`;
  const key = [day, REGION, 's3', 'aws4_request'].reduce<string | Buffer>(
    hmac,
    `AWS4${PROJECT}`,
  );
  const signature = hmac(
    key,
    ['AWS4-HMAC-SHA256', now, scope, sha256(request)].join('\n'),
  ).toString('hex');
  return fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${PROJECT}/${scope}, SignedHeaders=${signedNames}, Signature=${signature}`,
    },
  });
}
