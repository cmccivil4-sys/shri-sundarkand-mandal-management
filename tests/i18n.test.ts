import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_LANGUAGE_OPTIONS,
  TAB_LABELS,
  getCalendarLanguageForApp,
  getPreferredAppLanguage,
  getRouteHeaderTitle,
  normalizeAppLanguage,
  translateUiText,
} from '../src/utils/i18n.ts';

test('supports Marathi, Hindi, and English options and normalizes unknown values to Marathi', () => {
  assert.deepEqual(
    APP_LANGUAGE_OPTIONS.map((o) => o.code),
    ['mr', 'hi', 'en']
  );
  assert.equal(normalizeAppLanguage('mr'), 'mr');
  assert.equal(normalizeAppLanguage('hi'), 'hi');
  assert.equal(normalizeAppLanguage('en'), 'en');
  assert.equal(normalizeAppLanguage('fr'), 'mr');
  assert.equal(normalizeAppLanguage(null), 'mr');
});

test('loads per-user language metadata and defaults existing users to Marathi', () => {
  assert.equal(getPreferredAppLanguage({ preferred_language: 'mr' }), 'mr');
  assert.equal(getPreferredAppLanguage({ preferred_language: 'hi' }), 'hi');
  assert.equal(getPreferredAppLanguage({ preferred_language: 'en' }), 'en');
  assert.equal(getPreferredAppLanguage({ preferred_language: 'fr' }), 'mr');
  assert.equal(getPreferredAppLanguage({}), 'mr');
  assert.equal(getPreferredAppLanguage(null), 'mr');

  const context = fs.readFileSync(path.resolve('src/contexts/LanguageContext.tsx'), 'utf8');
  assert.ok(context.includes('preferred_language'));
  assert.ok(context.includes('supabaseClient.auth.updateUser'));
  assert.ok(context.includes("event === 'SIGNED_IN'"));
  assert.ok(context.includes("event === 'SIGNED_OUT'"));
});

test('maps app language to calendar language cleanly', () => {
  assert.equal(getCalendarLanguageForApp('mr'), 'mr');
  assert.equal(getCalendarLanguageForApp('hi'), 'mr');
  assert.equal(getCalendarLanguageForApp('en'), 'en');
});

test('provides Marathi, Hindi, and English labels for all 8 tabs and header routes', () => {
  const keys = Object.keys(TAB_LABELS) as Array<keyof typeof TAB_LABELS>;
  assert.equal(keys.length, 8);
  for (const key of keys) {
    assert.ok(TAB_LABELS[key].mr.length > 0);
    assert.ok(TAB_LABELS[key].hi.length > 0);
    assert.ok(TAB_LABELS[key].en.length > 0);
  }
  assert.equal(getRouteHeaderTitle('/transactions', 'mr'), 'जमा-खर्च व्यवस्थापन');
  assert.equal(getRouteHeaderTitle('/transactions', 'hi'), 'आय-व्यय प्रबंधन');
  assert.equal(getRouteHeaderTitle('/transactions', 'en'), 'Income & Expense');
  assert.equal(getRouteHeaderTitle('/programs', 'en'), 'Programs & Booking');
  assert.equal(getRouteHeaderTitle('/backup', 'hi'), 'क्लाउड बैकअप और निर्यात');
});

test('translateUiText translates Marathi phrases accurately and preserves whitespace, punctuation, and user data', () => {
  // Marathi passthrough
  assert.equal(translateUiText('जमा-खर्च व्यवस्थापन', 'mr'), 'जमा-खर्च व्यवस्थापन');

  // Exact matches
  assert.equal(translateUiText('एकूण जमा', 'hi'), 'कुल आय');
  assert.equal(translateUiText('एकूण जमा', 'en'), 'Total Income');
  assert.equal(translateUiText('  रद्द करा  ', 'en'), '  Cancel  ');

  // Trailing punctuation preserved
  assert.equal(translateUiText('तारीख *', 'en'), 'Date *');
  assert.equal(translateUiText('तारीख:', 'hi'), 'तारीख:');
  assert.equal(translateUiText('लोड होत आहे…', 'en'), 'Loading…');

  // Compound phrase (month + year, separators, counts, colons)
  assert.equal(translateUiText('डिसेंबर 2026', 'en'), 'December 2026');
  assert.equal(translateUiText('डिसेंबर 2026', 'hi'), 'दिसंबर 2026');
  assert.equal(translateUiText('आगामी कार्यक्रम · 3', 'en'), 'Upcoming Programs · 3');
  assert.equal(translateUiText('सक्रिय (5)', 'en'), 'Active (5)');
  assert.equal(translateUiText('सक्रिय (5)', 'hi'), 'सक्रिय (5)');
  assert.equal(translateUiText('एकूण जमा: ₹5,000', 'en'), 'Total Income: ₹5,000');
  assert.equal(translateUiText('अर्जदार / कुटुंबाचे नाव *', 'hi'), 'आवेदक / परिवार का नाम *');
  assert.equal(translateUiText('अर्जदार / कुटुंबाचे नाव *', 'en'), 'Applicant / Family Name *');
  assert.equal(translateUiText('मंजूर', 'en'), 'Approved');
  assert.equal(translateUiText('सुरू असलेले कार्यक्रम', 'hi'), 'जारी कार्यक्रम');
  assert.equal(translateUiText('दिनदर्शिका', 'en'), 'Dindarshika');
  assert.equal(translateUiText('दिनदर्शिका', 'hi'), 'दिनदर्शिका');
  assert.equal(translateUiText('दिनदर्शिका व तिथी', 'en'), 'Dindarshika & Tithi');


  // Untranslated user data / numbers / emails pass through unchanged
  assert.equal(translateUiText('cmccivil4@gmail.com', 'en'), 'cmccivil4@gmail.com');
  assert.equal(translateUiText('₹12,500', 'hi'), '₹12,500');
  assert.equal(translateUiText('प्रणय कडूकर', 'en'), 'प्रणय कडूकर');
  assert.equal(translateUiText('जमादार', 'en'), 'जमादार'); // short word must not corrupt longer Marathi word
});

test('Header places LanguageSelector beside PIN button and Settings includes Language section', () => {
  const header = fs.readFileSync(path.resolve('src/components/layout/Header.tsx'), 'utf8');
  assert.ok(header.includes('<LanguageSelector variant="header" />'));
  assert.ok(header.indexOf('LanguageSelector') < header.indexOf('openManagePinModal'));

  const settings = fs.readFileSync(path.resolve('src/pages/Settings.tsx'), 'utf8');
  assert.ok(settings.includes('<LanguageSelector variant="settings" />'));
  assert.ok(settings.includes("id=\"language-settings\""));
});
