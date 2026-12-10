const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

async function comprehensiveVerification() {
  const tempProfile = path.join('C:\\Users\\PC\\.gemini\antigravity\\scratch', 'temp_chrome_profile');
  const screenshotDir = path.join('C:\\Users\\PC\\.gemini\\antigravity\\scratch\\shri_sundarkand_mandal_hisab_vyavasthapan', 'verification_screenshots');
  fs.mkdirSync(screenshotDir, { recursive: true });

  const context = await chromium.launchPersistentContext(tempProfile, {
    headless: true,
    viewport: { width: 1280, height: 800 },
  });

  const page = await context.newPage();

  const pagesToTest = [
    { name: 'Dashboard', route: '/dashboard', expectedText: 'डॅशबोर्ड' },
    { name: 'Income', route: '/income', expectedText: 'जमा व्यवस्थापन' },
    { name: 'Expenses', route: '/expenses', expectedText: 'खर्च व्यवस्थापन' },
    { name: 'Reports', route: '/reports', expectedText: 'मासिक नोंदी व अहवाल' },
    { name: 'Backup', route: '/backup', expectedText: 'डेटा बॅकअप (Backup)' },
  ];

  const results = [];

  for (const p of pagesToTest) {
    const pageErrors = [];
    const consoleErrors = [];

    const onPageError = err => pageErrors.push(err.message);
    const onConsole = msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    };

    page.on('pageerror', onPageError);
    page.on('console', onConsole);

    const url = `http://localhost:5173${p.route}`;
    await page.goto(url, { waitUntil: 'networkidle', timeout: 10000 });
    await page.waitForTimeout(1000);

    const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML || '');
    const isBlank = rootHtml.trim() === '';
    const hasExpectedText = rootHtml.includes(p.expectedText);

    const screenshotPath = path.join(screenshotDir, `${p.name}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });

    results.push({
      page: p.name,
      route: p.route,
      isBlank,
      hasExpectedText,
      pageErrors,
      consoleErrors,
      screenshot: screenshotPath,
    });

    page.off('pageerror', onPageError);
    page.off('console', onConsole);
  }

  // Check LocalStorage integrity
  const storageCheck = await page.evaluate(() => {
    return {
      txs: localStorage.getItem('shri_sundarkand_v1_transactions'),
      programs: localStorage.getItem('shri_sundarkand_v1_programs'),
      archivesMeta: localStorage.getItem('shri_sundarkand_v1_regularArchivesMeta'),
    };
  });

  console.log('--- VERIFICATION RESULTS ---');
  console.log(JSON.stringify(results, null, 2));

  console.log('--- STORAGE INTEGRITY CHECK ---');
  console.log('Transactions length:', storageCheck.txs?.length);
  console.log('Programs length:', storageCheck.programs?.length);

  await context.close();
}

comprehensiveVerification().catch(err => console.error(err));
