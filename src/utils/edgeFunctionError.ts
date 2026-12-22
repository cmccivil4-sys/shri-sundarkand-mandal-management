export interface EdgeFunctionErrorShape {
  name?: string;
  message?: string;
  context?: unknown;
}

function isResponseLike(value: unknown): value is {
  status?: number;
  clone?: () => { json: () => Promise<unknown>; text: () => Promise<string> };
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
} {
  return Boolean(value && typeof value === 'object');
}

function mapKnownServerError(status: number | undefined, serverError: string): string | null {
  const lower = serverError.toLowerCase();

  if (status === 403 && lower.includes('origin not allowed')) {
    return 'Edge Function CORS त्रुटी: सध्याचा App Origin Supabase मधील ALLOWED_ORIGINS secret मध्ये जोडलेला नाही. कृपया Supabase Secrets मध्ये हा Origin जोडा.';
  }
  if (status === 401 || lower.includes('invalid session') || lower.includes('authentication required')) {
    return 'तुमचे लॉगिन सत्र संपले आहे. कृपया पुन्हा साइन इन करा.';
  }
  if (status === 404 && lower.includes('not found') && !lower.includes('target account')) {
    return 'manage-user-accounts ही Edge Function या Supabase प्रोजेक्टवर तैनात (deploy) नाही.';
  }
  if (lower.includes('last active admin')) {
    return 'शेवटचे सक्रिय Admin खाते हटवता येत नाही.';
  }
  if (lower.includes('cannot remove your own account')) {
    return 'तुम्ही स्वतःचे खाते हटवू शकत नाही.';
  }
  if (lower.includes('server configuration is incomplete')) {
    return 'Supabase Edge Function चे सर्व्हर वातावरण (env secrets) अपूर्ण आहे.';
  }
  if (lower.includes('could not remove the account')) {
    return 'संबंधित डेटाबेस नोंदींमुळे हे खाते हटवता आले नाही. कृपया migration 16_user_accounts_hardening.sql लागू असल्याची खात्री करा.';
  }
  if (lower.includes('access denied')) {
    return 'या कृतीसाठी आवश्यक अधिकार (Admin / Sub-Admin) नाहीत.';
  }
  if (lower.includes('single-mandal')) {
    return 'जागतिक खाते यादी फक्त एकाच मंडळाच्या रचनेसाठी उपलब्ध आहे.';
  }
  if (lower.includes('ambiguous mandal access')) {
    return 'एकापेक्षा जास्त सक्रिय मंडळ सदस्यत्वे आढळली. कृपया मुख्य प्रशासकाशी संपर्क साधा.';
  }
  if (serverError) {
    return serverError;
  }
  return null;
}

/**
 * Extracts actionable error text from Supabase FunctionsHttpError / FunctionsFetchError / FunctionsRelayError
 * instead of showing the generic "Edge Function returned a non-2xx status code".
 */
export async function extractEdgeFunctionErrorMessage(
  error: unknown,
  data: unknown,
  fallback: string
): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data) {
    const rawDataErr = (data as { error?: unknown }).error;
    if (typeof rawDataErr === 'string' && rawDataErr.trim()) {
      return mapKnownServerError(undefined, rawDataErr.trim()) ?? rawDataErr.trim();
    }
  }

  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const err = error as EdgeFunctionErrorShape;
  const errName = err.name ?? '';
  const errMessage = typeof err.message === 'string' ? err.message.trim() : '';

  if (errName === 'FunctionsFetchError' || /failed to send a request to the edge function/i.test(errMessage)) {
    return 'Edge Function शी संपर्क होऊ शकला नाही. कृपया इंटरनेट कनेक्शन, Function deployment आणि Supabase ALLOWED_ORIGINS (CORS) सेटिंग तपासा.';
  }

  if (errName === 'FunctionsRelayError') {
    return 'Supabase Edge Function relay त्रुटी आली. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.';
  }

  if (isResponseLike(err.context)) {
    const status = typeof err.context.status === 'number' ? err.context.status : undefined;
    let serverError = '';

    try {
      const reader = typeof err.context.clone === 'function' ? err.context.clone() : err.context;
      if (typeof reader.json === 'function') {
        const body = await reader.json();
        if (body && typeof body === 'object' && 'error' in body && typeof (body as { error?: unknown }).error === 'string') {
          serverError = ((body as { error: string }).error).trim();
        }
      }
    } catch {
      try {
        const reader = typeof err.context.clone === 'function' ? err.context.clone() : err.context;
        if (typeof reader.text === 'function') {
          serverError = (await reader.text()).trim();
        }
      } catch {
        serverError = '';
      }
    }

    const mapped = mapKnownServerError(status, serverError);
    if (mapped) return mapped;

    if (status === 404) {
      return 'manage-user-accounts ही Edge Function या Supabase प्रोजेक्टवर तैनात (deploy) नाही.';
    }
    if (status === 403) {
      return 'Edge Function ने विनंती नाकारली (403). कृपया अधिकार किंवा ALLOWED_ORIGINS सेटिंग तपासा.';
    }
    if (status === 401) {
      return 'तुमचे लॉगिन सत्र अवैध किंवा कालबाह्य आहे. कृपया पुन्हा साइन इन करा.';
    }
  }

  return errMessage || fallback;
}
