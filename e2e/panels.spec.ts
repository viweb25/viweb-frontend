import { expect, test } from '@playwright/test';
import fixture from './fixture.json' with { type: 'json' };

test.use({ launchOptions: {
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
} });

test('register a panel, capture a zone, edit its map and enforce workspace isolation', async ({ page, baseURL }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/projects');
  await page.getByLabel('Email').fill('camera-admin@local.example');
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('link', { name: /A large panel or cabinet/ }).click();
  await page.getByLabel('Panel name').fill('Control cabinet');
  await page.getByText('More details (optional)').click();
  await page.getByLabel('Customer').fill('Demo factory');
  await page.getByLabel('Model number').fill('EL-001');
  await page.getByLabel('Upload photo').setInputFiles('e2e/person-demo.jpg');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('link', { name: 'Advanced editor' }).click();
  await expect(page.getByLabel('Rows')).toHaveValue('1');
  await expect(page.getByLabel('Columns')).toHaveValue('1');
  await page.getByLabel('Rows').fill('3');
  await page.getByLabel('Columns').fill('3');
  await page.getByRole('button', { name: 'Generate grid' }).click();
  await expect(page.locator('.panel-zones button')).toHaveCount(9);
  await page.getByLabel('Zone name').fill('Breakers');
  await page.locator('.panel-sidebar').getByRole('button', { name: 'Camera' }).click();
  await page.getByRole('button', { name: 'Start camera' }).click();
  await expect.poll(() => page.getByLabel('Live camera').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Use photo' }).click();
  await expect(page.getByAltText('Close-up of Breakers')).toBeVisible();
  const save = page.getByRole('button', { name: 'Save panel' });
  await save.click();
  await expect(page).toHaveURL(/\/panels\/[a-f0-9-]{36}$/);
  const id = page.url().split('/').at(-1);
  const api = `/api/v1/organisations/${fixture.owner.workspaceId}/panels/${id}`;
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const first = await (await page.request.get(api)).json();
  expect(first.zones).toHaveLength(9);
  expect(first.zones[0].photo).toHaveLength(64);
  const headers = { Origin: baseURL! };
  const malformed = { ...first, zones: [{ ...first.zones[0], x: 1 }] };
  expect((await page.request.put(api, { headers, data: malformed })).status()).toBe(422);
  expect((await page.request.get(api.replace(fixture.owner.workspaceId, fixture.outsider.workspaceId))).status()).toBe(403);
  await page.reload();
  await expect.poll(() => page.getByAltText('Close-up of Breakers').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'C3', exact: true }).click();
  await page.getByRole('button', { name: 'Delete zone' }).click();
  await page.getByRole('button', { name: 'Draw zone' }).click();
  const image = page.getByAltText('Panel overview');
  await image.scrollIntoViewIfNeeded();
  const box = (await image.boundingBox())!;
  async function drag(x: number, y: number, dx: number, dy: number) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  }
  await drag(box.x + box.width * .71, box.y + box.height * .70, box.width * .14, box.height * .15);
  await expect(page.locator('.panel-zones button')).toHaveCount(9);
  await page.getByLabel('Zone name').fill('Wiring');
  await image.scrollIntoViewIfNeeded();
  const shape = page.locator('.roi-shape.selected');
  const start = (await shape.boundingBox())!;
  await drag(start.x + start.width / 2, start.y + start.height / 2, 10, 6);
  await expect.poll(async () => (await shape.boundingBox())!.x).toBeGreaterThan(start.x + 5);
  const handle = (await page.locator('[data-handle="2"]').boundingBox())!;
  await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, 12, 9);
  await expect.poll(async () => (await shape.boundingBox())!.width).toBeGreaterThan(start.width + 5);
  await save.click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect((await page.request.put(api, { headers, data: first })).status()).toBe(409);
  await page.goto('/panels');
  await page.getByRole('link', { name: /Control cabinet/ }).click();
  await expect(page.getByRole('button', { name: 'Wiring' })).toBeVisible();
  const register = page.getByRole('button', { name: 'Register components' });
  const apply = page.getByRole('button', { name: 'Apply to zone' });
  await register.click();
  await expect(page.getByText('Reference close-up', { exact: true })).toBeVisible();
  await page.route('**/panels/part-suggestions', route => route.fulfill({ json: { parts: [
    { x1: .05, y1: .05, x2: .2, y2: .2, score: .99, group: 0, inner: false },
    { x1: .3, y1: .05, x2: .45, y2: .2, score: .9, group: 1, inner: false },
    { x1: .55, y1: .05, x2: .7, y2: .2, score: .8, group: 2, inner: false },
  ] } }));
  await page.getByRole('button', { name: 'Find parts with AI' }).click();
  await expect(page.locator('.component-row')).toHaveCount(3);
  await expect(page.locator('.component-row-actions')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: /0 confirmed · 3 AI suggestions to review/ })).toBeVisible();
  const accept = page.getByRole('button', { name: 'Accept AI suggestion Part box 1' });
  await expect(page.locator('.component-row-main').first()).toContainText('Part box 1 · AI suggestion');
  await expect(accept).toBeDisabled();
  await page.getByLabel('Component name').fill('   ');
  await expect(accept).toBeDisabled();
  await expect(page.locator('.component-list')).toContainText('Name required');
  await expect(apply).toBeDisabled();
  await page.getByLabel('Component name').fill('Breaker');
  await page.getByLabel('Expected quantity').fill('3');
  await expect(page.getByText('No required components registered yet.')).toBeVisible();
  await accept.click();
  await expect(page.locator('.component-fields strong')).toHaveText('Part box 2 · AI suggestion');
  await expect(page.getByRole('heading', { name: /1 confirmed · 2 AI suggestions to review/ })).toBeVisible();
  await expect(page.locator('.component-list')).toContainText('AI suggestion · accepted');
  await page.getByRole('button', { name: 'Reject AI suggestion Part box 2' }).click();
  await expect(page.getByRole('heading', { name: '1 confirmed · 1 AI suggestion to review' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rejected suggestions (1)' })).toBeVisible();
  await page.getByRole('button', { name: /Restore/ }).click();
  await expect(page.getByRole('heading', { name: /2 AI suggestions to review/ })).toBeVisible();
  await page.getByRole('button', { name: /Reject all 2 suggestions/ }).click();
  await expect(page.getByRole('heading', { name: 'Rejected suggestions (2)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 confirmed · 0 AI suggestions to review' })).toBeVisible();
  await apply.click();
  await page.getByRole('button', { name: 'Wiring' }).click();
  await register.click();
  await expect(page.getByText('Crop of panel overview')).toBeVisible();
  const reference = page.getByAltText('Zone reference');
  await page.getByRole('button', { name: 'Draw box' }).click();
  await reference.scrollIntoViewIfNeeded();
  const crop = (await reference.boundingBox())!;
  await drag(crop.x + crop.width * .15, crop.y + crop.height * .2, crop.width * .15, crop.height * .2);
  await expect(page.locator('.component-list')).toContainText('Part box 1');
  await expect(page.locator('.panel-sidebar')).not.toContainText('Confirmed part');
  await expect(page.locator('.component-list')).toContainText('Name required');
  await expect(apply).toBeDisabled();
  await page.getByLabel('Component name').fill('Breaker');
  await page.getByLabel('Repeat direction').selectOption('horizontal');
  const copy = page.getByRole('button', { name: 'Copy part box' });
  await page.getByLabel('Additional boxes').fill('1.5');
  await expect(copy).toBeDisabled();
  await page.getByLabel('Additional boxes').fill('2');
  await page.getByLabel('Spacing (% of area width)').fill('-1');
  await expect(copy).toBeDisabled();
  await page.getByLabel('Spacing (% of area width)').fill('3.5');
  await copy.click();
  await page.getByLabel('Component name').fill('Fuse');
  await page.getByLabel('Repeat direction').selectOption('vertical');
  await page.getByLabel('Additional boxes').fill('3');
  await expect(page.getByRole('button', { name: 'Copy part box' })).toBeDisabled();
  await expect(page.locator('.part-repeat')).toContainText('Enter a whole number from 1 to 2.');
  await page.getByLabel('Spacing (% of area height)').fill('0');
  await page.getByLabel('Additional boxes').fill('1');
  await page.getByRole('button', { name: 'Copy part box' }).click();
  await page.getByLabel('Component name').fill('Switch');
  await apply.click();
  await expect(page.locator('.panel-map').getByText('Breaker × 5', { exact: true })).toBeVisible();
  await expect(page.locator('.panel-map').getByText('Fuse × 1', { exact: true })).toBeVisible();
  await expect(page.locator('.panel-map').getByText('Switch × 1', { exact: true })).toBeVisible();
  await save.click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const savedParts = (await (await page.request.get(api)).json()).zones
    .find((zone: { name: string }) => zone.name === 'Wiring').components;
  expect(savedParts.map((p: { name: string }) => p.name)).toEqual(['Breaker', 'Fuse', 'Breaker', 'Switch']);
  const [original, fuse, breaker, vertical] = savedParts;
  expect(fuse.x).toBeCloseTo(original.x + original.w + .035);
  expect(breaker.x).toBeCloseTo(fuse.x + fuse.w + .035);
  expect(fuse.y).toBe(original.y);
  expect(vertical.y).toBeCloseTo(fuse.y + fuse.h);
  expect(vertical.x).toBe(fuse.x);
  expect(new Set(savedParts.map((part: { id: string }) => part.id)).size).toBe(savedParts.length);
  expect(savedParts.every((part: { x: number; y: number; w: number; h: number }) =>
    part.x >= 0 && part.y >= 0 && part.x + part.w <= 1 && part.y + part.h <= 1)).toBe(true);
  await page.reload();
  await expect(page.locator('.panel-map').getByText('Breaker × 5', { exact: true })).toBeVisible();
  await expect(page.locator('.panel-map').getByText('Fuse × 1', { exact: true })).toBeVisible();
  await expect(page.locator('.panel-map').getByText('Switch × 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit components' }).click();
  await expect(page.getByLabel('Expected quantity')).toHaveValue('3');
  await page.getByLabel('Required for inspection').uncheck();
  await expect(page.getByText('No required components registered yet.')).toBeVisible();
  await apply.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.reload();
  const saved = await (await page.request.get(api)).json();
  const single = { ...saved, zones: saved.zones.filter((z: { name: string }) => z.name === 'Wiring') };
  expect((await page.request.put(api, { headers, data: single })).ok()).toBeTruthy();
  await page.goto('/panels/' + id + '/scans');
  await page.getByLabel('Panel serial number').fill('CAB-01');
  await page.getByRole('button', { name: 'Start inspection' }).click();
  await page.getByRole('button', { name: 'Start camera' }).click();
  await expect(page.getByText('1 / 1 zones scanned')).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Retake zone' }).click();
  await page.getByLabel('Upload zone photo').setInputFiles('e2e/person-demo.jpg');
  await expect(page.getByRole('button', { name: 'Retake zone' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish inspection' }).click();
  await expect(page.getByText('CAB-01 · PASS')).toBeVisible();
  await page.reload();
  await expect(page.getByText('CAB-01 · PASS')).toBeVisible();
  await expect.poll(() => page.getByAltText('Wiring evidence').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByText('← All inspections').click();
  await expect(page.locator('main').getByText(/View report/)).toBeVisible();
});

test('training imports zone labels, links back and uses the pinned model on scans', async ({ page, baseURL }) => {
  test.setTimeout(65000);
  await page.goto('/projects');
  await page.getByLabel('Email').fill('camera-admin@local.example');
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  const org = '/api/v1/organisations/' + fixture.owner.workspaceId;
  const id = crypto.randomUUID(), zone = crypto.randomUUID();
  const api = org + '/panels/' + id;
  const headers = { Origin: baseURL! };
  const photo = await page.request.post(api + '/photos', {
    headers: { ...headers, 'Content-Type': 'image/jpeg' },
    data: (await import('node:fs')).readFileSync('e2e/person-demo.jpg'),
  });
  const { digest } = await photo.json();
  const data = {
    version: 0, name: 'Metro panel', revision: 'A', model: 'M1', overview: digest,
    zones: [{ id: zone, name: 'A1', x: 0, y: 0, w: .9, h: 1, components: [
      { id: crypto.randomUUID(), name: 'Straight label', x: .2, y: .2, w: .2, h: .2 },
    ] }],
  };
  expect((await page.request.put(api, { headers, data })).ok()).toBeTruthy();
  await page.goto('/panels/' + id);
  await page.getByRole('button', { name: 'Create zone training project' }).click();
  await page.getByRole('link', { name: 'Add photos', exact: true }).click();
  await expect(page.getByText('zone-reference.jpg').first()).toBeVisible();
  const saved = await (await page.request.get(api)).json();
  const dataset = saved.zones[0].training.dataset;
  const draft = await (await page.request.get(org + '/training-datasets/' + dataset)).json();
  expect(draft.photos[0].boxes).toEqual([{ label: 'Straight label', start: { x: .2, y: .2 }, end: { x: .4, y: .4 } }]);
  await page.locator('.stepper a[href$="/train"]').click();
  await expect(page.getByRole('button', { name: 'Start training' })).toBeDisabled();
  // Queue a standard training job using four distinct JPEG fixtures.
  const endpoint = org + '/training-datasets/' + dataset;
  expect((await page.request.delete(endpoint, { headers })).status()).toBe(409);
  const missing = structuredClone(saved);
  missing.zones[0].training.dataset = crypto.randomUUID();
  expect((await page.request.put(api, { headers, data: missing })).status()).toBe(404);
  draft.photos[0].reviewed = true;
  const { createHash } = await import('node:crypto');
  await page.route('**/e2e-fixture', route => route.fulfill({ path: 'e2e/person-demo.jpg', contentType: 'image/jpeg' }));
  for (const quality of [.7, .8, .9]) {
    const encoded = await page.evaluate(async quality => {
      const image = new Image();
      image.src = '/e2e-fixture';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas.toDataURL('image/jpeg', quality).split(',')[1];
    }, quality);
    const data = Buffer.from(encoded, 'base64');
    const digest = createHash('sha256').update(data).digest('hex');
    const id = crypto.randomUUID();
    expect((await page.request.put(endpoint + '/uploads/' + id + '/' + digest, {
      headers: { ...headers, 'Content-Type': 'image/jpeg' }, data,
    })).ok()).toBeTruthy();
    draft.photos.push({ ...draft.photos[0], id, digest, filename: quality + '.jpg' });
  }
  expect((await page.request.put(endpoint, { headers, data: draft })).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole('button', { name: 'Start training' }).click();
  await expect(page.getByText('Waiting to start', { exact: true }).first()).toBeVisible();
  const job = await (await page.request.get(endpoint + '/jobs/latest')).json();
  expect(job.options).toMatchObject({ one_shot: null, mosaic: 0, fliplr: 0 });
  expect((await page.request.post(endpoint + '/jobs/' + job.id + '/cancel', { headers })).ok()).toBeTruthy();
  await page.getByRole('link', { name: /Metro panel · A1/ }).click();
  await expect(page.getByRole('heading', { name: 'Test it, then turn it on' })).toBeVisible();
  const select = page.getByRole('combobox', { name: 'Training project' });
  await select.selectOption({ label: 'Box label reference' });
  await page.getByRole('combobox', { name: 'Inspection model' }).selectOption(fixture.program.modelJobId);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('link', { name: 'Start test' }).click();
  await expect(page.getByText(/1 with trained detection/)).toBeVisible();
  await page.getByLabel('Panel serial number').fill('M-012');
  await page.getByRole('button', { name: 'Start inspection' }).click();
  await expect(page.getByLabel('Upload zone photo')).toBeAttached();
  // A template edit must never change an inspection already in progress.
  const edited = await (await page.request.get(api)).json();
  edited.zones[0].training = null;
  expect((await page.request.put(api, { headers, data: edited })).ok()).toBeTruthy();
  await page.getByLabel('Upload zone photo').setInputFiles('e2e/person-demo.jpg');
  await expect(page.getByText('1. Straight label · 90%')).toBeVisible();
  await expect(page.locator('.model-box')).toHaveCount(1);
  await page.getByRole('button', { name: 'Finish inspection' }).click();
  await expect(page.getByText('M-012 · PASS')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1. Straight label · 90%')).toBeVisible();
});

test('guided panel setup resumes at the missing step and activates a tested version', async ({ page, baseURL }) => {
  test.setTimeout(60000);
  await page.goto('/');
  await page.getByLabel('Email').fill('camera-admin@local.example');
  await page.getByLabel('Password', { exact: true }).fill(fixture.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /Create inspection/ }).click();
  await page.getByRole('link', { name: /A large panel or cabinet/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const next = page.getByRole('button', { name: 'Continue', exact: true });
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Add a photo of the complete panel.');
  await page.getByLabel('Panel name').fill('Train unit 7');
  await page.getByLabel('Model number').fill('U7');
  await page.getByLabel('Upload photo').setInputFiles('e2e/person-demo.jpg');
  await next.click();
  await expect(page.getByText('Each grid cell is an area. Next, mark and name the parts inside each area.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Whole panel', pressed: true })).toBeVisible();
  await page.getByRole('button', { name: /Custom grid/ }).click();
  await expect(page.getByLabel('Rows', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done adjusting' }).click();
  await page.getByRole('button', { name: '9 areas' }).click();
  await expect(page.getByRole('button', { name: '9 areas', pressed: true })).toBeVisible();
  await page.getByRole('button', { name: '4 areas' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  const api = '/api/v1/organisations/' + fixture.owner.workspaceId + '/panels/' + id;
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page.getByRole('heading', { name: 'Mark the parts to check' })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Continue setup' }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText('0 of 4 areas finished')).toBeVisible();
  // Saving one area opens the next. An empty area explains what is missing.
  async function markRelay() {
    await page.getByRole('button', { name: 'Find parts with AI' }).click();
    await page.getByLabel('Component name').fill('Relay');
    await page.getByRole('button', { name: 'Accept suggestion', exact: true }).click();
    await expect(page.getByText('Relay × 1')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Mark parts in A1' }).click();
  await page.getByRole('button', { name: 'Save & next area' }).click();
  await expect(page.getByText(/Mark at least one part/)).toBeVisible();
  await markRelay();
  await page.getByRole('button', { name: 'Save & next area' }).click();
  await expect(page.getByRole('heading', { name: 'Which parts must be in A2?' })).toBeVisible();
  const stored = await (await page.request.get(api)).json();
  expect(stored.zones[0].components).toHaveLength(1);
  expect(stored.zones[0].components[0].name).toBe('Relay');
  expect(stored.zones[0].components[0]).not.toHaveProperty('suggestion');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Nothing to check here' }).click();
  await expect(page.getByText('Area 2 of 3 · 1 finished')).toBeVisible();
  await page.getByRole('button', { name: '← All areas' }).click();
  await expect(page.getByText('1 of 3 areas finished')).toBeVisible();
  // Go back and use the whole panel as one area.
  await page.getByRole('list', { name: 'Inspection setup' }).getByRole('button', { name: /Areas/ }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Whole panel' }).click();
  await next.click();
  await page.getByRole('button', { name: 'Mark parts in A1' }).click();
  await markRelay();
  await page.getByRole('button', { name: 'Save & finish' }).click();
  await expect(page.getByRole('link', { name: 'Start test' })).toBeVisible();
  const template = await (await page.request.get(api)).json();
  const headers = { Origin: baseURL! };
  expect((await page.request.post(api + '/activate?version=' + template.version, { headers })).status()).toBe(422);
  await page.getByRole('link', { name: 'Start test' }).click();
  await page.getByLabel('Panel serial number').fill('U7-TEST');
  await page.getByRole('button', { name: 'Start inspection' }).click();
  await page.getByLabel('Upload zone photo').setInputFiles('e2e/person-demo.jpg');
  await expect(page.getByText('1 / 1 zones scanned')).toBeVisible();
  await page.getByRole('button', { name: 'Finish inspection' }).click();
  await page.getByRole('link', { name: 'Next: turn on for operators' }).click();
  await page.getByRole('button', { name: 'Turn on for operators' }).click();
  await expect(page.getByLabel('Panel serial number')).toBeVisible();
  const activated = await (await page.request.get(api)).json();
  expect(activated.active).toBe(true);
  await page.goto('/operator');
  await expect(page.getByRole('link', { name: /Train unit 7/ })).toBeVisible();
  expect((await page.request.put(api, { headers, data: { ...activated, revision: 'V2' } })).ok()).toBeTruthy();
  expect((await (await page.request.get(api)).json()).active).toBe(false);
});
