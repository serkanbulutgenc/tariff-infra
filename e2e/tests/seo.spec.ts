import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

const gtip = "010129100000";
const noRedirects = { maxRedirects: 0 };

const canonical = (page: Page) => page.locator('link[rel="canonical"]');
const description = (page: Page) => page.locator('meta[name="description"]');
const robots = (page: Page) => page.locator('meta[name="robots"]');

/** The URLs a sitemap file lists. */
async function locations(request: APIRequestContext, url: string) {
	const response = await request.get(url);
	expect(response.status(), url).toBe(200);
	expect(response.headers()["content-type"]).toContain("application/xml");
	const xml = await response.text();
	return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, loc]) => loc);
}

test("a tariff page is titled and described in the server's HTML", async ({
	page,
	request,
	baseURL,
}) => {
	const html = await (await request.get(`/tarife/${gtip}`)).text();
	expect(html.match(/<title>/g)).toHaveLength(1);
	expect(html).toContain(
		"<title>0101.29.10.00.00 – İnek sütüyle beslenen | GTİP 2026</title>",
	);

	await page.goto(`/tarife/${gtip}?utm_source=x`);
	await expect(description(page)).toHaveAttribute(
		"content",
		"Sentetik canlı hayvanlar › Canlı hayvanlar › Canlı atlar, eşekler › Diğerleri › İnek sütüyle beslenen",
	);
	await expect(canonical(page)).toHaveAttribute(
		"href",
		`${baseURL}/tarife/${gtip}`,
	);
	await expect(robots(page)).toHaveCount(0);

	await page.goto("/bolum/10");
	await expect(page).toHaveTitle(/^Bölüm 10 – .+ \| GTİP 2026$/);
	await expect(canonical(page)).toHaveAttribute("href", `${baseURL}/bolum/10`);
});

test("the head follows client-side navigation", async ({ page, baseURL }) => {
	await page.goto("/tarife/0101", { waitUntil: "networkidle" });
	await page.getByRole("link", { name: /^0101\.29 / }).click();

	await expect(page).toHaveTitle(/^0101\.29 – Diğerleri \| GTİP 2026$/);
	await expect(canonical(page)).toHaveCount(1);
	await expect(canonical(page)).toHaveAttribute(
		"href",
		`${baseURL}/tarife/010129`,
	);
});

test("URLs name the configured host, whichever one was asked for", async ({
	request,
	baseURL,
}) => {
	// The same proxy under another name, as with a second host in production.
	const other = baseURL?.replace("localhost", "127.0.0.1");
	expect(other).not.toBe(baseURL);
	const text = async (path: string) =>
		(await request.get(`${other}${path}`)).text();

	expect(await text(`/tarife/${gtip}`)).toContain(
		`<link rel="canonical" href="${baseURL}/tarife/${gtip}"/>`,
	);
	expect(await text("/robots.txt")).toContain(
		`Sitemap: ${baseURL}/sitemap.xml`,
	);
	expect(await text("/sitemap.xml")).toContain(
		`<loc>${baseURL}/sitemaps/nodes-1.xml</loc>`,
	);
	expect(await text("/sitemaps/nodes-1.xml")).toContain(
		`<loc>${baseURL}/tarife/${gtip}</loc>`,
	);
});

test("the canonical host is also known in the browser", async ({
	page,
	baseURL,
}) => {
	const other = baseURL?.replace("localhost", "127.0.0.1");
	// A 404 page carries no origin, so the next page has to ask the server.
	await page.goto(`${other}/tarife/999999`, { waitUntil: "networkidle" });
	await page.getByRole("link", { name: "Ana sayfaya dön" }).click();

	await expect(canonical(page)).toHaveAttribute("href", `${baseURL}/`);
});

test("a calculator variant is not indexed", async ({ page, baseURL }) => {
	await page.goto(`/tarife/${gtip}?grup=DU&cif=1000&kdv=20&igv=0`);

	await expect(robots(page)).toHaveAttribute("content", "noindex");
	await expect(canonical(page)).toHaveAttribute(
		"href",
		`${baseURL}/tarife/${gtip}`,
	);
});

test("a dotted or spaced Kod is permanently redirected", async ({
	request,
}) => {
	for (const written of ["0101.29.10.00.00", "0101%2029%2010%2000%2000"]) {
		const response = await request.get(`/tarife/${written}`, noRedirects);

		expect(response.status(), written).toBe(301);
		const location = response.headers().location;
		expect(new URL(location, "http://x").pathname).toBe(`/tarife/${gtip}`);
	}

	const withQuery = await request.get(
		"/tarife/0101.29.10.00.00?cif=1000",
		noRedirects,
	);
	expect(withQuery.headers().location).toContain(`/tarife/${gtip}?cif=1000`);
});

test("an unknown Kod is a 404 with room for the search box", async ({
	page,
}) => {
	for (const path of ["/tarife/999999", "/tarife/abc", "/bolum/99"]) {
		const response = await page.goto(path);

		expect(response?.status(), path).toBe(404);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Sayfa bulunamadı",
		);
		await expect(page.locator('[data-slot="not-found-search"]')).toHaveCount(
			1,
		);
	}
});

test("robots.txt leads to a sitemap of every tariff page", async ({
	request,
	baseURL,
}) => {
	const robotsTxt = await request.get("/robots.txt");
	expect(robotsTxt.status()).toBe(200);
	expect(await robotsTxt.text()).toContain(
		`Sitemap: ${baseURL}/sitemap.xml\n`,
	);

	// The Yazılar' file is there while they are switched on; it is tested apart.
	const files = (await locations(request, "/sitemap.xml")).filter(
		(file) => !file.endsWith("/yazilar.xml"),
	);
	expect(files).toEqual([
		`${baseURL}/sitemaps/pages.xml`,
		`${baseURL}/sitemaps/nodes-1.xml`,
	]);

	const pages = await locations(request, files[0]);
	expect(pages).toContain(`${baseURL}/`);
	expect(pages).toContain(`${baseURL}/bolum/10`);

	const nodes = await locations(request, files[1]);
	for (const code of ["01", "0101", "010129", gtip]) {
		expect(nodes).toContain(`${baseURL}/tarife/${code}`);
	}

	const missing = await request.get("/sitemaps/nodes-2.xml");
	expect(missing.status()).toBe(404);
});
