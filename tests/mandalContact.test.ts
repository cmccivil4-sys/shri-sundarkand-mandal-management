import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MANDIR_MAP_URL,
  DEFAULT_MANDAL_CONTACT_INFO,
  sanitizeContactInfo,
  validateContactInfo,
  formatTelHref,
  formatWhatsAppHref,
  formatMailtoHref,
} from '../src/utils/mandalContact.ts';
import { getRolePermissions } from '../src/utils/rolePermissions.ts';

describe('mandalContact utilities', () => {
  it('uses the verified mandir Google Maps URL', () => {
    assert.equal(MANDIR_MAP_URL, 'https://maps.app.goo.gl/Ag7fCg3supabMedK6');
  });

  it('sanitizes invalid or missing stored data to clean defaults', () => {
    assert.deepEqual(sanitizeContactInfo(null), DEFAULT_MANDAL_CONTACT_INFO);
    assert.deepEqual(sanitizeContactInfo('bad'), DEFAULT_MANDAL_CONTACT_INFO);

    const clean = sanitizeContactInfo({
      name: '  श्री राजेश कुलकर्णी  ',
      mobileNumber: '  9876543210  ',
      email: '  mandal@example.com  ',
      updatedAt: '2026-12-29T00:00:00.000Z',
    });
    assert.equal(clean.name, 'श्री राजेश कुलकर्णी');
    assert.equal(clean.mobileNumber, '9876543210');
    assert.equal(clean.email, 'mandal@example.com');
  });

  it('validates optional mobile number and email formats', () => {
    assert.equal(validateContactInfo({ name: '', mobileNumber: '', email: '' }).valid, true);
    assert.equal(
      validateContactInfo({ name: 'समिती', mobileNumber: '+91 98765 43210', email: 'info@mandal.org' }).valid,
      true,
    );

    const badMobile = validateContactInfo({ name: 'Test', mobileNumber: '123', email: '' });
    assert.equal(badMobile.valid, false);
    assert.equal(badMobile.errors.mobileNumber, 'invalid_mobile');

    const badEmail = validateContactInfo({ name: 'Test', mobileNumber: '', email: 'not-an-email' });
    assert.equal(badEmail.valid, false);
    assert.equal(badEmail.errors.email, 'invalid_email');
  });

  it('builds safe tel, WhatsApp, and mailto links only for valid values', () => {
    assert.equal(formatTelHref('98765 43210'), 'tel:9876543210');
    assert.equal(formatTelHref('+91 98765-43210'), 'tel:+919876543210');
    assert.equal(formatTelHref('123'), null);

    assert.equal(formatWhatsAppHref('9876543210'), 'https://wa.me/919876543210');
    assert.equal(formatWhatsAppHref('+91 98765 43210'), 'https://wa.me/919876543210');
    assert.equal(formatWhatsAppHref(''), null);

    assert.equal(formatMailtoHref('test@example.com'), 'mailto:test@example.com');
    assert.equal(formatMailtoHref('invalid'), null);
  });

  it('restricts editing संपर्क तपशील strictly to Admin and Co-Admin', () => {
    assert.equal(getRolePermissions('admin').canEditContactDetails, true);
    assert.equal(getRolePermissions('sub_admin').canEditContactDetails, true);
    assert.equal(getRolePermissions('member').canEditContactDetails, false);
    assert.equal(getRolePermissions('user').canEditContactDetails, false);
    assert.equal(getRolePermissions(null).canEditContactDetails, false);
    assert.equal(getRolePermissions(undefined).canEditContactDetails, false);
  });

  it('includes Contact Us tab in MobileBottomNavigation', () => {
    const mobileNavSource = fs.readFileSync(
      path.resolve('src/components/layout/MobileBottomNavigation.tsx'),
      'utf8',
    );
    assert.match(mobileNavSource, /to:\s*'\/contact'/);
    assert.match(mobileNavSource, /PhoneCall/);
  });
});
