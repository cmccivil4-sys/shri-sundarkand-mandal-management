// src/types/Transaction.ts
export type AccountingScope = 'REGULAR' | 'PROGRAM';
export type PaymentMode = 'CASH' | 'BANK' | 'UPI';
export type DepartmentKey = 'PUJA' | 'MAHAPRASAD' | 'KARYAKRAM_UTSAV' | 'HARIPATH' | 'OTHER';

export interface BaseTransaction {
  id: string; // generated UUID
  date: string; // ISO date string
  category: string;
  description: string;
  amount: number;
  paymentMode: PaymentMode;
  scope: AccountingScope;
  programId?: string; // required if scope === 'PROGRAM'
  department?: DepartmentKey; // optional until the additive database migration is applied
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

export interface ProgramLink {
  label: string;
  url: string;
}

export interface Program {
  id: string;
  name: string;
  titleEn?: string;
  date: string; // ISO date (YYYY-MM-DD)
  endDate?: string; // Optional end date for multi-day events
  eventTime?: string;
  location?: string;
  description?: string;
  abstract?: string;
  status: 'PLANNED' | 'ONGOING' | 'COMPLETED';
  category?: 'MANDAL_PROGRAM' | 'SUNDARKAND_PATH' | 'SPECIAL_RELIGIOUS' | 'IMPORTANT_DAY';
  visibility?: 'PUBLIC' | 'INTERNAL';
  recurrenceRule?: 'NONE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  notifyEnabled?: boolean;
  notifyVersion?: number;
  imageUrl?: string;
  relatedLinks?: ProgramLink[];
}

export interface Summary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  byPaymentMode: Record<PaymentMode, { income: number; expense: number }>; // for future tracking
}

export interface Member {
  id: string;
  name: string;
  role?: string; // Organizational designation (e.g., अध्यक्ष, सदस्य) — not a login role
  phone?: string;
  email?: string;
  address?: string;
  joinedDate?: string; // YYYY-MM-DD
  birthDate?: string; // YYYY-MM-DD (optional, pending backend contract)
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MandalSettings {
  mandalName: string;
  registrationNumber?: string;
  address?: string;
  defaultPaymentMode: PaymentMode;
  defaultScope: AccountingScope;
  showCancelledInReports: boolean;
  includePaymentBreakdownInExport: boolean;
  currencySymbol: string;
  updatedAt: string;
}
