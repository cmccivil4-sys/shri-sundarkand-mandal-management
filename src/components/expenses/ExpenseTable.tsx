// src/components/expenses/ExpenseTable.tsx
import React, { useState, useMemo } from 'react';
import { getTransactions, editTransaction, cancelTransaction } from '../../services/transactionService';
import { ExpenseTransaction, Program } from '../../types/Transaction';
import { getPrograms } from '../../services/programService';
import { Modal } from '../common/Modal';
import { ExpenseForm } from './ExpenseForm';
import { isMonthReady } from '../../services/archiveService';
import { getMonthKey } from '../../utils/date';

/** Utility hook to filter expense transactions */
function useExpenseData() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [sortField, setSortField] = useState<'date' | 'amount'>('date');
  const [sortAsc, setSortAsc] = useState(true);

  const all = getTransactions();
  const expenses = all.filter((t): t is ExpenseTransaction => (t as any).receiptRequired === undefined && !(t as any).cancelled);
  const programs = getPrograms();

  const filtered = useMemo(() => {
    return expenses
      .filter((e) => {
        const matchesSearch =
          e.description.toLowerCase().includes(search.toLowerCase()) ||
          ((e as any).vendor?.toLowerCase() ?? '').includes(search.toLowerCase());
        const matchesCategory = categoryFilter ? e.category === categoryFilter : true;
        const matchesPayment = paymentFilter ? e.paymentMode === paymentFilter : true;
        const matchesScope = scopeFilter ? e.scope === scopeFilter : true;
        const matchesProgram = programFilter ? e.programId === programFilter : true;
        return matchesSearch && matchesCategory && matchesPayment && matchesScope && matchesProgram;
      })
      .sort((a, b) => {
        let comp = 0;
        if (sortField === 'date') comp = a.date.localeCompare(b.date);
        else comp = a.amount - b.amount;
        return sortAsc ? comp : -comp;
      });
  }, [expenses, search, categoryFilter, paymentFilter, scopeFilter, programFilter, sortField, sortAsc]);

  return {
    data: filtered,
    setSearch,
    setCategoryFilter,
    setPaymentFilter,
    setScopeFilter,
    setProgramFilter,
    setSortField,
    setSortAsc,
    programs,
    sortField,
    sortAsc,
  };
}

interface Props {
  onRefresh?: () => void;
}

export const ExpenseTable: React.FC<Props> = ({ onRefresh }) => {
  const {
    data,
    setSearch,
    setCategoryFilter,
    setPaymentFilter,
    setScopeFilter,
    setProgramFilter,
    setSortField,
    setSortAsc,
    programs,
    sortField,
    sortAsc,
  } = useExpenseData();

  const [editTx, setEditTx] = useState<ExpenseTransaction | null>(null);
  const [cancelTx, setCancelTx] = useState<ExpenseTransaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const handleEditSave = () => {
    setEditTx(null);
    if (onRefresh) onRefresh();
  };

  const toggleSort = (field: 'date' | 'amount') => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const regularMonthClosed = (_tx: ExpenseTransaction): boolean => {
    return false; // Historical and current months are never locked from cancellation
  };

  const confirmCancel = () => {
    if (!cancelTx) return;
    if (cancelTx.cancelled) {
      setCancelError('ही नोंद आधीच रद्द केली आहे.');
      return;
    }
    if (!cancelReason.trim()) {
      setCancelError('रद्दी कारण आवश्यक आहे.');
      return;
    }
    if (regularMonthClosed(cancelTx)) {
      setCancelError('या महिन्याच्या नोंदींना बंद केले गेले आहेत; रद्दीकरण अवरोधित केले.');
      return;
    }
    const success = cancelTransaction(cancelTx.id, cancelReason.trim());
    if (!success) {
      setCancelError('रद्दीकरण अयशस्वी. नोंद रद्द झाली नाही आणि आर्थिक इतिहास जसा आहे तसा राहिला.');
      return;
    }
    setCancelTx(null);
    setCancelReason('');
    setCancelError('');
    if (onRefresh) onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
        <input type="text" placeholder="शोध..." className="border rounded px-2 py-1" onChange={(e) => setSearch(e.target.value)} data-testid="expense-search" />
        <select className="border rounded px-2 py-1" onChange={(e) => setCategoryFilter(e.target.value)} data-testid="expense-filter-category">
          <option value="">सर्व वर्ग</option>
          <option value="पूजा साहित्य">पूजा साहित्य</option>
          <option value="प्रसाद/भोजन">प्रसाद/भोजन</option>
          <option value="मंडप/सजावट">मंडप/सजावट</option>
          <option value="ध्वनी व्यवस्था">ध्वनी व्यवस्था</option>
          <option value="प्रवास">प्रवास</option>
          <option value="वीज/पाणी">वीज/पाणी</option>
          <option value="छपाई">छपाई</option>
          <option value="देणगी वितरण">देणगी वितरण</option>
          <option value="इतर खर्च">इतर खर्च</option>
        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setPaymentFilter(e.target.value)} data-testid="expense-filter-payment">
          <option value="">सर्व मोड</option>
          <option value="CASH">रोख</option>
          <option value="BANK">बँक</option>
          <option value="UPI">UPI</option>
        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setScopeFilter(e.target.value)} data-testid="expense-filter-scope">
          <option value="">सर्व प्रकार</option>
          <option value="REGULAR">नियमित मंडळ</option>
          <option value="PROGRAM">कार्यक्रम</option>
        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setProgramFilter(e.target.value)} data-testid="expense-filter-program">
          <option value="">सर्व कार्यक्रम</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>


      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full bg-white border">
          <thead>
            <tr className="bg-gray-100">
              <th className="p-2 cursor-pointer" onClick={() => toggleSort('date')}>
                तारीख {sortField === 'date' ? (sortAsc ? '▲' : '▼') : ''}
              </th>
              <th className="p-2">वर्ग</th>
              <th className="p-2">वर्णन</th>
              <th className="p-2">रक्कम (₹)</th>
              <th className="p-2">पेमेंट मोड</th>
              <th className="p-2">प्रकार</th>
              <th className="p-2">कार्यक्रम</th>
              <th className="p-2">क्रिया</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-4 text-center text-gray-500">
                  कोणतेही खर्च नोंदी आढळले नाहीत.
                </td>
              </tr>
            ) : (
              data.map((tx) => (
                <tr key={tx.id} className="border-t">
                  <td className="p-2">{tx.date}</td>
                  <td className="p-2">{tx.category}</td>
                  <td className="p-2">{tx.description}</td>
                  <td className="p-2 text-right">{tx.amount.toLocaleString('mr-IN')}</td>
                  <td className="p-2">{tx.paymentMode}</td>
                  <td className="p-2">{tx.scope === 'REGULAR' ? 'नियमित' : 'कार्यक्रम'}</td>
                  <td className="p-2">
                    {tx.scope === 'PROGRAM' ?
                      programs.find((p) => p.id === tx.programId)?.name ?? ''
                      : '-'}
                  </td>
                  <td className="p-2 space-x-2">
                    <button onClick={() => setEditTx(tx)} className="px-2 py-1 bg-amber-500 text-white rounded text-sm">
                      संपादित करा
                    </button>
                    <button
                      onClick={() => {
                        setCancelReason('');
                        setCancelError(
                          regularMonthClosed(tx)
                            ? 'या महिन्याच्या नोंदींना बंद केले गेले आहेत; रद्दीकरण अवरोधित केले.'
                            : ''
                        );
                        setCancelTx(tx);
                      }}
                      className="px-2 py-1 bg-red-500 text-white rounded text-sm"
                    >
                      रद्द करा
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Modal */}
      <Modal isOpen={!!editTx} onClose={() => setEditTx(null)} title="खर्च नोंद संपादित करा">
        {editTx && (
          <ExpenseForm editTransaction={editTx} onCancelEdit={() => setEditTx(null)} onSuccess={handleEditSave} />
        )}
      </Modal>

      {/* Cancel Modal */}
      <Modal isOpen={!!cancelTx} onClose={() => { setCancelTx(null); setCancelReason(''); setCancelError(''); }} title="खर्च रद्द करा">
        <div className="space-y-4">
          <p className="text-gray-700">कृपया रद्दी कारण प्रविष्ट करा (मराठी):</p>
          <textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="w-full border rounded px-2 py-1"
            rows={3}
            disabled={!!cancelTx && regularMonthClosed(cancelTx)}
          />
          {cancelError && <p className="text-red-600" role="alert">{cancelError}</p>}
          <div className="flex space-x-2">
            <button
              onClick={confirmCancel}
              disabled={!!cancelTx && regularMonthClosed(cancelTx)}
              className="px-4 py-2 bg-red-600 text-white rounded disabled:opacity-50"
            >
              होय, खर्च रद्द करा
            </button>
            <button onClick={() => { setCancelTx(null); setCancelReason(''); setCancelError(''); }} className="px-4 py-2 bg-gray-300 text-gray-800 rounded">
              नाही, परत जा
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
