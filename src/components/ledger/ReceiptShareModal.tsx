import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../common/Modal';
import { listCloudMembers } from '../../services/cloudDirectoryService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../../services/cloudSettingsService';
import type { Member } from '../../types/Transaction';
import type { LedgerRow } from '../../services/supabaseLedgerService';
import { buildMarathiReceipt, getEmailShareUrl, getSmsShareUrl, getWhatsAppShareUrl, normalizeIndianMobile, isValidEmail, type ReceiptKind } from '../../utils/receiptShare';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  row: LedgerRow;
  kind: ReceiptKind;
}
export const ReceiptShareModal: React.FC<Props> = ({ isOpen, onClose, row, kind }) => {
  const [members, setMembers] = useState<Member[]>([]);
  const [mandalName, setMandalName] = useState(CLOUD_DEFAULT_SETTINGS.mandalName);
  const [selectedMember, setSelectedMember] = useState('');
  const [recipientName, setRecipientName] = useState(kind === 'INCOME' ? row.payer || '' : row.vendor || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setError('');
    setNotice('');
    setPhone('');
    setEmail('');
    setSelectedMember('');
    setRecipientName(kind === 'INCOME' ? row.payer || '' : row.vendor || '');
    Promise.all([listCloudMembers(), getCloudSettings()]).then(([directory, settings]) => {
      if (!active) return;
      setMembers(directory.filter(member => member.active));
      setMandalName(settings.mandalName || CLOUD_DEFAULT_SETTINGS.mandalName);
    }).catch(() => {
      if (active) setError('संपर्क यादी किंवा मंडळाची माहिती लोड करता आली नाही. मोबाईल क्रमांक स्वतः टाकू शकता.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen]);

  const message = useMemo(() => buildMarathiReceipt(row, kind, mandalName, recipientName), [row, kind, mandalName, recipientName]);
  const normalizedPhone = normalizeIndianMobile(phone);
  const validEmail = isValidEmail(email);
  const openEmail = () => {
    if (!validEmail) return;
    window.location.href = getEmailShareUrl(email.trim(), kind === 'INCOME' ? 'जमा पावती' : 'खर्च पावती', message);
    setNotice('ईमेल अॅप उघडण्याचा प्रयत्न केला आहे. पाठवण्यापूर्वी पावती तपासा.');
  };
  const chooseMember = (id: string) => {
    setSelectedMember(id);
    const member = members.find(item => item.id === id);
    setPhone(member?.phone || '');
    setEmail(member?.email || '');
    if (member?.name) setRecipientName(member.name);
    setNotice('');
  };
  const openShare = (url: string, label: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    setNotice(`${label} उघडले आहे. संदेश पाठवण्यापूर्वी तपासा; पाठवला गेल्याची पुष्टी येथे मिळत नाही.`);
  };
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setNotice('पावतीचा मजकूर कॉपी झाला.');
    } catch {
      setError('कॉपी करता आली नाही. मजकूर निवडून स्वतः कॉपी करा.');
    }
  };
  const nativeShare = async () => {
    if (!navigator.share) { setError('या डिव्हाइसवर Native Share उपलब्ध नाही. WhatsApp किंवा SMS वापरा.'); return; }
    try {
      await navigator.share({ title: kind === 'INCOME' ? 'जमा पावती' : 'खर्च पावती', text: message });
      setNotice('Share शीट उघडली. वितरणाची पुष्टी उपलब्ध नाही.');
    } catch (e) {
      if (e instanceof Error && e.name !== 'AbortError') setError('Share करता आले नाही.');
    }
  };

  return <Modal isOpen={isOpen} onClose={onClose} title={kind === 'INCOME' ? 'जमा पावती पाठवा' : 'खर्च पावती पाठवा'}>
    <div className="space-y-3">
      <p className="text-sm text-gray-600">संदेश WhatsApp/SMS मध्ये उघडेल. पाठवण्यापूर्वी तपासा. प्रणाली संदेश पाठवला किंवा प्राप्त झाला असे दर्शवत नाही.</p>
      <label className="block text-sm">मंडळातील संपर्क निवडा
        <select value={selectedMember} onChange={e => chooseMember(e.target.value)} className="mt-1 w-full border rounded px-2 py-2">
          <option value="">-- संपर्क निवडा किंवा खाली क्रमांक टाका --</option>
          {members.map(member => <option key={member.id} value={member.id}>{member.name}{member.phone ? ` — ${member.phone}` : ' — मोबाईल नाही'}{member.email ? ` — ${member.email}` : ' — ईमेल नाही'}</option>)}
        </select>
      </label>
      <label className="block text-sm">पावतीवरील व्यक्तीचे नाव
        <input type="text" value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder="व्यक्तीचे नाव" className="mt-1 w-full border rounded px-3 py-2" />
      </label>
      <label className="block text-sm">मोबाईल क्रमांक (आवश्यक)
        <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => { setPhone(e.target.value); setSelectedMember(''); setNotice(''); }} placeholder="10 अंकी मोबाईल क्रमांक" className="mt-1 w-full border rounded px-3 py-2" />
      </label>
      {phone && !normalizedPhone && <p className="text-xs text-red-600">वैध भारतीय मोबाईल क्रमांक टाका (10 अंक, 6 ते 9 ने सुरू होणारा).</p>}
      <label className="block text-sm">ईमेल पत्ता
        <input type="email" inputMode="email" autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setNotice(''); }} placeholder="name@example.com" className="mt-1 w-full border rounded px-3 py-2" />
      </label>
      {email && !validEmail && <p className="text-xs text-red-600">वैध ईमेल पत्ता टाका.</p>}
      {loading && <p className="text-xs text-gray-500">संपर्क यादी लोड होत आहे…</p>}
      <div className="rounded border bg-gray-50 p-3">
        <p className="font-semibold text-sm mb-2">पावतीचा संदेश पूर्वावलोकन</p>
        <pre className="whitespace-pre-wrap break-words text-sm font-sans">{message}</pre>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button disabled={!normalizedPhone} onClick={() => normalizedPhone && openShare(getWhatsAppShareUrl(normalizedPhone, message), 'WhatsApp')} className="rounded bg-green-600 text-white px-3 py-2 disabled:opacity-40">WhatsApp</button>
        <button disabled={!normalizedPhone} onClick={() => normalizedPhone && openShare(getSmsShareUrl(normalizedPhone, message), 'SMS')} className="rounded bg-blue-600 text-white px-3 py-2 disabled:opacity-40">SMS</button>
        <button disabled={!validEmail} onClick={openEmail} className="rounded bg-indigo-600 text-white px-3 py-2 disabled:opacity-40">Email</button>
        <button onClick={() => void copyMessage()} className="rounded bg-gray-200 px-3 py-2">मजकूर कॉपी</button>
        <button onClick={() => void nativeShare()} className="rounded bg-amber-500 text-white px-3 py-2">Share</button>
      </div>
    </div>
  </Modal>;
};
