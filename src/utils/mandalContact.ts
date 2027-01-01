import { extractAsciiDigits } from './numerals';

export const MANDIR_MAP_URL = 'https://maps.app.goo.gl/Ag7fCg3supabMedK6';
export const MANDAL_CONTACT_STORAGE_KEY = 'mandal_contact_info_v1';
export const MANDAL_CONTACTS_STORAGE_KEY = 'mandal_contacts_list_v1';
export const MAX_MANDAL_CONTACTS = 20;

export interface MandalContactInfo {
  name: string;
  mobileNumber: string;
  email: string;
  updatedAt: string;
}

export interface MandalContactEntry extends MandalContactInfo {
  id: string;
  role?: string;
}

export const DEFAULT_MANDAL_CONTACT_INFO: MandalContactInfo = {
  name: '',
  mobileNumber: '',
  email: '',
  updatedAt: '',
};

const MAX_NAME_LENGTH = 100;
const MAX_ROLE_LENGTH = 60;
const MAX_MOBILE_LENGTH = 24;
const MAX_EMAIL_LENGTH = 120;

export function generateContactId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `contact_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeContactInfo(raw: unknown): MandalContactInfo {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MANDAL_CONTACT_INFO };
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, MAX_NAME_LENGTH) : '';
  const mobileNumber =
    typeof obj.mobileNumber === 'string' ? obj.mobileNumber.trim().slice(0, MAX_MOBILE_LENGTH) : '';
  const email = typeof obj.email === 'string' ? obj.email.trim().slice(0, MAX_EMAIL_LENGTH) : '';
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : '';
  return { name, mobileNumber, email, updatedAt };
}

export function hasContactContent(
  entry: Pick<MandalContactInfo, 'name' | 'mobileNumber' | 'email'> & { role?: string },
): boolean {
  return Boolean(
    entry.name.trim() ||
      entry.mobileNumber.trim() ||
      entry.email.trim() ||
      (entry.role ? entry.role.trim() : ''),
  );
}

export function sanitizeContactEntry(raw: unknown, fallbackId?: string): MandalContactEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const base = sanitizeContactInfo(obj);
  const role = typeof obj.role === 'string' ? obj.role.trim().slice(0, MAX_ROLE_LENGTH) : '';
  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  const id = rawId || fallbackId || generateContactId();
  return {
    id,
    ...base,
    ...(role ? { role } : {}),
  };
}

export function sanitizeContactsList(raw: unknown): MandalContactEntry[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const result: MandalContactEntry[] = [];
  for (let i = 0; i < raw.length && result.length < MAX_MANDAL_CONTACTS; i++) {
    const entry = sanitizeContactEntry(raw[i], `contact_${i + 1}`);
    if (!entry) continue;
    let uniqueId = entry.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${entry.id}_${suffix}`;
      suffix += 1;
    }
    seenIds.add(uniqueId);
    result.push({ ...entry, id: uniqueId });
  }
  return result;
}

export function createEmptyContactDraft(): MandalContactEntry {
  return {
    id: generateContactId(),
    name: '',
    role: '',
    mobileNumber: '',
    email: '',
    updatedAt: '',
  };
}

export interface ContactValidationResult {
  valid: boolean;
  errors: {
    mobileNumber?: 'invalid_mobile';
    email?: 'invalid_email';
  };
}

export function validateContactInfo(
  input: Pick<MandalContactInfo, 'name' | 'mobileNumber' | 'email'>,
): ContactValidationResult {
  const errors: ContactValidationResult['errors'] = {};
  const mobile = input.mobileNumber.trim();
  const email = input.email.trim();

  if (mobile) {
    const digits = extractAsciiDigits(mobile);
    if (digits.length < 7 || digits.length > 15) {
      errors.mobileNumber = 'invalid_mobile';
    }
  }

  if (email) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailPattern.test(email)) {
      errors.email = 'invalid_email';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface ContactListValidationResult {
  valid: boolean;
  errorsById: Record<string, ContactValidationResult['errors']>;
}

export function validateContactList(
  entries: Array<Pick<MandalContactEntry, 'id' | 'name' | 'mobileNumber' | 'email'>>,
): ContactListValidationResult {
  const errorsById: Record<string, ContactValidationResult['errors']> = {};
  let valid = true;
  for (const entry of entries) {
    const res = validateContactInfo(entry);
    if (!res.valid) {
      errorsById[entry.id] = res.errors;
      valid = false;
    }
  }
  return { valid, errorsById };
}

export function formatTelHref(mobileNumber: string): string | null {
  const trimmed = mobileNumber.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = extractAsciiDigits(trimmed);
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

export function formatWhatsAppHref(mobileNumber: string): string | null {
  const digits = extractAsciiDigits(mobileNumber.trim());
  if (digits.length === 10) {
    return `https://wa.me/91${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return `https://wa.me/${digits}`;
  }
  return null;
}

export function formatMailtoHref(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return `mailto:${trimmed}`;
}

export function loadContactInfo(): MandalContactInfo {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_MANDAL_CONTACT_INFO };
    }
    const raw = window.localStorage.getItem(MANDAL_CONTACT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MANDAL_CONTACT_INFO };
    return sanitizeContactInfo(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MANDAL_CONTACT_INFO };
  }
}

export function saveContactInfo(
  input: Pick<MandalContactInfo, 'name' | 'mobileNumber' | 'email'>,
): MandalContactInfo {
  const saved: MandalContactInfo = {
    name: input.name.trim().slice(0, MAX_NAME_LENGTH),
    mobileNumber: input.mobileNumber.trim().slice(0, MAX_MOBILE_LENGTH),
    email: input.email.trim().slice(0, MAX_EMAIL_LENGTH),
    updatedAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MANDAL_CONTACT_STORAGE_KEY, JSON.stringify(saved));
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return saved;
}

export function loadContactsList(): MandalContactEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const rawList = window.localStorage.getItem(MANDAL_CONTACTS_STORAGE_KEY);
    if (rawList !== null) {
      const parsed = JSON.parse(rawList);
      return sanitizeContactsList(parsed).filter(hasContactContent);
    }
    // Backward-compatible migration from the legacy single contact entry
    const legacy = loadContactInfo();
    if (hasContactContent(legacy)) {
      return [
        {
          id: 'primary',
          ...legacy,
        },
      ];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveContactsList(
  entries: Array<
    Pick<MandalContactEntry, 'name' | 'mobileNumber' | 'email'> & {
      id?: string;
      role?: string;
    }
  >,
): MandalContactEntry[] {
  const now = new Date().toISOString();
  const seenIds = new Set<string>();
  const saved: MandalContactEntry[] = [];

  for (const item of entries) {
    if (saved.length >= MAX_MANDAL_CONTACTS) break;
    const sanitized = sanitizeContactEntry({ ...item, updatedAt: now });
    if (!sanitized || !hasContactContent(sanitized)) continue;
    let uniqueId = sanitized.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${sanitized.id}_${suffix}`;
      suffix += 1;
    }
    seenIds.add(uniqueId);
    saved.push({ ...sanitized, id: uniqueId });
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MANDAL_CONTACTS_STORAGE_KEY, JSON.stringify(saved));
      // Keep legacy single-contact key mirrored to the first contact for backward compatibility
      if (saved.length > 0) {
        const primary = saved[0];
        window.localStorage.setItem(
          MANDAL_CONTACT_STORAGE_KEY,
          JSON.stringify({
            name: primary.name,
            mobileNumber: primary.mobileNumber,
            email: primary.email,
            updatedAt: primary.updatedAt,
          } satisfies MandalContactInfo),
        );
      } else {
        window.localStorage.setItem(
          MANDAL_CONTACT_STORAGE_KEY,
          JSON.stringify({ ...DEFAULT_MANDAL_CONTACT_INFO, updatedAt: now }),
        );
      }
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }

  return saved;
}
