// Atıf links (#195): a mention in a text becomes a link with a card, by mouse and
// by finger, and the editor's two buttons add a link or turn one off.
import { expect, type Page, test } from "@playwright/test";
import { logIn, shell } from "./helpers/panel";
import { seedYazilar } from "./helpers/yazilar";

const slug = `atif-${Date.now()}`;

test.beforeAll(() => {
	seedYazilar([
		{
			slug,
			title: "Atıf denemesi",
			state: "live",
			body: "01.01 pozisyonu, Fasıl 1 ve Bölüm I. Saat 17.00 ve 01\\.01.",
		},
	]);
});

// A published Yazı left behind would be among the home page's latest.
test.afterAll(() => {
	shell(
		`from apps.yazi.models import Yazi; Yazi.objects.filter(slug="${slug}").delete()`,
	);
});

const card = (page: Page) => page.locator("[data-slot=popover-content]");
const mention = (page: Page, name: string) =>
	page.getByRole("main").getByRole("link", { name, exact: true });

test("mentions are links in the server's HTML, and a mouse sees their card", async ({
	page,
	request,
}) => {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const html = await (await request.get(`/yazilar/${slug}`)).text();
	expect(html).toContain('href="/tarife/0101"');

	await page.goto(`/yazilar/${slug}`, { waitUntil: "networkidle" });
	await expect(mention(page, "01.01")).toHaveCount(1);
	await expect(mention(page, "Fasıl 1")).toHaveAttribute("href", "/tarife/01");
	await expect(mention(page, "Bölüm I")).toHaveAttribute("href", "/bolum/1");
	await expect(mention(page, "17.00")).toHaveCount(0);

	await mention(page, "01.01").hover();
	await expect(card(page)).toContainText("01.01");
	await card(page).getByRole("link", { name: "Sayfayı aç" }).click();
	await expect(page).toHaveURL(/\/tarife\/0101$/);
	expect(problems).toEqual([]);
});

test.describe("with a finger", () => {
	test.use({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 844 },
	});

	test("the first tap opens the card and the second goes", async ({ page }) => {
		await page.goto(`/yazilar/${slug}`, { waitUntil: "networkidle" });

		await mention(page, "01.01").tap();
		await expect(card(page)).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`/yazilar/${slug}$`));

		await mention(page, "01.01").tap();
		await expect(page).toHaveURL(/\/tarife\/0101$/);
	});
});

test("the editor's buttons turn a link off and add one", async ({ page }) => {
	test.setTimeout(90_000);
	await logIn(page, "atif");
	await page.goto("/yonetim/yazilar", { waitUntil: "networkidle" });
	await page.getByLabel("Yeni Yazı'nın başlığı").fill(`Atıf ${Date.now()}`);
	await page.getByRole("button", { name: "Yazı oluştur" }).click();

	const main = page.getByRole("main");
	const body = main.getByLabel("Metin");
	const preview = main.getByRole("region", { name: "Önizleme" });
	const toggle = main.getByRole("button", { name: "Önizleme" });
	const press = (name: string) =>
		main.getByRole("button", { name, exact: true }).click();

	await body.fill("01.01 ve Fasıl 1");
	await toggle.click();
	await expect(preview.getByRole("link")).toHaveCount(2);
	await toggle.click();

	await body.press("Control+a");
	await press("Bağlantı verme");
	await toggle.click();
	await expect(preview).toHaveText("01.01 ve Fasıl 1");
	await expect(preview.getByRole("link")).toHaveCount(0);
	await toggle.click();
	await expect(body).toHaveText("01\\.01 ve Fasıl &#49;");

	await body.fill("010121");
	await body.press("Control+a");
	await press("Koda bağla");
	await expect(body).toHaveText("[010121](/tarife/010121)");
	await toggle.click();
	// The card's link goes to the Kod that answers, padded with zeros.
	await expect(preview.getByRole("link")).toHaveAttribute(
		"href",
		"/tarife/010121000000",
	);
});
