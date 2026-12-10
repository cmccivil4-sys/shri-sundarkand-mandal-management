const path = require('path');
const { chromium } = require('playwright');

async function testAllPagesWithUserProfile() {
  const tempProfile = path.join('C:\\Users\\PC\\.gemini\\antigravity\\scratch', 'temp_chrome_profile');

  const context = await chromium.launchPersistentContext(tempProfile, {
    headless: true,
  });

  const page = await context.newPage();

  const routes = [
    '/dashboard',
    '/income',
    '/expenses',
    '/programs',
    '/members',
    '/reports',
    '/backup',
    '/settings',
  ];

  for (const r of routes) {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', err => pageErrors.push(`${err.message}`));
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(`http://localhost:5173${r}`);
    await page.waitForTimeout(1500);

    const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML);
    const isBlank = !rootHtml || rootHtml.trim() === '';

    console.log(`Route ${r}: isBlank=${isBlank}, pageErrors=${pageErrors.length}, consoleErrors=${consoleErrors.length}`);
    if (pageErrors.length > 0) {
      console.log(`  PageErrors:`, pageErrors);
    }
  }

  await context.close();
}

testAllPagesWithUserProfile().catch(err => console.error(err));
