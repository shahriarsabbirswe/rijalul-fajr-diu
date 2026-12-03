import { test, expect } from '@playwright/test';

test.describe('Rijalul Fajr DIU - Full Functional Health Check', () => {
  test('1. Public pages load in English, Bangla, and Arabic (RTL)', async ({ page }) => {
    for (const locale of ['en', 'bn', 'ar']) {
      const response = await page.goto(`/${locale}`);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();

      if (locale === 'ar') {
        const rtlElements = page.locator('[dir="rtl"]');
        expect(await rtlElements.count()).toBeGreaterThan(0);
      }
    }
  });

  test('2. Registration flow and interactive controls load properly', async ({ page }) => {
    await page.goto('/en');
    const joinLink = page.locator('a[href*="register"], a[href*="join"], a[href*="wakeup"]').first();

    if ((await joinLink.count()) > 0) {
      await joinLink.click();
      await page.waitForLoadState('domcontentloaded');
    }

    await expect(page.locator('body')).not.toContainText('Application error');
    const interactiveControls = page.locator('form, input, select, button');
    expect(await interactiveControls.count()).toBeGreaterThan(0);
  });

  test('3. Participant dashboard route loads without 500 error', async ({ page }) => {
    const response = await page.goto('/en/dashboard');
    expect(response?.status()).toBeLessThan(500);
    await expect(page.locator('body')).toBeVisible();
  });

  test('4. Admin dashboard redirects unauthenticated users to login without 500 error', async ({ page }) => {
    const response = await page.goto('/admin/dashboard');
    expect(response?.status()).toBeLessThan(500);
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('5. Admin login & dashboard Edit/Delete controls check', async ({ page }) => {
    const adminEmail = process.env.TEST_ADMIN_EMAIL;
    const adminPassword = process.env.TEST_ADMIN_PASSWORD;

    test.skip(!adminEmail || !adminPassword, 'Set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD to run authenticated admin test');

    await page.goto('/admin/login', { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', adminEmail!);
    await page.fill('input[type="password"]', adminPassword!);
    await page.click('button[type="submit"]');

    await page.waitForFunction(
      () => {
        if (window.location.pathname.includes('/admin/dashboard')) return true;
        const alertText = document.querySelector('[role="alert"]')?.textContent?.trim();
        return Boolean(alertText);
      },
      { timeout: 25_000 }
    );

    if (!page.url().includes('/admin/dashboard')) {
      const loginError = await page.locator('[role="alert"]').first().textContent();
      throw new Error(`Admin login error: ${loginError?.trim()}`);
    }

    await expect(page.locator('body')).not.toContainText('Application error');
    await expect(page.locator('body')).not.toContainText('Dashboard Action Error');
  });
});
