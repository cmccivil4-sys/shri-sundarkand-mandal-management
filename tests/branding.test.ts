import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

test('official transparent logo PNG and full Shri Ram Darbar banner exist in local public assets', () => {
  const logoPath = path.join(root, 'public/assets/branding/shri-ram-darbar-logo.png');
  const bannerPath = path.join(root, 'public/assets/aistudio/IMG-20260820-WA0003.jpg_ae675380.jpeg');

  assert.ok(fs.existsSync(logoPath), 'Transparent logo PNG must exist');
  assert.ok(fs.existsSync(bannerPath), 'Original banner image must exist');

  const logoBytes = fs.readFileSync(logoPath);
  // Verify PNG magic signature
  assert.deepEqual([...logoBytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(logoBytes.length > 50_000, 'Logo PNG should preserve high-resolution artwork');

  const bannerBytes = fs.readFileSync(bannerPath);
  // Verify JPEG magic signature
  assert.equal(bannerBytes[0], 0xff);
  assert.equal(bannerBytes[1], 0xd8);
});

test('BrandAssets defines exact Marathi devotional branding copy and local-only asset paths', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/common/BrandAssets.tsx'), 'utf8');

  assert.ok(src.includes("'/assets/branding/shri-ram-darbar-logo.png'"));
  assert.ok(src.includes("'/assets/aistudio/IMG-20260820-WA0003.jpg_ae675380.jpeg'"));
  assert.ok(src.includes('सुंदरकांड मंडळ'));
  assert.ok(src.includes('ऊर्जानगर'));
  assert.ok(src.includes('॥ जय श्री राम ॥'));
  assert.ok(src.includes('भक्ती • सेवा • समर्पण'));
  assert.equal(/https?:\/\//.test(src), false, 'BrandAssets must not depend on external URLs');
});

test('index.html, Header, Sidebar, and AuthGate wire official logo and devotional branding cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const header = fs.readFileSync(path.join(root, 'src/components/layout/Header.tsx'), 'utf8');
  const sidebar = fs.readFileSync(path.join(root, 'src/components/layout/Sidebar.tsx'), 'utf8');
  const authGate = fs.readFileSync(path.join(root, 'src/components/auth/AuthGate.tsx'), 'utf8');

  assert.ok(html.includes('/assets/branding/shri-ram-darbar-logo.png'));
  assert.ok(header.includes('MandalLogo'));
  assert.ok(sidebar.includes('MandalLogo'));
  assert.ok(authGate.includes('MandalLogo'));
  assert.ok(authGate.includes('BRAND_TEXT'));
  assert.equal(authGate.includes('BRAND_BANNER_SRC'), false, 'Poster banner was removed from login page');
});
