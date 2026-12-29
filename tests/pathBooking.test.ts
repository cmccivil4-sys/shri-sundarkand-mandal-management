import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookingReceiptMessage,
  validatePathBookingForType,
  type PathBookingInput,
  type PathBookingRequest,
} from '../src/utils/pathBooking.ts';

const saturdayBooking = (participantsCount?: number): PathBookingInput => ({
  bookingType: 'SATURDAY_MANDIR',
  venueType: 'MANDIR',
  familyName: 'श्री देशमुख कुटुंब',
  mobile: '9876543210',
  preferredDate: '2027-01-02',
  startTime: '18:00',
  endTime: '21:30',
  address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
  participantsCount,
});

describe('Path Booking participant count', () => {
  it('accepts the minimum and maximum supported participant counts', () => {
    for (const count of [1, 2000]) {
      const result = validatePathBookingForType(saturdayBooking(count), 'SATURDAY_MANDIR', {
        todayKey: '2026-12-29',
      });
      assert.equal(result.valid, true, result.errors.join(' '));
    }
  });

  it('rejects empty, zero, fractional, negative, and over-limit participant counts', () => {
    for (const count of [Number.NaN, 0, -1, 1.5, 2001]) {
      const result = validatePathBookingForType(saturdayBooking(count), 'SATURDAY_MANDIR', {
        todayKey: '2026-12-29',
      });
      assert.equal(result.valid, false, `Expected count ${String(count)} to be rejected.`);
      assert.ok(result.errors.some((error) => error.includes('सहभागींची संख्या')));
    }
  });

  it('includes the persisted participant count in the booking receipt', () => {
    const booking: PathBookingRequest = {
      id: 'booking-12345678',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'श्री देशमुख कुटुंब',
      mobile: '9876543210',
      preferredDate: '2027-01-02',
      startTime: '18:00',
      endTime: '21:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
      participantsCount: 25,
      status: 'PENDING',
      createdAt: '2026-12-29T10:00:00.000Z',
      updatedAt: '2026-12-29T10:00:00.000Z',
    };
    assert.match(buildBookingReceiptMessage(booking), /सहभागी संख्या:\* 25/);
  });
});
