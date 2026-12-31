import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import fixture from './fixture.json' with { type: 'json' };

test.use({ launchOptions: {
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
} });

test('capturing a reference finds parts automatically, saves reviewed labels, and checks test photos', async ({ page }) => {
  await page.goto('/teach');
  await page.getByLabel('Email').fill(fixture.owner.email);
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/teach$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.teach-steps [aria-current="step"]')).toHaveText('Reference photo');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('textbox', { name: 'Project name (optional)', exact: true }).fill('Control panel camera test');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Use camera' }).click();
  await page.getByRole('button', { name: 'Start camera' }).click();
  await expect.poll(() => page.getByLabel('Live camera').evaluate((video: HTMLVideoElement) => video.videoWidth))
    .toBeGreaterThan(0);

  const proposed = page.waitForResponse(response => response.url().endsWith('/part-suggestions'));
  await page.getByRole('button', { name: 'Capture and find parts' }).click();
  expect((await proposed).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Control panel camera test' })).toBeVisible();
  await expect(page.locator('.teach-steps [aria-current="step"]')).toHaveText('Label parts');
  await expect(page.getByRole('button', { name: 'Select part 2 of 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Train model' })).toBeDisabled();

  await page.getByRole('combobox', { name: 'Class for 2 parts' }).fill('Bolt');
  await page.getByRole('button', { name: 'Name all' }).click();
  await expect(page.getByRole('button', { name: 'Train model' })).toBeDisabled();
  await page.getByRole('button', { name: 'Select part 1 of 1' }).click();
  await page.getByRole('button', { name: 'Remove box', exact: true }).click();

  const projectId = new URL(page.url()).pathname.split('/').at(-1);
  const dataset = `/api/v1/organisations/${fixture.owner.workspaceId}/training-datasets/${projectId}`;
  const jobResponse = page.waitForResponse(response => response.url().endsWith(`${dataset}/jobs`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Train model' }).click();
  const job = await jobResponse;
  expect(job.status()).toBe(202);
  expect(job.request().postDataJSON().options).toMatchObject({ engine: 'yolo', model_size: 'n' });
  expect((await job.json()).engine).toBe('yolo');
  expect(job.request().postDataJSON().options.one_shot.samples).toBeGreaterThan(0);
  const saved = await (await page.request.get(dataset)).json();
  expect(saved.classes).toEqual(['Bolt']);
  expect(saved.photos[0].reviewed).toBe(true);
  expect(saved.photos[0].boxes.map((box: { label: string }) => box.label)).toEqual(['Bolt', 'Bolt']);
  await expect(page.getByRole('heading', { name: 'Training the detector' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload test photo' })).toHaveCount(0);

  // The browser suite uses a fixture inference service. The saved labels and queue call above use the real API.
  await page.route(`**${dataset}/jobs/latest`, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), status: 'succeeded' } });
  });
  const detections = [0.1, 0.3].map(x => ({ label: 'Bolt', confidence: 0.9, x1: x, y1: 0.2, x2: x + 0.1, y2: 0.4 }));
  let checks = 0;
  await page.route(`**${dataset}/jobs/*/preview?**`, async route => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('reference')).toBe(saved.photos[0].id);
    expect(url.searchParams.get('check')).toBe('true');
    checks += 1;
    if (checks === 3) {
      await route.fulfill({ status: 503, json: { error: { code: 'inference_unavailable', message: 'Inference unavailable' } } });
      return;
    }
    const pass = checks === 1;
    await route.fulfill({ json: { decision: pass ? 'PASS' : 'FAIL', detections: pass ? detections : detections.slice(0, 1),
      expected: { Bolt: 2 }, found: { Bolt: pass ? 2 : 1 } } });
  });
  const sample = fileURLToPath(new URL('../public/person-demo.jpg', import.meta.url));
  for (const [button, verdict] of [['Upload test photo', 'PASS'], ['Upload another photo', 'FAIL']] as const) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: button }).click();
    await (await chooser).setFiles(sample);
    await expect(page.getByText(verdict, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('row').filter({ hasText: 'Bolt' }).getByRole('cell', { name: '1', exact: true })).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload another photo' }).click();
  await (await chooser).setFiles(sample);
  await expect(page.getByText('Inference unavailable', { exact: true })).toBeVisible();
  await expect(page.getByText('FAIL', { exact: true })).toHaveCount(0);
});

test('AI names can be confirmed, renamed, or removed before training', async ({ page }) => {
  const account = fixture.outsider;
  await page.goto('/teach');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByLabel('Project name (optional)').fill('AI name review');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload reference photo' }).click();
  await (await chooser).setFiles(fileURLToPath(new URL('../public/person-demo.jpg', import.meta.url)));

  let finishCanceledSearch!: () => void;
  const canceledSearch = new Promise<void>(resolve => { finishCanceledSearch = resolve; });
  let requests = 0;
  await page.route(/\/part-suggestions\?/, async route => {
    expect(new URL(route.request().url()).searchParams.getAll('names')).toEqual(['Bolt', 'relay', 'fan', 'wire']);
    requests += 1;
    if (requests === 1) {
      await canceledSearch;
      await route.abort().catch(() => {});
      return;
    }
    const parts = ['bolt', 'bolt', 'relay', 'fan', 'wire'].map((label, index) => ({
      label, group: Math.max(0, index - 1), score: 0.9, inner: label === 'wire',
      x1: 0.1 + index * 0.16, y1: 0.2, x2: 0.2 + index * 0.16, y2: 0.4,
    }));
    await route.fulfill({ json: { parts, groups: 4, named: true } });
  });
  await page.getByLabel('Part names to find').fill('Bolt, relay, fan');
  await page.getByRole('button', { name: 'wire', exact: true }).click();
  const firstSearch = page.waitForRequest(request => new URL(request.url()).searchParams.has('names')
    && new URL(request.url()).pathname.endsWith('/part-suggestions'));
  await page.getByRole('button', { name: 'Find and name parts' }).click();
  await firstSearch;
  try {
    await page.getByRole('button', { name: 'Cancel search' }).click();
    await expect(page.getByText('Part search canceled.')).toBeVisible();
  } finally {
    finishCanceledSearch();
  }
  await page.getByRole('button', { name: 'Find and name parts' }).click();

  const review = page.getByRole('region', { name: 'Names given by AI' });
  await expect(review.getByRole('button', { name: 'Confirm 2 boxes named Bolt' })).toBeVisible();
  await expect(review.getByText('wire', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Train model' }).click();
  await expect(page.getByRole('group', { name: 'Review before training' })).toBeVisible();
  await page.getByRole('button', { name: 'Check names first' }).click();
  await expect(review).toBeFocused();

  await review.getByRole('button', { name: 'Select a box named Bolt' }).click();
  await page.getByRole('region', { name: 'Label selected part' }).getByRole('button', { name: 'Confirm Bolt' }).click();
  await review.getByRole('button', { name: 'Confirm 1 box named Bolt' }).click();
  await review.getByRole('button', { name: 'Rename 1 box named relay' }).click();
  await review.getByLabel('New name for relay').fill('Switch');
  await review.getByRole('button', { name: 'Rename', exact: true }).click();
  await review.getByRole('button', { name: 'Remove 1 box named fan' }).click();
  await expect(review).toHaveCount(0);

  const projectId = new URL(page.url()).pathname.split('/').at(-1);
  const dataset = `/api/v1/organisations/${account.workspaceId}/training-datasets/${projectId}`;
  const jobResponse = page.waitForResponse(response => response.url().endsWith(`${dataset}/jobs`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Train model' }).click();
  expect((await jobResponse).status()).toBe(202);
  const saved = await (await page.request.get(dataset)).json();
  expect(saved.photos[0].boxes.map((box: { label: string }) => box.label)).toEqual(['Bolt', 'Bolt', 'Switch']);
});
