import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MANDIR_MAP_URL,
  MANDAL_CONTACT_STORAGE_KEY,
  MANDAL_CONTACTS_STORAGE_KEY,
  MAX_MANDAL_CONTACTS,
  DEFAULT_MANDAL_CONTACT_INFO,
  sanitizeContactInfo,
  sanitizeContactsList,
  validateContactInfo,
  validateContactList,
  formatTelHref,
  formatWhatsAppHref,
  formatMailtoHref,
  loadContactsList,
  saveContactsList,
} from '../src/utils/mandalContact.ts';
import { getRolePermissions } from '../src/utils/rolePermissions.ts';

function withMockLocalStorage(initial: Record<string, string>, fn: (store: Map<string, string>) => void) {
  const store = new Map<string, string>(Object.entries(initial));
  const previousWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };
  try {
    fn(store);
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = previousWindow;
    }
  }
}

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

  it('sanitizes multiple contacts, enforces unique ids, and caps at MAX_MANDAL_CONTACTS', () => {
    assert.deepEqual(sanitizeContactsList(null), []);
    assert.deepEqual(sanitizeContactsList({}), []);

    const list = sanitizeContactsList([
      { id: 'c1', name: '  अध्यक्ष  ', role: '  अध्यक्ष  ', mobileNumber: '9876543210', email: 'a@example.com' },
      { id: 'c1', name: 'सचिव', mobileNumber: '9876500000', email: '' },
      null,
    ]);
    assert.equal(list.length, 2);
    assert.equal(list[0].id, 'c1');
    assert.equal(list[0].role, 'अध्यक्ष');
    assert.equal(list[1].id, 'c1_2');
    assert.equal(list[1].name, 'सचिव');

    const overflow = Array.from({ length: MAX_MANDAL_CONTACTS + 5 }, (_, i) => ({
      id: `item_${i}`,
      name: `Person ${i}`,
      mobileNumber: '',
      email: '',
    }));
    assert.equal(sanitizeContactsList(overflow).length, MAX_MANDAL_CONTACTS);
  });

  it('validates multi-contact lists per entry id', () => {
    const ok = validateContactList([
      { id: 'a', name: 'श्री राम', mobileNumber: '9876543210', email: 'ram@mandal.org' },
      { id: 'b', name: 'श्री लक्ष्मण', mobileNumber: '', email: '' },
    ]);
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.errorsById, {});

    const bad = validateContactList([
      { id: 'a', name: 'Valid', mobileNumber: '9876543210', email: '' },
      { id: 'b', name: 'Invalid', mobileNumber: '12', email: 'nope' },
    ]);
    assert.equal(bad.valid, false);
    assert.equal(bad.errorsById.a, undefined);
    assert.equal(bad.errorsById.b?.mobileNumber, 'invalid_mobile');
    assert.equal(bad.errorsById.b?.email, 'invalid_email');
  });

  it('migrates legacy single contact and persists multiple contacts with legacy mirroring', () => {
    withMockLocalStorage(
      {
        [MANDAL_CONTACT_STORAGE_KEY]: JSON.stringify({
          name: 'श्री गणेश कुलकर्णी',
          mobileNumber: '9876543210',
          email: 'ganesh@example.com',
          updatedAt: '2026-12-20T00:00:00.000Z',
        }),
      },
      (store) => {
        const migrated = loadContactsList();
        assert.equal(migrated.length, 1);
        assert.equal(migrated[0].name, 'श्री गणेश कुलकर्णी');

        const saved = saveContactsList([
          ...migrated,
          { name: '   ', mobileNumber: '', email: '' }, // blank row ignored
          { id: 'c2', name: 'श्री विजय जोशी', role: 'सचिव', mobileNumber: '9123456789', email: 'vijay@example.com' },
        ]);
        assert.equal(saved.length, 2);
        assert.equal(saved[1].role, 'सचिव');

        const reloaded = loadContactsList();
        assert.equal(reloaded.length, 2);
        assert.equal(reloaded[1].name, 'श्री विजय जोशी');

        const mirroredLegacy = JSON.parse(store.get(MANDAL_CONTACT_STORAGE_KEY) || '{}');
        assert.equal(mirroredLegacy.name, 'श्री गणेश कुलकर्णी');
        assert.ok(store.has(MANDAL_CONTACTS_STORAGE_KEY));

        // Saving empty list clears both cleanly
        const cleared = saveContactsList([]);
        assert.equal(cleared.length, 0);
        assert.equal(loadContactsList().length, 0);
      },
    );
  });

  it('restricts editing संपर्क तपशील strictly to Admin and Co-Admin', () => {
    assert.equal(getRolePermissions('admin').canEditContactDetails, true);
    assert.equal(getRolePermissions('sub_admin').canEditContactDetails, true);
    assert.equal(getRolePermissions('member').canEditContactDetails, false);
    assert.equal(getRolePermissions('user').canEditContactDetails, false);
    assert.equal(getRolePermissions(null).canEditContactDetails, false);
    assert.equal(getRolePermissions(undefined).canEditContactDetails, false);
  });

  it('wires multi-contact add, edit, remove, and role gating in ContactUs.tsx', () => {
    const src = fs.readFileSync(path.resolve('src/pages/ContactUs.tsx'), 'utf8');
    assert.match(src, /loadContactsList/);
    assert.match(src, /saveContactsList/);
    assert.match(src, /contact-add-btn/);
    assert.match(src, /contact-add-another-btn/);
    assert.match(src, /contact-remove-btn-/);
    assert.match(src, /canEditContactDetails/);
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
