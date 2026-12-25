import { expect, type Page, test } from "@playwright/test";

const searchBox = (page: Page) =>
	page.getByRole("searchbox", { name: "Tarifede ara" });

/** The landing page's own box, named by its question. */
// A combobox once it offers suggestions, a searchbox before that and without
// JavaScript.
const landingBox = (page: Page) => {
	const name = "GTİP kodu ya da eşya adı ile ara";
	return page
		.getByRole("searchbox", { name })
		.or(page.getByRole("combobox", { name }));
};

const results = (page: Page) =>
	page.getByRole("list", { name: "Sonuçlar" }).getByRole("listitem");

test("a visitor reaches search from the header of any page", async ({
	page,
}) => {
	await page.goto("/tarife/0902", { waitUntil: "networkidle" });
	await page.getByRole("banner").getByRole("link", { name: "Tarifede ara" }).click();
	// Accept either, so the front end and this test can ship separately
	// (serkanbulutgenc/tariff-infra#155): the link goes to /ara, or opens the
	// search modal in place.
	const box = searchBox(page).or(page.getByRole("dialog").getByRole("combobox"));
	await box.fill("kasaplık inek");
	await box.press("Enter");

	await expect(page).toHaveURL(/\/ara\?q=kasapl%C4%B1k\+inek$/);
	await expect(searchBox(page)).toHaveValue("kasaplık inek");
	await expect(page.getByText("1 sonuç")).toBeVisible();
	const result = results(page).first();
	await expect(result).toContainText("GTİP");
	await expect(result).toContainText(
		"Canlı atlar, eşekler › Atlar › Diğerleri › Kasaplık olanlar › Yerli",
	);
	await result.getByRole("link", { name: /^0101\.29\.10\.00\.00 / }).click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText(
		"İnek sütüyle beslenen",
	);
});

test("Turkish letters are optional", async ({ page }) => {
	await page.goto("/ara?q=cay");

	await expect(results(page)).toHaveCount(3);
	await expect(results(page).first()).toContainText(
		"Kahve, çay, maté ve baharat",
	);
});

test("digits search by code prefix, however they are written", async ({
	page,
}) => {
	// A number must stay the text that was typed, not become a JSON value.
	await page.goto("/ara?q=101");
	await expect(page).toHaveURL(/\/ara\?q=101$/);
	await expect(searchBox(page)).toHaveValue("101");

	await page.goto("/");
	await landingBox(page).fill("0101.29");
	// Enter, not a button: the landing page's box no longer has one.
	await landingBox(page).press("Enter");

	await expect(results(page)).toHaveCount(3);
	await expect(results(page).first()).toContainText("Alt Pozisyon");
	await expect(results(page).first()).toContainText("0101.29");
});

test("results are paged by twenty", async ({ page }) => {
	await page.goto("/ara?q=bo%C5%9F+fas%C4%B1l", { waitUntil: "networkidle" });
	await expect(results(page)).toHaveCount(20);
	const first = await results(page).first().innerText();

	await page.getByRole("link", { name: "Sonraki" }).click();

	await expect(page).toHaveURL(/&sayfa=2$/);
	await expect(page.getByText(/Sayfa 2 \//)).toBeVisible();
	await expect(results(page).first()).not.toHaveText(first);
	await page.getByRole("link", { name: "Önceki" }).click();
	await expect(page).toHaveURL(/\/ara\?q=bo%C5%9F\+fas%C4%B1l$/);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("the search box is a form that works", async ({ page }) => {
		await page.goto("/");
		await landingBox(page).fill("eşek");
		await landingBox(page).press("Enter");

		await expect(results(page).first()).toContainText("01.01");
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			"noindex",
		);
	});
});

test("the search page is titled, canonical and not indexed", async ({
	page,
	request,
	baseURL,
}) => {
	await page.goto("/ara?q=cay&sayfa=2");

	await expect(page).toHaveTitle("Arama | GTİP Tarife Bilgi");
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		"href",
		`${baseURL}/ara`,
	);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
		"content",
		"noindex",
	);
	const pages = await (await request.get("/sitemaps/pages.xml")).text();
	expect(pages).not.toContain("/ara");
});

test("the 404 page has a search box of its own", async ({ page }) => {
	await page.goto("/tarife/999999", { waitUntil: "networkidle" });
	// The header has only an icon now, so this is the one box on the page.
	await expect(page.getByRole("search")).toHaveCount(1);
	const own = page.getByRole("search", { name: "Aradığınız kalemi arayın" });

	await own.getByRole("searchbox").fill("0902");
	await own.getByRole("button", { name: "Ara" }).click();

	await expect(page).toHaveURL(/\/ara\?q=0902$/);
	await expect(results(page)).toHaveCount(2);
});

test("on a narrow screen the header holds the search icon and the menu", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto("/tarife/0902", { waitUntil: "networkidle" });
	const header = page.getByRole("banner");

	await expect(header.getByRole("link", { name: "Tarifede ara" })).toBeInViewport(
		{ ratio: 1 },
	);
	await expect(header.getByRole("button", { name: "Menüyü aç" })).toBeInViewport({
		ratio: 1,
	});
});
