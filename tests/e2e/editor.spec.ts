import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Add Heading' })).toBeVisible();
});

const json = (page: import('@playwright/test').Page) => page.getByLabel('Document JSON');

test('inserts a block from the palette and edits its text', async ({ page }) => {
	await page.getByRole('button', { name: 'Add Text' }).click();
	const textbox = page.getByRole('textbox', { name: 'Text', exact: true });
	await textbox.fill('Playwright copy');
	await expect(json(page)).toContainText('Playwright copy');
});

test('undo reverts the last inserted block', async ({ page }) => {
	const nodes = page.locator('.spb-canvas .spb-node');
	const before = await nodes.count();
	await page.getByRole('button', { name: 'Add Button' }).click();
	await expect(nodes).toHaveCount(before + 1);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(nodes).toHaveCount(before);
});

test('inserts a block into a Section slot', async ({ page }) => {
	await page.getByRole('button', { name: 'Add Section' }).click();
	await page.getByRole('button', { name: /Add to content/ }).click();
	await page.getByRole('menuitem', { name: 'Heading' }).click();
	await expect(json(page)).toContainText('"content"');
});

test('saves a draft through the host callback', async ({ page }) => {
	await page.getByRole('button', { name: 'Add Text' }).click();
	await page.getByRole('button', { name: /Save draft/ }).click();
	await expect(page.getByText(/Last save: draft/)).toBeVisible();
});

test('switches to a mobile viewport and narrows the canvas', async ({ page }) => {
	const desktopWidth = await page
		.locator('.spb-canvas')
		.evaluate((el) => Math.round(el.getBoundingClientRect().width));
	await page.getByRole('button', { name: 'Mobile viewport' }).click();
	await expect(page.locator('.spb')).toHaveAttribute('data-viewport', 'mobile');
	await expect
		.poll(() =>
			page.locator('.spb-canvas').evaluate((el) => Math.round(el.getBoundingClientRect().width))
		)
		.toBeLessThanOrEqual(440);
	const mobileWidth = await page
		.locator('.spb-canvas')
		.evaluate((el) => Math.round(el.getBoundingClientRect().width));
	expect(mobileWidth).toBeLessThan(desktopWidth);
});

test('preview hides the palette and toolbar edit controls', async ({ page }) => {
	await page.getByRole('button', { name: 'Preview' }).click();
	await expect(page.getByRole('button', { name: 'Add Heading' })).toHaveCount(0);
});
