import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

test('App.tsx lazily loads all routes, Layout, and PinVerificationProvider with Suspense', () => {
  const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');

  assert.ok(app.includes('<Suspense'));
  for (const page of [
    'Dashboard',
    'Income',
    'Expenses',
    'Programs',
    'Members',
    'Reports',
    'Backup',
    'Settings',
    'UpdatePassword',
  ]) {
    assert.ok(
      app.includes(`import('./pages/${page}')`),
      `Expected lazy import for ./pages/${page}`
    );
    assert.equal(
      app.includes(`from './pages/${page}'`),
      false,
      `Must not eagerly import ./pages/${page}`
    );
  }
  assert.ok(app.includes("import('./components/layout/Layout')"));
  assert.ok(app.includes("import('./contexts/PinVerificationContext')"));
});

test('Reports.tsx dynamically imports Excel and PDF exporters on demand only', () => {
  const reports = fs.readFileSync(path.join(root, 'src/pages/Reports.tsx'), 'utf8');

  assert.equal(/from ['"]\.\.\/utils\/xlsxExport['"]/.test(reports), false);
  assert.equal(/from ['"]\.\.\/services\/exportService['"]/.test(reports), false);
  assert.equal(/from ['"]jspdf|jszip|html2canvas['"]/.test(reports), false);
  assert.ok(reports.includes("await import('../utils/xlsxExport')"));
  assert.ok(reports.includes("await import('../services/exportService')"));
});

test('exportService.ts dynamically imports xlsxExport inside async Excel download helpers', () => {
  const exp = fs.readFileSync(path.join(root, 'src/services/exportService.ts'), 'utf8');

  assert.equal(exp.includes("import { downloadXlsxWorkbook"), false);
  assert.ok(exp.includes("await import('../utils/xlsxExport')"));
});

test('optimized WebP assets exist and index.html omits duplicate external font stylesheet', () => {
  const logoWebp = path.join(root, 'public/assets/branding/shri-ram-darbar-logo.webp');
  const bannerWebp = path.join(root, 'public/assets/branding/mandal-banner.webp');
  const logoPng = path.join(root, 'public/assets/branding/shri-ram-darbar-logo.png');

  assert.ok(fs.existsSync(logoWebp));
  assert.ok(fs.existsSync(bannerWebp));
  assert.ok(fs.statSync(logoWebp).size < 50 * 1024, 'WebP logo should be under 50 KB');
  assert.ok(fs.statSync(logoPng).size < 180 * 1024, 'PNG logo fallback should be compressed');
  assert.ok(fs.statSync(bannerWebp).size < 220 * 1024, 'WebP banner should be under 220 KB');

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal(html.includes('fonts.googleapis.com'), false);
});
