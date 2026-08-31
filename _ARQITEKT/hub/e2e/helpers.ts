import { Page, expect } from '@playwright/test';

async function enterDeveloperMode(page: Page) {
  const developer = page.getByRole('button', { name: /Entwickler|Developer/ });
  try {
    await developer.waitFor({ state: 'visible', timeout: 5000 });
    await developer.click();
    await developer.waitFor({ state: 'hidden', timeout: 5000 });
  } catch {
    // An existing authenticated session does not render the start screen.
  }
}

/**
 * Navigate to the dashboard and ensure project data is loaded.
 */
export async function gotoDashboard(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await enterDeveloperMode(page);
  await expect(page.getByRole('heading', { name: /Projekte|Projects/, level: 2 })).toBeVisible({ timeout: 30000 });
  const firstProject = page.locator('article[role="link"]').first();
  // Project data may take time to load through Vite proxy; retry reload once if needed
  try {
    await expect(firstProject).toBeVisible({ timeout: 30000 });
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(firstProject).toBeVisible({ timeout: 30000 });
  }
}

/**
 * Navigate to a project detail page and ensure project data is loaded.
 */
export async function gotoProject(page: Page, projectId: string, tab: string = 'plan') {
  await page.goto(`/projects/${projectId}/${tab}`, { waitUntil: 'domcontentloaded' });
  await enterDeveloperMode(page);
  const heading = page.locator('#requirements-sidebar').getByRole('heading', { level: 2 });
  try {
    await expect(heading).toBeVisible({ timeout: 30000 });
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(heading).toBeVisible({ timeout: 30000 });
  }
}
