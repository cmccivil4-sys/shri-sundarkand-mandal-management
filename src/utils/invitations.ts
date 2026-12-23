export const INVITATION_VALIDITY_DAYS = 7;

export type InvitationStatusLabel = 'स्वीकारले' | 'रद्द' | 'कालबाह्य' | 'प्रलंबित';

export interface InvitationStatusInput {
  used: boolean;
  revoked_at: string | null;
  expires_at: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeInvitationEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateInvitationEmail(email: string): string | null {
  const normalized = normalizeInvitationEmail(email);
  if (!normalized) {
    return 'कृपया सदस्याचा ईमेल पत्ता प्रविष्ट करा.';
  }
  if (/\s/.test(normalized) || !SIMPLE_EMAIL_REGEX.test(normalized)) {
    return 'कृपया वैध ईमेल पत्ता द्या.';
  }
  return null;
}

export function encodeInvitationTokenBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseHttpOrigin(raw?: string): { origin: string; hostname: string } | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return { origin: parsed.origin, hostname: parsed.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

export function isLocalInvitationHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized.endsWith('.local')
  );
}

export function buildInvitationUrl(
  token: string,
  browserOrigin?: string,
  configuredPublicUrl?: string
): { url: string; isLocalOrigin: boolean } {
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new Error('आमंत्रण टोकन तयार करता आले नाही.');
  }

  const configured = parseHttpOrigin(configuredPublicUrl);
  if (configuredPublicUrl?.trim() && !configured) {
    throw new Error('सार्वजनिक ॲप URL (VITE_PUBLIC_APP_URL) वैध http/https पत्ता असावा.');
  }

  const target = configured ?? parseHttpOrigin(browserOrigin);
  if (!target) {
    throw new Error(
      'आमंत्रण लिंकसाठी वैध वेब URL उपलब्ध नाही. कृपया वेब आवृत्तीवरून लिंक तयार करा किंवा VITE_PUBLIC_APP_URL सेट करा.'
    );
  }

  const url = new URL('/', target.origin);
  url.searchParams.set('invite', trimmedToken);
  return {
    url: url.toString(),
    isLocalOrigin: isLocalInvitationHostname(target.hostname),
  };
}

export function extractRawErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; details?: unknown; hint?: unknown; error?: unknown };
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.error === 'string' && record.error.trim()) {
      return record.error.trim();
    }
    if (typeof record.details === 'string' && record.details.trim()) {
      return record.details.trim();
    }
    if (typeof record.hint === 'string' && record.hint.trim()) {
      return record.hint.trim();
    }
  }
  return '';
}

export function formatInvitationError(
  error: unknown,
  fallback = 'आमंत्रण तयार करता आले नाही.'
): string {
  const raw = extractRawErrorMessage(error);
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const lower = raw.toLowerCase();

  if (
    code === 'PGRST202' ||
    lower.includes('could not find the function') ||
    (lower.includes('invite_member_to_mandal') && lower.includes('does not exist'))
  ) {
    return 'सर्व्हरवर आमंत्रण सुविधा (Database migration) अद्याप अद्ययावत नाही. कृपया प्रशासकांना नवीनतम migration लागू करण्यास सांगा.';
  }

  if (lower.includes('authorized member capacity')) {
    return 'सर्व्हरवरील जुनी २–५ सदस्यांची मर्यादा पूर्ण झाली आहे. कृपया नवीनतम invitation migration (20261223063000_fix_member_invitations.sql) लागू करा किंवा User Accounts विभागातून थेट खाते मंजूर करा.';
  }

  if (lower.includes('already belongs to an active member')) {
    return 'हा ईमेल पत्ता आधीपासूनच मंडळाचा सक्रिय सदस्य आहे.';
  }

  if (lower.includes('active pending invitation already exists')) {
    return 'या ईमेल पत्त्यासाठी एक प्रलंबित आमंत्रण आधीपासून तयार आहे. नवीन लिंक तयार करण्यासाठी खालील यादीतील जुने आमंत्रण रद्द करा.';
  }

  if (
    lower.includes('token hash conflict') ||
    lower.includes('uq_mandal_invitations_token_hash')
  ) {
    return 'टोकन तयार करताना तात्पुरती तांत्रिक अडचण आली. कृपया पुन्हा प्रयत्न करा.';
  }

  if (lower.includes('only administrators may invite')) {
    return 'फक्त सक्रिय प्रशासक (Admin) सदस्यांना आमंत्रित करू शकतात.';
  }

  if (lower.includes('only administrators may revoke')) {
    return 'फक्त सक्रिय प्रशासक (Admin) आमंत्रण रद्द करू शकतात.';
  }

  if (lower.includes('access denied')) {
    return 'या कृतीसाठी आपल्याला परवानगी नाही.';
  }

  if (
    lower.includes('authentication required') ||
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('please sign in')
  ) {
    return 'कृपया पुन्हा Sign in करून प्रयत्न करा.';
  }

  if (lower.includes('valid recipient email') || lower.includes('whitespace')) {
    return 'कृपया वैध ईमेल पत्ता द्या (रिक्त जागा नकोत).';
  }

  if (lower.includes('invalid expiration')) {
    return 'आमंत्रणाची वैधता वेळ चुकीची आहे. कृपया आपल्या डिव्हाइसची तारीख/वेळ तपासा.';
  }

  if (lower.includes('already used or revoked')) {
    return 'हे आमंत्रण आधीच वापरले गेले आहे किंवा रद्द झाले आहे.';
  }

  if (lower.includes('invitation not found')) {
    return 'संबंधित आमंत्रण सापडले नाही. कृपया यादी रीफ्रेश करा.';
  }

  if (lower.includes('email mismatch')) {
    return 'हे आमंत्रण दुसऱ्या ईमेल पत्त्यासाठी आहे. कृपया आमंत्रित ईमेलने Sign in करा.';
  }

  if (lower.includes('verify your email')) {
    return 'आमंत्रण स्वीकारण्यापूर्वी कृपया तुमचा ईमेल पत्ता पडताळा.';
  }

  if (lower.includes('invitation token has expired')) {
    return 'या आमंत्रण लिंकची वैधता संपली आहे. कृपया प्रशासकांकडून नवीन लिंक मागवा.';
  }

  if (lower.includes('invitation token has been revoked')) {
    return 'हे आमंत्रण प्रशासकांनी रद्द केले आहे.';
  }

  if (lower.includes('invitation token has already been used')) {
    return 'ही आमंत्रण लिंक आधीच वापरली गेली आहे.';
  }

  if (lower.includes('invalid invitation token')) {
    return 'आमंत्रण लिंक अवैध आहे किंवा तुटलेली आहे.';
  }

  if (lower.includes('already an administrator')) {
    return 'हे खाते आधीपासूनच प्रशासक (Admin) आहे.';
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'सर्व्हरशी संपर्क होऊ शकला नाही. कृपया इंटरनेट कनेक्शन तपासून पुन्हा प्रयत्न करा.';
  }

  return raw || fallback;
}

export function getInvitationStatusLabel(
  invitation: InvitationStatusInput,
  nowMs: number = Date.now()
): InvitationStatusLabel {
  if (invitation.used) return 'स्वीकारले';
  if (invitation.revoked_at) return 'रद्द';
  if (new Date(invitation.expires_at).getTime() <= nowMs) return 'कालबाह्य';
  return 'प्रलंबित';
}

export function getInvitationStatusBadgeClass(status: InvitationStatusLabel): string {
  switch (status) {
    case 'स्वीकारले':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'रद्द':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'कालबाह्य':
      return 'bg-gray-100 text-gray-700 border-gray-200';
    default:
      return 'bg-amber-50 text-amber-900 border-amber-200';
  }
}
