import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DEPARTMENT,
  DEPARTMENTS,
  getDepartment,
  getDepartmentLabel,
  isDepartmentKey,
  resolveTransactionDepartment,
} from '../src/utils/departments';

test('five accounting departments have stable database keys and Marathi labels', () => {
  assert.deepEqual(
    DEPARTMENTS.map((department) => department.key),
    ['PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER']
  );
  assert.deepEqual(
    DEPARTMENTS.map((department) => department.label),
    ['पूजेचे पैसे विभाग', 'महाप्रसाद विभाग', 'कार्यक्रम व उत्सव विभाग', 'हरिपाठ विभाग', 'इतर विभाग']
  );
  assert.equal(DEFAULT_DEPARTMENT, 'OTHER');
});

test('each department provides separate income and expense categories', () => {
  for (const department of DEPARTMENTS) {
    assert.ok(department.incomeCategories.length > 0, `${department.key} income categories missing`);
    assert.ok(department.expenseCategories.length > 0, `${department.key} expense categories missing`);
    assert.equal(new Set(department.incomeCategories).size, department.incomeCategories.length);
    assert.equal(new Set(department.expenseCategories).size, department.expenseCategories.length);
  }
});

test('PROGRAM transactions map to the KARYAKRAM_UTSAV reporting department without changing scope', () => {
  const programDepartment = getDepartment('KARYAKRAM_UTSAV');
  assert.equal(programDepartment.key, 'KARYAKRAM_UTSAV');
  assert.equal(programDepartment.label, 'कार्यक्रम व उत्सव विभाग');
  assert.equal(isDepartmentKey('PROGRAM'), false);
  assert.equal(isDepartmentKey('KARYAKRAM_UTSAV'), true);
});

test('unknown or missing legacy department resolves safely to OTHER', () => {
  assert.equal(getDepartment(undefined).key, 'OTHER');
  assert.equal(getDepartment(null).key, 'OTHER');
  assert.equal(getDepartment('UNKNOWN' as never).key, 'OTHER');
  assert.equal(getDepartmentLabel(undefined), 'इतर विभाग');
});

test('PROGRAM scope always reports under KARYAKRAM_UTSAV without changing the account scope', () => {
  assert.equal(resolveTransactionDepartment('PROGRAM', 'PUJA'), 'KARYAKRAM_UTSAV');
  assert.equal(resolveTransactionDepartment('PROGRAM', undefined), 'KARYAKRAM_UTSAV');
  assert.equal(resolveTransactionDepartment('REGULAR', 'HARIPATH'), 'HARIPATH');
  assert.equal(resolveTransactionDepartment('REGULAR', undefined), 'OTHER');
});
