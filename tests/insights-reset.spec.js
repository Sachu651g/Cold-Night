import { expect, test } from '@playwright/test';

test('a new sample never inherits analytics from a delivered pickup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/?render=software');
  const nav = page.getByRole('navigation', {name:'Main navigation'});
  const footer = page.locator('footer code');
  const panels = page.locator('.insight-figures dd');
  const trace = page.locator('.trace-rows li');
  const startRace = () => page.getByRole('button', {name:'Run claim demo'}).click();
  const visit = (name) => nav.getByRole('button', {name,exact:true}).click();
  await expect(footer).not.toHaveText('');
  const old = await footer.textContent();
  await startRace();
  await expect(trace).toHaveCount(3);
  await page.getByRole('button', {name:/Mark delivered as/}).click();
  await visit('Activity');
  await expect(page.getByText('Delivery confirmed',{exact:true})).toBeVisible();
  await expect(panels).toHaveCount(3);
  await expect(panels.filter({hasText:'Not recorded'})).toHaveCount(0);

  await page.getByRole('button', {name:'New sample'}).click();
  await expect(footer).not.toHaveText(old);
  const current = await footer.textContent();
  await expect(page.getByRole('list', {name:'Pickup status'}).locator('[aria-current=step]')).toContainText('Open');
  await visit('Activity');
  await expect(panels).toHaveText(['Not recorded','Not recorded','Not recorded']);
  await visit('Claim Test');
  await expect(trace).toHaveCount(0);
  await expect(page.getByText('Owner verified by GET.', {exact:false})).toHaveCount(0);

  await startRace();
  await expect(page.getByText('HTTP 200',{exact:true})).toBeVisible();
  await expect(page.getByText('HTTP 409',{exact:true})).toBeVisible();
  await expect(page.getByText('Owner verified by GET.',{exact:false})).toBeVisible();
  await expect(trace).toHaveCount(3);
  await expect(footer).toHaveText(current);
});
