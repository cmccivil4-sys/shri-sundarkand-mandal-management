import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { IncomeForm } from '../income/IncomeForm';
import { ExpenseForm } from '../expenses/ExpenseForm';
import { ReceiptShareModal } from './ReceiptShareModal';
import type { IncomeTransaction, ExpenseTransaction, MandalSettings, Program } from '../../types/Transaction';
import { listCloudPrograms } from '../../services/cloudProgramService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../../services/cloudSettingsService';
import { cancelLedgerTransaction, getActiveMandalContext, LedgerRow, listLedgerTransactions, reviewExpense, toExpenseTransaction, toIncomeTransaction } from '../../services/supabaseLedgerService';
import { canShareOfficialReceipt } from '../../utils/receiptShare';
import { ACCOUNTING_DEPARTMENTS, getDepartmentDefinition, resolveTransactionDepartment } from '../../utils/departments';
import { usePinVerification } from '../../contexts/PinVerificationContext';

type Kind = 'INCOME' | 'EXPENSE';
interface Props { kind: Kind; scopeFilter?: 'REGULAR' | 'ALL'; onRefresh?: () => void; }
export const CloudLedgerTable: React.FC<Props> = ({kind,scopeFilter='REGULAR',onRefresh}) => {
  const [rows,setRows]=useState<LedgerRow[]>([]);
  const [programs,setPrograms]=useState<Program[]>([]);
  const [settings,setSettings]=useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [isAdmin,setIsAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [departmentFilter,setDepartmentFilter]=useState('');
  const [payment,setPayment]=useState('');
  const [sortField,setSortField]=useState<'date'|'amount'>('date');
  const [sortAsc,setSortAsc]=useState(false);
  const [editRow,setEditRow]=useState<LedgerRow|null>(null);
  const [cancelRow,setCancelRow]=useState<LedgerRow|null>(null);
  const [shareRow,setShareRow]=useState<LedgerRow|null>(null);
  const [cancelReason,setCancelReason]=useState('');
  const [actionBusy,setActionBusy]=useState(false);
  const {requirePin}=usePinVerification();

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const [tx,ps,ctx,s]=await Promise.all([listLedgerTransactions(),listCloudPrograms(),getActiveMandalContext(),getCloudSettings().catch(()=>CLOUD_DEFAULT_SETTINGS)]);
      setRows(tx.filter(r=>r.tx_type===kind&&!r.cancelled&&(scopeFilter==='ALL'||r.scope===scopeFilter)));setPrograms(ps);setIsAdmin(ctx.role==='admin'||ctx.role==='sub_admin');setSettings(s);
    }catch(e){setError(e instanceof Error?e.message:'व्यवहार नोंदी लोड करता आल्या नाहीत.');}
    finally{setLoading(false);}
  },[kind,scopeFilter]);
  useEffect(()=>{void load();},[load]);

  const filtered=useMemo(()=>rows.filter(r=>{
    const q=search.toLocaleLowerCase();
    const rowDept=resolveTransactionDepartment({department:r.department,category:r.category,scope:r.scope});
    const text=[r.description,r.category,kind==='INCOME'?r.payer:r.vendor].filter(Boolean).join(' ').toLocaleLowerCase();
    return (!q||text.includes(q))&&(!category||r.category===category)&&(!departmentFilter||rowDept===departmentFilter)&&(!payment||r.payment_mode===payment);
  }).sort((a,b)=>{
    const c=sortField==='date'?a.date.localeCompare(b.date):Number(a.amount)-Number(b.amount);
    return sortAsc?c:-c;
  }),[rows,search,category,departmentFilter,payment,sortField,sortAsc,kind]);

  const performReview=async(row:LedgerRow,decision:'APPROVED'|'REJECTED')=>{
    const pinOk=await requirePin({actionLabel:decision==='APPROVED'?'प्रलंबित खर्च मंजूर करा':'प्रलंबित खर्च नामंजूर करा'});
    if(!pinOk)return;
    setActionBusy(true);setError('');
    try{await reviewExpense(row.id,decision);await load();onRefresh?.();}
    catch(e){setError(e instanceof Error?e.message:'मंजुरी प्रक्रिया पूर्ण झाली नाही.');}
    finally{setActionBusy(false);}
  };
  const performCancel=async()=>{
    if(!cancelRow)return;
    if(!cancelReason.trim()){setError('रद्दीकरण कारण आवश्यक आहे.');return;}
    const pinOk=await requirePin({actionLabel:'व्यवहार रद्द करा'});
    if(!pinOk)return;
    setActionBusy(true);setError('');
    try{await cancelLedgerTransaction(cancelRow.id,cancelReason.trim());setCancelRow(null);setCancelReason('');await load();onRefresh?.();}
    catch(e){setError(e instanceof Error?e.message:'नोंद रद्द करता आली नाही.');}
    finally{setActionBusy(false);}
  };
  const toggleSort=(field:'date'|'amount')=>{if(sortField===field)setSortAsc(v=>!v);else{setSortField(field);setSortAsc(field==='date'?false:true);}};

  return <div className="space-y-4">
    {error&&<p role="alert" className="rounded bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</p>}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="शोध..." className="border rounded-lg px-2.5 py-2 text-base sm:text-sm" />
      <select value={departmentFilter} onChange={e=>setDepartmentFilter(e.target.value)} aria-label="विभाग" className="border rounded-lg px-2.5 py-2 text-base sm:text-sm"><option value="">सर्व विभाग</option>{ACCOUNTING_DEPARTMENTS.map(d=><option key={d.code} value={d.code}>{d.labels.mr}</option>)}</select>
      <select value={category} onChange={e=>setCategory(e.target.value)} className="border rounded-lg px-2.5 py-2 text-base sm:text-sm"><option value="">सर्व वर्ग</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
      <select value={payment} onChange={e=>setPayment(e.target.value)} className="border rounded-lg px-2.5 py-2 text-base sm:text-sm"><option value="">सर्व पेमेंट मोड</option><option value="CASH">CASH</option><option value="BANK">BANK</option><option value="UPI">UPI</option></select>
    </div>
    {loading?<p className="body-copy text-gray-500">नोंदी लोड होत आहेत…</p>:<div className="overflow-x-auto rounded-lg border">
      <table className="min-w-full bg-white table-responsive-text">
        <thead><tr className="bg-gray-100">
          <th className="p-2 text-left cursor-pointer" onClick={()=>toggleSort('date')}>तारीख {sortField==='date'?(sortAsc?'▲':'▼'):''}</th>
          <th className="p-2 text-left">विभाग</th><th className="p-2 text-left">वर्ग</th><th className="p-2 text-left">वर्णन</th>
          <th className="p-2 text-right cursor-pointer" onClick={()=>toggleSort('amount')}>रक्कम (₹) {sortField==='amount'?(sortAsc?'▲':'▼'):''}</th>
          <th className="p-2 text-left">पेमेंट मोड</th><th className="p-2 text-left">खाते</th><th className="p-2 text-left">कार्यक्रम</th><th className="p-2 text-left">{kind==='INCOME'?'पावती क्र.':'व्हाउचर क्र.'}</th>
          {kind==='EXPENSE'&&<th className="p-2 text-left">मंजुरी</th>}<th className="p-2 text-left">क्रिया</th>
        </tr></thead>
        <tbody>{filtered.length===0?<tr><td colSpan={kind==='EXPENSE'?11:10} className="p-4 text-center text-gray-500">{kind==='INCOME'?'कोणत्याही जमा नोंदी आढळल्या नाहीत.':'कोणत्याही खर्च नोंदी आढळल्या नाहीत.'}</td></tr>:filtered.map(row=>{const deptDef=getDepartmentDefinition(resolveTransactionDepartment({department:row.department,category:row.category,scope:row.scope}));return <tr key={row.id} className="border-t">
          <td className="p-2 whitespace-nowrap">{row.date}</td>
          <td className="p-2 whitespace-nowrap"><span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${deptDef.badgeClass}`}>{deptDef.shortLabels.mr}</span></td>
          <td className="p-2">{row.category}</td><td className="p-2">{row.description}</td>
          <td className="p-2 text-right whitespace-nowrap">{Number(row.amount).toLocaleString('mr-IN')}</td><td className="p-2">{row.payment_mode}</td>
          <td className="p-2">{row.scope==='REGULAR'?'नियमित':'कार्यक्रम'}</td>
          <td className="p-2">{row.scope==='PROGRAM'?programs.find(p=>p.id===row.program_id)?.name??'-':'-'}</td>
          <td className="p-2 whitespace-nowrap">{kind==='INCOME'?(row.receipt_number??'-'):(row.voucher_number??'-')}</td>
          {kind==='EXPENSE'&&<td className="p-2 whitespace-nowrap"><span className={row.approval_status==='APPROVED'?'text-green-700':row.approval_status==='REJECTED'?'text-red-700':'text-amber-700'}>{row.approval_status==='APPROVED'?'मंजूर':row.approval_status==='REJECTED'?'नामंजूर':'प्रलंबित'}</span></td>}
          <td className="p-2"><div className="flex flex-wrap gap-1">
            {canShareOfficialReceipt(row)&&<button type="button" onClick={()=>setShareRow(row)} className="inline-flex items-center gap-1 px-2 py-1 bg-green-600 hover:bg-green-700 text-white rounded"><MessageCircle className="h-3.5 w-3.5"/>पावती</button>}
            {isAdmin&&row.approval_status!=='PENDING'&&row.approval_status!=='REJECTED'&&<button onClick={()=>setEditRow(row)} className="px-2 py-1 bg-amber-500 text-white rounded">संपादित</button>}
            {isAdmin&&kind==='EXPENSE'&&row.approval_status==='PENDING'&&<><button disabled={actionBusy} onClick={()=>void performReview(row,'APPROVED')} className="px-2 py-1 bg-green-700 text-white rounded disabled:opacity-50">मंजूर</button><button disabled={actionBusy} onClick={()=>void performReview(row,'REJECTED')} className="px-2 py-1 bg-orange-600 text-white rounded disabled:opacity-50">नामंजूर</button></>}
            {isAdmin&&<button onClick={()=>{setCancelRow(row);setCancelReason('');}} className="px-2 py-1 bg-red-600 text-white rounded">रद्द</button>}
            {!isAdmin&&row.approval_status==='PENDING'&&<span className="text-xs text-amber-700">मंजुरीची प्रतीक्षा</span>}
          </div></td>
        </tr>;})}</tbody>
      </table>
    </div>}
    <Modal isOpen={!!editRow} onClose={()=>setEditRow(null)} title={kind==='INCOME'?'जमा नोंद संपादित करा':'खर्च नोंद संपादित करा'}>
      {editRow&& (kind==='INCOME'?<IncomeForm editTransaction={toIncomeTransaction(editRow)} onCancelEdit={()=>setEditRow(null)} onSuccess={()=>{setEditRow(null);void load();onRefresh?.();}}/>:<ExpenseForm editTransaction={toExpenseTransaction(editRow)} onCancelEdit={()=>setEditRow(null)} onSuccess={()=>{setEditRow(null);void load();onRefresh?.();}}/>)}
    </Modal>
    <Modal isOpen={!!cancelRow} onClose={()=>setCancelRow(null)} title="व्यवहार रद्द करा">
      <div className="space-y-3"><p>रद्दीकरणाचे कारण आवश्यक आहे.</p><textarea value={cancelReason} onChange={e=>setCancelReason(e.target.value)} rows={3} className="w-full border rounded p-2"/>{error&&<p className="text-red-600">{error}</p>}<div className="flex gap-2"><button disabled={actionBusy} onClick={()=>void performCancel()} className="px-3 py-2 bg-red-600 text-white rounded">रद्द करा</button><button onClick={()=>setCancelRow(null)} className="px-3 py-2 bg-gray-200 rounded">मागे</button></div></div>
    </Modal>
    <ReceiptShareModal isOpen={!!shareRow} onClose={()=>setShareRow(null)} row={shareRow} settings={settings} programs={programs}/>
  </div>;
};
