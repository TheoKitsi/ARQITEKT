import { test, expect } from '@playwright/test';
import { gotoDashboard } from './helpers';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await gotoDashboard(page);
  });

  test('renders the project workspace', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Projekte', level: 2 })).toBeVisible();
    await expect(page.locator('article[role="link"]').first()).toBeVisible();
  });

  test('shows three hero action buttons', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Von der Idee zur App/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Neues Projekt/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Import/i })).toBeVisible();
  });

  test('displays at least 6 project cards', async ({ page }) => {
    const cards = page.getByRole('link').filter({ has: page.getByRole('heading', { level: 3 }) });
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(6);
  });

  test('shows a name for every project card', async ({ page }) => {
    const cards = page.locator('article[role="link"]');
    const count = await cards.count();
    for (let index = 0; index < count; index++) {
      await expect(cards.nth(index).getByRole('heading', { level: 3 })).not.toHaveText('');
    }
  });

  test('shows lifecycle state on project cards', async ({ page }) => {
    const firstCard = page.locator('article[role="link"]').first();
    await expect(firstCard.locator('[class*="badge"]').first()).toBeVisible();
  });

  test('shows requirement stats for structured projects', async ({ page }) => {
    const structuredCard = page.locator('article[role="link"]').filter({ hasText: /L.sungen|Solutions/ }).first();
    await expect(structuredCard).toBeVisible();
  });

  test('shows project descriptions', async ({ page }) => {
    const description = page.locator('article[role="link"] p').first();
    await expect(description).not.toHaveText('');
  });
});
