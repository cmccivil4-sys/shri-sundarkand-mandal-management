import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  V2_MAIN_TABS,
  canAccessV2Tab,
  getRolePermissions,
  normalizeAppRole,
} from '../src/utils/rolePermissions.ts';
import {
  buildMonthCalendarGrid,
  buildBookingReceiptMessage,
  buildWhatsAppBookingReceiptUrl,
  doTimeRangesOverlap,
  findClientSideSlotConflicts,
  getBookedPathDateParts,
  getDateBookingSummary,
  isSaturdayDateKey,
  isSafeExternalUrl,
  normalizeIndianMobile,
  selectBookedPaths,
  validatePathBookingForType,
  validatePathBookingInput,
  type PathBookingRequest,
} from '../src/utils/pathBooking.ts';
import {
  MAX_BHAJAN_FILE_BYTES,
  clampReaderFontSize,
  filterBhajanDocuments,
  filterSundarkandVerses,
  formatBhajanFileSize,
  toggleBookmarkList,
  validateBhajanFile,
} from '../src/utils/bhajan.ts';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  filterMusicTracksByCategory,
} from '../src/utils/music.ts';
import {
  formatBirthdayDayMonth,
  getUpcomingBirthdays,
  parseBirthMonthDay,
} from '../src/utils/birthdays.ts';

test('Version 2.0 navigation defines exactly 8 main tabs without Sundarkand or Seva/Duty', () => {
  assert.equal(V2_MAIN_TABS.length, 8);
  assert.deepEqual(
    V2_MAIN_TABS.map((t) => t.key),
    ['dashboard', 'transactions', 'reports', 'programs', 'bhajans', 'music', 'members', 'settings']
  );
  const labels = V2_MAIN_TABS.map((t) => t.label);
  assert.equal(labels.includes('Dashboard'), true);
  assert.equal(labels.includes('जमा-खर्च व्यवस्थापन'), true);
  assert.equal(labels.includes('मासिक नोंदी आणि अहवाल'), true);
  assert.equal(labels.includes('कार्यक्रम व्यवस्थापन'), true);
  assert.equal(labels.includes('भजन संग्रह'), true);
  assert.equal(labels.includes('संगीत'), true);
  assert.equal(labels.includes('सभासद व्यवस्थापन'), true);
  assert.equal(labels.includes('Settings'), true);
  assert.equal(labels.some((l) => /seva|duty|सेवा/i.test(l)), false);
  assert.equal(labels.some((l) => /sundarkand|सुंदरकांड/i.test(l)), false);
});

test('Role permission matrix enforces all 4 approved roles accurately', () => {
  assert.equal(normalizeAppRole('admin'), 'admin');
  assert.equal(normalizeAppRole('sub_admin'), 'sub_admin');
  assert.equal(normalizeAppRole('member'), 'member');
  assert.equal(normalizeAppRole('user'), 'user');
  assert.equal(normalizeAppRole('unknown'), 'user');

  // Admin: full access
  const admin = getRolePermissions('admin');
  assert.equal(admin.canViewDashboard, true);
  assert.equal(admin.canManageDashboard, true);
  assert.equal(admin.canAccessAccounting, true);
  assert.equal(admin.canAddIncome, true);
  assert.equal(admin.canAutoApproveExpense, true);
  assert.equal(admin.canAccessReports, true);
  assert.equal(admin.canManagePrograms, true);
  assert.equal(admin.canManageBhajans, true);
  assert.equal(admin.canManageMusic, true);
  assert.equal(admin.canInviteMembers, true);
  assert.equal(admin.canDeleteDirectoryMember, true);
  assert.equal(admin.canEditMandalSettings, true);
  assert.equal(admin.canAccessCloudBackup, true);
  assert.equal(admin.canAccessFactoryReset, true);

  // Co-Admin: Full Dashboard, preserves existing Admin-only restrictions elsewhere
  const coAdmin = getRolePermissions('sub_admin');
  assert.equal(coAdmin.canViewDashboard, true);
  assert.equal(coAdmin.canManageDashboard, true);
  assert.equal(coAdmin.canAccessAccounting, true);
  assert.equal(coAdmin.canAddIncome, false);
  assert.equal(coAdmin.canAutoApproveExpense, false);
  assert.equal(coAdmin.canAccessReports, true);
  assert.equal(coAdmin.canManagePrograms, true);
  assert.equal(coAdmin.canManageBhajans, true);
  assert.equal(coAdmin.canManageMusic, true);
  assert.equal(coAdmin.canAccessMembers, true);
  assert.equal(coAdmin.canManageUserAccounts, true);
  assert.equal(coAdmin.canInviteMembers, false);
  assert.equal(coAdmin.canDeleteDirectoryMember, false);
  assert.equal(coAdmin.canEditMandalSettings, false);
  assert.equal(coAdmin.canAccessCloudBackup, false);
  assert.equal(coAdmin.canAccessFactoryReset, false);

  // Member and User: read + booking + listen + own profile only
  for (const role of ['member', 'user'] as const) {
    assert.equal(canAccessV2Tab('dashboard', role), true);
    assert.equal(canAccessV2Tab('transactions', role), false);
    assert.equal(canAccessV2Tab('reports', role), false);
    assert.equal(canAccessV2Tab('programs', role), true);
    assert.equal(canAccessV2Tab('bhajans', role), true);
    assert.equal(canAccessV2Tab('music', role), true);
    assert.equal(canAccessV2Tab('members', role), false);
    assert.equal(canAccessV2Tab('settings', role), true);

    const perms = getRolePermissions(role);
    assert.equal(perms.canViewDashboard, true);
    assert.equal(perms.canManageDashboard, false);
    assert.equal(perms.canSubmitPathBooking, true);
    assert.equal(perms.canManagePrograms, false);
    assert.equal(perms.canManagePathBookings, false);
    assert.equal(perms.canManageBhajans, false);
    assert.equal(perms.canManageMusic, false);
    assert.equal(perms.canManageUserAccounts, false);
    assert.equal(perms.canAccessCloudBackup, false);
    assert.equal(perms.canAccessFactoryReset, false);
  }
});

test('Path Booking validates inputs, detects overlaps, builds calendar grid, and checks safe URLs', () => {
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '9876543210');

  const validCheck = validatePathBookingInput({
    familyName: 'देशमुख कुटुंब',
    mobile: '9876543210',
    preferredDate: '2026-12-25',
    startTime: '18:00',
    endTime: '21:30',
    address: 'ऊर्जानगर, घर क्र. 12',
  });
  assert.equal(validCheck.valid, true);

  const invalidCheck = validatePathBookingInput({
    familyName: '',
    mobile: '12345',
    preferredDate: '25-12-2026',
    startTime: '20:00',
    endTime: '18:00',
    address: 'abc',
  });
  assert.equal(invalidCheck.valid, false);
  assert.ok(invalidCheck.errors.length >= 4);

  assert.equal(doTimeRangesOverlap('18:00', '20:00', '19:00', '21:00'), true);
  assert.equal(doTimeRangesOverlap('18:00', '20:00', '20:00', '22:00'), false);

  const existing: PathBookingRequest[] = [
    {
      id: 'b1-ref-12345',
      bookingType: 'OTHER_DAY',
      venueType: 'HOME',
      familyName: 'A',
      mobile: '9876543210',
      preferredDate: '2026-12-25',
      startTime: '18:00',
      endTime: '20:00',
      address: 'Addr 1',
      participantsCount: 20,
      status: 'APPROVED',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'b2',
      bookingType: 'OTHER_DAY',
      venueType: 'HOME',
      familyName: 'B',
      mobile: '9876543211',
      preferredDate: '2026-12-25',
      startTime: '18:00',
      endTime: '20:00',
      address: 'Addr 2',
      participantsCount: 15,
      status: 'REJECTED',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'b3',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'C',
      mobile: '9876543212',
      preferredDate: '2026-12-26',
      startTime: '18:00',
      endTime: '20:00',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
      participantsCount: 40,
      status: 'PENDING',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'b4',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'D',
      mobile: '9876543213',
      preferredDate: '2026-12-26',
      startTime: '18:00',
      endTime: '20:00',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
      participantsCount: 30,
      status: 'CANCELLED',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const conflicts = findClientSideSlotConflicts(
    { preferredDate: '2026-12-25', startTime: '19:00', endTime: '21:00' },
    existing
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].id, 'b1-ref-12345');

  const grid = buildMonthCalendarGrid(2026, 11); // December 2026
  assert.equal(grid.length % 7, 0);
  assert.equal(grid.filter((c) => c.inCurrentMonth).length, 31);

  assert.equal(isSafeExternalUrl('https://www.instagram.com/sundarkand_mandal_urjanagar/'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);

  assert.equal(isSaturdayDateKey('2026-12-26'), true);
  assert.equal(isSaturdayDateKey('2026-12-25'), false);
  assert.equal(isSaturdayDateKey('2026-02-31'), false);

  const bookedSummary = getDateBookingSummary('2026-12-25', existing);
  assert.equal(bookedSummary.isAvailable, false);
  assert.equal(bookedSummary.approvedCount, 1);
  assert.equal(bookedSummary.totalActive, 1); // REJECTED booking ignored

  const freeSaturday = getDateBookingSummary('2026-12-26', existing);
  assert.equal(freeSaturday.isSaturday, true);
  assert.equal(freeSaturday.isAvailable, true); // PENDING and CANCELLED do NOT block dates
  assert.equal(freeSaturday.pendingCount, 1);

  // Separate Saturday Mandir vs Other Day (except Saturday) rules + today/past blocked
  const satMandirOk = validatePathBookingForType(
    {
      familyName: 'पाटील कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-26', // Saturday
      startTime: '18:00',
      endTime: '21:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
      participantsCount: 30,
    },
    'SATURDAY_MANDIR',
    { todayKey: '2026-12-24' }
  );
  assert.equal(satMandirOk.valid, true);

  const satMandirWrongHours = validatePathBookingForType(
    {
      familyName: 'पाटील कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-26',
      startTime: '18:00',
      endTime: '20:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
    },
    'SATURDAY_MANDIR',
    { todayKey: '2026-12-24' }
  );
  assert.equal(satMandirWrongHours.valid, false);
  assert.ok(satMandirWrongHours.errors.some((error) => error.includes('१८:००') || error.includes('६:००')));

  const satMandirTodayRejected = validatePathBookingForType(
    {
      familyName: 'पाटील कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-26',
      startTime: '18:00',
      endTime: '21:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
    },
    'SATURDAY_MANDIR',
    { todayKey: '2026-12-26' }
  );
  assert.equal(satMandirTodayRejected.valid, false);

  const satMandirRejectWeekday = validatePathBookingForType(
    {
      familyName: 'पाटील कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-25', // Friday
      startTime: '18:00',
      endTime: '21:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर',
    },
    'SATURDAY_MANDIR'
  );
  assert.equal(satMandirRejectWeekday.valid, false);

  const otherDayOk = validatePathBookingForType(
    {
      familyName: 'देशमुख कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-25', // Friday
      startTime: '18:00',
      endTime: '21:30',
      address: 'घर क्र. 12, ऊर्जानगर',
    },
    'OTHER_DAY',
    { todayKey: '2026-12-24' }
  );
  assert.equal(otherDayOk.valid, true);

  const otherDayRejectSaturday = validatePathBookingForType(
    {
      familyName: 'देशमुख कुटुंब',
      mobile: '9876543210',
      preferredDate: '2026-12-26', // Saturday
      startTime: '18:00',
      endTime: '21:30',
      address: 'घर क्र. 12, ऊर्जानगर',
    },
    'OTHER_DAY'
  );
  assert.equal(otherDayRejectSaturday.valid, false);

  // WhatsApp booking receipt formatting & safe wa.me link
  const receiptText = buildBookingReceiptMessage(existing[0]);
  assert.match(receiptText, /श्री सुंदरकांड मंडळ/);
  assert.match(receiptText, /B1-REF-1/);
  assert.match(receiptText, /आर्थिक देवाणघेवाणीशी संबंध नाही/);

  const waUrl = buildWhatsAppBookingReceiptUrl(existing[0]);
  assert.match(waUrl, /^https:\/\/wa\.me\/919876543210\?text=/);

  const bookedList: PathBookingRequest[] = [
    ...existing,
    {
      id: 'b-sat-past',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'Past Family',
      mobile: '9876543299',
      preferredDate: '2026-12-19',
      startTime: '18:00',
      endTime: '20:00',
      address: 'Mandir',
      participantsCount: 25,
      status: 'APPROVED',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'b-sat-future',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'Patil Family',
      mobile: '9876543215',
      preferredDate: '2027-01-02',
      startTime: '18:00',
      endTime: '20:00',
      address: 'Mandir',
      participantsCount: 30,
      status: 'APPROVED',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'b-other-earlier',
      bookingType: 'OTHER_DAY',
      venueType: 'HOME',
      familyName: 'Deshmukh Family',
      mobile: '9876543214',
      preferredDate: '2026-12-25',
      startTime: '10:00',
      endTime: '12:00',
      address: 'Home',
      participantsCount: 20,
      status: 'APPROVED',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const satBooked = selectBookedPaths(bookedList, {
    bookingType: 'SATURDAY_MANDIR',
    todayKey: '2026-12-24',
  });
  assert.equal(satBooked.length, 1);
  assert.equal(satBooked[0].id, 'b-sat-future');

  const otherBooked = selectBookedPaths(bookedList, {
    bookingType: 'OTHER_DAY',
    todayKey: '2026-12-24',
  });
  assert.deepEqual(
    otherBooked.map((b) => b.id),
    ['b-other-earlier', 'b1-ref-12345']
  );

  assert.deepEqual(getBookedPathDateParts('2026-12-26'), {
    day: '26',
    monthShort: 'डिसें',
    weekdayShort: 'शनि',
    year: '2026',
  });
  assert.deepEqual(getBookedPathDateParts('invalid'), {
    day: '-',
    monthShort: '',
    weekdayShort: '',
    year: '',
  });
});

test('Bhajan & Sundarkand Reader utilities enforce 50 MB limit, search, font clamping, and bookmarks', () => {
  assert.equal(validateBhajanFile({ name: 'aarti.pdf', size: 1024, type: 'application/pdf' }).valid, true);
  assert.equal(validateBhajanFile({ name: 'bhajan.docx', size: 2048 }).valid, true);
  assert.equal(validateBhajanFile({ name: 'old.doc', size: 2048 }).valid, true);
  assert.equal(validateBhajanFile({ name: 'malware.exe', size: 100 }).valid, false);
  assert.equal(validateBhajanFile({ name: 'huge.pdf', size: MAX_BHAJAN_FILE_BYTES + 1 }).valid, false);
  assert.equal(validateBhajanFile({ name: 'empty.pdf', size: 0 }).valid, false);
  assert.equal(formatBhajanFileSize(2 * 1024 * 1024), '2.00 MB');

  const docs = [
    {
      id: '1',
      title: 'हनुमान चालीसा',
      firstLine: 'श्रीगुरु चरन सरोज रज',
      language: 'हिंदी' as const,
      category: 'चालिसा' as const,
      fileType: 'PDF' as const,
      fileName: 'chalisa.pdf',
      fileSizeBytes: 5000,
      uploadedAt: '2026-12-01',
    },
    {
      id: '2',
      title: 'सुखकर्ता दुखहर्ता',
      firstLine: 'सुखकर्ता दुखहर्ता वार्ता विघ्नाची',
      language: 'मराठी' as const,
      category: 'आरती' as const,
      fileType: 'DOCX' as const,
      fileName: 'aarti.docx',
      fileSizeBytes: 4000,
      uploadedAt: '2026-12-02',
    },
  ];
  assert.equal(filterBhajanDocuments(docs, { query: 'सुखकर्ता', language: 'ALL', category: 'ALL' }).length, 1);
  assert.equal(filterBhajanDocuments(docs, { query: '', language: 'हिंदी', category: 'ALL' }).length, 1);

  assert.equal(clampReaderFontSize(8), 14);
  assert.equal(clampReaderFontSize(50), 34);
  assert.equal(clampReaderFontSize(22), 22);

  const verses = [
    { id: 'v1', section: 'DOHA' as const, number: 1, text: 'Test doha' },
    { id: 'v2', section: 'CHAUPAI' as const, number: 1, text: 'Test chaupai' },
  ];
  assert.equal(filterSundarkandVerses(verses, 'doha', 'DOHA').length, 1);
  const bm1 = toggleBookmarkList([], verses[0]);
  assert.equal(bm1.length, 1);
  const bm2 = toggleBookmarkList(bm1, verses[0]);
  assert.equal(bm2.length, 0);
});

test('Music YouTube utilities validate IDs and build privacy-enhanced embed URLs', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(
    buildYouTubeEmbedUrl('dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(buildYouTubeWatchUrl('dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');

  const tracks = [
    { id: '1', title: 'A', category: 'Bhajan' as const, youtubeUrl: '', youtubeVideoId: 'dQw4w9WgXcQ', addedAt: '' },
    { id: '2', title: 'B', category: 'Kirtan' as const, youtubeUrl: '', youtubeVideoId: 'dQw4w9WgXcQ', addedAt: '' },
  ];
  assert.equal(filterMusicTracksByCategory(tracks, 'ALL').length, 2);
  assert.equal(filterMusicTracksByCategory(tracks, 'Kirtan').length, 1);
});

test('Birthdays utility parses dates and sorts upcoming birthdays', () => {
  assert.deepEqual(parseBirthMonthDay('1990-12-25'), { month: 12, day: 25 });
  assert.equal(parseBirthMonthDay('invalid'), null);
  assert.equal(formatBirthdayDayMonth(12, 25), '25 डिसेंबर');

  const upcoming = getUpcomingBirthdays(
    [
      { id: '1', name: 'Today', active: true, birthDate: '1992-12-23' },
      { id: '2', name: 'Soon', active: true, birthDate: '1988-12-28' },
      { id: '3', name: 'Inactive', active: false, birthDate: '1990-12-24' },
    ],
    new Date(2026, 11, 23)
  );
  assert.equal(upcoming.length, 2);
  assert.equal(upcoming[0].id, '1');
  assert.equal(upcoming[0].isToday, true);
  assert.equal(upcoming[1].daysUntil, 5);
});

test('Accounting page enforces REGULAR scope and Programs gates ledger fetch by manager role', () => {
  const txSource = fs.readFileSync(path.resolve('src/pages/Transactions.tsx'), 'utf8');
  assert.match(txSource, /lockScope="REGULAR"/);
  assert.match(txSource, /scopeFilter="REGULAR"/);

  const programsSource = fs.readFileSync(path.resolve('src/pages/Programs.tsx'), 'utf8');
  assert.match(programsSource, /canManage \? listLedgerTransactions\(\) : Promise\.resolve\(\[\]/);
  assert.match(programsSource, /<PathBookingPanel canManage=\{isAdmin\} \/>/);
});
