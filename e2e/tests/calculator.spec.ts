import { expect, type Page, test } from "@playwright/test";

const result = (page: Page) =>
	page.getByRole("region", { name: "Hesap sonucu" });

/** A result line's row, by the exact name of the line. */
const line = (page: Page, name: string) =>
	result(page)
		.getByRole("row")
		.filter({ has: page.getByRole("rowheader", { name, exact: true }) });

// 010121000000, "Diğer Ülkeler": GV 10 %. By hand, for CIF 1.234,50 TL with
// İGV 5 % (61,725 rounds up) and KDV 20 % (283,936 rounds up):
const expected = [
	["CIF değeri", "1.234,50 TL", "Girdiniz"],
	["Gümrük Vergisi", "123,45 TL", "Veriden"],
	["İlave Gümrük Vergisi", "61,73 TL", "Girdiniz"],
	["KDV matrahı", "1.419,68 TL", "Hesaplandı"],
	["KDV", "283,94 TL", "Seçiminiz"],
	["Toplam vergi", "469,12 TL", "Hesaplandı"],
	["Toplam maliyet", "1.703,62 TL", "Hesaplandı"],
	["Damga Vergisi", "—", "Hesaba dahil değil"],
] as const;

async function expectTheResult(page: Page) {
	for (const [name, amount, source] of expected) {
		await expect(line(page, name)).toContainText(amount);
		await expect(line(page, name)).toContainText(source);
	}
	await expect(result(page)).toContainText(
		"2026 Cetvel Sürümü ile hesaplandı.",
	);
	await expect(result(page).getByRole("note")).toContainText(
		"bağlayıcı değildir",
	);
	await expect(result(page)).toContainText("Damga Vergisi ayrıca uygulanır");
	await expect(result(page)).toContainText("İGV) hesaba dahil değildir");
}

test("a visitor calculates and shares the link", async ({ page, context }) => {
	await page.goto("/tarife/010121000000", { waitUntil: "networkidle" });
	// The calculation is its own tab; a shared link opens it by itself.
	await page.getByRole("tab", { name: "Vergi hesabı" }).click();
	await expect(result(page)).toHaveCount(0);
	await expect(page.getByLabel("Menşe Grubu")).toHaveValue("DU");
	await expect(page.getByLabel("KDV oranı")).toHaveValue("20");

	await page.getByLabel("CIF değeri (TL)").fill("1.234,50");
	await page.getByLabel("İGV oranı").fill("5");
	await page.getByRole("button", { name: "Hesapla" }).click();

	await expect(page).toHaveURL(/\?grup=DU&cif=1\.234%2C50&kdv=20&igv=5/);
	await expectTheResult(page);

	const shared = await context.newPage();
	await shared.goto(page.url());
	await expectTheResult(shared);
	await expect(shared.getByLabel("CIF değeri (TL)")).toHaveValue("1.234,50");
	await expect(shared.locator('meta[name="robots"]')).toHaveAttribute(
		"content",
		"noindex",
	);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("a shared link is calculated on the server", async ({ page }) => {
		await page.goto("/tarife/010121000000?cif=1234.50&igv=5");

		await expectTheResult(page);
	});
});

test("only calculable groups are offered", async ({ page }) => {
	await page.goto("/tarife/010130000000");

	await expect(page.getByLabel("Menşe Grubu").locator("option")).toHaveText([
		"Diğer Ülkeler",
		"AB/BK",
	]);
});

test("an EMY is named but not added", async ({ page }) => {
	// GV 45 %: 450; KDV 20 % of 1450: 290.
	await page.goto("/tarife/090210000000?cif=1000");

	await expect(line(page, "Toplam vergi")).toContainText("740,00 TL");
	await expect(line(page, "Ek Mali Yükümlülük")).toContainText("%7,5");
	await expect(line(page, "Ek Mali Yükümlülük")).toContainText(
		"Hesaba dahil değil",
	);
	await expect(result(page)).toContainText("EMY dahil değil");
});

test("a conditional GTİP is not calculated", async ({ page }) => {
	await page.goto("/tarife/010129900000?cif=1000");

	await expect(
		page.getByText("Bu GTİP için oranlar koşullu; hesap yapılamıyor."),
	).toBeVisible();
	await expect(page.getByRole("button", { name: "Hesapla" })).toHaveCount(0);
	await expect(result(page)).toHaveCount(0);
});

test("an invalid value is explained", async ({ page }) => {
	await page.goto("/tarife/010121000000?cif=0");

	await expect(page.getByRole("alert")).toContainText(
		"CIF değeri sıfırdan büyük",
	);
	await expect(result(page)).toHaveCount(0);
});
