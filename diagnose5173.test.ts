import { test } from '@playwright/test';

test('diagnose blank screen on 5173', async ({ page }) => {
  const consoleLogs: string[] = [];
  const pageErrors: string[] = [];
  const networkRequests: { url: string; status?: number; error?: string }[] = [];

  page.on('console', msg => {
    consoleLogs.push(`[${msg.type()}] ${msg.text()} (${msg.location().url}:${msg.location().lineNumber})`);
  });

  page.on('pageerror', err => {
    pageErrors.push(`${err.message}\nStack: ${err.stack}`);
  });

  page.on('requestfailed', req => {
    networkRequests.push({ url: req.url(), error: req.failure()?.errorText });
  });

  page.on('response', res => {
    if (res.status() >= 400) {
      networkRequests.push({ url: res.url(), status: res.status() });
    }
  });

  try {
    await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(3000);
  } catch (e: any) {
    consoleLogs.push(`Navigation error: ${e.message}`);
  }

  const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML);
  const bodyHtml = await page.evaluate(() => document.body.innerHTML);

  console.log('--- CONSOLE LOGS ---');
  consoleLogs.forEach(l => console.log(l));

  console.log('--- PAGE ERRORS ---');
  pageErrors.forEach(e => console.log(e));

  console.log('--- FAILED NETWORK REQUESTS ---');
  networkRequests.forEach(n => console.log(JSON.stringify(n)));

  console.log('--- ROOT INNER HTML ---');
  console.log(rootHtml);
});
