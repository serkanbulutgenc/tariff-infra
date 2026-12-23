import { expect, test } from "@playwright/test";

test("a GTİP page shows the rates under the warning", async ({ page }) => {
	await page.goto("/tarife/010130000000");

	const warning = page.getByRole("note");
	await expect(warning).toContainText("bağlayıcı değildir");
	const table = page.getByRole("table");
	const [above, below] = await Promise.all([
		warning.boundingBox(),
		table.boundingBox(),
	]);
	if (!above || !below) throw new Error("warning or table not visible");
	expect(above.y + above.height).toBeLessThanOrEqual(below.y);

	const general = table.getByRole("row", { name: /Diğer Ülkeler/ });
	await expect(general).toContainText("genel oran");
	await expect(general).toContainText("%12,5");
	const other = table.getByRole("row", { name: /En az gelişmiş ülkeler/ });
	await expect(other).toContainText("Hesaplanamıyor");
	await expect(other).toContainText("T1 + 5, en çok 12.5");
	await expect(table.getByRole("columnheader", { name: /EMY/ })).toHaveCount(0);
});

test("an EMY in the source is shown", async ({ page }) => {
	await page.goto("/tarife/090210000000");

	await expect(page.getByRole("columnheader", { name: /EMY/ })).toBeVisible();
	await expect(page.getByRole("row", { name: /Diğer Ülkeler/ })).toContainText(
		"%7,5",
	);
});

test("only a GTİP page has a rates table", async ({ page }) => {
	await page.goto("/tarife/0101");

	await expect(page.getByRole("heading", { level: 1 })).toContainText("Canlı atlar");
	await expect(page.getByRole("table")).toHaveCount(0);
});
