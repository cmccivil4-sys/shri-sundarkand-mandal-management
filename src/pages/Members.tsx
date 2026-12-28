import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Users, Mail, Copy, Check, Ban, RefreshCw, AlertTriangle, BookUser, Cake, FileText, ArrowRight } from 'lucide-react';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import {
  createCloudInvitation,
  listCloudInvitations,
  revokeCloudInvitation,
  type CloudInvitation,
} from '../services/cloudInvitationService';
import { listCloudMembers } from '../services/cloudDirectoryService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../services/cloudSettingsService';
import { usePinVerification } from '../contexts/PinVerificationContext';
import { UserAccountsPanel } from '../components/UserAccountsPanel';
import { MemberDirectoryPanel } from '../components/members/MemberDirectoryPanel';
import { BirthdayListPanel } from '../components/members/BirthdayListPanel';
import { SectionOverviewCard, SectionPageFrame, type SectionPageTabItem } from '../components/common/SectionPageView';
import type { MandalSettings, Member } from '../types/Transaction';
import {
  getInvitationStatusBadgeClass,
  getInvitationStatusLabel,
  INVITATION_VALIDITY_DAYS,
  validateInvitationEmail,
} from '../utils/invitations';

type MembersSectionKey = 'accounts' | 'directory' | 'birthdays' | 'invite' | 'settings';
type InviteNotice = { type: 'ok' | 'err' | 'warn'; text: string };

const isMembersSectionKey = (v: string | null): v is MembersSectionKey =>
  v === 'accounts' || v === 'directory' || v === 'birthdays' || v === 'invite' || v === 'settings';

async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback for restricted iframes/WebViews.
    }
  }
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(el);
  if (!ok) {
    throw new Error('Clipboard copy failed');
  }
}

const Members: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSubAdmin, setIsSubAdmin] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const [inviteLink, setInviteLink] = useState('');
  const [inviteCreatedForEmail, setInviteCreatedForEmail] = useState('');
  const [inviteIsLocalOrigin, setInviteIsLocalOrigin] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [invitations, setInvitations] = useState<CloudInvitation[]>([]);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [invitationsError, setInvitationsError] = useState('');
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [directoryMembers, setDirectoryMembers] = useState<Member[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState('');
  const [mandalSettings, setMandalSettings] = useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const copiedTimerRef = useRef<number | null>(null);
  const { requirePin } = usePinVerification();

  const rawSection = searchParams.get('section');
  const activeSection: MembersSectionKey | null = isMembersSectionKey(rawSection) ? rawSection : null;

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const openSection = useCallback((section: MembersSectionKey | null, replace = false) => {
    const next = new URLSearchParams(searchParams);
    if (section) next.set('section', section);
    else next.delete('section');
    const searchString = next.toString();
    navigate(
      {
        pathname: location.pathname,
        search: searchString ? `?${searchString}` : '',
        hash: '',
      },
      { replace }
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname, navigate, searchParams]);

  const refreshDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    setDirectoryError('');
    try {
      const list = await listCloudMembers();
      setDirectoryMembers(list);
    } catch (error) {
      setDirectoryError(
        error instanceof Error ? error.message : 'सभासद निर्देशिका लोड करता आली नाही.'
      );
    } finally {
      setDirectoryLoading(false);
    }
  }, []);

  const refreshInvitations = useCallback(async () => {
    setInvitationsLoading(true);
    setInvitationsError('');
    try {
      const rows = await listCloudInvitations();
      setInvitations(rows);
    } catch (error) {
      setInvitationsError(
        error instanceof Error ? error.message : 'आमंत्रण यादी लोड करता आली नाही.'
      );
    } finally {
      setInvitationsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getActiveMandalContext()
      .then(async (context) => {
        if (!active) return;
        const admin = context.role === 'admin';
        setIsAdmin(admin);
        setIsSubAdmin(context.role === 'sub_admin');
        if (admin || context.role === 'sub_admin') {
          void refreshDirectory();
          getCloudSettings()
            .then((s) => {
              if (active) setMandalSettings(s);
            })
            .catch(() => {
              // Non-fatal preview fallback.
            });
        }
        if (admin) {
          setInvitationsLoading(true);
          setInvitationsError('');
          try {
            const rows = await listCloudInvitations();
            if (active) setInvitations(rows);
          } catch (error) {
            if (active) {
              setInvitationsError(
                error instanceof Error ? error.message : 'आमंत्रण यादी लोड करता आली नाही.'
              );
            }
          } finally {
            if (active) setInvitationsLoading(false);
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
  }, [refreshDirectory]);

  useEffect(() => {
    if (loading || !location.hash) return;
    const id = location.hash.replace(/^#/, '');
    if (id === 'invite' || id === 'invite-member') {
      openSection(isAdmin ? 'invite' : null, true);
    } else if (id === 'user-accounts') {
      openSection('accounts', true);
    } else if (id === 'member-directory') {
      openSection('directory', true);
    } else if (id === 'member-birthdays') {
      openSection('birthdays', true);
    }
  }, [location.hash, isAdmin, loading, openSection]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inviteBusy) return;

    const validationError = validateInvitationEmail(inviteEmail);
    if (validationError) {
      setInviteNotice({ type: 'err', text: validationError });
      return;
    }

    const pinOk = await requirePin({ actionLabel: 'नवीन सदस्य आमंत्रण तयार करा' });
    if (!pinOk) return;

    setInviteBusy(true);
    setInviteNotice(null);
    setInviteLink('');
    setInviteCreatedForEmail('');
    setInviteIsLocalOrigin(false);
    setInviteCopied(false);
    setCopyError('');

    try {
      const result = await createCloudInvitation(inviteEmail);
      setInviteLink(result.url);
      setInviteCreatedForEmail(result.email);
      setInviteIsLocalOrigin(result.isLocalOrigin);
      setInviteEmail('');
      setInviteNotice({
        type: 'ok',
        text: `आमंत्रण तयार झाले. खालील लिंक ${result.email} वर सुरक्षितपणे पाठवा. लिंक ${INVITATION_VALIDITY_DAYS} दिवस वैध आहे.`,
      });
      await refreshInvitations();
    } catch (error) {
      setInviteNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'आमंत्रण तयार करता आले नाही.',
      });
    } finally {
      setInviteBusy(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteLink) return;
    setCopyError('');
    try {
      await copyTextToClipboard(inviteLink);
      setInviteCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setInviteCopied(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch {
      setCopyError('लिंक कॉपी करता आली नाही. कृपया वरील बॉक्समधील लिंक मॅन्युअली कॉपी करा.');
    }
  };

  const handleRevokeInvite = async (id: string) => {
    if (revokingId) return;
    const pinOk = await requirePin({ actionLabel: 'सदस्य आमंत्रण रद्द करा' });
    if (!pinOk) return;
    setRevokingId(id);
    setInviteNotice(null);
    try {
      await revokeCloudInvitation(id);
      setInviteNotice({ type: 'ok', text: 'आमंत्रण रद्द केले.' });
      await refreshInvitations();
    } catch (error) {
      setInviteNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'आमंत्रण रद्द करता आले नाही.',
      });
    } finally {
      setRevokingId(null);
    }
  };

  const membersTabs: SectionPageTabItem<MembersSectionKey>[] = [
    { key: 'accounts', label: 'User Accounts' },
    ...(isAdmin ? [{ key: 'invite' as const, label: 'आमंत्रण', count: invitations.length }] : []),
    { key: 'directory', label: 'सभासद निर्देशिका', count: directoryMembers.length },
    { key: 'birthdays', label: 'वाढदिवस' },
    { key: 'settings', label: 'मंडळ सेटिंग्ज' },
  ];

  const resolvedSection: MembersSectionKey | null =
    activeSection === 'invite' && !isAdmin ? null : activeSection;

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b">
        <h2 className="page-title text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 sm:w-6 sm:h-6 text-forest shrink-0" />
          <span>सभासद व्यवस्थापन</span>
        </h2>
        <p className="body-copy text-gray-500 mt-1">
          {isSubAdmin
            ? 'खालील विभागावर क्लिक करून स्वतंत्र पानावर व्यवस्थापित करा.'
            : 'खालीलपैकी आवश्यक विभागावर क्लिक करून व्यवस्थापन स्वतंत्र पानावर उघडा.'}
        </p>
      </div>

      {resolvedSection === 'accounts' ? (
        <SectionPageFrame
          id="user-accounts"
          parentLabel="सभासद व्यवस्थापन"
          activeKey="accounts"
          activeLabel="User Accounts"
          activeSubtitle="ॲपवर नोंदणी केलेली सर्व खाती व Designation व्यवस्थापन"
          activeIcon={<Users className="w-5 h-5 text-forest shrink-0" />}
          tabs={membersTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <UserAccountsPanel
            embedded
            actorRole={isAdmin ? 'admin' : isSubAdmin ? 'sub_admin' : undefined}
          />
        </SectionPageFrame>
      ) : resolvedSection === 'invite' && isAdmin ? (
        <SectionPageFrame
          id="invite-member"
          parentLabel="सभासद व्यवस्थापन"
          activeKey="invite"
          activeLabel="ॲप प्रवेशासाठी सदस्य आमंत्रित करा"
          activeSubtitle="नवीन सदस्य आमंत्रण लिंक तयार करा व प्रलंबित आमंत्रणे पहा."
          activeCount={invitations.length}
          activeIcon={<Mail className="h-5 w-5 text-forest shrink-0" />}
          tabs={membersTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <div className="space-y-4">
            <form noValidate onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="सदस्याचा ईमेल पत्ता"
                aria-label="सदस्याचा ईमेल पत्ता"
                autoComplete="email"
                className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gold"
              />
              <button
                type="submit"
                disabled={inviteBusy}
                className="rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 transition disabled:opacity-50"
              >
                {inviteBusy ? 'तयार होत आहे…' : 'Invitation तयार करा'}
              </button>
            </form>

            {inviteNotice && (
              <div
                role={inviteNotice.type === 'err' ? 'alert' : 'status'}
                className={`rounded-lg border px-3 py-2 text-sm break-words ${
                  inviteNotice.type === 'err'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : inviteNotice.type === 'warn'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {inviteNotice.text}
              </div>
            )}

            {inviteLink && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                {inviteCreatedForEmail && (
                  <p className="text-xs font-medium text-emerald-900">
                    आमंत्रित ईमेल: {inviteCreatedForEmail}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    readOnly
                    value={inviteLink}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="तयार झालेली आमंत्रण लिंक"
                    className="min-w-0 flex-1 rounded border bg-white px-3 py-2 text-xs text-gray-800"
                  />
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="inline-flex items-center justify-center gap-2 rounded border border-emerald-300 bg-white px-3 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-50 transition"
                  >
                    {inviteCopied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
                    {inviteCopied ? 'कॉपी झाले' : 'लिंक कॉपी'}
                  </button>
                </div>
                {copyError && (
                  <p role="alert" className="text-xs text-red-700">
                    {copyError}
                  </p>
                )}
                {inviteIsLocalOrigin && (
                  <p className="flex items-start gap-1.5 text-xs text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      ही लिंक स्थानिक (localhost) पत्त्यावर तयार झाली आहे. इतर सदस्यांना पाठवण्यासाठी ॲपच्या सार्वजनिक वेब आवृत्तीवरून लिंक तयार करा.
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-700">आमंत्रण इतिहास</h3>
                <button
                  type="button"
                  onClick={() => void refreshInvitations()}
                  disabled={invitationsLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${invitationsLoading ? 'animate-spin' : ''}`} />
                  रीफ्रेश
                </button>
              </div>

              {invitationsError && (
                <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 break-words">
                  {invitationsError}
                </div>
              )}

              {invitationsLoading && invitations.length === 0 ? (
                <p className="text-sm text-gray-500 py-2">आमंत्रण यादी लोड होत आहे…</p>
              ) : invitations.length === 0 ? (
                !invitationsError && (
                  <p className="text-sm text-gray-500 py-2">अद्याप कोणतेही आमंत्रण तयार केलेले नाही.</p>
                )
              ) : (
                <>
                  <div className="sm:hidden space-y-2.5">
                    {invitations.map((inv) => {
                      const status = getInvitationStatusLabel(inv);
                      return (
                        <div key={inv.id} className="rounded-lg border border-gray-200 bg-white p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 flex-1 text-sm font-medium text-gray-800 break-words">
                              {inv.email}
                            </p>
                            <span
                              className={`shrink-0 inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${getInvitationStatusBadgeClass(status)}`}
                            >
                              {status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                            <span>वैधता: {new Date(inv.expires_at).toLocaleString('mr-IN')}</span>
                            {status === 'प्रलंबित' && (
                              <button
                                type="button"
                                disabled={revokingId === inv.id}
                                onClick={() => void handleRevokeInvite(inv.id)}
                                className="inline-flex items-center gap-1 font-medium text-red-700 hover:text-red-900 disabled:opacity-50"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                {revokingId === inv.id ? 'रद्द होत आहे…' : 'रद्द'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden sm:block overflow-x-auto">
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
                          const status = getInvitationStatusLabel(inv);
                          return (
                            <tr key={inv.id} className="border-b">
                              <td className="p-2 break-words">{inv.email}</td>
                              <td className="p-2 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${getInvitationStatusBadgeClass(status)}`}
                                >
                                  {status}
                                </span>
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                {new Date(inv.expires_at).toLocaleString('mr-IN')}
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                {status === 'प्रलंबित' && (
                                  <button
                                    type="button"
                                    disabled={revokingId === inv.id}
                                    onClick={() => void handleRevokeInvite(inv.id)}
                                    className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 disabled:opacity-50"
                                  >
                                    <Ban className="h-4 w-4" />
                                    {revokingId === inv.id ? 'रद्द होत आहे…' : 'रद्द'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </SectionPageFrame>
      ) : resolvedSection === 'directory' ? (
        <SectionPageFrame
          id="member-directory"
          parentLabel="सभासद व्यवस्थापन"
          activeKey="directory"
          activeLabel="सभासद निर्देशिका (Member Directory)"
          activeSubtitle="मंडळातील सभासदांची नावे, संपर्क, पदे आणि स्थिती व्यवस्थापित करा."
          activeCount={directoryMembers.length}
          activeIcon={<BookUser className="h-5 w-5 text-forest shrink-0" />}
          tabs={membersTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <MemberDirectoryPanel
            members={directoryMembers}
            loading={directoryLoading}
            error={directoryError}
            canManage={isAdmin || isSubAdmin}
            canDelete={isAdmin}
            onRefresh={refreshDirectory}
          />
        </SectionPageFrame>
      ) : resolvedSection === 'birthdays' ? (
        <SectionPageFrame
          id="member-birthdays"
          parentLabel="सभासद व्यवस्थापन"
          activeKey="birthdays"
          activeLabel="आगामी वाढदिवस यादी"
          activeSubtitle="सक्रिय सभासदांचे आजचे व आगामी वाढदिवस."
          activeIcon={<Cake className="h-5 w-5 text-amber-700 shrink-0" />}
          tabs={membersTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <BirthdayListPanel members={directoryMembers} />
        </SectionPageFrame>
      ) : resolvedSection === 'settings' ? (
        <SectionPageFrame
          id="mandal-report-summary-settings"
          parentLabel="सभासद व्यवस्थापन"
          activeKey="settings"
          activeLabel="मंडळ व अहवाल सेटिंग्ज"
          activeSubtitle="मंडळाचे नाव, डीफॉल्ट पेमेंट मोड, खाते प्रकार व अहवाल पर्याय."
          activeIcon={<FileText className="h-5 w-5 text-forest shrink-0" />}
          tabs={membersTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <div className="space-y-3 text-sm text-gray-700">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-gold-light/70 bg-cream/60 p-4">
              <div>
                <p className="text-xs text-gray-500">मंडळाचे नाव</p>
                <p className="font-semibold text-maroon">{mandalSettings.mandalName}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">नोंदणी क्रमांक</p>
                <p className="font-medium">{mandalSettings.registrationNumber || 'नोंदवलेले नाही'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">डीफॉल्ट पेमेंट मोड</p>
                <p className="font-medium">{mandalSettings.defaultPaymentMode}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">अहवाल पेमेंट विभागणी</p>
                <p className="font-medium">
                  {mandalSettings.includePaymentBreakdownInExport ? 'समाविष्ट' : 'बंद'}
                </p>
              </div>
            </div>
            <Link
              to="/settings"
              className="inline-flex items-center gap-2 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] transition"
            >
              <span>{isAdmin ? 'Settings मध्ये संपादित करा' : 'Settings मध्ये पहा'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </SectionPageFrame>
      ) : (
        <div className="space-y-3">
          <SectionOverviewCard
            id="user-accounts"
            title="User Accounts"
            subtitle="ॲपवर नोंदणी केलेली सर्व खाती व Designation व्यवस्थापन"
            icon={<Users className="w-5 h-5 text-forest shrink-0" />}
            onClick={() => openSection('accounts')}
          />
          {isAdmin && (
            <SectionOverviewCard
              id="invite-member"
              title="ॲप प्रवेशासाठी सदस्य आमंत्रित करा"
              subtitle="नवीन सदस्य आमंत्रण लिंक तयार करा व प्रलंबित आमंत्रणे पहा."
              count={invitations.length}
              icon={<Mail className="h-5 w-5 text-forest shrink-0" />}
              onClick={() => openSection('invite')}
            />
          )}
          <SectionOverviewCard
            id="member-directory"
            title="सभासद निर्देशिका (Member Directory)"
            subtitle="मंडळातील सभासदांची नावे, संपर्क, पदे आणि स्थिती व्यवस्थापित करा."
            count={directoryMembers.length}
            icon={<BookUser className="h-5 w-5 text-forest shrink-0" />}
            onClick={() => openSection('directory')}
          />
          <SectionOverviewCard
            id="member-birthdays"
            title="आगामी वाढदिवस यादी"
            subtitle="सक्रिय सभासदांचे आजचे व आगामी वाढदिवस."
            icon={<Cake className="h-5 w-5 text-amber-700 shrink-0" />}
            iconBoxClassName="border-amber-200 bg-amber-50"
            onClick={() => openSection('birthdays')}
          />
          <SectionOverviewCard
            id="mandal-report-summary-settings"
            title="मंडळ व अहवाल सेटिंग्ज"
            subtitle="मंडळाचे नाव, डीफॉल्ट पेमेंट मोड, खाते प्रकार व अहवाल पर्याय."
            icon={<FileText className="h-5 w-5 text-forest shrink-0" />}
            onClick={() => openSection('settings')}
          />
        </div>
      )}
    </div>
  );
};

export default Members;
