import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Users, Mail, Copy, Ban } from 'lucide-react';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { createCloudInvitation, listCloudInvitations, revokeCloudInvitation, type CloudInvitation } from '../services/cloudInvitationService';
import { usePinVerification } from '../contexts/PinVerificationContext';
import { UserAccountsPanel } from '../components/UserAccountsPanel';
import { CollapsibleSection } from '../components/common/CollapsibleSection';

type MembersSectionKey = 'accounts' | 'invite';

const Members: React.FC = () => {
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSubAdmin, setIsSubAdmin] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [invitations, setInvitations] = useState<CloudInvitation[]>([]);
  const [activeSection, setActiveSection] = useState<MembersSectionKey | null>('accounts');
  const { requirePin } = usePinVerification();

  const toggleSection = (section: MembersSectionKey) => {
    setActiveSection((prev) => (prev === section ? null : section));
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    getActiveMandalContext()
      .then(async (context) => {
        if (!active) return;
        setIsAdmin(context.role === 'admin');
        setIsSubAdmin(context.role === 'sub_admin');
        if (context.role === 'admin') {
          const rows = await listCloudInvitations();
          if (active) {
            setInvitations(rows);
          }
        }
      })
      .catch(() => {
        if (active) {
          setIsAdmin(false);
          setIsSubAdmin(false);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace(/^#/, '');
    if (id === 'invite' || id === 'invite-member') {
      setActiveSection('invite');
    } else if (id === 'user-accounts') {
      setActiveSection('accounts');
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
    setInviteBusy(true);
    setInviteMessage('');
    setInviteLink('');
    try {
      const result = await createCloudInvitation(inviteEmail);
      setInviteLink(result.url);
      setInviteEmail('');
      setInviteMessage('आमंत्रण तयार झाले. खालील लिंक संबंधित ईमेल पत्त्यावर सुरक्षितपणे पाठवा. लिंक ७ दिवस वैध आहे.');
      setInvitations(await listCloudInvitations());
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : 'आमंत्रण तयार करता आले नाही.');
    } finally {
      setInviteBusy(false);
    }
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

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b">
        <h2 className="page-title text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 sm:w-6 sm:h-6 text-forest shrink-0" />
          <span>सभासद व्यवस्थापन</span>
        </h2>
        <p className="body-copy text-gray-500 mt-1">
          {isSubAdmin
            ? 'खालील विभागावर क्लिक करून User Accounts व्यवस्थापित करा.'
            : 'खालीलपैकी आवश्यक विभागावर क्लिक करून व्यवस्थापन उघडा.'}
        </p>
      </div>

      <CollapsibleSection
        id="user-accounts"
        title="User Accounts"
        subtitle="ॲपवर नोंदणी केलेली सर्व खाती व Designation व्यवस्थापन"
        icon={<Users className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeSection === 'accounts'}
        onToggle={() => toggleSection('accounts')}
      >
        <UserAccountsPanel embedded />
      </CollapsibleSection>

      {isAdmin && (
        <CollapsibleSection
          id="invite-member"
          title="ॲप प्रवेशासाठी सदस्य आमंत्रित करा"
          subtitle="नवीन सदस्य आमंत्रण लिंक तयार करा व प्रलंबित आमंत्रणे पहा."
          icon={<Mail className="h-5 w-5 text-forest shrink-0" />}
          isOpen={activeSection === 'invite'}
          onToggle={() => toggleSection('invite')}
        >
          <div className="space-y-4">
            <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="सदस्याचा ईमेल पत्ता"
                className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"
              />
              <button
                disabled={inviteBusy}
                className="rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 transition disabled:opacity-50"
              >
                {inviteBusy ? 'तयार होत आहे…' : 'Invitation तयार करा'}
              </button>
            </form>
            {inviteMessage && (
              <p role="status" className="text-sm text-gray-700">
                {inviteMessage}
              </p>
            )}
            {inviteLink && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input readOnly value={inviteLink} className="min-w-0 flex-1 rounded border bg-gray-50 px-3 py-2 text-xs" />
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(inviteLink)}
                  className="inline-flex items-center justify-center gap-2 rounded border px-3 py-2 text-sm hover:bg-gray-50"
                >
                  <Copy className="h-4 w-4" />
                  लिंक कॉपी
                </button>
              </div>
            )}
            {invitations.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-gray-500">
                      <th className="p-2">ईमेल</th>
                      <th className="p-2">स्थिती</th>
                      <th className="p-2">वैधता</th>
                      <th className="p-2">क्रिया</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invitations.map((inv) => {
                      const status = inv.used
                        ? 'स्वीकारले'
                        : inv.revoked_at
                        ? 'रद्द'
                        : new Date(inv.expires_at) <= new Date()
                        ? 'कालबाह्य'
                        : 'प्रलंबित';
                      return (
                        <tr key={inv.id} className="border-b">
                          <td className="p-2">{inv.email}</td>
                          <td className="p-2">{status}</td>
                          <td className="p-2">{new Date(inv.expires_at).toLocaleString('mr-IN')}</td>
                          <td className="p-2">
                            {status === 'प्रलंबित' && (
                              <button
                                onClick={() => handleRevokeInvite(inv.id)}
                                className="inline-flex items-center gap-1 text-red-700"
                              >
                                <Ban className="h-4 w-4" />
                                रद्द
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}
    </div>
  );
};

export default Members;
