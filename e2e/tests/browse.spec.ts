import { expect, test } from "@playwright/test";

test("a visitor browses from the home page to a GTİP", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	// Waiting for the network lets the page hydrate, so that the clicks below
	// are client-side navigations which call the API from the browser.
	await page.goto("/", { waitUntil: "networkidle" });
	await page.evaluate(() => {
		document.body.dataset.sameDocument = "yes";
	});

	const heading = page.getByRole("heading", { level: 1 });
	// The home page leads to the sections, which are their own page.
	await page.getByRole("link", { name: "Bölümlere git" }).click();
	await expect(heading).toHaveText("Tarife Bölümleri");
	// The tree opens in place: the heading and the page stay.
	for (const row of [/^Bölüm 1\s/, /^01 /, /^01\.01 /]) {
		const button = page.getByRole("button", { name: row });
		await button.click();
		await expect(button).toHaveAttribute("aria-expanded", "true");
	}
	await expect(heading).toHaveText("Tarife Bölümleri");
	await expect(page).toHaveURL(/\/tarife\?acik=b1_01_0101$/);

	// Back from a detail page finds the same branches open.
	await page.getByRole("link", { name: "Detay: 01.01", exact: true }).click();
	await expect(heading).toContainText("Canlı atlar");
	await page.goBack();
	await expect(page.getByRole("button", { name: /^01\.01 / })).toHaveAttribute(
		"aria-expanded",
		"true",
	);

	// Closing a branch closes what is under it.
	const section = page.getByRole("button", { name: /^Bölüm 1\s/ });
	await section.click();
	await section.click();
	await expect(page.getByRole("button", { name: /^01 / })).toHaveAttribute(
		"aria-expanded",
		"false",
	);

	// A shared address opens its branches.
	await page.goto("/tarife?acik=b1_01_0101_010129", {
		waitUntil: "networkidle",
	});
	await page.evaluate(() => {
		document.body.dataset.sameDocument = "yes";
	});
	await page
		.getByRole("link", { name: "Detay: 0101.29.10.00.00", exact: true })
		.click();
	await expect(heading).toContainText("İnek sütüyle beslenen");

	await expect(page).toHaveURL(/\/tarife\/010129100000$/);
	await expect(page.getByRole("heading", { name: "Tam tanım" })).toBeVisible();
	await expect(page.locator("body")).toHaveAttribute(
		"data-same-document",
		"yes",
	);
	expect(errors).toEqual([]);
});

test("bare /admin reaches Django", async ({ page }) => {
	await page.goto("/admin");

	await expect(page).toHaveURL(/\/admin\/login\//);
});
