import { test } from '@playwright/test';

const routes = [
  '/',
  '/dashboard',
  '/income',
  '/expenses',
  '/programs',
  '/members',
  '/reports',
  '/backup',
  '/settings',
  '/delete-all'
];

test('test all routes on 5173', async ({ page }) => {
  for (const route of routes) {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(`http://localhost:5173${route}`);
    await page.waitForTimeout(1000);
    const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML);
    const isBlank = !rootHtml || rootHtml.trim() === '';

    console.log(`Route ${route}: isBlank=${isBlank}, pageErrors=${pageErrors.length}, consoleErrors=${consoleErrors.length}`);
    if (pageErrors.length > 0) {
      console.log(`  PageErrors:`, pageErrors);
    }
    if (consoleErrors.length > 0) {
      console.log(`  ConsoleErrors:`, consoleErrors);
    }
    if (isBlank) {
      console.log(`  BLANK SCREEN DETECTED ON ${route}!`);
    }
  }
});
