import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Users, UserPlus, Edit2, UserCheck, UserX, Search, Mail, Copy, Ban, Trash2, ShieldCheck, ChevronDown } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { Member } from '../types/Transaction';
import { listCloudMembers, createCloudMember, updateCloudMember, deleteCloudMember } from '../services/cloudDirectoryService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { createCloudInvitation, listCloudInvitations, revokeCloudInvitation, type CloudInvitation } from '../services/cloudInvitationService';
import { listCloudAccessMembers, setCloudAccessMemberStatus, listCloudAdminApprovals, getCurrentAdminUserId, getMainAdminUserId, deleteCloudAccessMember, promoteInitialCoAdmin, requestAdminPromotion, requestAdminRemoval, approveAdminRoleChange, rejectAdminRoleChange, type CloudAccessMember, type CloudAdminApproval } from '../services/cloudMembershipService';
import { usePinVerification } from '../contexts/PinVerificationContext';

const ROLE_OPTIONS = [
  'सदस्य',
  'अध्यक्ष',
  'उपाध्यक्ष',
  'सचिव',
  'सह-सचिव',
  'खजिनदार',
  'सल्लागार',
];

const Members: React.FC = () => {
  const location = useLocation();
  const [refreshKey, setRefreshKey] = useState(0);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [invitations, setInvitations] = useState<CloudInvitation[]>([]);
  const [accessMembers, setAccessMembers] = useState<CloudAccessMember[]>([]);
  const [adminApprovals, setAdminApprovals] = useState<CloudAdminApproval[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [mainAdminUserId, setMainAdminUserId] = useState<string | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'access'; member: CloudAccessMember }
    | { kind: 'directory'; member: Member }
    | null
  >(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const { requirePin } = usePinVerification();

  const [form, setForm] = useState({
    name: '',
    role: 'सदस्य',
    phone: '',
    email: '',
    address: '',
    joinedDate: '',
    active: true,
    notes: '',
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    listCloudMembers().then(rows => { if(active) setMembers(rows); })
      .catch(error => { if(active) setNotice({type:'err',text:error instanceof Error ? error.message : 'सभासद माहिती लोड करता आली नाही.'}); })
      .finally(() => { if(active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    getActiveMandalContext().then(async context => {
      if (!active) return;
      setIsAdmin(context.role === 'admin');
      if (context.role === 'admin') {
        const [rows, accessRows, approvalRows, userId] = await Promise.all([
          listCloudInvitations(), listCloudAccessMembers(), listCloudAdminApprovals(), getCurrentAdminUserId()
        ]);
        const primaryAdminId = await getMainAdminUserId(accessRows);
        if (active) {
          setInvitations(rows);
          setAccessMembers(accessRows);
          setAdminApprovals(approvalRows);
          setCurrentUserId(userId);
          setMainAdminUserId(primaryAdminId);
        }
      }
    }).catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace(/^#/, '');
    if (id === 'invite' || id === 'invite-member') {
      setInviteOpen(true);
    }
    const timer = window.setTimeout(() => {
      const target = document.getElementById(id);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [location.hash, isAdmin, loading]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const pinOk = await requirePin({ actionLabel: 'नवीन सदस्य आमंत्रण तयार करा' });
    if (!pinOk) return;
    setInviteBusy(true); setInviteMessage(''); setInviteLink('');
    try {
      const result = await createCloudInvitation(inviteEmail);
      setInviteLink(result.url);
      setInviteEmail('');
      setInviteMessage('आमंत्रण तयार झाले. खालील लिंक संबंधित ईमेल पत्त्यावर सुरक्षितपणे पाठवा. लिंक ७ दिवस वैध आहे.');
      setInvitations(await listCloudInvitations());
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'आमंत्रण तयार करता आले नाही.');
    } finally { setInviteBusy(false); }
  };

  const handleToggleAccess = async (member: CloudAccessMember) => {
    const active = !member.is_active;
    const reason = member.is_active ? window.prompt('सदस्याचा प्रवेश बंद करण्याचे कारण लिहा:') : null;
    if (member.is_active && reason === null) return;
    if (member.is_active && !reason?.trim()) {
      setInviteMessage('प्रवेश बंद करण्यासाठी कारण आवश्यक आहे.');
      return;
    }
    const pinOk = await requirePin({
      actionLabel: active ? 'सदस्याचा ॲप प्रवेश सुरू करा' : 'सदस्याचा ॲप प्रवेश बंद करा',
    });
    if (!pinOk) return;
    try {
      await setCloudAccessMemberStatus(member.user_id, active, reason ?? undefined);
      setAccessMembers(await listCloudAccessMembers());
      setInviteMessage(active ? 'सदस्याचा प्रवेश पुन्हा सुरू केला.' : 'सदस्याचा प्रवेश बंद केला.');
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'सदस्य प्रवेश स्थिती बदलता आली नाही.');
    }
  };

  const refreshAdminManagement = async () => {
    const [rows, approvalRows] = await Promise.all([listCloudAccessMembers(), listCloudAdminApprovals()]);
    const primaryAdminId = await getMainAdminUserId(rows);
    setAccessMembers(rows);
    setAdminApprovals(approvalRows);
    setMainAdminUserId(primaryAdminId);
  };

  const handlePromoteAccessMember = async (member: CloudAccessMember) => {
    if (!member.is_active || member.role !== 'member') return;
    const activeAdminCount = accessMembers.filter(row => row.is_active && row.role === 'admin').length;
    const reason = window.prompt('प्रशासक पदोन्नतीचे कारण (ऐच्छिक):') ?? '';
    const pinOk = await requirePin({
      actionLabel: activeAdminCount === 1 ? 'सह-Admin नियुक्त करा' : 'Admin पदोन्नती विनंती पाठवा',
    });
    if (!pinOk) return;
    setRoleBusyId(member.user_id);
    try {
      if (activeAdminCount === 1) {
        await promoteInitialCoAdmin(member.user_id, reason.trim() || undefined);
        setInviteMessage('प्रारंभिक सह-प्रशासक यशस्वीरित्या नियुक्त केला.');
      } else {
        await requestAdminPromotion(member.user_id, reason.trim() || undefined);
        setInviteMessage('सह-प्रशासक पदोन्नतीसाठी विनंती तयार झाली. दुसऱ्या सक्रिय Admin ची मंजुरी आवश्यक आहे.');
      }
      await refreshAdminManagement();
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'Admin पदोन्नती करता आली नाही.');
    } finally { setRoleBusyId(null); }
  };

  const handleRequestAdminRemoval = async (member: CloudAccessMember) => {
    const reason = window.prompt('या Admin ची भूमिका सदस्य म्हणून बदलण्याचे कारण लिहा:');
    if (reason === null) return;
    if (!reason.trim()) { setInviteMessage('Admin भूमिका बदलण्यासाठी कारण आवश्यक आहे.'); return; }
    const pinOk = await requirePin({ actionLabel: 'Admin भूमिका बदल विनंती पाठवा' });
    if (!pinOk) return;
    setRoleBusyId(member.user_id);
    try {
      await requestAdminRemoval(member.user_id, reason.trim());
      setInviteMessage('Admin भूमिका बदलण्याची विनंती तयार झाली. दुसऱ्या सक्रिय Admin ची मंजुरी आवश्यक आहे.');
      await refreshAdminManagement();
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'Admin भूमिका बदलण्याची विनंती करता आली नाही.');
    } finally { setRoleBusyId(null); }
  };

  const handleAdminApproval = async (approval: CloudAdminApproval, approve: boolean) => {
    if (approval.requested_by === currentUserId) return;
    const rejectionReason = approve ? undefined : window.prompt('विनंती नाकारण्याचे कारण लिहा:');
    if (!approve && rejectionReason === null) return;
    if (!approve && !rejectionReason?.trim()) { setInviteMessage('नकाराचे कारण आवश्यक आहे.'); return; }
    const pinOk = await requirePin({
      actionLabel: approve ? 'Admin भूमिका बदलास मंजुरी द्या' : 'Admin भूमिका बदल विनंती नाकारा',
    });
    if (!pinOk) return;
    setRoleBusyId(approval.id);
    try {
      if (approve) await approveAdminRoleChange(approval.id, approval.action_type);
      else await rejectAdminRoleChange(approval.id, rejectionReason!.trim());
      setInviteMessage(approve ? 'Admin भूमिका बदलास मंजुरी दिली.' : 'Admin भूमिका बदल विनंती नाकारली.');
      await refreshAdminManagement();
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'मंजुरी प्रक्रिया पूर्ण करता आली नाही.');
    } finally { setRoleBusyId(null); }
  };

  const handleRevokeInvite = async (id: string) => {
    const pinOk = await requirePin({ actionLabel: 'सदस्य आमंत्रण रद्द करा' });
    if (!pinOk) return;
    try {
      await revokeCloudInvitation(id);
      setInvitations(await listCloudInvitations());
      setInviteMessage('आमंत्रण रद्द केले.');
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'आमंत्रण रद्द करता आले नाही.');
    }
  };

  const counts = useMemo(() => {
    const active = members.filter((m) => m.active).length;
    return { total: members.length, active, inactive: members.length - active };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter === 'ACTIVE' && !m.active) return false;
      if (statusFilter === 'INACTIVE' && m.active) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.role?.toLowerCase() ?? '').includes(q) ||
        (m.phone?.toLowerCase() ?? '').includes(q) ||
        (m.email?.toLowerCase() ?? '').includes(q) ||
        (m.address?.toLowerCase() ?? '').includes(q)
      );
    });
  }, [members, search, statusFilter]);

  const openAddModal = () => {
    setEditingMember(null);
    setForm({
      name: '',
      role: 'सदस्य',
      phone: '',
      email: '',
      address: '',
      joinedDate: '',
      active: true,
      notes: '',
    });
    setErrors([]);
    setIsModalOpen(true);
  };

  const openEditModal = (member: Member) => {
    setEditingMember(member);
    setForm({
      name: member.name,
      role: member.role || 'सदस्य',
      phone: member.phone || '',
      email: member.email || '',
      address: member.address || '',
      joinedDate: member.joinedDate || '',
      active: member.active,
      notes: member.notes || '',
    });
    setErrors([]);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { setErrors(['सभासदाचे नाव आवश्यक आहे.']); return; }
    const pinOk = await requirePin({
      actionLabel: editingMember ? 'सभासद माहिती अद्यतनित करा' : 'नवीन सभासद जोडा',
    });
    if (!pinOk) return;
    try {
      const res = editingMember
        ? await updateCloudMember(editingMember.id, form)
        : await createCloudMember(form);
      setErrors([]);

    setIsModalOpen(false);
    setNotice({
      type: 'ok',
      text: editingMember
        ? `${res.name} यांचा तपशील अद्यतनित केला गेला.`
        : `${res.name} यांना सभासद यादीत जोडले गेले.`,
    });
    setRefreshKey((k) => k + 1);
    } catch (error) {
      setErrors([error instanceof Error ? error.message : 'जतन करता आले नाही.']);
    }
  };

  const handleToggleStatus = async (member: Member) => {
    const pinOk = await requirePin({
      actionLabel: member.active ? 'सभासद निष्क्रिय करा' : 'सभासद सक्रिय करा',
    });
    if (!pinOk) return;
    try {
      const res = await updateCloudMember(member.id, { active: !member.active });
      setNotice({ type: 'ok', text: `${res.name} यांची स्थिती "${res.active ? 'सक्रिय' : 'निष्क्रिय'}" केली गेली.` });
      setRefreshKey((k) => k + 1);
    } catch (error) {
      setNotice({ type: 'err', text: error instanceof Error ? error.message : 'स्थिती बदलता आली नाही.' });
    }
  };

  const isMainAdmin = Boolean(isAdmin && currentUserId && mainAdminUserId === currentUserId);
  const activeAdminCount = accessMembers.filter(member => member.is_active && member.role === 'admin').length;

  const openDeleteAccessModal = (member: CloudAccessMember) => {
    if (!isMainAdmin || member.user_id === currentUserId) return;
    setDeleteReason('');
    setDeleteError('');
    setDeleteTarget({ kind: 'access', member });
  };

  const openDeleteDirectoryModal = (member: Member) => {
    if (!isMainAdmin) return;
    setDeleteReason('');
    setDeleteError('');
    setDeleteTarget({ kind: 'directory', member });
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !isMainAdmin) return;
    setDeleteError('');

    const targetLabel =
      deleteTarget.kind === 'access'
        ? deleteTarget.member.full_name || deleteTarget.member.email
        : deleteTarget.member.name;

    const pinOk = await requirePin({
      actionLabel:
        deleteTarget.kind === 'access'
          ? `ॲप सदस्य कायमचा हटवा: ${targetLabel}`
          : `सभासद निर्देशिकेतून कायमचा हटवा: ${targetLabel}`,
    });
    if (!pinOk) return;

    setDeleteBusy(true);
    try {
      if (deleteTarget.kind === 'access') {
        await deleteCloudAccessMember(deleteTarget.member.user_id, deleteReason);
        await refreshAdminManagement();
        setInviteMessage(`${targetLabel} यांचे मंडळ ॲप सदस्यत्व कायमचे हटवले गेले.`);
      } else {
        await deleteCloudMember(deleteTarget.member.id, deleteReason);
        setNotice({ type: 'ok', text: `${targetLabel} यांना सभासद यादीतून कायमचे हटवले गेले.` });
        setRefreshKey((k) => k + 1);
      }
      setDeleteTarget(null);
      setDeleteReason('');
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'सभासद हटवता आला नाही.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b">
        <div>
          <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-forest" />
            <span>सभासद व्यवस्थापन</span>
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            मंडळाची cloud सभासद निर्देशिका. ही नोंदवही लॉगिन किंवा प्रवेश नियंत्रणापासून स्वतंत्र आहे.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && <button
            onClick={openAddModal}
            className="inline-flex items-center space-x-2 px-4 py-2 bg-forest text-white rounded-lg hover:bg-amber-800 transition text-sm font-medium"
          >
            <UserPlus className="w-4 h-4" />
            <span>नवीन सभासद जोडा</span>
          </button>}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <span className="text-xs font-medium text-gray-500">एकूण सभासद</span>
          <p className="mt-1 text-2xl font-bold text-gray-900">{counts.total}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-green-200 shadow-sm">
          <span className="text-xs font-medium text-green-700">सक्रिय सभासद</span>
          <p className="mt-1 text-2xl font-bold text-green-800">{counts.active}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-xs font-medium text-gray-600">निष्क्रिय सभासद</span>
          <p className="mt-1 text-2xl font-bold text-gray-700">{counts.inactive}</p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`p-3 rounded-lg border text-sm ${
            notice.type === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {isAdmin && (
        <section id="invite-member" className="rounded-xl border bg-white shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setInviteOpen((prev) => !prev)}
            aria-expanded={inviteOpen}
            aria-controls="invite-member-panel"
            className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-gray-50 transition"
          >
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 font-semibold text-gray-900">
                <Mail className="h-5 w-5 text-forest shrink-0" />
                <span>ॲप प्रवेशासाठी सदस्य आमंत्रित करा</span>
              </h3>
              <p className="mt-0.5 text-sm text-gray-500">
                नवीन सदस्य आमंत्रण लिंक तयार करा व प्रलंबित आमंत्रणे पहा.
              </p>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
                inviteOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {inviteOpen && (
            <div id="invite-member-panel" className="px-5 pb-5 pt-4 border-t space-y-4">
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2">
                <input type="email" required value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="सदस्याचा ईमेल पत्ता" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"/>
                <button disabled={inviteBusy} className="rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 transition disabled:opacity-50">{inviteBusy?'तयार होत आहे…':'Invitation तयार करा'}</button>
              </form>
              {inviteMessage && <p role="status" className="text-sm text-gray-700">{inviteMessage}</p>}
              {inviteLink && <div className="flex flex-col sm:flex-row gap-2"><input readOnly value={inviteLink} className="min-w-0 flex-1 rounded border bg-gray-50 px-3 py-2 text-xs"/><button type="button" onClick={()=>navigator.clipboard.writeText(inviteLink)} className="inline-flex items-center justify-center gap-2 rounded border px-3 py-2 text-sm hover:bg-gray-50"><Copy className="h-4 w-4"/>लिंक कॉपी</button></div>}
              {invitations.length>0 && <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">ईमेल</th><th className="p-2">स्थिती</th><th className="p-2">वैधता</th><th className="p-2">क्रिया</th></tr></thead><tbody>{invitations.map(inv=>{const status=inv.used?'स्वीकारले':inv.revoked_at?'रद्द':new Date(inv.expires_at)<=new Date()?'कालबाह्य':'प्रलंबित';return <tr key={inv.id} className="border-b"><td className="p-2">{inv.email}</td><td className="p-2">{status}</td><td className="p-2">{new Date(inv.expires_at).toLocaleString('mr-IN')}</td><td className="p-2">{status==='प्रलंबित'&&<button onClick={()=>handleRevokeInvite(inv.id)} className="inline-flex items-center gap-1 text-red-700"><Ban className="h-4 w-4"/>रद्द</button>}</td></tr>;})}</tbody></table></div>}
            </div>
          )}
        </section>
      )}

      {isAdmin && (
        <section id="access-control" className="rounded-xl border bg-white shadow-sm p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-gray-900">प्रशासक व ॲप वापरकर्ता यादी</h3>
              <p className="mt-0.5 text-sm text-gray-500">मंडळाचे सक्रिय Admin आणि sign-in प्रवेश असलेले सदस्य.</p>
            </div>
            <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900">
              सक्रिय Admin: {activeAdminCount}
            </span>
          </div>
          {isMainAdmin && (
            <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-green-700" />
              <span>मुख्य प्रशासक (Main Admin) — आपण कोणताही सदस्य किंवा सह-प्रशासक हटवू शकता.</span>
            </div>
          )}
          {accessMembers.length===0?<p className="text-sm text-gray-500">अद्याप कोणतेही ॲप वापरकर्ता सदस्य नाहीत.</p>:<div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">नाव / ईमेल</th><th className="p-2">भूमिका</th><th className="p-2">प्रवेश</th><th className="p-2">प्रशासक भूमिका</th><th className="p-2">प्रवेश नियंत्रण</th>{isMainAdmin && <th className="p-2">हटवा</th>}</tr></thead><tbody>{accessMembers.map(member=><tr key={member.user_id} className="border-b"><td className="p-2"><div className="font-medium flex flex-wrap items-center gap-1.5"><span>{member.full_name||'नाव उपलब्ध नाही'}</span>{member.user_id===mainAdminUserId && <span className="rounded bg-green-100 px-1.5 py-0.5 text-[11px] font-medium text-green-800">मुख्य प्रशासक</span>}</div><div className="text-xs text-gray-500">{member.email}</div></td><td className="p-2">{member.role==='admin'?'प्रशासक':'सदस्य'}</td><td className="p-2">{member.is_active?'सक्रिय':'निष्क्रिय'}</td><td className="p-2 whitespace-nowrap">
            {member.role==='member' && member.is_active && <button type="button" disabled={!!roleBusyId} onClick={()=>void handlePromoteAccessMember(member)} className="rounded border px-2 py-1 text-xs text-forest disabled:opacity-50">{roleBusyId===member.user_id?'प्रक्रिया…':activeAdminCount===1?'सह-Admin नियुक्त करा':'पदोन्नती विनंती'}</button>}
            {member.role==='admin' && member.is_active && member.user_id!==currentUserId && activeAdminCount>1 && <button type="button" disabled={!!roleBusyId} onClick={()=>void handleRequestAdminRemoval(member)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 disabled:opacity-50">{roleBusyId===member.user_id?'प्रक्रिया…':'Admin भूमिका बदल विनंती'}</button>}
            {member.role==='admin' && member.user_id===currentUserId && <span className="text-xs text-gray-400">आपले खाते</span>}
          </td><td className="p-2">{member.role==='member'&&<button onClick={()=>handleToggleAccess(member)} className={member.is_active?'text-red-700':'text-green-700'}>{member.is_active?'प्रवेश बंद करा':'प्रवेश सुरू करा'}</button>}</td>{isMainAdmin && <td className="p-2 whitespace-nowrap">{member.user_id!==currentUserId ? <button type="button" onClick={()=>openDeleteAccessModal(member)} className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"><Trash2 className="h-3.5 w-3.5"/><span>हटवा</span></button> : <span className="text-xs text-gray-400">-</span>}</td>}</tr>)}</tbody></table></div>}
          {adminApprovals.length>0 && (
            <div className="rounded-lg border border-amber-200 overflow-hidden mt-3">
              <button
                type="button"
                onClick={() => setApprovalsOpen((prev) => !prev)}
                aria-expanded={approvalsOpen}
                aria-controls="pending-admin-approvals-panel"
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-amber-50/40 hover:bg-amber-50 transition"
              >
                <span className="text-sm font-semibold text-gray-900">
                  प्रलंबित Admin मंजुरी ({adminApprovals.length})
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                    approvalsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {approvalsOpen && (
                <div id="pending-admin-approvals-panel" className="border-t border-amber-100 p-4 space-y-3 bg-white">
                  {adminApprovals.map(approval=>{
                    const target=accessMembers.find(member=>member.user_id===approval.target_user_id);
                    const requester=accessMembers.find(member=>member.user_id===approval.requested_by);
                    const actionLabel=approval.action_type==='PROMOTE_ADMIN'?'सदस्याला Admin करणे':'Admin भूमिका सदस्यात बदलणे';
                    const canReview=approval.requested_by!==currentUserId;
                    return <div key={approval.id} className="rounded-lg border p-3 space-y-2">
                      <div className="font-medium">{target?.full_name||target?.email||'वापरकर्ता'} — {actionLabel}</div>
                      <div className="text-xs text-gray-500">विनंतीकर्ता: {requester?.full_name||requester?.email||'Admin'} · {new Date(approval.created_at).toLocaleString('mr-IN')}</div>
                      {approval.reason&&<p className="text-sm text-gray-600">कारण: {approval.reason}</p>}
                      {canReview?<div className="flex flex-wrap gap-2"><button type="button" disabled={!!roleBusyId} onClick={()=>void handleAdminApproval(approval,true)} className="rounded bg-forest px-3 py-1.5 text-sm text-white hover:bg-amber-800 disabled:opacity-50">{roleBusyId===approval.id?'प्रक्रिया…':'मंजूर करा'}</button><button type="button" disabled={!!roleBusyId} onClick={()=>void handleAdminApproval(approval,false)} className="rounded border border-red-200 px-3 py-1.5 text-sm text-red-700 disabled:opacity-50">नाकारा</button></div>:<p className="text-xs text-amber-700">ही विनंती आपण केली आहे. दुसऱ्या सक्रिय Admin ची मंजुरी आवश्यक आहे.</p>}
                    </div>;
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="नाव, पद, मोबाईल, ईमेल किंवा पत्ता शोधा..."
            className="w-full pl-9 pr-3 py-2 border rounded-lg bg-white text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
          className="border rounded-lg px-3 py-2 bg-white text-sm"
          aria-label="स्थिती फिल्टर"
        >
          <option value="ALL">सर्व स्थिती ({counts.total})</option>
          <option value="ACTIVE">फक्त सक्रिय ({counts.active})</option>
          <option value="INACTIVE">फक्त निष्क्रिय ({counts.inactive})</option>
        </select>
      </div>

      {/* Members Table */}
      <div id="member-directory" className="bg-white rounded-xl border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? <div className="p-8 text-center text-gray-500">सभासद माहिती लोड होत आहे…</div> : filteredMembers.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              {members.length === 0
                ? 'अद्याप कोणतेही सभासद नोंदवलेले नाहीत. नवीन सभासद जोडण्यासाठी वरील बटण वापरा.'
                : 'शोध निकषांशी जुळणारा कोणताही सभासद सापडला नाही.'}
            </div>
          ) : (
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-xs">
                <tr>
                  <th className="p-3 text-left">नाव</th>
                  <th className="p-3 text-left">पद / भूमिका</th>
                  <th className="p-3 text-left">संपर्क</th>
                  <th className="p-3 text-left">पत्ता</th>
                  <th className="p-3 text-left">नोंदणी तारीख</th>
                  <th className="p-3 text-center">स्थिती</th>
                  {isAdmin && <th className="p-3 text-center">क्रिया</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredMembers.map((m) => (
                  <tr key={m.id} className={m.active ? 'hover:bg-gray-50/50' : 'bg-gray-50 text-gray-500'}>
                    <td className="p-3 font-medium text-gray-900">
                      <div>{m.name}</div>
                      {m.notes && <div className="text-xs text-gray-400 mt-0.5">{m.notes}</div>}
                    </td>
                    <td className="p-3 whitespace-nowrap">{m.role || 'सदस्य'}</td>
                    <td className="p-3">
                      {m.phone && <div>{m.phone}</div>}
                      {m.email && <div className="text-xs text-gray-500">{m.email}</div>}
                      {!m.phone && !m.email && <span className="text-gray-400">-</span>}
                    </td>
                    <td className="p-3 max-w-xs">{m.address || '-'}</td>
                    <td className="p-3 whitespace-nowrap">
                      {m.joinedDate
                        ? new Date(m.joinedDate).toLocaleDateString('mr-IN', { timeZone: 'UTC' })
                        : '-'}
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          m.active ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {m.active ? 'सक्रिय' : 'निष्क्रिय'}
                      </span>
                    </td>
                    {isAdmin && <td className="p-3 text-center whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openEditModal(m)}
                        className="inline-flex items-center px-2.5 py-1 bg-amber-100 text-amber-800 hover:bg-amber-200 rounded text-xs font-medium"
                      >
                        <Edit2 className="w-3 h-3 mr-1" />
                        संपादित करा
                      </button>
                      <button
                        onClick={() => handleToggleStatus(m)}
                        className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-medium ${
                          m.active
                            ? 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                            : 'bg-green-100 text-green-800 hover:bg-green-200'
                        }`}
                      >
                        {m.active ? (
                          <>
                            <UserX className="w-3 h-3 mr-1" />
                            निष्क्रिय करा
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3 mr-1" />
                            सक्रिय करा
                          </>
                        )}
                      </button>
                      {isMainAdmin && (
                        <button
                          type="button"
                          onClick={() => openDeleteDirectoryModal(m)}
                          className="inline-flex items-center px-2.5 py-1 bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 rounded text-xs font-medium"
                        >
                          <Trash2 className="w-3 h-3 mr-1" />
                          हटवा
                        </button>
                      )}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add / Edit Member Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingMember ? 'सभासद माहिती संपादित करा' : 'नवीन सभासद जोडा'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          {errors.length > 0 && (
            <div className="bg-red-100 text-red-800 p-2 rounded text-sm">
              <ul className="list-disc list-inside">
                {errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">पूर्ण नाव *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full border rounded px-2.5 py-1.5 text-sm"
              placeholder="उदा. श्री राजेश कुलकर्णी"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">पद / भूमिका</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full border rounded px-2.5 py-1.5 text-sm"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">नोंदणी तारीख (ऐच्छिक)</label>
              <input
                type="date"
                value={form.joinedDate}
                onChange={(e) => setForm({ ...form, joinedDate: e.target.value })}
                className="w-full border rounded px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">मोबाईल क्रमांक (ऐच्छिक)</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full border rounded px-2.5 py-1.5 text-sm"
                placeholder="उदा. 9876543210"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ईमेल पत्ता (ऐच्छिक)</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border rounded px-2.5 py-1.5 text-sm"
                placeholder="name@example.com"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">पत्ता (ऐच्छिक)</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full border rounded px-2.5 py-1.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">टीप (ऐच्छिक)</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full border rounded px-2.5 py-1.5 text-sm"
            />
          </div>

          <label className="inline-flex items-center text-sm">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="mr-2"
            />
            सक्रिय सभासद
          </label>

          <div className="flex justify-end space-x-2 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded text-sm hover:bg-gray-300"
            >
              रद्द करा
            </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-forest text-white rounded text-sm hover:bg-amber-800"
                    >
                      {editingMember ? 'अद्यतनित करा' : 'जतन करा'}
                    </button>
                  </div>
                </form>
              </Modal>

              {/* Main Admin Permanent Delete Confirmation Modal */}
              <Modal
                isOpen={Boolean(deleteTarget)}
                onClose={() => {
                  if (!deleteBusy) {
                    setDeleteTarget(null);
                    setDeleteError('');
                  }
                }}
                title={
                  deleteTarget?.kind === 'access'
                    ? 'ॲप सदस्य कायमचा हटवा'
                    : 'सभासद नोंदीतून कायमचा हटवा'
                }
              >
                {deleteTarget && (
                  <form onSubmit={handleConfirmDelete} className="space-y-4">
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                      {deleteTarget.kind === 'access' ? (
                        <>
                          <strong>{deleteTarget.member.full_name || deleteTarget.member.email}</strong> (
                          {deleteTarget.member.email}) यांचे मंडळ ॲप सदस्यत्व आणि त्यांचा सुरक्षा PIN कायमचा हटवला जाईल. जुन्या आर्थिक नोंदी व audit इतिहास सुरक्षित राहतील.
                </>
              ) : (
                <>
                  <strong>{deleteTarget.member.name}</strong> यांची नोंद सभासद निर्देशिकेतून कायमची हटवली जाईल. ही क्रिया मागे घेता येणार नाही.
                </>
              )}
            </div>

            {deleteError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800">
                {deleteError}
              </p>
            )}

            <div>
              <label htmlFor="delete-member-reason" className="block text-sm font-medium text-gray-700 mb-1">
                हटवण्याचे कारण (ऐच्छिक)
              </label>
              <input
                id="delete-member-reason"
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="उदा. सदस्यत्व समाप्त / चुकीची नोंद"
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                className="px-4 py-2 bg-gray-200 text-gray-800 rounded text-sm hover:bg-gray-300 disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={deleteBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 text-white rounded text-sm font-medium hover:bg-red-800 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deleteBusy ? 'हटवत आहे…' : 'कायमचा हटवा'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default Members;
