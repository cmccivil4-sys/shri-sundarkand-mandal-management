// src/types/Transaction.ts
export type AccountingScope = 'REGULAR' | 'PROGRAM';
export type PaymentMode = 'CASH' | 'BANK' | 'UPI';

export interface BaseTransaction {
  id: string; // generated UUID
  date: string; // ISO date string
  category: string;
  description: string;
  amount: number;
  paymentMode: PaymentMode;
  scope: AccountingScope;
  programId?: string; // required if scope === 'PROGRAM'
  notes?: string;
  createdAt: string; // timestamp
  updatedAt: string; // timestamp
  cancelled?: boolean;
  cancelReason?: string;
}

export interface IncomeTransaction extends BaseTransaction {
  payer?: string;
  referenceNumber?: string;
  receiptRequired: boolean;
  receiptNumber?: string; // generated if receiptRequired
}

export interface ExpenseTransaction extends BaseTransaction {
  vendor?: string;
  voucherNumber?: string;
  documentRef?: string;
}

export interface Program {
  id: string;
  name: string;
  date: string; // ISO date
  description?: string;
  status: 'PLANNED' | 'ONGOING' | 'COMPLETED';
}

export interface Summary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  byPaymentMode: Record<PaymentMode, { income: number; expense: number }>; // for future tracking
}
