// The public Yazı pages (#101), with YAZI_ENABLED on. Off is in membership-off.spec.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type Seed, seedYazilar } from "./helpers/yazilar";

const stamp = Date.now();
const slug = (name: string) => `${name}-${stamp}`;
const horse = "010121000000";
const lost = "010199000000";

// Published in the future, later each run, so that these are the newest
// Yazılar whatever else the stack holds, a kept one's earlier runs included.
const base = Math.floor((stamp - 1.7e12) / 60_000) * 10;
const seeds: Seed[] = [
	{
		slug: slug("canli"),
		title: `Canlı Yazı ${stamp}`,
		state: "live",
		summary: "Kısa özet metni",
		body: `İlk paragraf.\n\n:::kod{code="${horse}"}\n:::\n\n:::kod{code="${lost}"}\n:::\n`,
		sourceUrl: "https://www.resmigazete.gov.tr/ornek",
		codes: ["0101"],
		minutes: base + 1,
	},
	{
		slug: slug("guncel"),
		title: `Güncellenmiş Yazı ${stamp}`,
		state: "updated",
		body: "Güncel metin.",
		codes: [horse, lost],
		minutes: base + 2,
	},
	{
		slug: slug("degisen"),
		title: `Değişen Yazı ${stamp}`,
		state: "edited",
		body: "Yayındaki metin.",
		minutes: base + 3,
	},
	{
		slug: slug("kaldirilan"),
		title: `Kaldırılan Yazı ${stamp}`,
		state: "unpublished",
		body: "Artık yayında değil.",
		codes: [horse],
		minutes: base + 4,
	},
	{
		slug: slug("taslak"),
		title: `Taslak Yazı ${stamp}`,
		state: "draft",
		body: "Hiç yayınlanmadı.",
		codes: [horse],
		minutes: base + 5,
	},
	{
		slug: slug("eski"),
		title: `Eski Yazı ${stamp}`,
		state: "live",
		minutes: base + 0,
	},
];

const title = (name: string) => seeds.find((s) => s.slug === slug(name))?.title;

test.beforeAll(() => {
	seedYazilar(seeds);
});

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("anyone reads a Yazı, in the server's HTML", async ({
	page,
	request,
	baseURL,
}) => {
	const html = await (await request.get(`/yazilar/${slug("canli")}`)).text();
	expect(html).toContain(`<title>${title("canli")} | `);
	expect(html).toContain("bağlayıcı değildir");
	// The Kod cards are drawn on the server: the name of a Kod that is in the
	// Geçerli Sürüm, and a faded card for one that is not.
	expect(html).toContain("Damızlıklar");
	expect(html).toContain(`data-kod="${lost}"`);
	expect(html).toContain("data-gone");
	expect(html).toContain(`href="${baseURL}/yazilar/${slug("canli")}"`);

	const requests: string[] = [];
	page.on("request", (r) => {
		if (r.url().startsWith("http")) requests.push(new URL(r.url()).origin);
	});
	await page.goto(`/yazilar/${slug("canli")}`, { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await expect(
		main.getByRole("heading", { level: 1, name: title("canli") }),
	).toBeVisible();
	await expect(main).toContainText("Yayın tarihi:");
	await expect(main).toContainText("Kısa özet metni");
	await expect(main).toContainText("Bu Yazı bilgilendirme amaçlıdır");
	const source = main.getByRole("link", { name: "Kaynağa git" });
	await expect(source).toHaveAttribute(
		"href",
		"https://www.resmigazete.gov.tr/ornek",
	);
	await expect(source).toHaveAttribute("rel", /noopener/);
	const card = main.locator(`[data-kod="${horse}"]`);
	await expect(card.getByRole("link")).toContainText("Damızlıklar");
	const gone = main.locator(`[data-kod="${lost}"]`);
	await expect(gone).toContainText("Geçerli Sürüm'de yok");
	await expect(gone.getByRole("link")).toHaveCount(0);
	await expectAccessible(page);
	// Nothing comes from anywhere but this site.
	expect([...new Set(requests)]).toEqual([new URL(baseURL ?? "").origin]);

	await page.goto(`/yazilar/${slug("guncel")}`, { waitUntil: "networkidle" });
	await expect(page.getByRole("main")).toContainText("Güncelleme tarihi:");
	// A Kod that has gone is listed apart too, and not as a link.
	const linked = page.getByRole("region", { name: "Bağlı Kodlar" });
	await expect(linked.getByRole("link")).toHaveCount(1);
	await expect(linked).toContainText("Geçerli Sürüm'de yok");
});

test("the list shows what is published, newest first, and nothing else", async ({
	page,
}) => {
	await page.goto("/yazilar", { waitUntil: "networkidle" });
	await expect(page).toHaveTitle(/^Yazılar \| /);
	const main = page.getByRole("main");
	await expect(main.getByRole("heading", { level: 1 })).toHaveText("Yazılar");
	const links = await main.getByRole("link", { name: /Yazı \d+$/ }).allInnerTexts();
	const mine = links.filter((text) => text.includes(String(stamp)));
	expect(mine).toEqual([
		title("degisen"),
		title("guncel"),
		title("canli"),
		title("eski"),
	]);

	const text = await main.innerText();
	for (const hidden of ["kaldirilan", "taslak"]) {
		expect(text).not.toContain(title(hidden));
	}
	expect(text).not.toContain("TASLAK BAŞLIK");
	await expectAccessible(page);
});

test("what is not published is a 404 everywhere", async ({ page, request }) => {
	for (const name of ["kaldirilan", "taslak", "yok"]) {
		const response = await page.goto(`/yazilar/${slug(name)}`);
		expect(response?.status(), name).toBe(404);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Sayfa bulunamadı",
		);
		const api = await request.get(`/api/v1/yazilar/${slug(name)}/`);
		expect(api.status(), name).toBe(404);
	}
	const past = await page.goto("/yazilar?page=999");
	expect(past?.status()).toBe(404);

	// An unpublished change is not read until it is published.
	const edited = await (await request.get(`/yazilar/${slug("degisen")}`)).text();
	expect(edited).toContain("Yayındaki metin.");
	expect(edited).not.toContain("GİZLİ TASLAK");
	expect(edited).not.toContain("TASLAK BAŞLIK");

	const everything = [
		await (await request.get("/api/v1/yazilar/?page_size=5000")).text(),
		await (await request.get(`/api/v1/yazilar/kod/${horse}/`)).text(),
		await (await request.get("/sitemaps/yazilar.xml")).text(),
		await (await request.get("/")).text(),
		await (await request.get(`/tarife/${horse}`)).text(),
	];
	for (const body of everything) {
		expect(body).not.toContain(slug("kaldirilan"));
		expect(body).not.toContain(slug("taslak"));
		expect(body).not.toContain("GİZLİ TASLAK");
		expect(body).not.toContain("TASLAK BAŞLIK");
	}
});

test("the sitemap holds the published Yazılar", async ({ request, baseURL }) => {
	const index = await (await request.get("/sitemap.xml")).text();
	expect(index).toContain(`<loc>${baseURL}/sitemaps/yazilar.xml</loc>`);
	const file = await request.get("/sitemaps/yazilar.xml");
	expect(file.status()).toBe(200);
	const xml = await file.text();
	expect(xml).toContain(`<loc>${baseURL}/yazilar</loc>`);
	expect(xml).toContain(`<loc>${baseURL}/yazilar/${slug("canli")}</loc>`);
});

test("the home page shows the latest Yazılar, newest first", async ({
	page,
}) => {
	await page.goto("/", { waitUntil: "networkidle" });
	const latest = page.getByRole("region", { name: "Son Yazılar" });
	// Up to six; all four published ones, after the way to every Yazı.
	const links = latest.getByRole("link");
	await expect(links).toHaveCount(5);
	await expect(links.nth(0)).toHaveText("Tüm Yazılar");
	await expect(links.nth(1)).toHaveText(title("degisen") ?? "");
	await expect(links.nth(2)).toHaveText(title("guncel") ?? "");
	await expect(links.nth(3)).toHaveText(title("canli") ?? "");
	await expect(links.nth(4)).toHaveText(title("eski") ?? "");
	await expectAccessible(page);
});

test("a Yazı shows on its Kod and on every item below it", async ({
	page,
	request,
}) => {
	// Linked to the Pozisyon 0101: shown on the Kalem under it, in the HTML.
	const html = await (await request.get(`/tarife/${horse}`)).text();
	expect(html).toContain("İlgili Yazılar");
	expect(html).toContain(title("canli"));
	expect(html).toContain(title("guncel"));

	await page.goto(`/tarife/${horse}`, { waitUntil: "networkidle" });
	const related = page.getByRole("region", { name: "İlgili Yazılar" });
	await expect(related.getByRole("link", { name: title("canli") })).toBeVisible();
	await related.getByRole("link", { name: title("canli") }).click();
	await expect(page).toHaveURL(new RegExp(`/yazilar/${slug("canli")}$`));

	// Linked to the Kalem only: not on the Pozisyon above it.
	await page.goto("/tarife/0101", { waitUntil: "networkidle" });
	const above = page.getByRole("region", { name: "İlgili Yazılar" });
	await expect(above.getByRole("link", { name: title("canli") })).toBeVisible();
	await expect(above).not.toContainText(title("guncel") ?? "");
	// A Kod nobody wrote about has no such list.
	await page.goto("/tarife/10", { waitUntil: "networkidle" });
	await expect(page.getByRole("region", { name: "İlgili Yazılar" })).toHaveCount(0);
});
