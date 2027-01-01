import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { PathBookingRequest } from '../src/utils/pathBooking.ts';
import {
  DEFAULT_PATH_BOOKING_PDF_OPTIONS,
  PATH_BOOKING_PDF_COLUMNS,
  buildPathBookingPdfColumnWidths,
  buildPathBookingPdfFileName,
  buildPathBookingPdfFilterSummary,
  buildPathBookingPdfRows,
  canExportPathBookings,
  computePathBookingPdfSummary,
  filterAndSortBookingsForPdf,
  formatBookingCellValue,
  getPathBookingPdfCopy,
  getSelectedPdfColumns,
  resolveDateRangeForPreset,
} from '../src/utils/pathBookingPdf.ts';

const SAMPLE_BOOKINGS: PathBookingRequest[] = [
  {
    id: 'aaaabbbb-1111-2222-3333-444455556666',
    bookingType: 'SATURDAY_MANDIR',
    venueType: 'MANDIR',
    familyName: 'देशमुख कुटुंब',
    mobile: '9876543210',
    preferredDate: '2027-01-09',
    startTime: '18:00',
    endTime: '21:30',
    address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
    participantsCount: 40,
    notes: 'प्रसाद सेवा',
    adminNote: 'मंजूर केले',
    status: 'APPROVED',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  },
  {
    id: 'ccccdddd-1111-2222-3333-444455556666',
    bookingType: 'OTHER_DAY',
    venueType: 'HOME',
    familyName: 'कुलकर्णी परिवार',
    mobile: '9123456789',
    preferredDate: '2027-01-12',
    startTime: '17:00',
    endTime: '20:00',
    address: 'फ्लॅट २०२, ऊर्जानगर',
    participantsCount: 25,
    status: 'PENDING',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  },
  {
    id: 'eeeeffff-1111-2222-3333-444455556666',
    bookingType: 'OTHER_DAY',
    venueType: 'OTHER_LOCATION',
    familyName: 'पाटील कुटुंब',
    mobile: '9988776655',
    preferredDate: '2026-12-20',
    startTime: '16:00',
    endTime: '19:00',
    address: 'सामुदायिक हॉल',
    participantsCount: 60,
    status: 'CANCELLED',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
  },
  {
    id: '11112222-3333-4444-5555-666677778888',
    bookingType: 'SATURDAY_MANDIR',
    venueType: 'MANDIR',
    familyName: 'जोशी कुटुंब',
    mobile: '9000011111',
    preferredDate: '2027-02-06',
    startTime: '18:00',
    endTime: '21:30',
    address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
    participantsCount: 35,
    status: 'RESCHEDULED',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-02T00:00:00Z',
  },
];

describe('Customizable Path Booking PDF Export utilities', () => {
  it('resolves date presets accurately including year boundaries and reversed custom dates', () => {
    assert.deepEqual(resolveDateRangeForPreset('ALL', '', '', '2027-01-15'), {
      from: null,
      to: null,
    });
    assert.deepEqual(resolveDateRangeForPreset('UPCOMING', '', '', '2027-01-15'), {
      from: '2027-01-15',
      to: null,
    });
    assert.deepEqual(resolveDateRangeForPreset('THIS_MONTH', '', '', '2027-01-15'), {
      from: '2027-01-01',
      to: '2027-01-31',
    });
    assert.deepEqual(resolveDateRangeForPreset('NEXT_MONTH', '', '', '2026-12-10'), {
      from: '2027-01-01',
      to: '2027-01-31',
    });
    assert.deepEqual(resolveDateRangeForPreset('CUSTOM', '2027-02-20', '2027-02-05', '2027-01-01'), {
      from: '2027-02-05',
      to: '2027-02-20',
    });
  });

  it('filters by booking type, status, date range, and sorts cleanly', () => {
    const upcoming = filterAndSortBookingsForPdf(
      SAMPLE_BOOKINGS,
      DEFAULT_PATH_BOOKING_PDF_OPTIONS,
      '2027-01-01'
    );
    assert.deepEqual(
      upcoming.map((b) => b.familyName),
      ['देशमुख कुटुंब', 'कुलकर्णी परिवार', 'जोशी कुटुंब']
    );

    const satOnlyDesc = filterAndSortBookingsForPdf(
      SAMPLE_BOOKINGS,
      {
        ...DEFAULT_PATH_BOOKING_PDF_OPTIONS,
        bookingType: 'SATURDAY_MANDIR',
        statuses: ['APPROVED', 'RESCHEDULED'],
        datePreset: 'ALL',
        sortOrder: 'date_desc',
      },
      '2027-01-01'
    );
    assert.deepEqual(
      satOnlyDesc.map((b) => b.familyName),
      ['जोशी कुटुंब', 'देशमुख कुटुंब']
    );

    const thisMonth = filterAndSortBookingsForPdf(
      SAMPLE_BOOKINGS,
      {
        ...DEFAULT_PATH_BOOKING_PDF_OPTIONS,
        datePreset: 'THIS_MONTH',
        statuses: ['APPROVED', 'PENDING', 'RESCHEDULED', 'CANCELLED'],
      },
      '2027-01-05'
    );
    assert.equal(thisMonth.length, 2);

    const byStatus = filterAndSortBookingsForPdf(
      SAMPLE_BOOKINGS,
      {
        ...DEFAULT_PATH_BOOKING_PDF_OPTIONS,
        statuses: ['PENDING', 'APPROVED', 'RESCHEDULED'],
        sortOrder: 'status',
      },
      '2027-01-01'
    );
    assert.deepEqual(
      byStatus.map((b) => b.status),
      ['APPROVED', 'PENDING', 'RESCHEDULED']
    );
  });

  it('computes accurate summary counts and participant totals', () => {
    const summary = computePathBookingPdfSummary(SAMPLE_BOOKINGS);
    assert.equal(summary.total, 4);
    assert.equal(summary.approved, 1);
    assert.equal(summary.pending, 1);
    assert.equal(summary.rescheduled, 1);
    assert.equal(summary.cancelled, 1);
    assert.equal(summary.rejected, 0);
    assert.equal(summary.saturdayCount, 2);
    assert.equal(summary.otherDayCount, 2);
    assert.equal(summary.totalParticipants, 160);
  });

  it('orders selected columns canonically and computes proportional widths summing to usable width', () => {
    const cols = getSelectedPdfColumns(['status', 'familyName', 'date', 'address']);
    assert.deepEqual(
      cols.map((c) => c.key),
      ['date', 'familyName', 'address', 'status']
    );

    const landscapeWidths = buildPathBookingPdfColumnWidths(cols, 273);
    const sumLandscape = Math.round(landscapeWidths.reduce((s, w) => s + w, 0) * 100) / 100;
    assert.equal(sumLandscape, 273);

    const allColsWidths = buildPathBookingPdfColumnWidths(PATH_BOOKING_PDF_COLUMNS, 186);
    const sumPortrait = Math.round(allColsWidths.reduce((s, w) => s + w, 0) * 100) / 100;
    assert.equal(sumPortrait, 186);
  });

  it('formats cells, builds rows, generates safe filenames, and supports mr/hi/en copy', () => {
    assert.equal(formatBookingCellValue(SAMPLE_BOOKINGS[0], 'refId'), 'AAAABBBB');
    assert.equal(formatBookingCellValue(SAMPLE_BOOKINGS[0], 'date'), '09/01/2027');
    assert.equal(formatBookingCellValue(SAMPLE_BOOKINGS[0], 'bookingType'), 'शनिवार मंदिर');
    assert.equal(formatBookingCellValue(SAMPLE_BOOKINGS[1], 'notes'), '—');

    const cols = getSelectedPdfColumns(['date', 'familyName', 'participantsCount', 'status']);
    const rows = buildPathBookingPdfRows([SAMPLE_BOOKINGS[0]], cols);
    assert.deepEqual(rows, [['09/01/2027', 'देशमुख कुटुंब', '40', 'मंजूर']]);

    assert.equal(
      buildPathBookingPdfFileName(
        { bookingType: 'SATURDAY_MANDIR', datePreset: 'THIS_MONTH' },
        '2027-01-05'
      ),
      'path-bookings-saturday-mandir-this-month-2027-01-05.pdf'
    );

    const filterMeta = buildPathBookingPdfFilterSummary(DEFAULT_PATH_BOOKING_PDF_OPTIONS, '2027-01-01');
    assert.match(filterMeta, /सर्व प्रकार/);
    assert.match(filterMeta, /2027-01-01/);

    assert.ok(getPathBookingPdfCopy('mr').downloadLabel.includes('PDF'));
    assert.ok(getPathBookingPdfCopy('hi').downloadLabel.includes('PDF'));
    assert.ok(getPathBookingPdfCopy('en').downloadLabel.includes('PDF'));
  });

  it('restricts Path Booking PDF export strictly to Admin and Co-Admin in helper, UI, modal, and service', () => {
    assert.equal(canExportPathBookings('admin'), true);
    assert.equal(canExportPathBookings('sub_admin'), true);
    assert.equal(canExportPathBookings('member'), false);
    assert.equal(canExportPathBookings('user'), false);
    assert.equal(canExportPathBookings(null), false);
    assert.equal(canExportPathBookings(undefined), false);
    assert.equal(canExportPathBookings('guest'), false);

    const panelSrc = fs.readFileSync(
      path.resolve('src/components/programs/PathBookingPanel.tsx'),
      'utf8'
    );
    const modalSrc = fs.readFileSync(
      path.resolve('src/components/programs/PathBookingPdfExportModal.tsx'),
      'utf8'
    );
    const serviceSrc = fs.readFileSync(
      path.resolve('src/services/pathBookingPdfService.ts'),
      'utf8'
    );

    assert.match(panelSrc, /PathBookingPdfExportModal/);
    assert.match(panelSrc, /canExportPdf = canManage && canExportPathBookings\(role\)/);
    assert.match(panelSrc, /canExportPdf && \(/);
    assert.match(panelSrc, /path-booking-export-pdf-btn/);
    assert.match(modalSrc, /canExportPathBookings\(role\)/);
    assert.match(modalSrc, /if \(!isAuthorized\) return null;/);
    assert.match(serviceSrc, /getActiveMandalContext\(\)/);
    assert.match(serviceSrc, /canExportPathBookings\(ctx\.role\)/);
  });
});
