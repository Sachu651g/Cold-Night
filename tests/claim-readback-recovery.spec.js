import { expect, test } from '@playwright/test';

test('claim results stay visible if read-back fails; retry verifies the saved owner', async ({ page }) => {
  await page.goto('/?render=software');
  const start = page.getByRole('button', { name: 'Run claim demo' });
  await expect(start).toBeEnabled();
  const sample = page.locator('footer code');
  const original = await sample.textContent();
  await page.route('**/pickups/*', route => route.abort(), { times: 1 });
  await start.click();
  await expect(page.getByText('HTTP 200', { exact: true })).toBeVisible();
  await expect(page.getByText('HTTP 409', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Could not verify the persisted owner.');
  await expect(page.getByText('Persisted owner', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Mark delivered as/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reload pickup' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Persisted owner', { exact: true })).toBeVisible();
  await expect(sample).toHaveText(original);
  await page.getByRole('button', { name: /Mark delivered as/ }).click();
  await expect(page.getByText('Handoff complete')).toBeVisible();
});
