import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, MessageCircle, Pencil, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { IncomeForm } from '../income/IncomeForm';
import { ExpenseForm } from '../expenses/ExpenseForm';
import { ReceiptShareModal } from './ReceiptShareModal';
import type { MandalSettings, Program } from '../../types/Transaction';
import { listCloudPrograms } from '../../services/cloudProgramService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../../services/cloudSettingsService';
import { cancelLedgerTransaction, getActiveMandalContext, LedgerRow, listLedgerTransactions, reviewExpense, toExpenseTransaction, toIncomeTransaction } from '../../services/supabaseLedgerService';
import { canShareOfficialReceipt } from '../../utils/receiptShare';
import { summarizeLedgerRows } from '../../utils/ledgerSummary';
import { ACCOUNTING_DEPARTMENTS, getDepartmentDefinition, resolveTransactionDepartment } from '../../utils/departments';
import { usePinVerification } from '../../contexts/PinVerificationContext';

type Kind = 'INCOME' | 'EXPENSE';
interface Props { kind: Kind; scopeFilter?: 'REGULAR' | 'ALL'; onRefresh?: () => void; }

const fmtInr = (value: number) => `₹${Number(value || 0).toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;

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
    const text=[r.description,r.category,kind==='INCOME'?r.payer:r.vendor,kind==='INCOME'?r.receipt_number:r.voucher_number].filter(Boolean).join(' ').toLocaleLowerCase();
    return (!q||text.includes(q))&&(!category||r.category===category)&&(!departmentFilter||rowDept===departmentFilter)&&(!payment||r.payment_mode===payment);
  }).sort((a,b)=>{
    const c=sortField==='date'?a.date.localeCompare(b.date):Number(a.amount)-Number(b.amount);
    return sortAsc?c:-c;
  }),[rows,search,category,departmentFilter,payment,sortField,sortAsc,kind]);

  const summary=useMemo(()=>summarizeLedgerRows(filtered),[filtered]);
  const hasActiveFilters=Boolean(search.trim()||category||departmentFilter||payment);
  const clearFilters=()=>{setSearch('');setCategory('');setDepartmentFilter('');setPayment('');};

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
    {error&&<p role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</p>}

    {/* Filter Controls */}
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A5B47]" aria-hidden="true" />
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="शोध (नाव, वर्णन, पावती क्र.)..." className="min-h-[42px] w-full border border-gold-light rounded-lg bg-white pl-9 pr-3 py-2 text-sm focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15" />
        </div>
        <select value={departmentFilter} onChange={e=>setDepartmentFilter(e.target.value)} aria-label="विभाग" className="min-h-[42px] border border-gold-light rounded-lg bg-white px-2.5 py-2 text-sm focus:border-maroon focus:outline-none"><option value="">सर्व विभाग</option>{ACCOUNTING_DEPARTMENTS.map(d=><option key={d.code} value={d.code}>{d.labels.mr}</option>)}</select>
        <select value={category} onChange={e=>setCategory(e.target.value)} aria-label="वर्ग" className="min-h-[42px] border border-gold-light rounded-lg bg-white px-2.5 py-2 text-sm focus:border-maroon focus:outline-none"><option value="">सर्व वर्ग</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
        <select value={payment} onChange={e=>setPayment(e.target.value)} aria-label="पेमेंट मोड" className="min-h-[42px] border border-gold-light rounded-lg bg-white px-2.5 py-2 text-sm focus:border-maroon focus:outline-none"><option value="">सर्व पेमेंट मोड</option><option value="CASH">CASH</option><option value="BANK">BANK</option><option value="UPI">UPI</option></select>
      </div>
      {hasActiveFilters&&<div className="flex items-center justify-end">
        <button type="button" onClick={clearFilters} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-gold-light bg-cream px-3 py-1 text-xs font-semibold text-maroon hover:bg-cream-deep transition">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>फिल्टर साफ करा</span>
        </button>
      </div>}
    </div>

    {/* Filtered Summary Strip */}
    {!loading&&<div data-testid="ledger-summary-strip" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      <div className="rounded-xl border border-gold-light/80 bg-white px-3.5 py-2.5 shadow-sm">
        <p className="text-[11px] font-medium text-[#6B4E3B]">{kind==='INCOME'?'एकूण जमा':'एकूण खर्च'} ({summary.count})</p>
        <p className={`mt-0.5 text-base font-bold tabular-nums sm:text-lg ${kind==='INCOME'?'text-emerald-700':'text-red-700'}`}>{fmtInr(summary.totalAmount)}</p>
      </div>
      <div className="rounded-xl border border-gold-light/80 bg-white px-3.5 py-2.5 shadow-sm">
        <p className="text-[11px] font-medium text-[#6B4E3B]">रोख (CASH)</p>
        <p className="mt-0.5 text-sm font-bold tabular-nums text-[#2C1810] sm:text-base">{fmtInr(summary.cashTotal)}</p>
      </div>
      <div className="rounded-xl border border-gold-light/80 bg-white px-3.5 py-2.5 shadow-sm">
        <p className="text-[11px] font-medium text-[#6B4E3B]">UPI / बँक</p>
        <p className="mt-0.5 text-sm font-bold tabular-nums text-[#2C1810] sm:text-base">{fmtInr(summary.upiTotal+summary.bankTotal)}</p>
      </div>
      {kind==='EXPENSE'?<div className={`rounded-xl border px-3.5 py-2.5 shadow-sm ${summary.pendingCount>0?'border-amber-300 bg-amber-50/70':'border-gold-light/80 bg-white'}`}>
        <p className="text-[11px] font-medium text-[#6B4E3B]">प्रलंबित मंजुरी ({summary.pendingCount})</p>
        <p className={`mt-0.5 text-sm font-bold tabular-nums sm:text-base ${summary.pendingCount>0?'text-amber-800':'text-emerald-700'}`}>{fmtInr(summary.pendingTotal)}</p>
      </div>:<div className="rounded-xl border border-gold-light/80 bg-white px-3.5 py-2.5 shadow-sm">
        <p className="text-[11px] font-medium text-[#6B4E3B]">मंजूर पावत्या</p>
        <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700 sm:text-base">{summary.approvedCount} नोंदी</p>
      </div>}
    </div>}

    {loading?<p className="body-copy text-gray-500">नोंदी लोड होत आहेत…</p>:filtered.length===0?<div className="rounded-xl border border-dashed border-gold-light bg-white p-6 text-center text-sm text-gray-500">
      {kind==='INCOME'?'कोणत्याही जमा नोंदी आढळल्या नाहीत.':'कोणत्याही खर्च नोंदी आढळल्या नाहीत.'}
    </div>:<>
      {/* Mobile Sort Toggle */}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <span className="text-xs font-medium text-[#6B4E3B]">{filtered.length} नोंदी</span>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={()=>toggleSort('date')} className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold ${sortField==='date'?'border-maroon bg-maroon text-[#FFF9EC]':'border-gold-light bg-white text-maroon'}`}>तारीख {sortField==='date'?(sortAsc?'▲':'▼'):''}</button>
          <button type="button" onClick={()=>toggleSort('amount')} className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold ${sortField==='amount'?'border-maroon bg-maroon text-[#FFF9EC]':'border-gold-light bg-white text-maroon'}`}>रक्कम {sortField==='amount'?(sortAsc?'▲':'▼'):''}</button>
        </div>
      </div>

      {/* Mobile Touch-Friendly Cards */}
      <div className="space-y-3 sm:hidden" data-testid="ledger-mobile-cards">
        {filtered.map(row=>{
          const deptDef=getDepartmentDefinition(resolveTransactionDepartment({department:row.department,category:row.category,scope:row.scope}));
          const refNo=kind==='INCOME'?row.receipt_number:row.voucher_number;
          const person=kind==='INCOME'?row.payer:row.vendor;
          return <article key={row.id} className="rounded-xl border border-gold-light/80 bg-white p-3.5 shadow-sm space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold tabular-nums text-[#6B4E3B]">{row.date}</span>
                  <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${deptDef.badgeClass}`}>{deptDef.shortLabels.mr}</span>
                  <span className="rounded bg-cream px-1.5 py-0.5 text-[10px] font-semibold text-maroon">{row.payment_mode}</span>
                </div>
                <p className="text-sm font-bold text-[#2C1810] break-words">{row.description||row.category}</p>
                <p className="text-xs text-[#6B4E3B]">{row.category}{person?` · ${person}`:''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className={`text-base font-bold tabular-nums ${kind==='INCOME'?'text-emerald-700':'text-red-700'}`}>{fmtInr(Number(row.amount))}</p>
                {refNo&&<p className="text-[11px] font-medium text-[#7A5B47] tabular-nums">{refNo}</p>}
              </div>
            </div>

            {kind==='EXPENSE'&&<div className="flex items-center justify-between text-xs border-t border-[#F0E6D2] pt-2">
              <span className="text-[#6B4E3B]">मंजुरी स्थिती</span>
              <span className={`font-semibold ${row.approval_status==='APPROVED'?'text-emerald-700':row.approval_status==='REJECTED'?'text-red-700':'text-amber-700'}`}>
                {row.approval_status==='APPROVED'?'मंजूर':row.approval_status==='REJECTED'?'नामंजूर':'प्रलंबित'}
              </span>
            </div>}

            <div className="flex flex-wrap gap-2 pt-0.5">
              {canShareOfficialReceipt(row)&&<button type="button" onClick={()=>setShareRow(row)} className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition"><MessageCircle className="h-3.5 w-3.5"/>पावती शेअर</button>}
              {isAdmin&&row.approval_status!=='PENDING'&&row.approval_status!=='REJECTED'&&<button type="button" onClick={()=>setEditRow(row)} className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"><Pencil className="h-3.5 w-3.5"/>संपादित</button>}
              {isAdmin&&kind==='EXPENSE'&&row.approval_status==='PENDING'&&<>
                <button type="button" disabled={actionBusy} onClick={()=>void performReview(row,'APPROVED')} className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/>मंजूर</button>
                <button type="button" disabled={actionBusy} onClick={()=>void performReview(row,'REJECTED')} className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><X className="h-3.5 w-3.5"/>नामंजूर</button>
              </>}
              {isAdmin&&<button type="button" onClick={()=>{setCancelRow(row);setCancelReason('');}} className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5"/>रद्द</button>}
              {!isAdmin&&row.approval_status==='PENDING'&&<span className="self-center text-xs font-medium text-amber-700">मंजुरीची प्रतीक्षा</span>}
            </div>
          </article>;
        })}
      </div>

      {/* Desktop Data Table */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border border-gold-light/80 bg-white shadow-sm">
        <table className="min-w-full bg-white table-responsive-text">
          <thead><tr className="bg-cream text-maroon">
            <th className="p-2.5 text-left cursor-pointer whitespace-nowrap" onClick={()=>toggleSort('date')}>तारीख {sortField==='date'?(sortAsc?'▲':'▼'):''}</th>
            <th className="p-2.5 text-left">विभाग</th><th className="p-2.5 text-left">वर्ग</th><th className="p-2.5 text-left">वर्णन</th>
            <th className="p-2.5 text-right cursor-pointer whitespace-nowrap" onClick={()=>toggleSort('amount')}>रक्कम (₹) {sortField==='amount'?(sortAsc?'▲':'▼'):''}</th>
            <th className="p-2.5 text-left">पेमेंट मोड</th><th className="p-2.5 text-left">खाते</th><th className="p-2.5 text-left">कार्यक्रम</th><th className="p-2.5 text-left whitespace-nowrap">{kind==='INCOME'?'पावती क्र.':'व्हाउचर क्र.'}</th>
            {kind==='EXPENSE'&&<th className="p-2.5 text-left">मंजुरी</th>}<th className="p-2.5 text-left">क्रिया</th>
          </tr></thead>
          <tbody>{filtered.map(row=>{const deptDef=getDepartmentDefinition(resolveTransactionDepartment({department:row.department,category:row.category,scope:row.scope}));return <tr key={row.id} className="border-t border-[#EFE4CE] hover:bg-[#FFFCF5]">
            <td className="p-2.5 whitespace-nowrap tabular-nums">{row.date}</td>
            <td className="p-2.5 whitespace-nowrap"><span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${deptDef.badgeClass}`}>{deptDef.shortLabels.mr}</span></td>
            <td className="p-2.5">{row.category}</td><td className="p-2.5">{row.description}</td>
            <td className="p-2.5 text-right whitespace-nowrap font-semibold tabular-nums">{Number(row.amount).toLocaleString('mr-IN')}</td><td className="p-2.5">{row.payment_mode}</td>
            <td className="p-2.5">{row.scope==='REGULAR'?'नियमित':'कार्यक्रम'}</td>
            <td className="p-2.5">{row.scope==='PROGRAM'?programs.find(p=>p.id===row.program_id)?.name??'-':'-'}</td>
            <td className="p-2.5 whitespace-nowrap tabular-nums">{kind==='INCOME'?(row.receipt_number??'-'):(row.voucher_number??'-')}</td>
            {kind==='EXPENSE'&&<td className="p-2.5 whitespace-nowrap"><span className={row.approval_status==='APPROVED'?'text-green-700 font-medium':row.approval_status==='REJECTED'?'text-red-700 font-medium':'text-amber-700 font-medium'}>{row.approval_status==='APPROVED'?'मंजूर':row.approval_status==='REJECTED'?'नामंजूर':'प्रलंबित'}</span></td>}
            <td className="p-2.5"><div className="flex flex-wrap gap-1.5">
              {canShareOfficialReceipt(row)&&<button type="button" onClick={()=>setShareRow(row)} className="inline-flex min-h-[34px] items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold"><MessageCircle className="h-3.5 w-3.5"/>पावती</button>}
              {isAdmin&&row.approval_status!=='PENDING'&&row.approval_status!=='REJECTED'&&<button type="button" onClick={()=>setEditRow(row)} className="min-h-[34px] px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold">संपादित</button>}
              {isAdmin&&kind==='EXPENSE'&&row.approval_status==='PENDING'&&<><button type="button" disabled={actionBusy} onClick={()=>void performReview(row,'APPROVED')} className="min-h-[34px] px-2.5 py-1 bg-green-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50">मंजूर</button><button type="button" disabled={actionBusy} onClick={()=>void performReview(row,'REJECTED')} className="min-h-[34px] px-2.5 py-1 bg-orange-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50">नामंजूर</button></>}
              {isAdmin&&<button type="button" onClick={()=>{setCancelRow(row);setCancelReason('');}} className="min-h-[34px] px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">रद्द</button>}
              {!isAdmin&&row.approval_status==='PENDING'&&<span className="text-xs text-amber-700">मंजुरीची प्रतीक्षा</span>}
            </div></td>
          </tr>;})}</tbody>
        </table>
      </div>
    </>}
    <Modal isOpen={!!editRow} onClose={()=>setEditRow(null)} title={kind==='INCOME'?'जमा नोंद संपादित करा':'खर्च नोंद संपादित करा'}>
      {editRow&& (kind==='INCOME'?<IncomeForm editTransaction={toIncomeTransaction(editRow)} onCancelEdit={()=>setEditRow(null)} onSuccess={()=>{setEditRow(null);void load();onRefresh?.();}}/>:<ExpenseForm editTransaction={toExpenseTransaction(editRow)} onCancelEdit={()=>setEditRow(null)} onSuccess={()=>{setEditRow(null);void load();onRefresh?.();}}/>)}
    </Modal>
    <Modal isOpen={!!cancelRow} onClose={()=>setCancelRow(null)} title="व्यवहार रद्द करा">
      <div className="space-y-3"><p>रद्दीकरणाचे कारण आवश्यक आहे.</p><textarea value={cancelReason} onChange={e=>setCancelReason(e.target.value)} rows={3} className="w-full border rounded-lg p-2.5"/>{error&&<p className="text-red-600">{error}</p>}<div className="flex gap-2"><button type="button" disabled={actionBusy} onClick={()=>void performCancel()} className="min-h-[42px] px-4 py-2 bg-red-600 text-white rounded-lg font-semibold">रद्द करा</button><button type="button" onClick={()=>setCancelRow(null)} className="min-h-[42px] px-4 py-2 bg-gray-200 rounded-lg font-medium">मागे</button></div></div>
    </Modal>
    <ReceiptShareModal isOpen={!!shareRow} onClose={()=>setShareRow(null)} row={shareRow} settings={settings} programs={programs}/>
  </div>;
};
