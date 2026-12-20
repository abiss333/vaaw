import type { ScUser } from './types';
import { t } from '../i18n';

export const profileEditKeys = ['username', 'first_name', 'last_name', 'description', 'city', 'country_code'] as const;
export type ProfileEditKey = typeof profileEditKeys[number];
export type ProfileEditFields = Partial<Record<ProfileEditKey, string>>;

/** Validate untrusted IPC input and send only supported fields to SoundCloud. */
export function normalizeProfileEdit(input: unknown): ProfileEditFields {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(t('profile.error.invalidData'));
  const result: ProfileEditFields = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!profileEditKeys.includes(key as ProfileEditKey) || typeof raw !== 'string' || raw.length > 10000) {
      throw new Error(t('profile.error.invalidData'));
    }
    const field = key as ProfileEditKey;
    const value = field === 'description' ? raw : raw.trim();
    if (field === 'username' && !value) throw new Error(t('profile.error.usernameEmpty'));
    if (field === 'country_code' && value && !/^[A-Za-z]{2}$/.test(value)) {
      throw new Error(t('profile.error.countryCode'));
    }
    result[field] = field === 'country_code' ? value.toUpperCase() : value;
  }
  return result;
}

export function changedProfileFields(user: ScUser, fields: ProfileEditFields): ProfileEditFields {
  const result: ProfileEditFields = {};
  for (const key of profileEditKeys) {
    if (fields[key] !== undefined && fields[key] !== (user[key] ?? '')) result[key] = fields[key];
  }
  return result;
}
