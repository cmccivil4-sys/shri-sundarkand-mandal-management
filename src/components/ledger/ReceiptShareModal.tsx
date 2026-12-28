import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, MessageSquare, Share2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useLanguage } from '../../contexts/LanguageContext';
import { listCloudMembers } from '../../services/cloudDirectoryService';
import { listCloudPrograms } from '../../services/cloudProgramService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../../services/cloudSettingsService';
import type { LedgerRow } from '../../services/supabaseLedgerService';
import type { MandalSettings, Member, Program } from '../../types/Transaction';
import {
  buildSmsUrl,
  buildWhatsAppUrl,
  canShareOfficialReceipt,
  formatReceiptMessage,
  normalizePhoneForMessaging,
  getEmailShareUrl,
  isValidEmail,
} from '../../utils/receiptShare';

interface ReceiptShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  row: LedgerRow | null;
  settings?: MandalSettings;
  programs?: Program[];
}

export const ReceiptShareModal: React.FC<ReceiptShareModalProps> = ({
  isOpen,
  onClose,
  row,
  settings: initialSettings,
  programs: initialPrograms,
}) => {
  const { t } = useLanguage();
  const [phone, setPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [settings, setSettings] = useState<MandalSettings>(initialSettings ?? CLOUD_DEFAULT_SETTINGS);
  const [programs, setPrograms] = useState<Program[]>(initialPrograms ?? []);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState('');

  useEffect(() => {
    if (initialSettings) setSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    if (initialPrograms) setPrograms(initialPrograms);
  }, [initialPrograms]);

  useEffect(() => {
    if (!isOpen || !row) return;
    setPhone('');
    setRecipientName(row.tx_type === 'INCOME' ? row.payer ?? '' : row.vendor ?? '');
    setEmail('');
    setSelectedMemberId('');
    setCopied(false);
    setShareError('');

    let active = true;
    void listCloudMembers()
      .then((rows) => {
        if (active) setMembers(rows.filter((m) => m.active && (!!m.phone?.trim() || !!m.email?.trim())));
      })
      .catch(() => {
        if (active) setMembers([]);
      });

    if (!initialSettings) {
      void getCloudSettings()
        .then((s) => {
          if (active) setSettings(s);
        })
        .catch(() => {
          if (active) setSettings(CLOUD_DEFAULT_SETTINGS);
        });
    }

    if (!initialPrograms) {
      void listCloudPrograms()
        .then((p) => {
          if (active) setPrograms(p);
        })
        .catch(() => {
          if (active) setPrograms([]);
        });
    }

    return () => {
      active = false;
    };
  }, [isOpen, row?.id, initialSettings, initialPrograms]);

  const phoneCheck = useMemo(() => normalizePhoneForMessaging(phone), [phone]);

  const receiptText = useMemo(() => {
    if (!row) return '';
    return formatReceiptMessage({ row, settings, programs, recipientName });
  }, [row, settings, programs, recipientName]);

  const whatsAppUrl = useMemo(() => buildWhatsAppUrl(receiptText, phone), [receiptText, phone]);
  const smsUrl = useMemo(() => buildSmsUrl(receiptText, phone), [receiptText, phone]);
  const emailValid = isValidEmail(email);
  const emailUrl = useMemo(
    () => getEmailShareUrl(email, row?.tx_type === 'INCOME' ? 'जमा पावती' : 'खर्च पावती', receiptText),
    [email, receiptText, row?.tx_type]
  );

  if (!row) return null;

  const eligible = canShareOfficialReceipt(row);
  const canUseWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleMemberSelect = (memberId: string) => {
    setSelectedMemberId(memberId);
    if (!memberId) return;
    const found = members.find((m) => m.id === memberId);
    setRecipientName(found?.name ?? '');
    setPhone(found?.phone ?? '');
    setEmail(found?.email ?? '');
  };

  const handleCopy = async () => {
    setShareError('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(receiptText);
      } else {
        const el = document.createElement('textarea');
        el.value = receiptText;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareError('मजकूर कॉपी करता आला नाही. कृपया वरील पावती मजकूर मॅन्युअली निवडा.');
    }
  };

  const handleNativeShare = async () => {
    if (!canUseWebShare) return;
    setShareError('');
    try {
      await navigator.share({
        title: row.tx_type === 'INCOME' ? 'जमा पावती' : 'खर्च पावती',
        text: receiptText,
      });
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      setShareError('या डिव्हाइसवर थेट शेअर करता आले नाही. कृपया WhatsApp, SMS किंवा कॉपी पर्याय वापरा.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={row.tx_type === 'INCOME' ? 'जमा पावती पाठवा (WhatsApp / SMS)' : 'खर्च पावती पाठवा (WhatsApp / SMS)'}
    >
      {!eligible ? (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {row.cancelled
            ? 'रद्द केलेल्या व्यवहाराची अधिकृत पावती शेअर करता येत नाही.'
            : row.approval_status === 'REJECTED'
            ? 'नामंजूर केलेल्या खर्चाची अधिकृत पावती शेअर करता येत नाही.'
            : 'हा खर्च सध्या मंजुरीसाठी प्रलंबित आहे. प्रशासकाच्या मंजुरीनंतरच अधिकृत पावती शेअर करता येईल.'}
        </div>
      ) : (
        <div className="space-y-4">
          {members.length > 0 && (
            <div>
              <label htmlFor="receipt-member-select" className="block text-xs font-medium text-gray-700 mb-1">
                मंडळातील संपर्क निवडा (मोबाईल / ईमेल)
              </label>
              <select
                id="receipt-member-select"
                value={selectedMemberId}
                onChange={(e) => handleMemberSelect(e.target.value)}
                className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
              >
                <option value="">-- मॅन्युअल क्रमांक टाका किंवा संपर्क अॅपमध्ये निवडा --</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id} data-no-translate>
                    {m.name} ({m.phone?.trim() || t('मोबाईल नाही')}{m.email?.trim() ? ` · ${m.email}` : ' · ' + t('ईमेल नाही')})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="receipt-recipient-name" className="block text-xs font-medium text-gray-700 mb-1">
              प्राप्तकर्त्याचे नाव
            </label>
            <input
              id="receipt-recipient-name"
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="व्यक्तीचे नाव"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="receipt-phone-input" className="block text-xs font-medium text-gray-700 mb-1">
              प्राप्तकर्ता मोबाईल क्रमांक (आवश्यक)
            </label>
            <input
              id="receipt-phone-input"
              type="tel"
              value={phone}
              onChange={(e) => {
                setSelectedMemberId('');
                setPhone(e.target.value);
              }}
              placeholder="उदा. 9876543210 किंवा +919876543210"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
            {!phoneCheck.valid ? (
              <p className="mt-1 text-xs text-red-600">{phoneCheck.error}</p>
            ) : phoneCheck.smsTarget ? (
              <p className="mt-1 text-xs text-green-700">लक्ष्य क्रमांक: {phoneCheck.smsTarget}</p>
            ) : (
              <p className="mt-1 text-xs text-gray-500">
                WhatsApp किंवा SMS साठी वैध मोबाईल क्रमांक आवश्यक आहे.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="receipt-email-input" className="block text-xs font-medium text-gray-700 mb-1">
              प्राप्तकर्त्याचा ईमेल पत्ता (ऐच्छिक)
            </label>
            <input
              id="receipt-email-input"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="उदा. member@example.com"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
            {email.trim() && !emailValid && (
              <p className="mt-1 text-xs text-red-600">कृपया वैध ईमेल पत्ता टाका.</p>
            )}
          </div>

          <div>
            <p className="text-xs font-medium text-gray-700 mb-1">पावती पूर्वदृश्य (Message Preview)</p>
            <div data-no-translate className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-gray-800 whitespace-pre-wrap leading-relaxed select-all">
              {receiptText}
            </div>
          </div>

          {shareError && (
            <p role="alert" className="rounded bg-red-50 border border-red-200 p-2 text-xs text-red-700">
              {shareError}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={phoneCheck.valid ? whatsAppUrl : '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (!phoneCheck.valid) e.preventDefault();
              }}
              aria-disabled={!phoneCheck.valid}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-white transition ${
                phoneCheck.valid
                  ? 'bg-green-600 hover:bg-green-700'
                  : 'bg-green-300 cursor-not-allowed'
              }`}
            >
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp वर पाठवा</span>
            </a>

            <a
              href={phoneCheck.valid ? smsUrl : '#'}
              onClick={(e) => {
                if (!phoneCheck.valid) e.preventDefault();
              }}
              aria-disabled={!phoneCheck.valid}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-white transition ${
                phoneCheck.valid
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-blue-300 cursor-not-allowed'
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              <span>SMS / Text अॅप</span>
            </a>

            <a
              href={emailValid ? emailUrl : '#'}
              onClick={(e) => { if (!emailValid) e.preventDefault(); }}
              aria-disabled={!emailValid}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-white transition ${emailValid ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-indigo-300 cursor-not-allowed'}`}
            >
              <Mail className="h-4 w-4" />
              <span>Email अॅप</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
            >
              {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'कॉपी झाले!' : 'मजकूर कॉपी करा'}</span>
            </button>

            {canUseWebShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 transition"
              >
                <Share2 className="h-4 w-4" />
                <span>इतर अॅप (Share)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};
