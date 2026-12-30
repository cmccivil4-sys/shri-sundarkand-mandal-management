export const ALLOWED_PROGRAM_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_PROGRAM_PHOTO_BYTES = 5 * 1024 * 1024;
export const PROGRAM_PHOTO_MAX_DIMENSION = 1600;
export const PROGRAM_PHOTO_WEBP_QUALITY = 0.82;

export interface ProgramPhotoValidationResult {
  valid: boolean;
  error: string;
}

export interface ProgramPhotoDimensions {
  width: number;
  height: number;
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

/** Resize proportionally without enlarging smaller source images. */
export function getProgramPhotoDimensions(
  width: number,
  height: number,
  maxDimension = PROGRAM_PHOTO_MAX_DIMENSION
): ProgramPhotoDimensions {
  if (
    !Number.isFinite(width) || !Number.isFinite(height) ||
    width <= 0 || height <= 0 || maxDimension <= 0
  ) {
    throw new Error('फोटोचे dimensions वैध नाहीत.');
  }
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function getProgramPhotoExtension(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/webp': return 'webp';
    case 'image/png': return 'png';
    case 'image/jpeg': return 'jpg';
    default: return 'jpg';
  }
}

function loadPhotoSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((bitmap) => ({
        source: bitmap as CanvasImageSource,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }))
      .catch(() => loadPhotoWithImageElement(file));
  }
  return loadPhotoWithImageElement(file);
}

function loadPhotoWithImageElement(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(objectUrl),
    });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('फोटो उघडता आला नाही. कृपया दुसरा फोटो निवडा.'));
    };
    image.src = objectUrl;
  });
}

function canvasToWebP(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/webp', PROGRAM_PHOTO_WEBP_QUALITY);
  });
}

/**
 * Creates a smaller WebP upload when browser support and compression allow it.
 * Keeps the validated original if WebP is unsupported or would increase file size.
 * The original file is never modified.
 */
export async function prepareProgramPhotoForUpload(file: File): Promise<File> {
  const validation = validateProgramPhotoFile(file);
  if (!validation.valid) throw new Error(validation.error);
  if (typeof document === 'undefined' || typeof URL === 'undefined') return file;

  const decoded = await loadPhotoSource(file);
  try {
    const dimensions = getProgramPhotoDimensions(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) return file;

    context.drawImage(decoded.source, 0, 0, dimensions.width, dimensions.height);
    const blob = await canvasToWebP(canvas);
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'program-photo';
    return new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: file.lastModified,
    });
  } finally {
    decoded.release();
  }
}


/**
 * Extracts an object path only from this project's public event-photo URL and
 * the active Mandal folder. External URLs and traversal attempts are rejected.
 */
export function getProgramPhotoObjectPath(
  imageUrl: string | null | undefined,
  publicPrefix: string,
  mandalId: string
): string | null {
  if (!imageUrl || !publicPrefix || !mandalId || !imageUrl.startsWith(publicPrefix)) return null;
  const encodedPath = imageUrl.slice(publicPrefix.length).split(/[?#]/, 1)[0];
  let objectPath: string;
  try {
    objectPath = decodeURIComponent(encodedPath);
  } catch {
    return null;
  }
  const segments = objectPath.split('/');
  if (
    !objectPath.startsWith(`${mandalId}/`) ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) return null;
  return objectPath;
}

export function formatProgramPhotoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
