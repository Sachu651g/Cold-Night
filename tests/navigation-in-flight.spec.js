import { expect, test } from '@playwright/test';

test('a pending claim survives a round trip through Activity', async ({ page }) => {
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  let requests = 0;
  const statuses = [];
  await page.route('**/pickups/*/claim', async route => {
    requests++;
    await gate;
    await route.continue();
  });
  page.on('response', response => {
    if (response.url().endsWith('/claim')) statuses.push(response.status());
  });
  await page.goto('/?render=software');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const footer = page.locator('footer code');
  const scene = page.locator('.winter-stage');
  const claim = nav.getByRole('button', {name:'Claim Test', exact:true});
  const activity = nav.getByRole('button', {name:'Activity', exact:true});
  const ownerName = page.locator('.persisted strong');
  await expect(footer).not.toHaveText('');
  const original = await footer.textContent();
  await page.getByRole('button', {name:'Run claim demo'}).click();
  try {
    await expect.poll(() => requests).toBe(2);
    await activity.click();
    await expect(scene).toHaveAttribute('data-view', 'Activity');
    await expect(page.getByRole('heading', {name:'Status timeline'})).toBeVisible();
    await claim.click();
    await expect(claim).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.dispatch-shell')).toHaveAttribute('data-chapter','2');
    await expect(scene).toHaveAttribute('data-view','Claim Test');
    await expect(page.getByText('Request pending',{exact:true})).toHaveCount(2);
  } finally {
    resume();
  }
  await expect(page.getByText('HTTP 200',{exact:true})).toBeVisible();
  await expect(page.getByText('HTTP 409',{exact:true})).toBeVisible();
  await expect(scene).toHaveAttribute('data-phase','verified');
  expect(statuses.sort()).toEqual([200,409]);
  expect(requests).toBe(2);
  const owner = await ownerName.textContent();
  const reread = page.waitForResponse(r => r.request().method() === 'GET' && r.url().includes('/pickups/'));
  await page.getByRole('button', {name:'Reload pickup'}).click();
  const saved = await reread;
  expect(saved.status()).toBe(200);
  await expect(ownerName).toHaveText(owner);
  await page.getByRole('button', {name:/Mark delivered as/}).click();
  await expect(scene).toHaveAttribute('data-phase','delivered');
  await activity.click();
  await expect(page.getByText('Delivery confirmed',{exact:true})).toBeVisible();
  await expect(footer).toHaveText(original);
});
