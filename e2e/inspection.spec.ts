import { createHash, randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import fixture from './fixture.json' with { type: 'json' };

const { owner, outsider, password, program } = fixture;

async function signIn(page: Page, account: typeof owner) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
}

test('light is the default and explicit theme choices survive reload', async ({ page }) => {
  const root = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');

  await signIn(page, owner);
  await page.getByLabel('Account menu').click();
  const theme = page.getByRole('group', { name: 'Theme' });
  await theme.getByRole('button', { name: 'Dark' }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Account menu').click();
  await theme.getByRole('button', { name: 'System' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
});

test('the hosted gateways serve workspace requests and protect private endpoints', async ({ page, request, baseURL }) => {
  const dataset = `/api/v1/organisations/${owner.workspaceId}/training-datasets/${randomUUID()}`;
  const apiPort = process.env.VIWEB_SMOKE_API_PORT ?? '8100';
  const direct = await request.get(`http://127.0.0.1:${apiPort}${dataset}`);
  expect(direct.status()).toBe(404);
  expect((await request.get(dataset)).status()).toBe(401);
  expect((await request.get('/health/ready')).status()).toBe(404);
  expect((await request.get('/api/v1/demo/trained-models')).status()).toBe(404);

  await signIn(page, owner);
  const sample = await page.request.get('/person-demo.jpg');
  expect(sample.ok()).toBeTruthy();
  expect(sample.headers()['content-type']).toBe('image/jpeg');
  const jpeg = await sample.body();
  const photoId = randomUUID();
  const digest = createHash('sha256').update(jpeg).digest('hex');
  const upload = `${dataset}/uploads/${photoId}/${digest}`;
  const jpegHeaders = { Origin: baseURL!, 'Content-Type': 'image/jpeg' };
  expect((await page.request.put(upload, { headers: jpegHeaders, data: jpeg })).status()).toBe(204);

  const draft = {
    revision: 0,
    part_name: 'Label',
    inspection_note: '',
    classes: ['Label'],
    photos: [{
      id: photoId, filename: 'sample.jpg', media_type: 'image/jpeg', digest, reviewed: true,
      boxes: [{ start: { x: 0.25, y: 0.25 }, end: { x: 0.75, y: 0.75 }, label: 'Label' }],
    }],
  };
  const imageLimit = 5 * 1024 * 1024;
  // Pad the JSON so this checks the dataset limit without creating thousands of boxes.
  const saved = await page.request.put(dataset, {
    headers: { Origin: baseURL!, 'Content-Type': 'application/json' },
    data: JSON.stringify(draft).padEnd(imageLimit + 1),
  });
  expect(saved.status()).toBe(200);
  expect((await page.request.get(`${dataset}/photos/${photoId}`)).ok()).toBeTruthy();

  const revision = (await saved.json()).revision;
  const job = await page.request.post(`${dataset}/jobs`, {
    headers: { Origin: baseURL! },
    data: { revision, options: { one_shot: { samples: 20 } } },
  });
  expect(job.status()).toBe(202);
  expect((await job.json()).status).toBe('queued');

  const oversized = await page.request.put(upload, {
    headers: jpegHeaders,
    data: Buffer.alloc(imageLimit + 1),
  });
  expect(oversized.status()).toBe(413);
});

test('the Quick check detection demo runs through the production gateway', async ({ page }) => {
  const cspViolations: string[] = [];
  page.on('console', message => {
    if (message.text().includes('Content Security Policy')) cspViolations.push(message.text());
  });
  const home = await page.request.get('/');
  expect(home.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(home.headers()['permissions-policy']).toContain('camera=(self)');

  await signIn(page, owner);
  await page.goto('/inspect');
  await expect(page.getByRole('button', { name: 'Detection demo' })).toHaveAttribute('aria-pressed', 'true');
  const analyzed = page.waitForResponse(response => response.url().includes('/api/v1/demo/analyze'));
  await page.getByRole('button', { name: 'Try sample photo' }).click();
  expect((await analyzed).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Found 1 person' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo being checked' })).toBeVisible();
  await page.getByRole('button', { name: 'All objects' }).click();
  await expect(page.getByRole('heading', { name: 'Found 2 objects' })).toBeVisible();
  await expect(page.getByText('chair 81%')).toBeVisible();
  expect(cspViolations).toEqual([]);
});

test('an owner can inspect a board and review it while other workspaces are isolated', async ({ page, browser, baseURL }) => {
  await signIn(page, owner);
  const navigation = page.getByRole('navigation', { name: 'Modules' });
  await navigation.getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('link', { name: 'Inspection programs' }).click();
  await page.getByRole('link', { name: new RegExp(program.name) }).click();
  await expect(page).toHaveURL(new RegExp(`/programs/${program.id}$`));
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Program name' })).toHaveValue(program.name);
  await page.getByRole('link', { name: 'Open operator screen' }).click();
  await expect(page.getByLabel('Active program')).toHaveValue(program.id);
  await expect(page.getByText('Live revision 1')).toBeVisible();

  // Use a real browser-encoded JPEG, without camera hardware or a production photo.
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload board photo' }).click();
  await (await chooserPromise).setFiles({
    name: 'smoke-label.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64'),
  });
  await expect(page.getByRole('heading', { name: 'Set this board aside for review.' })).toBeVisible();

  await navigation.getByRole('link', { name: /Results and review/ }).click();
  const waiting = page.getByRole('link', { name: /Shipping label inspection.*Waiting for review/ });
  await expect(waiting).toBeVisible();
  await waiting.click();
  const detail = page.getByRole('region', { name: 'Result details' });
  await detail.getByLabel('Note (optional)').fill('Smoke test confirmed the flagged board.');
  await detail.getByRole('button', { name: 'Yes, correct' }).click();
  await expect(waiting).toHaveCount(0);
  await expect(detail.getByText(/Model was right/)).toBeVisible();
  await page.reload();
  await expect(detail.getByLabel('Note (optional)')).toHaveValue('Smoke test confirmed the flagged board.');

  const runId = new URL(page.url()).pathname.split('/').at(-1)!;
  expect(runId).toMatch(/^[0-9a-f-]{36}$/);
  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await signIn(other, outsider);
    await other.goto(`/results/${runId}`);
    await expect(other.getByText('Inspection result not found', { exact: true })).toBeVisible();
    const foreign = `/api/v1/organisations/${owner.workspaceId}`;
    const own = `/api/v1/organisations/${outsider.workspaceId}`;
    for (const [prefix, status] of [[foreign, 403], [own, 404]] as const) {
      expect((await other.request.get(`${prefix}/inspection-programs/${program.id}`)).status()).toBe(status);
      expect((await other.request.get(`${prefix}/inspection-runs/${runId}`)).status()).toBe(status);
      expect((await other.request.get(`${prefix}/inspection-runs/${runId}/image`)).status()).toBe(status);
      const deniedInspection = await other.request.post(`${prefix}/inspection-programs/${program.id}/runs`, {
        headers: { Origin: baseURL!, 'Content-Type': 'image/jpeg' },
        data: Buffer.from(jpeg, 'base64'),
      });
      expect(deniedInspection.status()).toBe(status);
      const deniedReview = await other.request.post(`${prefix}/inspection-runs/${runId}/review`, {
        headers: { Origin: baseURL! },
        data: { status: 'corrected', note: 'Outside workspace' },
      });
      expect(deniedReview.status()).toBe(status);
    }
  } finally {
    await otherContext.close();
  }
});


test('a new project can use simple label names and adjust training settings', async ({ page }) => {
  await signIn(page, owner);
  await expect(page.getByRole('heading', { name: 'Welcome to Vision Studio' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('button', { name: /Train with multiple photos/ }).click();
  await page.getByRole('dialog').getByLabel('Project name').fill('Setup test');
  await page.getByRole('button', { name: 'Continue to set up' }).click();
  await expect(page.getByRole('heading', { name: 'Define your inspection' })).toBeVisible();
  await page.getByRole('button', { name: 'Use this example' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue('Box label check');
  await page.getByLabel('Part number').fill('LBL-1042');
  await page.getByLabel('Inspection station').fill('Packaging station');
  await page.getByLabel('Camera', { exact: true }).fill('Overhead camera A');
  await page.getByRole('button', { name: 'Continue to photos' }).click();
  await expect(page.getByRole('heading', { name: 'Add photos' })).toBeVisible();
  await page.reload();
  const metadata = page.getByRole('region', { name: 'Dataset details' });
  await expect(metadata.getByText('LBL-1042')).toBeVisible();
  await expect(metadata.getByText('Packaging station')).toBeVisible();
  await expect(metadata.getByText('Overhead camera A')).toBeVisible();
  await page.getByRole('list', { name: 'Project steps' }).getByRole('link', { name: 'Set up' }).click();
  await expect(page.getByText('Straight label', { exact: true }).first()).toBeVisible();
  await page.getByRole('list', { name: 'Project steps' }).getByRole('link', { name: /Train/ }).click();
  await expect(page.getByRole('heading', { name: 'Configure training' })).toBeVisible();
  await expect(page.getByText('Vision Studio Detect', { exact: true })).toBeVisible();
  await expect(page.getByText('RT-DETR R18', { exact: true })).toBeHidden();
  await expect(page.getByText('YOLO 11', { exact: true })).toBeHidden();
  await page.getByText('Technical settings', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /YOLO 11/ })).toBeChecked();
  await expect(page.getByRole('combobox', { name: /Model size/ })).toHaveValue('n');
  await page.getByRole('radio', { name: /RT-DETR R18/ }).check();
  await expect(page.getByRole('radio', { name: /RT-DETR R18/ })).toBeChecked();
  await page.getByRole('radio', { name: /YOLO 11/ }).check();
  await page.getByRole('radio', { name: /Standard training/ }).check();
  await page.getByRole('spinbutton', { name: 'Training passes' }).fill('50');
  await page.getByRole('spinbutton', { name: 'Validation photos (%)' }).fill('25');
  await expect(page.getByText('65% / 25% / 10%', { exact: true })).toBeVisible();
  await page.getByText('Example settings for a fixed camera', { exact: true }).click();
  await page.getByRole('button', { name: 'Apply photo adjustments' }).click();
  await expect(page.getByRole('checkbox', { name: 'Use mirrored photos during training' })).not.toBeChecked();
  await expect(page.getByRole('slider', { name: /Brightness variety/ })).toHaveValue('0.15');
  await expect(page.getByRole('button', { name: 'Start training' })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


test('operators can reserve, review, and queue a separate test set', async ({ page, baseURL }) => {
  await signIn(page, outsider);
  const orgId = outsider.workspaceId;
  const id = randomUUID();
  const dataset = `/api/v1/organisations/${orgId}/training-datasets/${id}`;
  const origin = { Origin: baseURL! };
  const colors = await page.evaluate(() => ['red', 'blue'].map(color => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = color;
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }));
  const photos = [];
  for (const [index, color] of colors.entries()) {
    const image = Buffer.from(color, 'base64');
    const photoId = randomUUID();
    const digest = createHash('sha256').update(image).digest('hex');
    const response = await page.request.put(`${dataset}/uploads/${photoId}/${digest}`, {
      headers: { ...origin, 'Content-Type': 'image/jpeg' }, data: image,
    });
    expect(response.status()).toBe(204);
    photos.push({
      id: photoId, digest, media_type: 'image/jpeg', filename: index ? 'test.jpg' : 'training.jpg',
      reviewed: index === 0, boxes: [{ start: { x: .2, y: .2 }, end: { x: .8, y: .8 }, label: 'Bolt' }],
    });
  }
  const response = await page.request.put(dataset, { headers: origin, data: {
    revision: 0, part_name: 'Reserved test example', classes: ['Bolt'], inspection_note: '', photos,
  } });
  expect(response.ok()).toBeTruthy();
  const project = `/projects/${orgId}/${id}`;
  await page.goto(`${project}/upload`);
  await page.getByRole('checkbox', { name: 'Select test.jpg' }).check();
  await page.getByRole('button', { name: 'Reserve for testing' }).click();
  await expect(page.getByRole('button', { name: 'Reserved for test (1)' })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get(dataset)).json()).photos[1].holdout).toBe(true);

  const { id: _id, photos: savedPhotos, ...saved } = await (await page.request.get(dataset)).json();
  const legacySave = await page.request.put(dataset, { headers: origin, data: {
    ...saved, photos: savedPhotos.map(({ holdout: _holdout, ...photo }: { holdout?: boolean }) => photo),
  } });
  expect(legacySave.ok()).toBeTruthy();
  expect((await (await page.request.get(dataset)).json()).photos[1].holdout).toBe(true);

  await page.goto(`${project}/label?photo=${photos[1].id}`);
  await expect(page.getByText('Reserved test · label by hand')).toBeVisible();
  await page.getByRole('button', { name: 'No, this photo is done. Next photo' }).click();
  await expect.poll(async () => (await (await page.request.get(dataset)).json()).photos[1].reviewed).toBe(true);
  await page.goto(`${project}/train`);
  await expect(page.getByText('Reserved test photos', { exact: true })).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Test photos (%)' })).toHaveCount(0);
  const started = page.waitForResponse(result => result.url().endsWith(`${dataset}/jobs`) && result.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start training' }).click();
  const job = await started;
  expect(job.status()).toBe(202);
  expect(job.request().postDataJSON().options.test_percent).toBe(0);
});


test('a selected model opens an inspection draft with its versioned classes', async ({ page, baseURL }) => {
  await signIn(page, owner);
  const prefix = `/api/v1/organisations/${owner.workspaceId}/inspection-programs`;
  const { dataset_id: datasetId } = await (await page.request.get(`${prefix}/${program.id}`)).json();
  await page.goto(`/projects/${owner.workspaceId}/${datasetId}/use?model=${program.modelJobId}`);
  await expect(page.getByRole('cell', { name: 'Reserved test photos (6)' })).toBeVisible();
  await page.getByRole('button', { name: 'Create inspection program' }).click();
  await expect(page).toHaveURL(/\/programs\/[a-z0-9-]+$/);
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  const response = await (await page.request.get(`${prefix}/${id}`)).json();
  expect(response.model_job_id).toBe(program.modelJobId);
  expect(response.published_revision).toBeNull();
  expect(response.classes).toEqual(['Straight label']);

  const invalid = await page.request.put(`${prefix}/${id}`, {
    headers: { Origin: baseURL! }, data: {
      name: response.name, model_job_id: response.model_job_id, revision: response.revision,
      zones: [{ id: randomUUID(), name: 'Board', x1: 0, y1: 0, x2: 1, y2: 1, expected: { 'New label': 1 } }],
    },
  });
  expect(invalid.status()).toBe(422);
});


test('clean and legacy links lead to the right screens', async ({ page }) => {
  await page.goto(`/#/programs/${program.id}`);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=`));
  await expect(page.getByRole('heading', { name: 'Visual inspection, one part at a time.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/signup\?next=/);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/programs/${program.id}$`));
  await expect(page.getByRole('textbox', { name: 'Program name' })).toHaveValue(program.name);

  const placeholderToken = 'a'.repeat(43);
  await page.goto(`/reset#${placeholderToken}`);
  await expect(page).toHaveURL(/\/reset$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Save new password' })).toBeEnabled();
});

test('paired camera submits each requested frame once and can be revoked', async ({ page, baseURL }) => {
  await signIn(page, { ...owner, email: 'camera-admin@local.example' });
  await page.locator('#app-sidebar').getByRole('link', { name: 'Cameras' }).click();
  await page.getByRole('button', { name: 'Add camera' }).click();
  await page.getByLabel('Camera name').fill('Line A');
  await page.getByRole('button', { name: 'Create pairing code' }).click();
  expect((await page.request.get('/vision-studio-edge.zip')).headers()['content-type']).toContain('zip');
  const code = await page.locator('.camera-code').nth(1).innerText();
  const base = '/api/v1/organisations/' + owner.workspaceId + '/cameras';
  const [camera] = await (await page.request.get(base)).json();
  const path = base + '/' + camera.id;
  const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
  const pair = () => page.request.post(path + '/pair', { headers: auth(code) });
  const { token } = await (await pair()).json();
  expect((await pair()).status()).toBe(401);
  await page.getByRole('button', { name: 'Done' }).click();
  const wrongOrg = path.replace(owner.workspaceId, outsider.workspaceId);
  expect((await page.request.get(wrongOrg + '/preview')).status()).toBe(403);
  expect((await page.request.post(wrongOrg + '/heartbeat?ready=true', { headers: auth(token) })).status()).toBe(401);
  const ping = () => page.request.post(path + '/heartbeat?ready=true', { headers: auth(token) });
  expect((await (await ping()).json()).ticket).toBeNull();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Published inspection').selectOption(program.id);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.getByRole('button', { name: 'Inspect now' }).click();
  await expect(page.getByText(/Waiting for a fresh capture/)).toBeVisible();
  const { ticket } = await (await ping()).json();
  expect(ticket).toBeTruthy();
  const jpeg = await (await page.request.get('/person-demo.jpg')).body();
  const frame = () => page.request.post(path + '/frames/' + ticket, {
    headers: { ...auth(token), 'Content-Type': 'image/jpeg' }, data: jpeg,
  });
  const response = await frame();
  expect(response.status()).toBe(200);
  const result = await response.json();
  expect(result.status).toBe('REVIEW');
  expect((await frame()).status()).toBe(409);
  expect((await page.request.get(path + '/preview')).status()).toBe(200);
  const run = await page.request.get('/api/v1/organisations/' + owner.workspaceId + '/inspection-runs/' + result.run);
  expect((await run.json()).program_snapshot.camera_name).toBe('Line A');
  const headers = { Origin: baseURL! };
  expect((await page.request.put(path, { headers, data: { program_id: program.id, revision: 2, interval_s: 10 } })).status()).toBe(409);
  expect((await page.request.put(path, { headers, data: { program_id: program.id, revision: 1, interval_s: 10 } })).ok()).toBeTruthy();
  expect((await (await ping()).json()).ticket).toBeTruthy();
  expect((await page.request.delete(path, { headers })).ok()).toBeTruthy();
  expect((await ping()).status()).toBe(401);
});
