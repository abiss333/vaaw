import { randomBytes } from 'node:crypto';
import { t } from '../../i18n';

export type ProfileImageKind = 'avatar' | 'banner';
export function decodeProfileImage(kind: ProfileImageKind, dataUrl: string): Buffer {
  if (kind !== 'avatar' && kind !== 'banner') throw new Error(t('main.profileImageUnknownKind'));
  if (typeof dataUrl !== 'string' || dataUrl.length > 2_800_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl)) {
    throw new Error(t('main.profileImageNotJpeg'));
  }
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (bytes.length > 2 * 1024 * 1024 || bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw new Error(t('main.profileImageJpegTooBig'));
  return bytes;
}

export function prepareVisualUpload(policy: { url: string; fields: Record<string, string> }, bytes: Buffer) {
  const url = new URL(policy.url);
  // Only SoundCloud's S3 upload destinations; never arbitrary URLs from a response.
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !/(^|\.)s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(url.hostname)) throw new Error(t('main.profileImageUploadUrlInvalid'));
  if (!policy.fields || typeof policy.fields.key !== 'string' || !policy.fields.key || Object.keys(policy.fields).length > 40) throw new Error(t('main.profileImagePolicyInvalid'));
  const boundary = `Driftune${randomBytes(18).toString('hex')}`;
  const parts: Buffer[] = [];
  for (const [key, value] of Object.entries(policy.fields)) {
    if (!/^[\w-]+$/.test(key) || typeof value !== 'string' || value.length > 30000) throw new Error(t('main.profileImageFieldInvalid'));
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
  }
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="banner.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { url: url.toString(), body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}`, imageUrl: policy.url + policy.fields.key };
}

// CDN size/host/query changes alone do not mean a different uploaded image.
export function profileImageKey(url: unknown): string {
  if (typeof url !== 'string' || !url) return '';
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return '';
    return parsed.pathname.replace(/-(?:large|original|badge|tiny|crop|t\d+x\d+)\.(jpg|jpeg|png|webp)$/i, '.$1');
  } catch { return ''; }
}
