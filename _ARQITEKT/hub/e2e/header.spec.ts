import { test, expect } from '@playwright/test';
import { gotoDashboard, gotoProject } from './helpers';

test.describe('Header & Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await gotoDashboard(page);
  });

  test('shows header with brand name', async ({ page }) => {
    await expect(page.locator('header')).toBeVisible();
    await expect(page.locator('text=ARQITEKT').first()).toBeVisible();
  });

  test('language toggle switches between DE and EN', async ({ page }) => {
    await page.getByRole('button', { name: /Benutzermenue|User menu/i }).click();
    const langBtn = page.getByRole('menuitem', { name: /English|Deutsch/i });
    await langBtn.click();
    await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeVisible();
  });

  test('session menu is visible', async ({ page }) => {
    const menuButton = page.getByRole('button', { name: /Benutzermenue|User menu/i });
    await menuButton.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByText(/Entwickler|Developer/).first()).toBeVisible();
  });

  test('brand link navigates to home', async ({ page }) => {
    // Navigate to a project first
    await gotoProject(page, '001_SOCIAL', 'plan');

    // Click brand link
    await page.locator('header a').first().click();
    await page.waitForURL('/');
    await expect(page.getByRole('heading', { name: /Projekte|Projects/, level: 2 })).toBeVisible();
  });
});
