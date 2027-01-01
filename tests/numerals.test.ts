import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAsciiDigits,
  keepFlexibleDigits,
  normalizeDecimalInput,
  parseFlexibleInteger,
  parseFlexibleNumber,
  toAsciiDigits,
} from '../src/utils/numerals.ts';
import { normalizePinInput } from '../src/utils/pinInput.ts';
import { normalizeIndianMobile, validatePathBookingInput } from '../src/utils/pathBooking.ts';
import {
  formatTelHref,
  formatWhatsAppHref,
  validateContactInfo,
} from '../src/utils/mandalContact.ts';
import { normalizePhoneForMessaging } from '../src/utils/receiptShare.ts';

describe('Flexible Marathi & English numeral/text input support', () => {
  it('converts Devanagari and mixed numerals to ASCII while keeping text intact', () => {
    assert.equal(toAsciiDigits('पावती क्र. १२३४ / 56'), 'पावती क्र. 1234 / 56');
    assert.equal(toAsciiDigits('٠١٢३४५६७८९'), '0123456789');
    assert.equal(extractAsciiDigits('९८७६५-४३२१०'), '9876543210');
    assert.equal(keepFlexibleDigits('सहभागी २५ जण!'), '२५');
  });

  it('parses decimal and integer amounts entered in Marathi, English, or mixed digits', () => {
    assert.equal(normalizeDecimalInput('१,२५०.५०'), '1250.50');
    assert.equal(parseFlexibleNumber('१०००'), 1000);
    assert.equal(parseFlexibleNumber('१,२५०.७५'), 1250.75);
    assert.equal(parseFlexibleNumber('25०.5'), 250.5);
    assert.equal(parseFlexibleInteger('२५'), 25);
    assert.ok(Number.isNaN(parseFlexibleInteger('२५.५')));
    assert.ok(Number.isNaN(parseFlexibleNumber('')));
    assert.ok(Number.isNaN(parseFlexibleNumber('abc')));
  });

  it('accepts Marathi digits across PIN, Path Booking, Mandal Contact, and WhatsApp receipt validators', () => {
    assert.equal(normalizePinInput('१२३४५६'), '123456');
    assert.equal(normalizeIndianMobile('९८७६५४३२१०'), '9876543210');
    assert.equal(normalizeIndianMobile('+९१ ९८७६५ ४३२१०'), '9876543210');

    const bookingCheck = validatePathBookingInput({
      familyName: 'श्री. पाटील कुटुंब',
      mobile: '९८७६५४३२१०',
      preferredDate: '2026-12-26',
      startTime: '18:00',
      endTime: '21:30',
      address: 'ऊर्जानगर मंदिर, चंद्रपूर',
      participantsCount: parseFlexibleInteger('२५'),
    });
    assert.equal(bookingCheck.valid, true);

    assert.equal(
      validateContactInfo({ name: 'संतोष पाटील', mobileNumber: '९८७६५४३२१०', email: '' }).valid,
      true,
    );
    assert.equal(formatTelHref('+९१ ९८७६५ ४३२१०'), 'tel:+919876543210');
    assert.equal(formatWhatsAppHref('९८७६५४३२१०'), 'https://wa.me/919876543210');

    const msgPhone = normalizePhoneForMessaging('९८७६५४३२१०');
    assert.equal(msgPhone.valid, true);
    assert.equal(msgPhone.waDigits, '919876543210');
  });
});
