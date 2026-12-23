import { expect, test } from "@playwright/test";

test("every page's footer carries the API's disclaimer", async ({
	page,
	request,
}) => {
	const { disclaimer } = await (await request.get("/api/v1/meta/")).json();

	// The front end's own fallback is shorter, so it cannot pass for this.
	for (const path of ["/", "/hakkinda", "/tarife/999999"]) {
		await page.goto(path);

		await expect(page.getByRole("contentinfo"), path).toContainText(disclaimer);
	}
});

test("the footer leads to the Hakkında page", async ({ page, baseURL }) => {
	await page.goto("/", { waitUntil: "networkidle" });
	await page.getByRole("contentinfo").getByRole("link", { name: "Hakkında" }).click();

	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hakkında");
	await expect(
		page.getByText("karşılaştırılarak doğrulanmamıştır"),
	).toBeVisible();
	await expect(page).toHaveTitle("Hakkında | GTİP Tarife Bilgi");
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		"href",
		`${baseURL}/hakkinda`,
	);
});

test("the server renders Hakkında for search engines", async ({
	request,
	baseURL,
}) => {
	const html = await (await request.get("/hakkinda?utm_source=x")).text();
	expect(html.match(/<title>/g)).toHaveLength(1);
	expect(html).toContain(
		`<link rel="canonical" href="${baseURL}/hakkinda"/>`,
	);

	const sitemap = await (await request.get("/sitemaps/pages.xml")).text();
	expect(sitemap).toContain(`<loc>${baseURL}/hakkinda</loc>`);
});
