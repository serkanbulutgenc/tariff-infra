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
	for (const [link, title] of [
		[/^Bölüm 1\s/, "Sentetik canlı hayvanlar"],
		[/^01 /, "Canlı hayvanlar"],
		[/^01\.01 /, "Canlı atlar"],
		[/^0101\.29 /, "Diğerleri"],
		[/^0101\.29\.10\.00\.00 /, "İnek sütüyle beslenen"],
	] as const) {
		await page.getByRole("link", { name: link }).click();
		await expect(heading).toContainText(title);
	}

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
