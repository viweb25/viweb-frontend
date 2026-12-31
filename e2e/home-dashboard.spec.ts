import { expect, test, type Page } from '@playwright/test';

async function workspace(page: Page, role = 'owner') {
  const requests: string[] = [];
  const date = new Date().toISOString();
  const panel = { id: 'cabinet', name: 'Cabinet', zones: 1, marked: 1, tested: true, active: true, updated_at: date };
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    requests.push(path + url.search);
    const send = (json: unknown) => route.fulfill({ json });
    if (path.endsWith('/auth/me')) return send({ id: 'user', display_name: 'Tester', organisations: [
      { org_id: 'west', role, name: 'West' }, { org_id: 'east', role: 'viewer', name: 'East' },
    ] });
    if (path.endsWith('/modules')) return send([]);
    if (path.includes('/east/')) return send([]);
    if (path.endsWith('/panels')) return send([panel, { ...panel, id: 'draft', name: 'Switchgear', active: false }]);
    if (path.endsWith('/cabinet/scans')) return send([{ id: 'scan', serial: 'X1', decision: 'FAIL', finished_at: date }]);
    if (path.endsWith('/scans/scan')) return send({
      template: { zones: [{ id: 'area', components: [{ id: 'a', name: 'Fuse' }, { id: 'b', name: 'Fuse' }] }] },
      results: { area: { checks: [{ id: 'a', status: 'FAIL', reason: 'Glare on terminal' }, { id: 'b', status: 'FAIL' }] } },
    });
    if (path.endsWith('/inspection-programs')) return send([{ id: 'line', name: 'Line', published_revision: 1, pending_reviews: 1 }]);
    if (path.endsWith('/inspection-runs')) {
      if (url.searchParams.has('before_id') || url.searchParams.has('until_at') && Date.parse(url.searchParams.get('until_at')!) < Date.now()) return send([]);
      const records = Array.from({ length: 200 }, (_, i) => ({
        id: String(i), program_name: 'Line', program_id: 'line', created_at: date,
        decision: i < 2 ? 'FAIL' : i < 4 ? 'REVIEW' : 'PASS', review_status: i === 2 ? 'pending' : 'none',
        zone_results: [{ defects: i === 1 ? ['Scratch'] : [] }],
      }));
      return send(url.searchParams.has('review_status') ? records.filter(r => r.review_status === 'pending') : records);
    }
    if (path.endsWith('/cameras')) return send([{ name: 'Bench', status: 'Offline', interval_s: 15, program_id: 'line' }]);
    return send([]);
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Total inspections/ })).toBeVisible();
  return requests;
}

test('Home combines scan and paginated run records, with separate review state and drill-down', async ({ page }) => {
  const requests = await workspace(page);
  expect(requests.some(path => path.includes('before_id=199') && !path.includes('review_status'))).toBeTruthy();
  await expect(page.getByRole('button', { name: /Total inspections/ })).toContainText('201');
  await expect(page.getByRole('button', { name: /Pending reviews/ })).toContainText('1');
  await expect(page.getByRole('button', { name: /Pass rate/ })).toContainText('97.5%');
  await expect(page.getByText('Awaiting activation', { exact: true })).toBeVisible();
  await expect(page.getByText('Bench · Offline')).toBeVisible();
  await expect(page.getByText(/Last two recorded/)).toBeVisible();
  await expect(page.getByText(/Every 15 seconds/)).toBeVisible();
  await expect(page.getByText('Glare on terminal')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/panels/draft?setup=1');
  await page.getByRole('button', { name: 'Start inspection' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: /Cabinet/ })).toHaveAttribute('href', '/panels/cabinet/scans');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'View reports' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: /Cabinet/ })).toHaveAttribute('href', '/panels/cabinet/scans?reports=1');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Fuse/ }).click();
  const links = page.getByRole('dialog').getByRole('link');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute('href', '/panels/cabinet/scans/scan?reports=1');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Engineering' }).click();
  await expect(page.getByRole('heading', { name: 'Model performance' })).toBeVisible();
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.locator('.ops-plot button')).toHaveCount(24);
  await expect(page.locator('.ops-plot small').first()).toBeVisible();
  await page.getByRole('button', { name: 'Last 30 days' }).click();
  await expect(page.locator('.ops-plot button')).toHaveCount(30);
  await page.getByRole('button', { name: 'Custom' }).click();
  await page.getByLabel('From', { exact: true }).fill('2020-02-05');
  await page.getByLabel('To', { exact: true }).fill('2020-02-04');
  await expect(page.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await page.getByLabel('To', { exact: true }).fill('2020-02-05');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText(/No completed inspections/)).toBeVisible();
});

test('Home scopes operator requests and clears data on workspace change', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const requests = await workspace(page, 'operator');
  expect(requests.some(path => /training-datasets|draft\/scans/.test(path))).toBeFalsy();
  await expect(page.locator('main').getByText(/Switchgear|Draft panels|Create panel/)).toHaveCount(0);
  await page.locator('.org-switch summary').click();
  await page.locator('.org-switch').getByText('East', { exact: true }).click();
  await expect(page.getByText(/read-only access/)).toBeVisible();
  await expect(page.getByText(/No completed inspections/)).toBeVisible();
  await expect(page.locator('main').getByText(/Cabinet|Bench|Switchgear/)).toHaveCount(0);
});

test('Home labels partial data, retries and fits mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await workspace(page);
  await page.route('**/west/cameras', route => route.fulfill({ status: 503 }));
  await page.route('**/west/inspection-runs?*', route => route.fulfill({ status: 503 }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/Could not load .*cameras/)).toBeVisible();
  await expect(page.getByText(/Partial history/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Cameras online/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Pending reviews/ })).toBeDisabled();
  await page.unroute('**/west/cameras');
  await page.unroute('**/west/inspection-runs?*');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('button', { name: /Total inspections/ })).toContainText('201');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.locator('.ops-plot small').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Home discloses capped scans and shows available model metrics with training errors', async ({ page }) => {
  await workspace(page);
  const now = new Date().toISOString();
  await page.route('**/west/panels/cabinet/scans', route => route.fulfill({ json: Array.from({ length: 100 }, (_, id) => ({
    id: String(id), serial: String(id), decision: 'PASS', finished_at: now,
  })) }));
  await page.route('**/west/training-datasets', route => route.fulfill({ json: [
    { id: 'good', part_name: 'A', latest_status: 'succeeded', model_count: 1, updated_at: now },
    { id: 'bad', part_name: 'B', latest_status: 'failed', model_count: 0, updated_at: now },
  ] }));
  await page.route('**/good/jobs/latest', route => route.fulfill({ json: {
    status: 'succeeded', finished_at: now, evaluation: { 'metrics/mAP50-95(B)': 0.835 },
  } }));
  await page.route('**/bad/jobs/latest', route => route.fulfill({ json: { status: 'failed', finished_at: now } }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/latest 100 per panel/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Total inspections/ })).toContainText('300');
  await expect(page.getByText('83.5% mAP50–95')).toBeVisible();
  await expect(page.getByRole('link', { name: /Latest training job · failed/ })).toHaveAttribute('href', '/projects/west/bad/train');
});
