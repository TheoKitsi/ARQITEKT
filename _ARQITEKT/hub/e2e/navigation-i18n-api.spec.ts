import { test, expect } from '@playwright/test';
import { gotoDashboard, gotoProject } from './helpers';

test.describe('Cross-Project Navigation', () => {
  test('navigates between different projects', async ({ page }) => {
    await gotoDashboard(page);

    // Navigate to the project currently registered under 001_SOCIAL.
    await page.getByRole('link', { name: 'PRAGMA' }).click();
    await page.waitForURL(/\/projects\/001_SOCIAL/);
    await expect(page.getByRole('heading', { name: 'PRAGMA' })).toBeVisible({ timeout: 45000 });

    // Go back to dashboard
    await page.getByLabel('breadcrumb').getByRole('link', { name: /Projekte|Projects/i }).click();
    await page.waitForURL('/');

    // Navigate to WealthPilot
    await page.getByRole('link', { name: 'WealthPilot' }).click();
    await page.waitForURL(/\/projects\/005_WEALTHPILOT/);
    await expect(page.getByRole('heading', { name: 'WealthPilot' })).toBeVisible({ timeout: 45000 });
  });

  test('direct URL navigation works for each project', async ({ page }) => {
    for (const [id, name] of [
      ['001_SOCIAL', 'PRAGMA'],
      ['002_RELAY', 'Relay'],
      ['003_TRUSTGATE', 'TrustGate'],
    ] as const) {
      await gotoProject(page, id, 'plan');
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }
  });

  test('navigates to all tabs via URL', async ({ page }) => {
    const tabs = ['plan', 'develop', 'deploy', 'monitor'];
    for (const tab of tabs) {
      await gotoProject(page, '001_SOCIAL', tab);
      await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    }
  });
});

test.describe('i18n Language Toggle', () => {
  test('toggles between German and English', async ({ page }) => {
    await gotoDashboard(page);
    await page.getByRole('button', { name: /Benutzermenue|User menu/i }).click();
    const langBtn = page.getByRole('menuitem', { name: /English|Deutsch/i });
    await langBtn.click();
    await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeVisible();

    // Toggle back
    await page.getByRole('menuitem', { name: 'Deutsch' }).click();
    await expect(page.getByRole('heading', { name: 'Projekte', level: 2 })).toBeVisible();
  });
});

test.describe('API Integration', () => {
  const apiBase = `http://localhost:${process.env.E2E_API_PORT || '3335'}`;

  test('projects API returns data', async ({ request }) => {
    const response = await request.get(`${apiBase}/api/projects`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(Array.isArray(data)).toBeTruthy();
    expect(data.length).toBeGreaterThanOrEqual(6);
  });

  test('project detail API returns correct data', async ({ request }) => {
    const response = await request.get(`${apiBase}/api/projects/001_SOCIAL`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.config.name).toBe('PRAGMA');
    expect(data.config.lifecycle).toBe('built');
  });

  test('requirements stats API works', async ({ request }) => {
    const response = await request.get(`${apiBase}/api/projects/001_SOCIAL`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.stats).toBeDefined();
    expect(data.stats.sol).toBeGreaterThan(0);
  });
});
