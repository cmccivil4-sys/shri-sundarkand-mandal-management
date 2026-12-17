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
