import { expect, test } from '@playwright/test';

test.describe('Unauthenticated app entry', () => {
  test('renders the Mandal sign-in screen in Marathi', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'हिशोब व्यवस्थापन' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'प्रवेश (Sign In)' })).toBeVisible();
    await expect(page.getByPlaceholder('name@example.com')).toBeVisible();
    await expect(page.getByPlaceholder('किमान 8 अक्षरांचा पासवर्ड')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('switches to registration and exposes the required identity fields', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'नोंदणी (Register)' }).click();

    await expect(page.getByPlaceholder('आपले पूर्ण नाव प्रविष्ट करा')).toBeVisible();
    await expect(page.getByPlaceholder('name@example.com')).toBeVisible();
    await expect(page.getByPlaceholder('किमान 8 अक्षरांचा पासवर्ड')).toBeVisible();
    await expect(page.getByRole('button', { name: 'मंडळ नोंदणी करा' })).toBeVisible();
  });

  test('password visibility control changes only the password input type', async ({ page }) => {
    await page.goto('/');
    const password = page.getByPlaceholder('किमान 8 अक्षरांचा पासवर्ड');
    await expect(password).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'पासवर्ड दाखवा' }).click();
    await expect(password).toHaveAttribute('type', 'text');

    await page.getByRole('button', { name: 'पासवर्ड लपवा' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('forgot-password entry is reachable without submitting credentials', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'पासवर्ड विसरलात?' }).click();
    await expect(page.getByPlaceholder('name@example.com')).toBeVisible();
    await expect(page.getByRole('button', { name: 'OTP पाठवा' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'आधीच OTP मिळाला आहे? येथे प्रविष्ट करा' })).toBeVisible();
  });
});
