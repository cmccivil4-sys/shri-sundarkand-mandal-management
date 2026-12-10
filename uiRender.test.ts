import { test, expect } from '@playwright/test';

test('ui renders', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('http://localhost:5174');
  // wait for root element
  await page.waitForSelector('#root', { timeout: 5000 });
  // take screenshot
  await page.screenshot({ path: 'ui.png', fullPage: true });
  // output errors
  console.log('Collected errors:\n' + errors.join('\n'));
});
