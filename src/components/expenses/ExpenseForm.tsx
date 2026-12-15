// src/components/expenses/ExpenseForm.tsx
import React, { useState, useEffect } from 'react';
import { addExpense, editTransaction as editTxService } from '../../services/transactionService';
import { getPrograms } from '../../services/programService';
import { getSettings } from '../../services/settingsService';
import { Program, ExpenseTransaction } from '../../types/Transaction';
interface ExpenseFormProps {
  onSuccess?: () => void; // called after successful add/edit
  editTransaction?: ExpenseTransaction; // for edit mode
  onCancelEdit?: () => void;
  defaultDate?: string;
}

const expenseCategories = [
  'पूजा साहित्य',
  'प्रसाद/भोजन',
  'मंडप/सजावट',
  'ध्वनी व्यवस्था',
  'प्रवास',
  'वीज/पाणी',
  'छपाई',
  'देणगी वितरण',
  'इतर खर्च',
];

const paymentModes = ['CASH', 'BANK', 'UPI'] as const;
const scopes = ['REGULAR', 'PROGRAM'] as const;

export const ExpenseForm: React.FC<ExpenseFormProps> = ({ onSuccess, editTransaction, onCancelEdit, defaultDate }) => {
  const isEdit = !!editTransaction;
  const [date, setDate] = useState(editTransaction?.date ?? defaultDate ?? '');
  const [category, setCategory] = useState(editTransaction?.category ?? '');
  const [description, setDescription] = useState(editTransaction?.description ?? '');
  const [vendor, setVendor] = useState((editTransaction as any)?.vendor ?? '');
  const defaults = getSettings();
  const [amount, setAmount] = useState(editTransaction?.amount?.toString() ?? '');
  const [paymentMode, setPaymentMode] = useState(editTransaction?.paymentMode ?? defaults.defaultPaymentMode);
  const [scope, setScope] = useState(editTransaction?.scope ?? defaults.defaultScope);
  const [programId, setProgramId] = useState(editTransaction?.programId ?? '');
  const [voucherNumber, setVoucherNumber] = useState((editTransaction as any)?.voucherNumber ?? '');
  const [notes, setNotes] = useState(editTransaction?.notes ?? '');
  const [documentRef, setDocumentRef] = useState((editTransaction as any)?.documentRef ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);

  useEffect(() => {
    setPrograms(getPrograms());
  }, []);

  const resetForm = () => {
    setDate(defaultDate ?? '');
    setCategory('');
    setDescription('');
    setVendor('');
    const currentDefaults = getSettings();
    setAmount('');
    setPaymentMode(currentDefaults.defaultPaymentMode);
    setScope(currentDefaults.defaultScope);
    setProgramId('');
    setVoucherNumber('');
    setNotes('');
    setDocumentRef('');
    setErrors([]);
  };

  const validate = (): string[] => {
    const errs: string[] = [];
    if (!date) errs.push('कृपया तारीख निवडा.');
    if (!category) errs.push('कृपया वर्ग निवडा.');
    if (!description) errs.push('वर्णन आवश्यक आहे.');
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) errs.push('रक्कम शून्य किंवा नकारात्मक असू शकत नाही.');
    if (!paymentMode) errs.push('पेमेंट मोड निवडा.');
    if (!scope) errs.push('खाते प्रकार निवडा (नियमित / कार्यक्रम).');
    if (scope === 'PROGRAM' && !programId) errs.push('कार्यक्रम निवडा.');
    return errs;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validate();
    if (validation.length) {
      setErrors(validation);
      return;
    }
    const payload = {
      date,
      category,
      description,
      amount: Number(amount),
      paymentMode: paymentMode as any,
      scope: scope as any,
      programId: scope === 'PROGRAM' ? programId : undefined,
      notes: notes || undefined,
      vendor: vendor || undefined,
      voucherNumber: voucherNumber || undefined,
      documentRef: documentRef || undefined,
    };
    let result;
    if (isEdit && editTransaction) {
      // Preserve the original id and cancelled flag
      const updated = { ...(editTransaction as any), ...payload };
      result = editTxService(updated as any);
    } else {
      result = addExpense(payload as any);
    }
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    resetForm();
    if (onSuccess) onSuccess();
    if (onCancelEdit) onCancelEdit();
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white p-4 rounded shadow-sm space-y-4">
      {errors.length > 0 && (
        <div className="bg-red-100 text-red-800 p-2 rounded">
          <ul className="list-disc list-inside">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">तारीख</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full border rounded px-2 py-1" data-testid="expense-date" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">वर्ग</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full border rounded px-2 py-1" data-testid="expense-category">
            <option value="">-- निवडा --</option>
            {expenseCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium mb-1">वर्णन</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="w-full border rounded px-2 py-1" rows={2} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">रक्कम (₹)</label>
          <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">पेमेंट मोड</label>
          <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as any)} className="w-full border rounded px-2 py-1">
            {paymentModes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">खाते प्रकार</label>
          <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="w-full border rounded px-2 py-1">
            {scopes.map((s) => (
              <option key={s} value={s}>
                {s === 'REGULAR' ? 'नियमित मंडळ' : 'कार्यक्रम'}
              </option>
            ))}
          </select>
        </div>
        {scope === 'PROGRAM' && (
          <div>
            <label className="block text-sm font-medium mb-1">कार्यक्रम</label>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} className="w-full border rounded px-2 py-1">
              <option value="">-- निवडा --</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="block text-sm font-medium mb-1">Vendor / Payee (ऐच्छिक)</label>
          <input type="text" value={vendor} onChange={(e) => setVendor(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Bill / Voucher No (ऐच्छिक)</label>
          <input type="text" value={voucherNumber} onChange={(e) => setVoucherNumber(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium mb-1">Supporting Document Ref (ऐच्छिक)</label>
          <input type="text" value={documentRef} onChange={(e) => setDocumentRef(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium mb-1">टीप (ऐच्छिक)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full border rounded px-2 py-1" rows={2} />
        </div>
      </div>
      <div className="flex space-x-2 mt-4">
        <button type="submit" className="px-4 py-2 bg-amber-500 text-white rounded hover:bg-amber-600">
          {isEdit ? 'अपडेट करा' : 'जोडा'}
        </button>
        {isEdit && (
          <button type="button" onClick={onCancelEdit} className="px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400">
            रद्द करा
          </button>
        )}
      </div>
    </form>
  );
};
