import { test, expect } from '@playwright/test';
import { gotoProject } from './helpers';

test.describe('Plan Tab', () => {
  test.beforeEach(async ({ page }) => {
    await gotoProject(page, '001_SOCIAL', 'plan');
  });

  test('keeps primary planning controls visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Evaluieren' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Validierung' })).toBeVisible();
  });

  test('shows one guided planning state', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(page.getByText(/%/).last()).toBeVisible();
  });

  test('opens validation from the primary toolbar', async ({ page }) => {
    await page.getByRole('button', { name: 'Validierung' }).click();
    await expect(page.getByRole('dialog', { name: 'Validierung' })).toBeVisible();
  });

  test('requirements tree is visible in sidebar', async ({ page }) => {
    // Requirements tree should show BC and cross-cutting items
    const tree = page.getByRole('tree', { name: 'Anforderungen' });
    await expect(tree).toBeVisible();
    await expect(page.getByRole('treeitem', { name: /BC.*Business Case/ })).toBeVisible();
  });

  test('opens a requirement directly from the tree', async ({ page }) => {
    await page.getByRole('button', { name: /Bearbeiten Business Case|Edit Business Case/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('keeps pipeline actions and requirements accessible on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    await expect(page.getByRole('button', { name: 'Evaluieren' })).toBeVisible();
    const tree = page.getByRole('tree', { name: 'Anforderungen' });
    await expect(tree).toBeHidden();

    await page.getByRole('button', { name: 'Anforderungen' }).click();
    await expect(tree).toBeVisible();

    const sidebar = page.locator('#requirements-sidebar');
    await sidebar.getByRole('button', { name: 'Schließen' }).click();
    await expect(tree).toBeHidden();
  });
});
