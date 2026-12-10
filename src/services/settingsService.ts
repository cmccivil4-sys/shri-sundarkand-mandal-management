// src/services/settingsService.ts
import { AccountingScope, MandalSettings, PaymentMode } from '../types/Transaction';
import { getItem, setItem } from './storage';

const SETTINGS_KEY = 'settings';

export const DEFAULT_SETTINGS: MandalSettings = {
  mandalName: 'श्री सुंदरकांड मंडळ',
  registrationNumber: '',
  address: '',
  defaultPaymentMode: 'CASH',
  defaultScope: 'REGULAR',
  showCancelledInReports: true,
  includePaymentBreakdownInExport: true,
  currencySymbol: '₹',
  updatedAt: '',
};

const VALID_PAYMENT_MODES: PaymentMode[] = ['CASH', 'BANK', 'UPI'];
const VALID_SCOPES: AccountingScope[] = ['REGULAR', 'PROGRAM'];

export function getSettings(): MandalSettings {
  const stored = getItem<Partial<MandalSettings>>(SETTINGS_KEY);
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  return {
    mandalName: stored.mandalName?.trim() || DEFAULT_SETTINGS.mandalName,
    registrationNumber: stored.registrationNumber?.trim() || '',
    address: stored.address?.trim() || '',
    defaultPaymentMode: VALID_PAYMENT_MODES.includes(stored.defaultPaymentMode as PaymentMode)
      ? (stored.defaultPaymentMode as PaymentMode)
      : DEFAULT_SETTINGS.defaultPaymentMode,
    defaultScope: VALID_SCOPES.includes(stored.defaultScope as AccountingScope)
      ? (stored.defaultScope as AccountingScope)
      : DEFAULT_SETTINGS.defaultScope,
    showCancelledInReports:
      typeof stored.showCancelledInReports === 'boolean'
        ? stored.showCancelledInReports
        : DEFAULT_SETTINGS.showCancelledInReports,
    includePaymentBreakdownInExport:
      typeof stored.includePaymentBreakdownInExport === 'boolean'
        ? stored.includePaymentBreakdownInExport
        : DEFAULT_SETTINGS.includePaymentBreakdownInExport,
    currencySymbol: stored.currencySymbol?.trim() || DEFAULT_SETTINGS.currencySymbol,
    updatedAt: stored.updatedAt || '',
  };
}

export function saveSettings(
  input: Partial<Omit<MandalSettings, 'updatedAt'>>
): MandalSettings | { errors: string[] } {
  const current = getSettings();
  const next: MandalSettings = {
    ...current,
    ...input,
    mandalName: (input.mandalName ?? current.mandalName).trim(),
    registrationNumber: (input.registrationNumber ?? current.registrationNumber ?? '').trim(),
    address: (input.address ?? current.address ?? '').trim(),
    currencySymbol: (input.currencySymbol ?? current.currencySymbol ?? '₹').trim() || '₹',
    updatedAt: new Date().toISOString(),
  };

  const errors: string[] = [];
  if (!next.mandalName || next.mandalName.length < 2) {
    errors.push('मंडळाचे नाव किमान २ अक्षरांचे असणे आवश्यक आहे.');
  }
  if (!VALID_PAYMENT_MODES.includes(next.defaultPaymentMode)) {
    errors.push('कृपया वैध डीफॉल्ट पेमेंट मोड निवडा.');
  }
  if (!VALID_SCOPES.includes(next.defaultScope)) {
    errors.push('कृपया वैध डीफॉल्ट खाते प्रकार निवडा.');
  }

  if (errors.length) return { errors };

  setItem(SETTINGS_KEY, next);
  return next;
}

export function resetSettingsToDefaults(): MandalSettings {
  const defaults: MandalSettings = {
    ...DEFAULT_SETTINGS,
    updatedAt: new Date().toISOString(),
  };
  setItem(SETTINGS_KEY, defaults);
  return defaults;
}
