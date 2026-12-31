import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNotificationWhatsAppShareUrl,
  formatNotificationWhatsAppText,
} from '../src/utils/notifications.ts';
import { buildWhatsAppShareHref } from '../src/utils/pathBirthdayReminders.ts';

describe('One-tap WhatsApp sharing helpers', () => {
  it('formats Marathi and English notice text cleanly for WhatsApp', () => {
    const sample = {
      title: 'शनिवार सुंदरकांड पाठ',
      message: 'संध्याकाळी ७ वाजता मंदिरात उपस्थित राहावे.',
      category: 'PATH' as const,
      pinned: true,
      createdAt: '2026-12-31T10:00:00.000Z',
    };

    const mrText = formatNotificationWhatsAppText(sample, 'mr');
    assert.match(mrText, /\*श्री सुंदरकांड मंडळ\*/);
    assert.match(mrText, /\[पिन\]/);
    assert.match(mrText, /\*शनिवार सुंदरकांड पाठ\*/);
    assert.match(mrText, /31\/12\/2026/);

    const enUrl = buildNotificationWhatsAppShareUrl(sample, 'en');
    assert.ok(enUrl.startsWith('https://wa.me/?text='));
    assert.match(decodeURIComponent(enUrl), /\[Pinned\]/);
  });

  it('uses direct phone link when valid and falls back to group share when phone is missing', () => {
    const direct = buildWhatsAppShareHref('9876543210', 'शुभेच्छा!');
    assert.equal(
      direct,
      `https://wa.me/919876543210?text=${encodeURIComponent('शुभेच्छा!')}`
    );

    const fallback = buildWhatsAppShareHref(undefined, 'शनिवार पाठ स्मरण');
    assert.equal(
      fallback,
      `https://wa.me/?text=${encodeURIComponent('शनिवार पाठ स्मरण')}`
    );

    assert.equal(buildWhatsAppShareHref(undefined, '   '), null);
  });
});
