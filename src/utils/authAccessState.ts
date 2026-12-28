export type PostAuthGateState = 'loading' | 'app' | 'bootstrap' | 'pending_approval';

export interface AccessStatusResponse {
  hasMandal: boolean;
  role: 'user' | 'member' | 'sub_admin' | 'admin';
  isActive: boolean;
  mandalId: string | null;
}

export function resolvePostAuthGateState(params: {
  hasMembership: boolean;
  checkingAccessStatus: boolean;
  mandalInitialized: boolean | null;
}): PostAuthGateState {
  if (params.hasMembership) {
    return 'app';
  }
  if (params.checkingAccessStatus) {
    return 'loading';
  }
  if (params.mandalInitialized === false) {
    return 'bootstrap';
  }
  return 'pending_approval';
}

export function shouldIgnoreSignupAuthEvent(signupOtpInFlight: boolean): boolean {
  return signupOtpInFlight;
}

export function resolveSignupApprovalNotice(status?: string | null): string {
  if (status === 'approved') {
    return 'ईमेल पडताळणी यशस्वी. आपले खाते आधीच मंजूर आहे. कृपया Sign in करा.';
  }
  if (status === 'already_assigned') {
    return 'ईमेल पडताळणी यशस्वी. आपल्या खात्याला आधीच पदनाम दिलेले आहे. कृपया Sign in करा.';
  }
  return 'ईमेल पडताळणी यशस्वी. Admin कडे मंजुरीची विनंती पाठवली आहे. मंजुरी मिळाल्यानंतर कृपया Sign in करा.';
}

export const USER_DESIGNATION_WITHDRAWN_REASON = 'Account designation changed to user';

export function isApprovedDashboardUserStatus(
  status: AccessStatusResponse | null | undefined
): status is AccessStatusResponse & { mandalId: string } {
  return Boolean(
    status &&
      status.isActive === true &&
      typeof status.mandalId === 'string' &&
      status.mandalId.trim().length > 0
  );
}

export function resolveMandalContextFromAccessStatus(
  status: AccessStatusResponse | null | undefined
): { mandalId: string; role: 'user' | 'member' | 'sub_admin' | 'admin' } | null {
  if (!isApprovedDashboardUserStatus(status)) {
    return null;
  }
  const role =
    status.role === 'admin' ||
    status.role === 'sub_admin' ||
    status.role === 'member' ||
    status.role === 'user'
      ? status.role
      : 'user';
  return { mandalId: status.mandalId.trim(), role };
}

export function isApprovedUserApprovalRow(
  row: { status?: string | null; rejection_reason?: string | null } | null | undefined
): boolean {
  if (!row) return false;
  if (row.status === 'APPROVED') return true;
  return (
    row.status === 'WITHDRAWN' &&
    row.rejection_reason === USER_DESIGNATION_WITHDRAWN_REASON
  );
}

