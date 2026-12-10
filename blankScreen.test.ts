import { test, expect } from '@playwright/test';

test('blank screen console', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', msg => {
    messages.push(`${msg.type()}: ${msg.text()}`);
  });
  await page.goto('http://localhost:5174');
  // give app time to render and possibly error
  await page.waitForTimeout(3000);
  console.log('Console messages:\n' + messages.join('\n'));
});
