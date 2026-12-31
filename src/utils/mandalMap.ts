import { MANDIR_MAP_URL } from './mandalContact';

export const DEFAULT_MANDIR_MAP_URL = MANDIR_MAP_URL;
export const MANDAL_MAP_URL_STORAGE_KEY = 'mandal_map_location_url_v1';

// Exact verified coordinates resolved from https://maps.app.goo.gl/Ag7fCg3supabMedK6 (Hanuman Mandir)
export const DEFAULT_MANDIR_COORDS = {
  lat: 20.018071,
  lng: 79.283555,
} as const;

export const DEFAULT_MANDIR_LABEL = 'Hanuman Mandir';

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export function isValidGoogleMapsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'maps.app.goo.gl') return parsed.pathname.length > 1;
  if (host === 'goo.gl') return parsed.pathname.startsWith('/maps/');
  return (
    host === 'google.com' ||
    host === 'maps.google.com' ||
    host === 'google.co.in' ||
    host === 'maps.google.co.in'
  );
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Extracts latitude/longitude coordinates from full Google Maps URLs
 * (`!3dlat!4dlng`, `/@lat,lng`, `?q=lat,lng`, or `?ll=lat,lng`).
 */
export function extractCoordsFromMapUrl(rawUrl: string): LatLngLiteral | null {
  if (!isValidGoogleMapsUrl(rawUrl)) return null;
  const trimmed = rawUrl.trim();

  // Exact place pin coordinates (!3dLAT!4dLNG)
  const bangMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // Viewport center coordinates (/@LAT,LNG)
  const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // Query parameter coordinates (?q=LAT,LNG or ?ll=LAT,LNG)
  try {
    const parsed = new URL(trimmed);
    const qParam = parsed.searchParams.get('q') ?? parsed.searchParams.get('ll') ?? '';
    const coordMatch = qParam.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (isValidLatLng(lat, lng)) return { lat, lng };
    }
  } catch {
    return null;
  }

  return null;
}

export function resolveMapPreviewTarget(rawUrl: string): {
  mapUrl: string;
  center: LatLngLiteral;
  zoom: number;
  label: string;
} {
  const trimmed = rawUrl.trim();
  const safeUrl = isValidGoogleMapsUrl(trimmed) ? trimmed : DEFAULT_MANDIR_MAP_URL;
  const parsedCoords = extractCoordsFromMapUrl(safeUrl);
  const center = parsedCoords ?? { ...DEFAULT_MANDIR_COORDS };
  return {
    mapUrl: safeUrl,
    center,
    zoom: 17,
    label: DEFAULT_MANDIR_LABEL,
  };
}

export function loadSavedMapUrl(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_MANDIR_MAP_URL;
    }
    const raw = window.localStorage.getItem(MANDAL_MAP_URL_STORAGE_KEY);
    if (raw && isValidGoogleMapsUrl(raw)) {
      return raw.trim();
    }
    return DEFAULT_MANDIR_MAP_URL;
  } catch {
    return DEFAULT_MANDIR_MAP_URL;
  }
}

export function saveMapUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const next = isValidGoogleMapsUrl(trimmed) ? trimmed : DEFAULT_MANDIR_MAP_URL;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MANDAL_MAP_URL_STORAGE_KEY, next);
    }
  } catch {
    // Ignore storage quota / private browsing errors
  }
  return next;
}
