import { expect, test } from "@playwright/test";

test("sign-up links to the Aydınlatma Metni, with no checkbox", async ({
	page,
	context,
	baseURL,
}) => {
	const elsewhere: string[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (url.protocol.startsWith("http") && url.origin !== baseURL) {
			elsewhere.push(url.href);
		}
	});

	await page.goto("/kayit", { waitUntil: "networkidle" });
	await expect(page.getByRole("checkbox")).toHaveCount(0);
	await page
		.getByRole("main")
		.getByRole("link", { name: "Aydınlatma Metni" })
		.click();

	await expect(page).toHaveURL(/\/gizlilik$/);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Aydınlatma Metni",
	);
	await expect(
		page.getByRole("heading", { name: "Çerezler ve yerel depolama" }),
	).toBeVisible();
	// No cookie, no banner and nothing from anyone else.
	expect(await context.cookies()).toEqual([]);
	expect(elsewhere).toEqual([]);
});

test("the Aydınlatma Metni is served to anyone", async ({ request }) => {
	const response = await request.get("/gizlilik");

	expect(response.status()).toBe(200);
	const html = await response.text();
	for (const text of [
		"Veri sorumlusu",
		"İletişim e-postası",
		"7 gün",
		"2 yıl",
		"30 günde",
		"Google Drive",
		"GoDaddy",
		"31 gün",
		"Hesabınızı silebilirsiniz",
	]) {
		expect(html, text).toContain(text);
	}
});
