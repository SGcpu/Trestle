import crypto from 'node:crypto';

export function computeWebhookSignature(
  webhookSecret: string,
  timestamp: string,
  rawBody: string,
): string {
  return crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

export function verifyWebhookSignature(
  webhookSecret: string,
  timestamp: string,
  rawBody: string,
  signature: string,
): boolean {
  if (!timestamp || !signature) return false;
  const expected = computeWebhookSignature(webhookSecret, timestamp, rawBody);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
