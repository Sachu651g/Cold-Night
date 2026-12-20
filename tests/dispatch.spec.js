import { expect, test } from '@playwright/test';

test('desktop shows real concurrent responses, persisted owner, delivery, and a fresh pickup', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hearth House Shelter', exact:true })).toBeVisible();
  await expect(page.getByText('24 winter blankets')).toBeVisible();
  await expect(page.getByText('Pickup deadline')).toBeVisible();
  const original = await page.locator('footer code').textContent();
  if (process.env.COLDNIGHT_CAPTURE) await page.screenshot({path:process.env.COLDNIGHT_CAPTURE+'/overview.png', fullPage:true, animations:'disabled'});

  const responseA = page.waitForResponse((response) => response.url().endsWith('/claim') && response.request().postDataJSON()?.volunteer === 'asha');
  const responseB = page.waitForResponse((response) => response.url().endsWith('/claim') && response.request().postDataJSON()?.volunteer === 'kabir');
  await page.getByRole('button', { name: 'Run claim demo' }).click();
  const results = await Promise.all([responseA, responseB]);
  expect(results.map((response) => response.status()).sort()).toEqual([200, 409]);
  const owner = results[0].status() === 200 ? 'Asha Rao' : 'Kabir Sen';
  await expect(page.getByText('HTTP 200', { exact: true })).toBeVisible();
  await expect(page.getByText('HTTP 409', { exact: true })).toBeVisible();
  await expect(page.getByText('Owner verified by GET.', { exact: false })).toBeVisible();
  await expect(page.locator('.persisted strong')).toHaveText(owner);
  if (process.env.COLDNIGHT_CAPTURE) await page.screenshot({path:process.env.COLDNIGHT_CAPTURE+'/verified.png', fullPage:true, animations:'disabled'});
  const reload = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().includes('/pickups/'));
  await page.getByRole('button', { name: 'Reload pickup' }).click();
  const record = await (await reload).json();
  expect(record.owner).toBe(owner === 'Asha Rao' ? 'asha' : 'kabir');

  await page.getByRole('button', { name: `Mark delivered as ${owner.split(' ')[0]}` }).click();
  await expect(page.getByText('Handoff complete')).toBeVisible();
  await page.getByRole('navigation').getByRole('button', {name:'Activity'}).click();
  await expect(page.getByText('Delivery confirmed')).toBeVisible();
  await expect(page.locator('.activity time')).toHaveCount(3);

  await page.getByRole('button', { name: 'New sample' }).click();
  await expect(page.getByRole('button', { name: 'Run claim demo' })).toBeEnabled();
  await expect(page.locator('footer code')).not.toHaveText(original);
  await expect(page.locator('.activity time')).toHaveCount(1);
  console.log(`Browser saw actual 200/409, reloaded ${owner}, completed delivery, and created another pickup.`);
});

test('mobile loads without horizontal overflow and displays both claim outcomes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hearth House Shelter', exact:true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Run claim demo' }).click();
  await expect(page.getByText('HTTP 200', { exact: true })).toBeVisible();
  await expect(page.getByText('HTTP 409', { exact: true })).toBeVisible();
  await expect(page.getByText('Persisted owner')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('loading and network failure stay explicit and retry loads a real pickup', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/pickups', async (route) => {
    await gate;
    await route.abort();
  }, { times: 1 });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Loading sample pickup…' })).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'No pickup loaded' })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run claim demo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Try loading a sample' }).click();
  await expect(page.getByRole('heading', { name: 'Hearth House Shelter', exact:true })).toBeVisible();
});

test('all four views use the same record and Activity exports saved events', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hearth House Shelter', exact:true })).toBeVisible();
  const code = await page.locator('footer code').textContent();
  const nav = page.getByRole('navigation', {name: 'Main navigation'});
  await nav.getByRole('button', { name: 'Pickups' }).click();
  await expect(page.getByRole('heading', { name: 'Pickup record.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hearth House Shelter', exact:true })).toBeVisible();
  await page.getByRole('button', { name: 'Open claim test', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Claim Test' })).toHaveAttribute('aria-current', 'page');
  const claims=[]; page.on('response', response => { if (response.url().endsWith('/claim')) claims.push(response.status()); });
  await page.getByRole('button', { name: 'Run claim demo' }).click();
  await expect(page.locator('.winter-stage')).toHaveAttribute('data-phase', 'verified');
  expect(claims.sort()).toEqual([200,409]);
  await page.getByRole('button', { name: /Mark delivered as/ }).click();
  await expect(page.locator('.winter-stage')).toHaveAttribute('data-phase', 'delivered');
  await nav.getByRole('button', { name: 'Activity' }).click();
  await expect(page.getByRole('heading', {name: 'Dispatch activity.'})).toBeVisible();
  await expect(page.getByText('Delivery confirmed', {exact:true})).toBeVisible();
  await expect(page.locator('footer code')).toHaveText(code);
  const exportWait=page.waitForEvent('download');
  await page.getByRole('button', {name:'Export activity CSV'}).click();
  const exported=await exportWait;
  expect(exported.suggestedFilename()).toBe('coldnight-activity.csv');
  const stream=await exported.createReadStream();
  let csv=''; for await (const part of stream) csv+=part;
  expect(csv).toContain('Pickup opened,');
  expect(csv).toContain('Pickup claimed,');
  expect(csv).toContain('Delivery confirmed,');
  expect(csv).toContain(code);
  expect(csv).not.toContain('Volunteer B');
});

test('the same WebGL stage moves between all four viewpoints, and orbit controls work', async ({page})=>{
  test.setTimeout(120_000);
  test.skip(process.env.COLDNIGHT_REQUIRE_3D !== '1', 'Opt in on a browser with WebGL 2 enabled.');
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  const stage=page.locator('.winter-stage');
  const viewport=stage.locator('.stage-viewport');
  const canvas=stage.locator('canvas');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(stage).toHaveAttribute('data-renderer','webgl');
  await expect(viewport).toHaveAttribute('data-camera-settled','true',{timeout:15000});
  await canvas.evaluate(node=>{node.dataset.originalCanvas='yes'});
  let last=await canvas.screenshot();
  for (const view of ['Pickups','Claim Test','Activity','Overview']){
    await nav.getByRole('button',{name:view,exact:true}).click();
    await expect(stage).toHaveAttribute('data-view',view);
    await expect(viewport).toHaveAttribute('data-camera-settled','false');
    await expect(viewport).toHaveAttribute('data-camera-settled','true',{timeout:15000});
    await expect(canvas).toHaveAttribute('data-original-canvas','yes');
    const shot=await canvas.screenshot();
    expect(shot.equals(last)).toBe(false);
    last=shot;
  }
  await page.getByRole('button',{name:'Rotate scene right'}).click();
  await expect(viewport).toHaveAttribute('data-camera-settled','false');
  await expect(viewport).toHaveAttribute('data-camera-settled','true',{timeout:15000});
  expect((await canvas.screenshot()).equals(last)).toBe(false);
});

test('software rendering keeps the same 3D orbit controls without WebGL', async ({page})=>{
  test.setTimeout(60_000);
  await page.goto('/?render=software');
  const stage=page.locator('.winter-stage'), canvas=stage.locator('canvas'), box=stage.locator('.stage-viewport');
  await expect(stage).toHaveAttribute('data-renderer','software');
  await expect(box).toHaveAttribute('data-camera-settled','true',{timeout:15000});
  const before=await canvas.screenshot();
  await page.getByRole('navigation').getByRole('button',{name:'Pickups'}).click();
  await expect(box).toHaveAttribute('data-camera-settled','false');
  await expect(box).toHaveAttribute('data-camera-settled','true',{timeout:15000});
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await expect(page.getByRole('button',{name:'Rotate scene right'})).toBeVisible();
});

test('desktop navigation animates all four layers; reduced motion removes transitions', async ({page})=>{
  await page.setViewportSize({width:1360,height:900});
  await page.goto('/?render=software');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  const shell=page.locator('.dispatch-shell');
  const canvas=page.locator('.winter-stage canvas');
  await expect(canvas).toBeVisible();
  const original=await canvas.elementHandle();
  for (const [chapter,label,title] of [[1,'Pickups','Collection details'],[2,'Claim Test','Competing claims'],[3,'Activity','Status timeline'],[0,'Overview','Status timeline']]){
    await nav.getByRole('button',{name:label,exact:true}).click();
    await expect(shell).toHaveAttribute('data-chapter',String(chapter));
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await expect(page.locator('.world-route path.visible')).toHaveCount(1);
    expect(await page.locator('.nav-runner').evaluate(node=>getComputedStyle(node).transitionDuration)).toBe('0.52s');
    expect(await page.locator('.chapter-evidence').evaluate(node=>getComputedStyle(node).animationName)).toBe('evidence-in');
    expect(await canvas.evaluate((node,first)=>node===first,original)).toBe(true);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  expect(await page.locator('.chapter-evidence').evaluate(node=>getComputedStyle(node).animationName)).toBe('none');
  expect(await page.locator('.nav-runner').evaluate(node=>getComputedStyle(node).transitionDuration)).toBe('0s');
});
