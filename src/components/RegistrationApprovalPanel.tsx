import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { usePinVerification } from '../contexts/PinVerificationContext';
import {
  decideRegistrationApproval,
  listRegistrationApprovalRequests,
  RegistrationApprovalRequest,
  UserAccountRole,
} from '../services/cloudUserAccountService';

interface RegistrationApprovalPanelProps {
  actorRole?: UserAccountRole;
  onDecisionComplete?: () => void | Promise<void>;
}

export const RegistrationApprovalPanel: React.FC<RegistrationApprovalPanelProps> = ({
  actorRole,
  onDecisionComplete,
}) => {
  const [requests, setRequests] = useState<RegistrationApprovalRequest[]>([]);
  const [roles, setRoles] = useState<Record<string, Exclude<UserAccountRole, 'user'>>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { requirePin } = usePinVerification();
  const isSubAdminActor = actorRole === 'sub_admin';

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const rows = await listRegistrationApprovalRequests();
      setRequests(rows);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'मंजुरी विनंत्या लोड करता आल्या नाहीत.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 30000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const decide = async (request: RegistrationApprovalRequest, decision: 'approve' | 'reject') => {
    if (busyId) return;
    const role: Exclude<UserAccountRole, 'user'> = isSubAdminActor
      ? 'member'
      : roles[request.user_id] ?? 'member';
    const pinOk = await requirePin({
      actionLabel: decision === 'approve'
        ? `नवीन User मंजूर करा: ${request.full_name || request.email}`
        : `नवीन User नोंदणी नाकारा: ${request.full_name || request.email}`,
    });
    if (!pinOk) return;
    setBusyId(request.user_id);
    setError('');
    setNotice('');
    try {
      await decideRegistrationApproval(request.user_id, decision, decision === 'approve' ? role : undefined);
      setNotice(decision === 'approve' ? 'नोंदणी मंजूर झाली आणि निवडलेले पदनाम सक्रिय झाले.' : 'नोंदणी विनंती नाकारली.');
      await refresh(true);
      await onDecisionComplete?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'मंजुरी प्रक्रिया अयशस्वी झाली.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mb-5 overflow-hidden rounded-xl border border-amber-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-amber-800" />
          <div>
            <h3 className="font-semibold text-gray-900">
              {isSubAdminActor ? 'नवीन नोंदणी मंजुरी' : 'नवीन नोंदणी — Admin मंजुरी'}
            </h3>
            <p className="text-xs text-gray-600">
              {isSubAdminActor
                ? 'Email OTP पडताळणी झालेल्या नवीन खात्यांना सभासद / Member म्हणून मंजूर किंवा नामंजूर करा.'
                : 'Email OTP पडताळणी झालेल्या नवीन खात्यांच्या मंजुरी विनंत्या'}
            </p>
          </div>
          {requests.length > 0 && (
            <span className="rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-bold text-white">{requests.length}</span>
          )}
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-amber-50 disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      {error && <p role="alert" className="m-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="m-3 rounded-lg border border-green-200 bg-green-50 p-2.5 text-sm text-green-800">{notice}</p>}
      {loading ? (
        <p className="p-5 text-center text-sm text-gray-500">मंजुरी विनंत्या तपासत आहे…</p>
      ) : requests.length === 0 ? (
        <p className="p-5 text-center text-sm text-gray-500">सध्या मंजुरीसाठी नवीन नोंदणी नाही.</p>
      ) : (
        <div className="divide-y divide-gray-100">
          {requests.map((request) => (
            <div key={request.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">{request.full_name || 'नाव उपलब्ध नाही'}</p>
                <p className="break-all text-sm text-gray-600">{request.email}</p>
                <p className="mt-1 text-xs text-gray-500">नोंदणी: {new Date(request.requested_at).toLocaleString('mr-IN')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`approval-role-${request.user_id}`}>मंजूर पदनाम</label>
                <select id={`approval-role-${request.user_id}`}
                  value={isSubAdminActor ? 'member' : roles[request.user_id] ?? 'member'}
                  disabled={isSubAdminActor || Boolean(busyId)}
                  onChange={(event) => setRoles((current) => ({ ...current, [request.user_id]: event.target.value as Exclude<UserAccountRole, 'user'> }))}
                  className="min-w-36 rounded-lg border px-3 py-2 text-sm disabled:bg-gray-50">
                  <option value="member">सभासद / Member</option>
                  {!isSubAdminActor && <option value="sub_admin">Co-Admin / Sub-Admin</option>}
                  {!isSubAdminActor && <option value="admin">Admin</option>}
                </select>
                <button type="button" disabled={Boolean(busyId)}
                  onClick={() => void decide(request, 'approve')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50">
                  <CheckCircle2 className="h-4 w-4" /> {busyId === request.user_id ? 'प्रक्रिया…' : 'मंजूर करा'}
                </button>
                <button type="button" disabled={Boolean(busyId)}
                  onClick={() => void decide(request, 'reject')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                  <XCircle className="h-4 w-4" /> नाकारा
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="border-t bg-gray-50 px-4 py-2 text-xs text-gray-500">ही मंजुरी फक्त Login / Access designation सक्रिय करते. Cloud सभासद निर्देशिकेत आपोआप नोंद होत नाही.</p>
    </section>
  );
};
