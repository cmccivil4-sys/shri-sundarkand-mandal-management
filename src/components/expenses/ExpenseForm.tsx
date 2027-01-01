import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Program, ExpenseTransaction, PaymentMode, AccountingScope, AccountingDepartment, MandalSettings } from '../../types/Transaction';
import { listCloudPrograms } from '../../services/cloudProgramService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../../services/cloudSettingsService';
import { assignTransactionDepartment, createExpenseForCurrentUser, LedgerRow, updateLedgerTransaction } from '../../services/supabaseLedgerService';
import { ReceiptShareModal } from '../ledger/ReceiptShareModal';
import { canShareOfficialReceipt } from '../../utils/receiptShare';
import { ACCOUNTING_DEPARTMENTS, inferDepartmentFromCategoryAndScope, resolveTransactionDepartment } from '../../utils/departments';
import { usePinVerification } from '../../contexts/PinVerificationContext';
import { useAccountingDraft } from '../../hooks/useAccountingDraft';
import { parseFlexibleNumber } from '../../utils/numerals';

interface Props { onSuccess?: () => void; editTransaction?: ExpenseTransaction; onCancelEdit?: () => void; defaultDate?: string; fixedProgramId?: string; fixedProgramName?: string; lockScope?: AccountingScope; }
const categories = ['पूजा साहित्य','प्रसाद/भोजन','हरिपाठ साहित्य','मंडप/सजावट','ध्वनी व्यवस्था','प्रवास','वीज/पाणी','छपाई','देणगी वितरण','इतर खर्च'];

export const ExpenseForm: React.FC<Props> = ({ onSuccess, editTransaction, onCancelEdit, defaultDate, fixedProgramId, fixedProgramName, lockScope }) => {
  const lockedProgramId = fixedProgramId ?? '';
  const effectiveLockScope: AccountingScope | undefined = lockedProgramId ? 'PROGRAM' : lockScope;
  const [date,setDate]=useState(editTransaction?.date??defaultDate??'');
  const [category,setCategory]=useState(editTransaction?.category??'');
  const [description,setDescription]=useState(editTransaction?.description??'');
  const [vendor,setVendor]=useState(editTransaction?.vendor??'');
  const [amount,setAmount]=useState(editTransaction?.amount?.toString()??'');
  const [paymentMode,setPaymentMode]=useState<PaymentMode>(editTransaction?.paymentMode??'CASH');
  const [scope,setScope]=useState<AccountingScope>(effectiveLockScope ?? (editTransaction?.scope??'REGULAR'));
  const [department,setDepartment]=useState<AccountingDepartment>(
    editTransaction
      ? resolveTransactionDepartment({ department: editTransaction.department, category: editTransaction.category, scope: editTransaction.scope })
      : effectiveLockScope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : 'OTHER'
  );
  const [deptTouched,setDeptTouched]=useState(Boolean(editTransaction?.department));
  const [programId,setProgramId]=useState(lockedProgramId || (editTransaction?.programId??''));
  const [voucherNumber,setVoucherNumber]=useState(editTransaction?.voucherNumber??'');
  const [notes,setNotes]=useState(editTransaction?.notes??'');
  const [documentRef,setDocumentRef]=useState(editTransaction?.documentRef??'');
  const [programs,setPrograms]=useState<Program[]>([]);
  const [defaults,setDefaults]=useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [errors,setErrors]=useState<string[]>([]);
  const [deptNotice,setDeptNotice]=useState('');
  const [saving,setSaving]=useState(false);
  const [lastSavedRow,setLastSavedRow]=useState<LedgerRow|null>(null);
  const [shareModalOpen,setShareModalOpen]=useState(false);
  const {requirePin}=usePinVerification();
  const draftRestoredRef=useRef(false);
  const draftContextKey=[editTransaction?.id??'new',effectiveLockScope??'flexible',lockedProgramId].join(':');
  const draftValue={date,category,description,vendor,amount,paymentMode,scope,department,deptTouched,programId,voucherNumber,notes,documentRef};
  const draft=useAccountingDraft('expense',draftContextKey,draftValue,(saved)=>{
    draftRestoredRef.current=true;
    setDate(saved.date);setCategory(saved.category);setDescription(saved.description);setVendor(saved.vendor);
    setAmount(saved.amount);setPaymentMode(saved.paymentMode);setScope(saved.scope);setDepartment(saved.department);
    setDeptTouched(saved.deptTouched);setProgramId(saved.programId);setVoucherNumber(saved.voucherNumber);
    setNotes(saved.notes);setDocumentRef(saved.documentRef);
  });

  useEffect(()=>{let active=true;
    Promise.all([listCloudPrograms(),getCloudSettings().catch(()=>CLOUD_DEFAULT_SETTINGS)]).then(([p,s])=>{
      if(!active)return;setPrograms(p);setDefaults(s);
      if(!editTransaction&&!draftRestoredRef.current){
        setPaymentMode(s.defaultPaymentMode);
        if(effectiveLockScope==='PROGRAM'){setScope('PROGRAM');setProgramId(lockedProgramId);}
        else if(effectiveLockScope==='REGULAR'){setScope('REGULAR');setProgramId('');}
        else{setScope(s.defaultScope);}
      }
    }).catch(e=>{if(active)setErrors([e instanceof Error?e.message:'माहिती लोड करता आली नाही.']);});
    return ()=>{active=false;};
  },[editTransaction,lockedProgramId,effectiveLockScope]);

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();const next:string[]=[];
    if(!date)next.push('कृपया तारीख निवडा.');
    if(!category)next.push('कृपया वर्ग निवडा.');
    if(!description.trim())next.push('वर्णन आवश्यक आहे.');
    const parsedAmount = parseFlexibleNumber(amount);
    if(!Number.isFinite(parsedAmount)||parsedAmount<=0)next.push('रक्कम शून्य किंवा नकारात्मक असू शकत नाही.');
    if(scope==='PROGRAM'&&!programId)next.push('कार्यक्रम निवडा.');
    if(next.length){setErrors(next);return;}
    const pinOk=await requirePin({actionLabel:editTransaction?'खर्च नोंद अद्यतनित करा':'खर्च नोंद सादर करा'});
    if(!pinOk)return;
    if(draft.status==='uncertain'&&!window.confirm('मागील सादरीकरणाची स्थिती निश्चित नाही. आधी खर्च नोंदींच्या यादीत तपासणी केली आहे का? तपासणी केल्यानंतरच पुन्हा प्रयत्न करा.'))return;
    draft.beginSubmission();
    setSaving(true);setErrors([]);setDeptNotice('');setLastSavedRow(null);
    try{
      const payload={date,category,description,amount:parsedAmount,paymentMode,scope,department,programId:scope==='PROGRAM'?programId:undefined,notes:notes||undefined,vendor:vendor||undefined,voucherNumber:voucherNumber||undefined,documentRef:documentRef||undefined};
      let savedId: string;
      let savedRow: LedgerRow;
      if(editTransaction){
        savedRow=await updateLedgerTransaction(editTransaction.id,payload);
        savedId=editTransaction.id;
      } else {
        savedRow=await createExpenseForCurrentUser(payload);
        savedId=savedRow.id;
        setLastSavedRow(savedRow);
      }
      draft.clearDraft();
      const deptRes = await assignTransactionDepartment(savedId, department).catch(() => ({
        applied: false,
        migrationPending: true,
        row: undefined,
      }));
      if (deptRes.migrationPending) {
        setDeptNotice('नोंद जतन झाली. कायमस्वरूपी विभाग असाइनमेंटसाठी five-department SQL migration मंजुरीनंतर लागू करा.');
      } else if (deptRes.row && !editTransaction) {
        setLastSavedRow(deptRes.row);
      }
      setDate(defaultDate??'');setCategory('');setDescription('');setVendor('');setAmount('');
      setPaymentMode(defaults.defaultPaymentMode);
      setScope(effectiveLockScope ?? defaults.defaultScope);
      setDepartment(effectiveLockScope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : 'OTHER');
      setDeptTouched(false);
      setProgramId(effectiveLockScope === 'PROGRAM' ? lockedProgramId : '');
      setVoucherNumber('');setNotes('');setDocumentRef('');
      onSuccess?.();onCancelEdit?.();
    }catch(e){draft.markSubmissionUncertain();setErrors([e instanceof Error?e.message:'खर्च नोंद जतन करता आली नाही.']);}
    finally{setSaving(false);}
  };

  if(!draft.ready)return <div role="status" className="rounded-lg border border-gold-light bg-white p-4 text-sm text-maroon">मागील फॉर्म माहिती पुनर्संचयित होत आहे…</div>;

  return <><form onSubmit={submit} className="bg-white p-4 rounded shadow-sm space-y-4">
    {draft.status==='uncertain'&&<p role="alert" className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">मागील खर्च नोंद सादर करताना अॅप बंद झाले असावे. दुबार नोंद टाळण्यासाठी पुन्हा सादर करण्यापूर्वी खर्च नोंदींच्या यादीत तपासा.</p>}
    {errors.length>0&&<div className="bg-red-100 text-red-800 p-2 rounded" role="alert"><ul className="list-disc list-inside">{errors.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
    {deptNotice&&<p role="status" className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">{deptNotice}</p>}
    {!editTransaction&&lastSavedRow&&(canShareOfficialReceipt(lastSavedRow)?(
      <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
        <span>खर्च नोंद जतन व मंजूर झाली{lastSavedRow.voucher_number?` (व्हाउचर क्र.: ${lastSavedRow.voucher_number})`:''}.</span>
        <button type="button" onClick={()=>setShareModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700">
          <MessageCircle className="h-3.5 w-3.5"/>
          <span>WhatsApp / SMS पावती पाठवा</span>
        </button>
      </div>
    ):(
      <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        खर्च नोंद मंजुरीसाठी सादर झाली (प्रलंबित). प्रशासकाच्या मंजुरीनंतर अधिकृत पावती WhatsApp / SMS द्वारे शेअर करता येईल.
      </div>
    ))}
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <label className="text-sm">तारीख<input required type="date" value={date} onChange={e=>setDate(e.target.value)} className="w-full border rounded px-2 py-1"/></label>
      <label className="text-sm">वर्ग<select required value={category} onChange={e=>{const nextCat=e.target.value;setCategory(nextCat);if(!deptTouched){setDepartment(inferDepartmentFromCategoryAndScope(nextCat,scope));}}} className="w-full border rounded px-2 py-1"><option value="">-- निवडा --</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="sm:col-span-2 text-sm">विभाग<select value={department} onChange={e=>{setDepartment(e.target.value as AccountingDepartment);setDeptTouched(true);}} className="w-full border rounded px-2 py-1 bg-white">{ACCOUNTING_DEPARTMENTS.map(d=><option key={d.code} value={d.code}>{d.labels.mr}</option>)}</select></label>
      <label className="sm:col-span-2 text-sm">वर्णन<textarea required value={description} onChange={e=>setDescription(e.target.value)} className="w-full border rounded px-2 py-1" rows={2}/></label>
      <label className="text-sm">रक्कम (₹)<input required type="text" inputMode="decimal" placeholder="उदा. 500 / ५००" value={amount} onChange={e=>setAmount(e.target.value)} className="w-full border rounded px-2 py-1"/></label>
      <label className="text-sm">पेमेंट मोड<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value as PaymentMode)} className="w-full border rounded px-2 py-1"><option value="CASH">CASH</option><option value="BANK">BANK</option><option value="UPI">UPI</option></select></label>
      {lockedProgramId ? (
        <div className="sm:col-span-2 rounded-lg border border-gold-light bg-cream px-3 py-2 text-sm text-maroon">
          <span className="font-medium">खाते प्रकार:</span> कार्यक्रम — <span className="font-semibold">{fixedProgramName || programs.find(p=>p.id===lockedProgramId)?.name || 'निवडलेला कार्यक्रम'}</span>
        </div>
      ) : effectiveLockScope === 'REGULAR' ? (
        <div className="sm:col-span-2 rounded-lg border border-gold-light bg-cream/70 px-3 py-2 text-sm text-maroon">
          <span className="font-medium">खाते प्रकार:</span> नियमित मंडळ (कार्यक्रम खर्च व्यवहार फक्त कार्यक्रम व्यवस्थापन टॅबमध्ये नोंदवले जातात.)
        </div>
      ) : (
        <>
          <label className="text-sm">खाते प्रकार<select value={scope} onChange={e=>setScope(e.target.value as AccountingScope)} className="w-full border rounded px-2 py-1"><option value="REGULAR">नियमित मंडळ</option><option value="PROGRAM">कार्यक्रम</option></select></label>
          {scope==='PROGRAM'&&<label className="text-sm">कार्यक्रम<select value={programId} onChange={e=>setProgramId(e.target.value)} className="w-full border rounded px-2 py-1"><option value="">-- निवडा --</option>{programs.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        </>
      )}
      <label className="text-sm">Vendor / Payee<input value={vendor} onChange={e=>setVendor(e.target.value)} className="w-full border rounded px-2 py-1"/></label>
      <label className="text-sm">Bill / Voucher No<input value={voucherNumber} onChange={e=>setVoucherNumber(e.target.value)} className="w-full border rounded px-2 py-1"/></label>
      <label className="sm:col-span-2 text-sm">Supporting Document Ref<input value={documentRef} onChange={e=>setDocumentRef(e.target.value)} className="w-full border rounded px-2 py-1"/></label>
      <label className="sm:col-span-2 text-sm">टीप<textarea value={notes} onChange={e=>setNotes(e.target.value)} className="w-full border rounded px-2 py-1" rows={2}/></label>
    </div>
    {!editTransaction&&<p className="text-xs text-gray-500">प्रशासकाने नोंदविलेला खर्च आपोआप मंजूर होईल. सदस्याने सादर केलेला खर्च मंजुरीसाठी प्रलंबित राहील.</p>}
    <div className="flex gap-2"><button disabled={saving} type="submit" className="px-4 py-2 bg-amber-500 text-white rounded disabled:opacity-50">{saving?'जतन होत आहे…':editTransaction?'अपडेट करा':'खर्च नोंद सादर करा'}</button>{editTransaction&&<button type="button" onClick={onCancelEdit} className="px-4 py-2 bg-gray-300 rounded">रद्द करा</button>}</div>
  </form>
  <ReceiptShareModal isOpen={shareModalOpen} onClose={()=>setShareModalOpen(false)} row={lastSavedRow} settings={defaults} programs={programs}/>
  </>;
};
