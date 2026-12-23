export const ALLOWED_PROGRAM_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_PROGRAM_PHOTO_BYTES = 5 * 1024 * 1024;

export interface ProgramPhotoValidationResult {
  valid: boolean;
  error: string;
}

export function validateProgramPhotoFile(
  file: { type: string; size: number } | null | undefined
): ProgramPhotoValidationResult {
  if (!file) {
    return { valid: true, error: '' };
  }
  const normalizedType = (file.type || '').toLowerCase();
  if (
    !(ALLOWED_PROGRAM_PHOTO_TYPES as readonly string[]).includes(normalizedType)
  ) {
    return {
      valid: false,
      error: 'फक्त JPG, PNG किंवा WEBP फोटो (कमाल 5 MB) निवडा.',
    };
  }
  if (file.size <= 0 || file.size > MAX_PROGRAM_PHOTO_BYTES) {
    return {
      valid: false,
      error: 'फोटोचा आकार 5 MB पेक्षा कमी असावा.',
    };
  }
  return { valid: true, error: '' };
}

export function formatProgramPhotoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
