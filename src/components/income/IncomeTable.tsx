// src/components/income/IncomeTable.tsx
import React, { useState, useMemo } from 'react';
import { getTransactions, editTransaction, cancelTransaction } from '../../services/transactionService';
import { IncomeTransaction, Program } from '../../types/Transaction';
import { getPrograms } from '../../services/programService';
import { Modal } from '../common/Modal';
import { IncomeForm } from './IncomeForm';
import { isMonthReady } from '../../services/archiveService';
import { getMonthKey } from '../../utils/date';

/** Simple utility to filter only income transactions */
function useIncomeData() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [sortField, setSortField] = useState<'date' | 'amount'>('date');
  const [sortAsc, setSortAsc] = useState(true);

  // Load data once (simple, not reactive to external changes). In real app you would use context or a state manager.
  const all = getTransactions();
  const incomes = all.filter((t): t is IncomeTransaction => (t as any).receiptRequired !== undefined && !(t as any).cancelled);

  const programs = getPrograms();

  const filtered = useMemo(() => {
    return incomes
      .filter((i) => {
        const matchesSearch =
          i.description.toLowerCase().includes(search.toLowerCase()) ||
          (i.payer?.toLowerCase() ?? '').includes(search.toLowerCase());
        const matchesCategory = categoryFilter ? i.category === categoryFilter : true;
        const matchesPayment = paymentFilter ? i.paymentMode === paymentFilter : true;
        const matchesScope = scopeFilter ? i.scope === scopeFilter : true;
        const matchesProgram = programFilter ? i.programId === programFilter : true;
        return matchesSearch && matchesCategory && matchesPayment && matchesScope && matchesProgram;
      })
      .sort((a, b) => {
        let comp = 0;
        if (sortField === 'date') {
          comp = a.date.localeCompare(b.date);
        } else {
          comp = a.amount - b.amount;
        }

        return sortAsc ? comp : -comp;
      });
  }, [incomes, search, categoryFilter, paymentFilter, scopeFilter, programFilter, sortField, sortAsc]);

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
  onRefresh?: () => void; // called after edit to let parent reload if needed
}

export const IncomeTable: React.FC<Props> = ({ onRefresh }) => {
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
  } = useIncomeData();

  const [editTx, setEditTx] = useState<IncomeTransaction | null>(null);

  const [cancelTx, setCancelTx] = useState<IncomeTransaction | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const regularMonthClosed = (_tx: IncomeTransaction): boolean => {
    return false; // Historical and current months are never locked from cancellation
  };


  const handleEditSave = () => {
    // After editing, refresh table via simple reload (getTransactions reads from storage)
    setEditTx(null);
    if (onRefresh) onRefresh();
  };

  const closeCancelModal = () => {
    setShowCancelModal(false);
    setCancelTx(null);
    setCancelReason('');
    setCancelError('');
  };

  const openCancelModal = (tx: IncomeTransaction) => {
    setCancelTx(tx);
    setCancelReason('');
    setShowCancelModal(true);
    if (tx.cancelled) {
      setCancelError('ही नोंद आधीच रद्द केली आहे.');
      return;
    }
    if (regularMonthClosed(tx)) {
      setCancelError('या महिन्याच्या नोंदींना बंद केले गेले आहेत; रद्दीकरण अवरोधित केले.');
      return;
    }
    setCancelError('');
  };

  // Handle cancellation confirmation
  const handleCancelConfirm = () => {
    if (!cancelTx) return;
    if (cancelTx.cancelled) {
      setCancelError('ही नोंद आधीच रद्द केली आहे.');
      return;
    }
    if (!cancelReason.trim()) {
      setCancelError('रद्दीकरण कारण आवश्यक आहे.');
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
    closeCancelModal();
    if (onRefresh) onRefresh();
  };

  const toggleSort = (field: 'date' | 'amount') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
        <input
          type="text"
          placeholder="शोध..."
          className="border rounded px-2 py-1"
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="border rounded px-2 py-1" onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">सर्व वर्ग</option>
          <option value="देणगी">देणगी</option>
          <option value="वर्गणी">वर्गणी</option>
          <option value="दानपेटी">दानपेटी</option>
          <option value="सदस्य योगदान">सदस्य योगदान</option>
          <option value="कार्यक्रम देणगी">कार्यक्रम देणगी</option>
          <option value="व्याज">व्याज</option>
          <option value="इतर जमा">इतर जमा</option>

        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setPaymentFilter(e.target.value)}>
          <option value="">सर्व मोड</option>
          <option value="CASH">रोख</option>
          <option value="BANK">बँक</option>
          <option value="UPI">UPI</option>
        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setScopeFilter(e.target.value)}>
          <option value="">सर्व प्रकार</option>
          <option value="REGULAR">नियमित मंडळ</option>
          <option value="PROGRAM">कार्यक्रम</option>
        </select>
        <select className="border rounded px-2 py-1" onChange={(e) => setProgramFilter(e.target.value)}>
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
                  कोणतेही आयन नोंदी आढळले नाहीत.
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
                    <button
                      onClick={() => setEditTx(tx)}
                      className="px-2 py-1 bg-amber-500 text-white rounded text-sm"
                    >
                      संपादित करा
                    </button>
                    <button
                      onClick={() => openCancelModal(tx)}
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
      <Modal isOpen={!!editTx} onClose={() => setEditTx(null)} title="आय नोंद संपादित करा">
        {editTx && (
          <IncomeForm
            editTransaction={editTx}
            onCancelEdit={() => setEditTx(null)}
            onSuccess={handleEditSave}
          />
        )}
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal isOpen={showCancelModal} onClose={closeCancelModal} title="रद्दीकरण पुष्टीकरण">
        {cancelTx && (
          <div className="space-y-4">
            <p>Transaction ID: {cancelTx.id}</p>
            <p>Amount: {cancelTx.amount.toLocaleString('mr-IN')}</p>
            <textarea
              placeholder="रद्दीकरण कारण (आवश्यक)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full border rounded p-2"
              rows={3}
              disabled={!!cancelTx.cancelled || regularMonthClosed(cancelTx)}
            />
            {cancelError && <p className="text-red-600" role="alert">{cancelError}</p>}
            <div className="flex justify-end space-x-2">
              <button
                onClick={handleCancelConfirm}
                disabled={!!cancelTx.cancelled || regularMonthClosed(cancelTx)}
                className="px-3 py-1 bg-red-600 text-white rounded disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                onClick={closeCancelModal}
                className="px-3 py-1 bg-gray-300 rounded"
              >
                बंद करा
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
