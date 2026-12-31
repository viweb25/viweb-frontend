import { expect, test, type Page } from '@playwright/test';

const project = {
  id: 'line-a', part_name: 'Line A', classes: ['Screw'], photo_count: 5, labeled_count: 2,
  model_count: 0, latest_status: null, updated_at: '2026-10-01T00:00:00Z',
};
const live = { id: 'board', dataset_id: project.id, name: 'Board', published_revision: 1, pending_reviews: 0 };

async function workspace(page: Page, role = 'owner', projects: object[] = [], programs: object[] = [], panels: object[] = []) {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'sam', display_name: 'Sam', organisations: [{ org_id: 'factory', name: 'Factory', role }],
    } });
    if (path.endsWith('/modules')) return route.fulfill({ json: [{ status: 'available',
      sections: ['guide','projects','teach','inspect','roi','programs','operator','results'].map(key => ({ key })),
    }] });
    if (path.endsWith('/training-datasets')) return route.fulfill({ json: projects });
    if (path.endsWith('/panels')) return route.fulfill({ json: panels });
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
  await expect(page.locator('main .btn.large')).toHaveText(/Create inspection/);
  await page.getByRole('button', { name: /Create inspection/ }).click();
  await page.getByRole('button', { name: /A single product or part/ }).click();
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
  await expect(page.getByRole('heading', { name: 'Label photos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/projects/factory/line-a/label');
  await expect(page.getByRole('link', { name: 'Resume Photos' })).toHaveAttribute('href', '/projects/factory/line-a/upload');
  await expect(page.locator('#app-sidebar .side-group a')).toHaveCount(6);
  await page.locator('#app-sidebar').getByText('Projects').click();
  await expect(page.getByRole('link', { name: 'Inspection programs' })).toBeVisible();
});

test('operators see the published setup first', async ({ page }) => {
  await workspace(page, 'operator', [project], [live]);
  await page.goto('/');
  await expect(page.locator('main').getByRole('link', { name: /Start inspection/ })).toHaveAttribute('href', '/operator/board');
});

test('viewers have no create or run action', async ({ page }) => {
  await workspace(page, 'viewer', [project], [live]);
  await page.goto('/');
  await expect(page.getByText(/read-only access/)).toBeVisible();
  await expect(page.locator('main').getByText(/Start inspection|Create inspection/)).toHaveCount(0);
  await expect(page.getByText(/Run inspection|Get started|Run an existing inspection/)).toHaveCount(0);
});

test('an archived project falls back to active training and pending reviews', async ({ page }) => {
  await workspace(page, 'owner', [{ ...project, latest_status: 'running' }], [{ ...live, pending_reviews: 3 }]);
  await page.addInitScript(() => {
    localStorage.setItem('vision-studio.progress.sam.factory', '/projects/factory/archived/label');
    localStorage.setItem('vision-studio.progress.sam.factory.seen', 'yes');
  });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /View training progress/ })).toHaveAttribute('href', '/projects/factory/line-a/train');
  await expect(page.getByRole('link', { name: 'Review flagged results (3)' })).toHaveAttribute('href', '/results');
  await expect(page.locator('a[href*="archived"]')).toHaveCount(0);
});

test('a shared workspace offers live inspections and a direct next action', async ({ page }) => {
  await workspace(page, 'owner', [project], [live]);
  await page.goto('/');
  await expect(page.locator('main').getByRole('link', { name: /Start inspection/ })).toHaveAttribute('href', '/operator/board');
  await page.reload();
  await expect(page.locator('main').getByRole('link', { name: /View reports/ })).toBeVisible();
  await expect(page.locator('main .btn.large')).toHaveText(/Start inspection/);
  await expect(page.getByRole('link', { name: /Label photos/ })).toBeVisible();
});

test('only a tested model suggests setting up its inspection', async ({ page }) => {
  await workspace(page, 'owner', [{ ...project, labeled_count: 5, model_count: 1 }]);
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Test a trained model/ })).toHaveAttribute('href', '/inspect');
  await expect(page.getByRole('heading', { name: 'Test model' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('vision-studio.progress.sam.factory.tested.line-a', '1'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Set up inspection' })).toBeVisible();
  await page.getByRole('link', { name: 'Continue setup' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /Line A/, pressed: true })).toBeVisible();
});

test('projects link directly to inspection zones and only offer Quick check with trained models', async ({ page }) => {
  await workspace(page, 'owner', [project]);
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: 'Inspection zones for Line A' })).toHaveAttribute('href', '/roi/line-a');
  await expect(page.getByRole('link', { name: 'Quick check' })).toHaveCount(0);
});

test('operators have a dedicated station even before a setup is active', async ({ page }) => {
  await workspace(page, 'operator', [project]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Inspection station' })).toBeVisible();
  await expect(page.locator('#app-sidebar .side-group a')).toHaveCount(3);
  await expect(page.getByText(/Create inspection|Training project|Projects/)).toHaveCount(0);
  await page.goto('/projects/factory/line-a/train');
  await expect(page.getByRole('heading', { name: 'Operator station' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Project steps' })).toHaveCount(0);
  await page.locator('main').getByRole('link', { name: 'Start inspection' }).click();
  await expect(page.getByText('No active inspections')).toBeVisible();
});

test('operators only see active panels and find panel reports under reports', async ({ page }) => {
  const panel = { model: 'M1', customer: '', revision: 'A', overview: 'a'.repeat(64), captured: 0,
    zones: 1, marked: 1, configured: 1, tested: false, datasets: null };
  await workspace(page, 'operator', [], [], [
    { ...panel, id: 'ready', name: 'Ready cabinet', active: true },
    { ...panel, id: 'draft', name: 'Draft cabinet', active: false },
  ]);
  await page.goto('/');
  await expect(page.locator('main').getByRole('link', { name: /Start inspection/ })).toHaveAttribute('href', '/panels/ready/scans');
  await page.goto('/operator');
  await expect(page.getByRole('link', { name: /Ready cabinet/ })).toBeVisible();
  await expect(page.getByText(/Draft cabinet/)).toHaveCount(0);
  await page.goto('/panels?reports=1');
  await expect(page.getByRole('heading', { name: 'Panel reports' })).toBeVisible();
  await expect(page.locator('#app-sidebar [aria-current=page]')).toHaveText('View reports');
});

test('home leads with an unfinished setup, then with a ready inspection', async ({ page }) => {
  const panel = { model: 'M1', customer: '', revision: 'A', overview: 'a'.repeat(64), captured: 0,
    zones: 2, marked: 1, configured: 0, tested: false, datasets: null };
  const ready = { ...panel, id: 'ready', name: 'Ready cabinet', active: true };
  const panels = [ready, { ...panel, id: 'draft', name: 'Draft cabinet', active: false }];
  await workspace(page, 'owner', [], [], panels);
  await page.goto('/');
  const primary = page.locator('main .btn.large');
  const others = page.getByRole('navigation', { name: 'Other actions' });
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveText(/Continue setup/);
  await expect(primary).toHaveAttribute('href', '/panels/draft?setup=1');
  await expect(others.getByRole('link', { name: /Start inspection/ })).toHaveAttribute('href', '/panels/ready/scans');
  await expect(others.getByRole('button', { name: 'Create inspection' })).toBeVisible();
  panels.pop();
  await page.reload();
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveText(/Start inspection/);
  await expect(others.getByRole('link', { name: /Start inspection/ })).toHaveCount(0);
  await expect(others.getByRole('link', { name: 'View reports' })).toBeVisible();
});
