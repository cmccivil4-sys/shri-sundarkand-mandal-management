const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

async function testWithUserProfile() {
  const sourceProfile = path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data');
  const tempProfile = path.join('C:\\Users\\PC\\.gemini\\antigravity\\scratch', 'temp_chrome_profile');

  // Copy only Local Storage and IndexedDB to temp profile
  const copyDir = (src, dest) => {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      const srcItem = path.join(src, item);
      const destItem = path.join(dest, item);
      const stat = fs.statSync(srcItem);
      if (stat.isDirectory()) {
        copyDir(srcItem, destItem);
      } else {
        fs.copyFileSync(srcItem, destItem);
      }
    }
  };

  const srcLS = path.join(sourceProfile, 'Default', 'Local Storage');
  const destLS = path.join(tempProfile, 'Default', 'Local Storage');
  copyDir(srcLS, destLS);

  const srcIDB = path.join(sourceProfile, 'Default', 'IndexedDB');
  const destIDB = path.join(tempProfile, 'Default', 'IndexedDB');
  copyDir(srcIDB, destIDB);

  console.log('Copied user profile to temp directory.');

  const context = await chromium.launchPersistentContext(tempProfile, {
    headless: true,
  });

  const page = await context.newPage();

  const consoleMsgs = [];
  const pageErrors = [];

  page.on('console', msg => consoleMsgs.push(`[${msg.type()}] ${msg.text()} (${msg.location().url}:${msg.location().lineNumber})`));
  page.on('pageerror', err => pageErrors.push(`${err.message}\n${err.stack}`));

  await page.goto('http://localhost:5173/');
  await page.waitForTimeout(3000);

  const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML);
  const localStorageData = await page.evaluate(() => {
    const res = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      res[k] = localStorage.getItem(k);
    }
    return res;
  });

  console.log('--- LOCALSTORAGE DATA SUMMARY ---');
  for (const [k, v] of Object.entries(localStorageData)) {
    console.log(`Key: ${k}, Length: ${v?.length}, Preview: ${v?.substring(0, 100)}`);
  }

  console.log('--- CONSOLE MESSAGES ---');
  consoleMsgs.forEach(m => console.log(m));

  console.log('--- PAGE ERRORS ---');
  pageErrors.forEach(e => console.log(e));

  console.log('--- ROOT HTML LENGTH ---');
  console.log(rootHtml ? rootHtml.length : 'NULL / EMPTY');

  await context.close();
}

testWithUserProfile().catch(err => console.error('Error running test:', err));
