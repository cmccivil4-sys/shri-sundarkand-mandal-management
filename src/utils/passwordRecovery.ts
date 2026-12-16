export const PASSWORD_RECOVERY_STORAGE_KEY = 'mandal_password_recovery_active';

export function isRecoveryUrl(search: string, hash: string): boolean {
  const searchType = new URLSearchParams(search).get('type');
  const hashType = new URLSearchParams(hash.replace(/^#/, '')).get('type');
  return searchType === 'recovery' || hashType === 'recovery';
}

export function hasPersistedRecoveryFlag(storage: Storage | null | undefined = typeof window !== 'undefined' ? window.sessionStorage : null): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(PASSWORD_RECOVERY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPersistedRecoveryFlag(
  active: boolean,
  storage: Storage | null | undefined = typeof window !== 'undefined' ? window.sessionStorage : null
): void {
  if (!storage) return;
  try {
    if (active) {
      storage.setItem(PASSWORD_RECOVERY_STORAGE_KEY, '1');
    } else {
      storage.removeItem(PASSWORD_RECOVERY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function validateNewPasswordPair(newPassword: string, confirmPassword: string): string | null {
  if (newPassword.length < 8) {
    return 'पासवर्ड किमान ८ अक्षरांचा असावा.';
  }
  if (newPassword !== confirmPassword) {
    return 'नवीन पासवर्ड आणि पुष्टी पासवर्ड जुळत नाहीत.';
  }
  return null;
}

export function shouldHoldInRecoveryMode(params: {
  event?: string;
  isRecoveryActive: boolean;
  otpInFlight: boolean;
  persistedFlag: boolean;
  recoveryUrl: boolean;
}): boolean {
  if (params.event === 'SIGNED_OUT') {
    return false;
  }
  if (params.event === 'PASSWORD_RECOVERY') {
    return true;
  }
  return params.isRecoveryActive || params.otpInFlight || params.persistedFlag || params.recoveryUrl;
}
