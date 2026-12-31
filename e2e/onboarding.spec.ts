import { expect, test, type Page } from '@playwright/test';

const project = {
  id: 'line-a', part_name: 'Line A', classes: ['Screw'], photo_count: 5, labeled_count: 2,
  model_count: 0, latest_status: null, updated_at: '2026-10-01T00:00:00Z',
};
const live = { id: 'board', dataset_id: project.id, name: 'Board', published_revision: 1, pending_reviews: 0 };

async function workspace(page: Page, role = 'owner', projects: object[] = [], programs: object[] = []) {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'sam', display_name: 'Sam', organisations: [{ org_id: 'factory', name: 'Factory', role }],
    } });
    if (path.endsWith('/modules')) return route.fulfill({ json: [{ status: 'available',
      sections: ['guide','projects','teach','inspect','roi','programs','operator','results'].map(key => ({ key })),
    }] });
    if (path.endsWith('/training-datasets')) return route.fulfill({ json: projects });
    if (path.endsWith('/inspection-programs')) return route.fulfill({ json: programs });
    if (path.endsWith('/line-a')) return route.fulfill({ json: { ...project, revision: 1, photos: [] } });
    return route.fulfill({ json: [] });
  });
}

test('new users choose a photo workflow on mobile', async ({ page }) => {
  await workspace(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Vision Studio' })).toBeVisible();
  await expect(page.getByText('Run an existing inspection')).toHaveCount(0);
  await expect(page.getByText('Try a sample photo')).toHaveCount(0);
  await expect(page.getByText('Test a trained model')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: /Get started/ }).click();
  await page.getByRole('button', { name: /Train with multiple photos/ }).click();
  await expect(page.getByLabel('Project name')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByText('Start with one good photo').click();
  await expect(page.getByRole('heading', { name: 'Add a reference photo' })).toBeVisible();
});

test('resume keeps the last project and suggests the next incomplete step', async ({ page }) => {
  await workspace(page, 'owner', [{ ...project, id: 'other', part_name: 'Other', updated_at: '2026-12-01' }, project]);
  await page.goto('/projects/factory/line-a/upload');
  await expect(page.getByRole('list', { name: 'Project steps' })).toBeVisible();
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Label photos' })).toHaveAttribute('href', '/projects/factory/line-a/label');
  await expect(page.getByRole('link', { name: 'Resume Photos' })).toHaveAttribute('href', '/projects/factory/line-a/upload');
  await expect(page.locator('#app-sidebar .side-group a')).toHaveCount(6);
  await page.locator('#app-sidebar').getByText('Projects').click();
  await expect(page.getByRole('link', { name: 'Inspection programs' })).toBeVisible();
});

test('operators see the published setup first', async ({ page }) => {
  await workspace(page, 'operator', [project], [live]);
  await page.goto('/');
  await expect(page.locator('main').getByRole('link', { name: 'Run inspection' })).toHaveAttribute('href', '/operator/board');
});

test('viewers have no create or run action', async ({ page }) => {
  await workspace(page, 'viewer', [project], [live]);
  await page.goto('/');
  await expect(page.getByText(/read-only access/)).toBeVisible();
  await expect(page.getByText(/Run inspection|Get started|Run an existing inspection/)).toHaveCount(0);
});

test('an archived project falls back to active training and pending reviews', async ({ page }) => {
  await workspace(page, 'owner', [{ ...project, latest_status: 'running' }], [{ ...live, pending_reviews: 3 }]);
  await page.addInitScript(() => {
    localStorage.setItem('vision-studio.progress.sam.factory', '/projects/factory/archived/label');
    localStorage.setItem('vision-studio.progress.sam.factory.seen', 'yes');
  });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'View training progress' })).toHaveAttribute('href', '/projects/factory/line-a/train');
  await expect(page.getByRole('link', { name: 'Review flagged results (3)' })).toHaveAttribute('href', '/results');
  await expect(page.locator('a[href*="archived"]')).toHaveCount(0);
});

test('a shared workspace offers live inspections and remembers the overview choice', async ({ page }) => {
  await workspace(page, 'owner', [project], [live]);
  await page.goto('/');
  await expect(page.getByText('Run an existing inspection')).toBeVisible();
  await page.getByRole('button', { name: 'Open workspace overview' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Label photos' })).toBeVisible();
});

test('only a tested model suggests setting up its inspection', async ({ page }) => {
  await workspace(page, 'owner', [{ ...project, labeled_count: 5, model_count: 1 }]);
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Test a trained model/ })).toHaveAttribute('href', '/inspect');
  await page.getByRole('button', { name: 'Open workspace overview' }).click();
  await expect(page.getByRole('link', { name: 'Test model' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('vision-studio.progress.sam.factory.tested.line-a', '1'));
  await page.reload();
  await page.getByRole('link', { name: 'Set up inspection' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /Line A/, pressed: true })).toBeVisible();
});

test('projects link directly to inspection zones and only offer Quick check with trained models', async ({ page }) => {
  await workspace(page, 'owner', [project]);
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: 'Inspection zones for Line A' })).toHaveAttribute('href', '/roi/line-a');
  await expect(page.getByRole('link', { name: 'Quick check' })).toHaveCount(0);
});
