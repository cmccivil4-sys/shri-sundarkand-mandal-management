export const MANDIR_MAP_URL = 'https://maps.app.goo.gl/Ag7fCg3supabMedK6';
export const MANDAL_CONTACT_STORAGE_KEY = 'mandal_contact_info_v1';

export interface MandalContactInfo {
  name: string;
  mobileNumber: string;
  email: string;
  updatedAt: string;
}

export const DEFAULT_MANDAL_CONTACT_INFO: MandalContactInfo = {
  name: '',
  mobileNumber: '',
  email: '',
  updatedAt: '',
};

const MAX_NAME_LENGTH = 100;
const MAX_MOBILE_LENGTH = 24;
const MAX_EMAIL_LENGTH = 120;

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
    const digits = mobile.replace(/\D/g, '');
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

export function formatTelHref(mobileNumber: string): string | null {
  const trimmed = mobileNumber.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

export function formatWhatsAppHref(mobileNumber: string): string | null {
  const digits = mobileNumber.trim().replace(/\D/g, '');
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
