// src/components/income/IncomeForm.tsx
import React, { useState, useEffect } from 'react';
import { addIncome, editTransaction as editTxService } from '../../services/transactionService';
import { getPrograms } from '../../services/programService';
import { getSettings } from '../../services/settingsService';
import { Program, IncomeTransaction } from '../../types/Transaction';

interface IncomeFormProps {
  onSuccess?: () => void; // callback to refresh list after add/edit
  editTransaction?: IncomeTransaction; // if provided, form works in edit mode
  onCancelEdit?: () => void;
  defaultDate?: string;
}

const incomeCategories = [
  'देणगी',
  'वर्गणी',
  'दानपेटी',
  'सदस्य योगदान',
  'कार्यक्रम देणगी',
  'व्याज',
  'इतर जमा',
];

const paymentModes = ['CASH', 'BANK', 'UPI'] as const;
const scopes = ['REGULAR', 'PROGRAM'] as const;

export const IncomeForm: React.FC<IncomeFormProps> = ({ onSuccess, editTransaction, onCancelEdit, defaultDate }) => {
  const isEdit = !!editTransaction;
  const [date, setDate] = useState(editTransaction?.date ?? defaultDate ?? '');
  const [category, setCategory] = useState(editTransaction?.category ?? '');
  const [description, setDescription] = useState(editTransaction?.description ?? '');
  const [payer, setPayer] = useState((editTransaction as any)?.payer ?? '');
  const defaults = getSettings();
  const [amount, setAmount] = useState(editTransaction?.amount?.toString() ?? '');
  const [paymentMode, setPaymentMode] = useState(editTransaction?.paymentMode ?? defaults.defaultPaymentMode);
  const [scope, setScope] = useState(editTransaction?.scope ?? defaults.defaultScope);
  const [programId, setProgramId] = useState(editTransaction?.programId ?? '');
  const [referenceNumber, setReferenceNumber] = useState((editTransaction as any)?.referenceNumber ?? '');
  const [notes, setNotes] = useState(editTransaction?.notes ?? '');
  const [receiptRequired, setReceiptRequired] = useState((editTransaction as any)?.receiptRequired ?? false);
  const [errors, setErrors] = useState<string[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);

  useEffect(() => {
    // Load programs for dropdown
    setPrograms(getPrograms());
  }, []);

  const resetForm = () => {
    setDate(defaultDate ?? '');
    setCategory('');
    setDescription('');
    setPayer('');
    const currentDefaults = getSettings();
    setAmount('');
    setPaymentMode(currentDefaults.defaultPaymentMode);
    setScope(currentDefaults.defaultScope);
    setProgramId('');
    setReferenceNumber('');
    setNotes('');
    setReceiptRequired(false);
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
      payer: payer || undefined,
      referenceNumber: referenceNumber || undefined,
      receiptRequired,
    };
    let result;
    if (isEdit && editTransaction) {
      const updated: IncomeTransaction = {
        ...editTransaction,
        ...payload,
        id: editTransaction.id,
        createdAt: editTransaction.createdAt,
        cancelled: editTransaction.cancelled,
        receiptNumber: editTransaction.receiptNumber,
        updatedAt: new Date().toISOString(),
      };
      result = editTxService(updated);
    } else {
      result = addIncome(payload as any);
    }
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    // Success
    resetForm();
    setErrors([]);
    if (onSuccess) onSuccess();
    if (onCancelEdit) onCancelEdit();
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white p-4 rounded shadow-sm space-y-4">
      {errors.length > 0 && (
        <div className="bg-red-100 text-red-800 p-2 rounded">
          <ul className="list-disc list-inside">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">तारीख</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">वर्ग</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full border rounded px-2 py-1">
            <option value="">-- निवडा --</option>
            {incomeCategories.map((c) => (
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
          <label className="block text-sm font-medium mb-1">देणेकर्ता / दाते (ऐच्छिक)</label>
          <input type="text" value={payer} onChange={(e) => setPayer(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">संकेत क्रमांक (ऐच्छिक)</label>
          <input type="text" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} className="w-full border rounded px-2 py-1" />
        </div>
        <div className="sm:col-span-2">
          <label className="inline-flex items-center">
            <input type="checkbox" checked={receiptRequired} onChange={(e) => setReceiptRequired(e.target.checked)} className="mr-2" />
            रसीद आवश्यक आहे?
          </label>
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
