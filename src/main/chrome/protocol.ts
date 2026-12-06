import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
export const MAX_BRIDGE_MESSAGE = 32768;
export function digest(value: string): string { return createHash('sha256').update(value).digest('hex'); }
export function signature(secret: string, value: string): string { return createHmac('sha256', secret).update(value).digest('hex'); }
export function matchesSignature(secret: string, value: string, mac: unknown): boolean {
  if (typeof mac !== 'string' || !/^[a-f0-9]{64}$/.test(mac)) return false;
  return timingSafeEqual(Buffer.from(signature(secret, value), 'hex'), Buffer.from(mac, 'hex'));
}
export function challenge(secret: string) {
  const nonce = randomBytes(24).toString('hex');
  return { nonce, mac: signature(secret, `server\n${nonce}`) };
}
export function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 10 && value.length <= 8192 && /^[\x21-\x7e]+$/.test(value);
}
