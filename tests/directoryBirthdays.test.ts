import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('directory service maps and persists date_of_birth as birthDate', () => {
  const source = read('src/services/cloudDirectoryService.ts');
  assert.match(source, /date_of_birth: string \| null/);
  assert.match(source, /birthDate:r\.date_of_birth \?\? undefined/);
  assert.match(source, /date_of_birth:birthDate/);
  assert.match(source, /updates\.birthDate!==undefined\) patch\.date_of_birth=normalizeBirthDate/);
});

test('member form exposes optional birth date and rejects future dates', () => {
  const form = read('src/components/members/MemberDirectoryPanel.tsx');
  const service = read('src/services/cloudDirectoryService.ts');
  assert.match(form, /member-dir-birth-date/);
  assert.match(form, /birthDate: member\.birthDate \?\? ''/);
  assert.match(service, /जन्मतारीख भविष्यातील असू शकत नाही/);
});

test('birthday list is mounted only for Admin and Co-Admin', () => {
  const page = read('src/pages/Members.tsx');
  assert.match(page, /import \{ BirthdayListPanel \}/);
  assert.match(page, /activeSection === 'birthdays' && !\(isAdmin \|\| isSubAdmin\)/);
  assert.match(page, /resolvedSection === 'birthdays' && \(isAdmin \|\| isSubAdmin\)/);
  assert.match(page, /<BirthdayListPanel members=\{directoryMembers\} \/>/);
});

test('birthday panel does not promise SMS or automatic messages', () => {
  const panel = read('src/components/members/BirthdayListPanel.tsx');
  assert.match(panel, /कोणतेही SMS किंवा स्वयंचलित संदेश पाठवले जात नाहीत/);
});
